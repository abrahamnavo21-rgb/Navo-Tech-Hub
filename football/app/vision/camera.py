"""Keeps the pixel -> pitch mapping correct while the camera pans and zooms.

The camera is modelled physically: it stands in one place (small drift allowed,
for hand-held phones) and only turns and zooms.

1. The coach clicks landmarks on a still: that locates the camera.
2. Every new frame is solved from two kinds of evidence at once: background
   points tracked from the previous frame, and the painted pitch lines.
3. If the lines stop matching, nearby views are searched to recover.
4. After a cut the view is found again from stored key frames. Frames that
   cannot be placed are marked invalid and left out; they are never guessed.
"""
import cv2
import numpy as np
from scipy.optimize import least_squares

from ..pitch import line_samples, lines, project

WORK_W = 960
GOOD, POOR = 0.55, 0.40     # share of expected line points found on a line
LOST_AFTER = 1.5            # seconds of poor line match before a view is dropped


def _ridge_kernels(n=12, size=23):
    out = []
    for i in range(n):
        k = np.zeros((size, size), np.float32)
        a, c = np.pi * i / n, size // 2
        dx, dy = np.cos(a) * c, np.sin(a) * c
        cv2.line(k, (round(c - dx), round(c - dy)), (round(c + dx), round(c + dy)), 1.0, 1)
        out.append(k / k.sum())
    return out


RIDGE = _ridge_kernels()


def rot(v):
    return cv2.Rodrigues(np.asarray(v, float))[0]


class Camera:
    def __init__(self, width, height, L=105.0, W=68.0):
        self.s = WORK_W / width
        self.wh = (WORK_W, int(round(height * self.s)))
        self.c = np.array([self.wh[0] / 2, self.wh[1] / 2])
        self.L, self.W = L, W
        self.model = line_samples(L, W, 1.0)
        self.poly = [self._dense(p) for p in lines(L, W)]
        self.S = np.diag([self.s, self.s, 1.0])
        self.pose = None         # (R, f, C)
        self.prev = None
        self.prev_t = self.bad_since = None
        self.keys = []           # (points, descriptors, pose)
        self.orb = cv2.ORB_create(1500, fastThreshold=10)
        self.last_key = -99
        self.score = None
        self.last = None         # (pose, time) of the last confident view

    @staticmethod
    def _dense(poly, step=4.0):
        out = []
        for a, b in zip(poly[:-1], poly[1:]):
            n = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
            out.append(a + (b - a) * np.linspace(0, 1, n, endpoint=False)[:, None])
        return np.concatenate(out + [poly[-1:]])

    # -- geometry --------------------------------------------------------
    def K(self, f):
        return np.array([[f, 0, self.c[0]], [0, f, self.c[1]], [0, 0, 1.0]])

    def H(self, pose):
        R, f, C = pose
        return self.K(f) @ np.c_[R[:, 0], R[:, 1], -R @ C]

    def _apply(self, pose, d):
        """d = small turn (3), log zoom (1), camera shift in metres (3)."""
        R, f, C = pose
        return rot(d[:3]) @ R, f * np.exp(d[3]), C + d[4:7]

    def _view(self, pose, pts):
        """-> image points and a mask of those really in front and in frame."""
        q = np.c_[pts, np.ones(len(pts))] @ self.H(pose).T
        z = np.where(np.abs(q[:, 2]) < 1e-6, 1e-6, q[:, 2])
        uv = q[:, :2] / z[:, None]
        w, h = self.wh
        return uv, (q[:, 2] > 0.5) & (uv > 2).all(1) & (uv[:, 0] < w - 3) & (uv[:, 1] < h - 3)

    # -- image evidence --------------------------------------------------
    def _prep(self, frame, boxes):
        small = cv2.resize(frame, self.wh, interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        mask = np.full(gray.shape, 255, np.uint8)
        for x1, y1, x2, y2 in (np.asarray(boxes, float).reshape(-1, 4) * self.s).astype(int):
            mask[max(0, y1 - 3):y2 + 3, max(0, x1 - 3):x2 + 3] = 0
        return gray, mask

    def _area(self, pose, grow=17):
        """Part of the image covered by the pitch, plus a small margin."""
        g = np.stack(np.meshgrid(np.linspace(0, self.L, 25), np.linspace(0, self.W, 17)), -1).reshape(-1, 2)
        q = np.c_[g, np.ones(len(g))] @ self.H(pose).T
        q = q[q[:, 2] > 0.5]
        if len(q) < 4:
            return None
        area = np.zeros(self.wh[::-1], np.uint8)
        hull = cv2.convexHull(np.clip(q[:, :2] / q[:, 2:3], -8000, 8000).astype(np.int32))
        cv2.fillConvexPoly(area, hull, 255)
        return cv2.dilate(area, np.ones((grow, grow), np.uint8)) if grow else area

    def _explained(self, pose):
        """Share of the white marks seen on the pitch that the model accounts
        for. Low when, say, a touchline has been matched to an advert board."""
        area = self._area(pose, 0)
        if area is None:
            return 0.0
        model = np.zeros_like(area)
        for poly in self.poly:
            q = np.c_[poly, np.ones(len(poly))] @ self.H(pose).T
            for a, b in zip(q[:-1], q[1:]):
                if a[2] > 0.5 and b[2] > 0.5:
                    u = np.clip(np.r_[a[:2] / a[2], b[:2] / b[2]], -8000, 8000).astype(int)
                    cv2.line(model, (int(u[0]), int(u[1])), (int(u[2]), int(u[3])), 255, 11)
        seen = self.white & (area > 0)
        n = seen.sum()
        return 1.0 if n < 60 else float((seen & (model > 0)).sum() / n)

    def _lines(self, gray, mask, pose):
        """Distance in pixels from each pixel to the nearest painted line."""
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
        hat = cv2.morphologyEx(cv2.GaussianBlur(gray, (3, 3), 0), cv2.MORPH_TOPHAT, k)
        area = self._area(pose)
        if area is None:
            return None
        # Average along each direction: long faint lines add up, speckle does not.
        hat = np.where(mask > 0, hat, 0).astype(np.float32)
        resp = np.stack([cv2.filter2D(hat, cv2.CV_32F, kern) for kern in RIDGE])
        top = resp.max(0)
        local = cv2.blur(gray, (41, 41)).astype(np.float32)
        white = (top > np.maximum(4.5, 0.07 * local)) & (top > 1.7 * resp.mean(0)) & (hat > 0.5 * top)
        _, lab, st, _ = cv2.connectedComponentsWithStats(white.astype(np.uint8), connectivity=8)
        long = np.maximum(st[:, 2], st[:, 3]) >= 22      # specks are not lines
        long[0] = False
        self.white = long[lab]
        m = self.white & (area > 0)
        if m.sum() < 60:
            return None
        return cv2.distanceTransform((~m).astype(np.uint8), cv2.DIST_L2, 3)

    def _at(self, dist, uv):
        w, h = self.wh
        uv = np.clip(uv, 0, [w - 1.01, h - 1.01]).astype(np.float32)
        return cv2.remap(dist, uv[:, 0:1], uv[:, 1:2], cv2.INTER_LINEAR).ravel()

    def _score(self, dist, pose, pts=None):
        uv, ok = self._view(pose, self.model if pts is None else pts)
        if dist is None or ok.sum() < (20 if pts is None else 7):
            return None
        found = float((self._at(dist, uv[ok]) < 3).mean())
        if pts is not None:                      # quick version for searching
            return found
        return found * min(1.0, 0.3 + self._explained(pose))

    # -- solving ---------------------------------------------------------
    def _solve(self, pose, dist=None, flow=None, clicks=None, reach=12, shift=0.15, rounds=2):
        """Best pose near `pose` given lines, tracked points and/or clicks.
        shift = how far (m) the camera itself may plausibly have moved."""
        # unknowns are scaled so a step of 1 is about 10 px (or `shift` metres)
        scale = np.r_[np.full(3, 10 / pose[1]), 10 / self.wh[0] * 2, np.full(3, shift)]
        d = np.zeros(7)
        for r in range(rounds):
            cur = self._apply(pose, d * scale)
            use = None
            if dist is not None:
                uv, ok = self._view(cur, self.model)
                near = np.zeros(len(uv), bool)
                near[ok] = self._at(dist, uv[ok]) < max(4, reach / (r + 1))
                use = self.model[near] if near.sum() >= 20 else None

            def cost(d):
                p = self._apply(pose, d * scale)
                out = [0.3 * d[4:7], 0.02 * d[:4]]
                if use is not None:
                    uv, _ = self._view(p, use)
                    out.append(self._at(dist, uv) * (3 / np.sqrt(len(use))))
                if flow is not None:
                    rays, seen = flow
                    q = rays @ (self.K(p[1]) @ p[0]).T
                    out.append(((q[:, :2] / q[:, 2:3] - seen) * (3 / np.sqrt(len(rays)))).ravel())
                if clicks is not None:
                    uv, _ = self._view(p, clicks[1])
                    out.append((uv - clicks[0]).ravel() * clicks[2])
                return np.concatenate(out)
            d = least_squares(cost, d, loss="soft_l1", f_scale=0.5, diff_step=1e-3,
                              x_scale=1.0, max_nfev=15).x
        return self._apply(pose, d * scale)

    def _search(self, dist, pose, wide=False):
        """Coarse look-around when the lines no longer match."""
        pts = self.model[::4]
        found = []
        px = 1 / pose[1]
        pans = np.arange(-200, 201, 14) if wide else np.arange(-84, 85, 12)
        for zoom in (0, -0.12, 0.12, -0.24, 0.24) if wide else (0, -0.08, 0.08):
            for tilt in np.arange(-36, 37, 12):
                for pan in pans:
                    # turn about the vertical axis of the pitch, then tilt
                    p = (rot([tilt * px, 0, 0]) @ pose[0] @ rot([0, 0, pan * px]), pose[1] * np.exp(zoom), pose[2])
                    sc = self._score(dist, p, pts)
                    if sc is not None:
                        found.append((sc - 0.0002 * abs(pan), len(found), p))
        found.sort(key=lambda c: -c[0])
        best = (-1.0, pose)
        for _, _, p in found[:8]:
            p = self._solve(p, dist, reach=20, shift=0.5, rounds=3)
            sc = self._score(dist, p) or 0
            if sc > best[0]:
                best = (sc, p)
        return best[1]

    # -- calibration -----------------------------------------------------
    def _from_clicks(self, uv, xy):
        """Locate the camera from clicks by trying a range of zooms."""
        obj = np.c_[xy, np.zeros(len(xy))]
        best = None
        for f in np.geomspace(0.45, 8, 28) * self.wh[0]:
            for flag in (cv2.SOLVEPNP_ITERATIVE, cv2.SOLVEPNP_IPPE):
                try:
                    ok, rv, tv = cv2.solvePnP(obj, uv, self.K(f), None, flags=flag)
                except cv2.error:
                    continue
                if not ok:
                    continue
                R = rot(rv)
                C = (-R.T @ tv).ravel()
                p = (R, f, C)
                q, _ = self._view(p, xy)
                err = np.sqrt(((q - uv) ** 2).sum(1).mean())
                depth = (np.c_[xy, np.ones(len(xy))] @ self.H(p).T)[:, 2]
                if (depth > 0).all() and (best is None or err < best[0]):
                    best = (err, p)
        return best

    def calibrate(self, frame, boxes, image_pts, pitch_pts, t=0.0):
        """Set the mapping from clicks. Returns (line match 0-1, click error px)."""
        uv = np.float64(image_pts) * self.s
        xy = np.float64(pitch_pts)
        if len(uv) < 4 or np.linalg.matrix_rank(np.c_[xy - xy.mean(0)], tol=1.0) < 2:
            raise ValueError("Mark at least 4 points that are not all on one line.")
        got = self._from_clicks(uv, xy)
        if got is None or got[0] > 40:
            raise ValueError("Those points do not fit a football pitch. Check each label matches the place you clicked.")
        gray, mask = self._prep(frame, boxes)
        pose = self._solve(got[1], clicks=(uv, xy, 0.5), shift=5, rounds=2)
        for reach in (20, 10, 6):
            dist = self._lines(gray, mask, pose)
            new = self._solve(pose, dist, clicks=(uv, xy, 0.05), reach=reach, shift=2, rounds=2)
            if (self._score(dist, new) or 0) >= (self._score(dist, pose) or 0):
                pose = new
        q, _ = self._view(pose, xy)
        err = float(np.sqrt(((q - uv) ** 2).sum(1).mean()) / self.s)
        self.score = self._score(self._lines(gray, mask, pose), pose) or 0.0
        self.pose, self.prev, self.prev_t, self.bad_since = pose, (gray, mask), t, None
        self.last = (pose, t)
        self._store(gray, mask, t, permanent=True)
        return self.score, err

    # -- key frames ------------------------------------------------------
    def _store(self, gray, mask, t, permanent=False):
        kp, de = self.orb.detectAndCompute(gray, mask)
        if de is not None and len(kp) > 60:
            self.keys.append((np.float32([k.pt for k in kp]), de, self.pose, permanent))
            loose = [i for i, k in enumerate(self.keys) if not k[3]]
            if len(loose) > 50:                  # thin out at random-ish spacing
                del self.keys[loose[(len(loose) * 7) % 49]]
        self.last_key = t

    def _relocate(self, gray, mask):
        kp, de = self.orb.detectAndCompute(gray, mask)
        if de is None or len(kp) < 30:
            return None
        pts = np.float32([k.pt for k in kp])
        bf, best = cv2.BFMatcher(cv2.NORM_HAMMING), (24, None)
        for kpts, kde, pose, _ in self.keys:
            m = [a[0] for a in bf.knnMatch(kde, de, k=2)
                 if len(a) == 2 and a[0].distance < 0.75 * a[1].distance]
            if len(m) <= best[0]:
                continue
            p, q = kpts[[a.queryIdx for a in m]], pts[[a.trainIdx for a in m]]
            A, inl = cv2.findHomography(p, q, cv2.RANSAC, 4.0)
            if A is not None and inl.sum() > best[0]:
                ok = inl.ravel() == 1
                best = (int(inl.sum()), (pose, p[ok], q[ok]))
        return best[1]

    # -- frame to frame --------------------------------------------------
    def _flow(self, gray, mask):
        pg, pm = self.prev
        p = cv2.goodFeaturesToTrack(pg, 500, 0.004, 9, mask=pm)
        if p is None or len(p) < 20:
            return None
        lk = dict(winSize=(25, 25), maxLevel=4)
        q, st, _ = cv2.calcOpticalFlowPyrLK(pg, gray, p, None, **lk)
        back, st2, _ = cv2.calcOpticalFlowPyrLK(gray, pg, q, None, **lk)
        ok = (st.ravel() == 1) & (st2.ravel() == 1) & (np.abs(back - p).reshape(-1, 2).max(1) < 1.5)
        if ok.sum() < 20:
            return None
        p, q = p[ok].reshape(-1, 2), q[ok].reshape(-1, 2)
        A, inl = cv2.findHomography(p, q, cv2.RANSAC, 2.5)
        if A is None or inl.sum() < 16 or inl.mean() < 0.3:
            return None
        ok = inl.ravel() == 1
        return p[ok], q[ok]

    def _turn(self, pose, p, q):
        """Pose after the view moved points p to q."""
        R, f, _ = pose
        rays = np.c_[(p - self.c) / f, np.ones(len(p))] @ R        # directions on the pitch frame
        return rays, q

    def step(self, frame, boxes, t, quick=False):
        """Advance to the frame at time t. Returns image->pitch homography or None."""
        gray, mask = self._prep(frame, boxes)
        pose = flow = None
        if self.pose is not None:
            pq = self._flow(gray, mask)
            if pq is not None:
                flow = self._turn(self.pose, *pq)
                pose = self._solve(self.pose, flow=flow, shift=0.02, rounds=1)
        if pose is None and self.keys:
            hit = self._relocate(gray, mask)
            if hit is not None:
                flow = self._turn(*hit)
                pose = self._solve(hit[0], flow=flow, shift=0.02, rounds=2)
        self.prev = (gray, mask)
        if (pose is None or not self._sane(pose)) and self.last is not None and t - self.last[1] < 6:
            guess = self.last[0]                 # look around the last place we were sure of
            for _ in range(2):
                dist = self._lines(gray, mask, guess)
                if dist is None:
                    break
                guess = self._solve(self._search(dist, guess, True), dist, reach=14, shift=0.05, rounds=3)
            sc = self._score(self._lines(gray, mask, guess), guess)
            pose, flow = (guess, None) if (sc or 0) > 0.65 else (None, None)
        if pose is None or not self._sane(pose):
            self.pose = self.score = None
            return None
        if quick and flow is not None and self.pose is not None:
            self.pose = pose                     # in-between frame: motion alone is enough
            return np.linalg.inv(self.H(pose)) @ self.S
        dist = self._lines(gray, mask, pose)
        sc = self._score(dist, pose)
        if sc is not None:
            new = self._solve(pose, dist, flow, shift=0.05)
            ns = self._score(dist, new)
            if ns is not None and ns >= sc and self._sane(new):
                pose, sc = new, ns
            if sc < 0.65:
                # new lines in view can reveal that the camera stands slightly
                # elsewhere than the first calibration suggested
                for reach in (14, 26):
                    c = self._solve(pose, dist, flow, reach=reach, shift=1.0, rounds=3)
                    cs = self._score(dist, c)
                    if cs is not None and cs > sc + 0.04 and self._sane(c):
                        pose, sc = c, cs
            if sc < GOOD:
                for wide in (False, True):
                    c = self._solve(self._search(dist, pose, wide), dist, reach=14, shift=0.05, rounds=3)
                    cs = self._score(dist, c)
                    if cs is not None and cs > max(GOOD, sc + 0.12) and self._sane(c):
                        pose, sc = c, cs
                        break
                    if sc > POOR or self.bad_since is None:
                        break
        # a poor match that lasts means we no longer know where we are looking
        if sc is not None and sc < POOR:
            self.bad_since = t if self.bad_since is None else self.bad_since
            if t - self.bad_since > LOST_AFTER:
                self.pose, self.score, self.bad_since = None, sc, None
                return None
        elif sc is not None:
            self.bad_since = None
        self.pose, self.score = pose, sc
        if sc is not None and sc > GOOD:
            self.last = (pose, t)
        if sc is not None and sc > 0.7 and t - self.last_key > 4:
            self._store(gray, mask, t)
        return np.linalg.inv(self.H(pose)) @ self.S

    def _sane(self, pose):
        R, f, C = pose
        if not (np.isfinite(R).all() and 0.3 * self.wh[0] < f < 15 * self.wh[0]):
            return False
        try:
            p = project(np.linalg.inv(self.H(pose)), [(self.c[0], self.wh[1] * .75)])[0]
        except np.linalg.LinAlgError:
            return False
        return bool(np.isfinite(p).all() and -35 < p[0] < self.L + 35 and -35 < p[1] < self.W + 35)

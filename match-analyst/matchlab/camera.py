"""Follows a panning/zooming camera and converts image points to pitch metres.

A camera that turns on the spot relates any two of its frames by a homography.
Every frame is matched to a small set of keyframes, which ties the whole video
to one mosaic. The coach marks pitch landmarks on one or more frames, and that
fixes the mosaic to the pitch."""
import cv2
import numpy as np

WORK_WIDTH = 960


def project(H, points):
    """Applies a homography. Points behind the camera's horizon come back as NaN."""
    p = np.asarray(points, float).reshape(-1, 2)
    if H is None or not len(p):
        return np.full(p.shape, np.nan)
    q = np.column_stack((p, np.ones(len(p)))) @ np.asarray(H).T
    w = q[:, 2:3]
    out = np.full(p.shape, np.nan)
    ok = np.abs(w[:, 0]) > 1e-9
    out[ok] = q[ok, :2] / w[ok]
    return out


class CalibrationError(ValueError):
    pass


def calibrate(image_points, pitch_points, size):
    """Image -> pitch homography from clicked landmarks, plus its error in metres."""
    img = np.asarray(image_points, float).reshape(-1, 2)
    pit = np.asarray(pitch_points, float).reshape(-1, 2)
    if len(img) < 4:
        raise CalibrationError("Mark at least 4 pitch points.")
    H, _ = cv2.findHomography(img, pit, 0)
    message = ("These points do not fit a pitch. Check that each one is on the right marking, "
               "and that they are not all along one line.")
    if H is None:
        raise CalibrationError(message)
    error = np.linalg.norm(project(H, img) - pit, axis=1)
    centre = np.append(img.mean(0), 1)
    H = H / (H[2] @ centre)
    # Three points on one line make the fit meaningless even when the error is zero.
    spread = min(
        np.linalg.svd((p - p.mean(0)) / max(np.ptp(p, axis=0).max(), 1e-9), compute_uv=False)[1]
        for p in (img, pit))
    # A view from the stand is never mirrored, so a negative determinant means swapped points.
    if np.linalg.det(H) <= 0 or spread < 0.05 or not np.isfinite(error).all():
        raise CalibrationError(message)
    if any(H[2] @ np.append(p, 1) <= 0 for p in img):
        raise CalibrationError(message)
    worst = int(np.argmax(error))
    if error.mean() > 2.5:
        raise CalibrationError(f"{message} Point {worst + 1} is furthest off.")
    return H, float(error.mean()), worst


class Registrar:
    """Gives each frame a homography into a shared mosaic ("component").

    A cut to a view that matches nothing seen before starts a new component."""

    def __init__(self):
        self.keyframes = []     # (component, H to component, keypoints, descriptors)
        self.components = 0
        self.last = None        # (component, H, keypoints, descriptors)
        self.scale = None

    def _features(self, frame, people):
        self.scale = WORK_WIDTH / frame.shape[1]
        gray = cv2.cvtColor(cv2.resize(frame, None, fx=self.scale, fy=self.scale, interpolation=cv2.INTER_AREA),
                            cv2.COLOR_BGR2GRAY)
        self.shape = gray.shape
        mask = np.full(gray.shape, 255, np.uint8)
        for x, y, w, h in np.asarray(people)[:, :4] * self.scale:
            mask[max(0, int(y - 3)):int(y + h + 4), max(0, int(x - 3)):int(x + w + 4)] = 0
        # Detect per block so a busy crowd does not take all the features from the pitch.
        orb = cv2.ORB_create(nfeatures=220, fastThreshold=7)
        pts, descs = [], []
        rows, cols = 3, 4
        bh, bw = gray.shape[0] // rows, gray.shape[1] // cols
        for r in range(rows):
            for c in range(cols):
                block = np.zeros_like(mask)
                block[r * bh:(r + 1) * bh, c * bw:(c + 1) * bw] = mask[r * bh:(r + 1) * bh, c * bw:(c + 1) * bw]
                k, d = orb.detectAndCompute(gray, block)
                if d is not None:
                    pts.append(np.float32([p.pt for p in k]))
                    descs.append(d)
        if not pts:
            return np.zeros((0, 2), np.float32), None
        return np.concatenate(pts), np.concatenate(descs)

    def _match(self, pts, desc, other_pts, other_desc):
        """Homography from this frame to another, or None if they do not match well."""
        if desc is None or other_desc is None or len(desc) < 20 or len(other_desc) < 20:
            return None
        pairs = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(desc, other_desc, k=2)
        good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.78 * p[1].distance]
        if len(good) < 20:
            return None
        a = pts[[m.queryIdx for m in good]]
        b = other_pts[[m.trainIdx for m in good]]
        H, inliers = cv2.findHomography(a, b, cv2.RANSAC, 2.5, maxIters=2000, confidence=0.999)
        if H is None:
            return None
        inside = inliers.ravel().astype(bool)
        if inside.sum() < 18 or inside.mean() < 0.35 or np.ptp(a[inside], axis=0).min() < 40:
            return None
        h, w = self.shape
        corners = project(H, [(0, 0), (w, 0), (w, h), (0, h)])
        area = cv2.contourArea(np.float32(corners)) / (w * h)
        if not np.isfinite(corners).all() or not 0.2 < area < 5 or not cv2.isContourConvex(np.float32(corners)):
            return None
        return H

    def _distance(self, H, other):
        """How far apart two views of the same component are, in frame widths."""
        h, w = self.shape
        corners = np.float32([(0, 0), (w, 0), (w, h), (0, h)])
        moved = project(np.linalg.inv(other) @ H, corners)
        if not np.isfinite(moved).all():
            return 9.0
        return float(np.linalg.norm(moved - corners, axis=1).mean() / w)

    def add(self, frame, people):
        """Registers a frame. Returns (component, H from full-size image to component)."""
        pts, desc = self._features(frame, people)
        found = None
        guess = None
        if self.last is not None:
            H = self._match(pts, desc, self.last[2], self.last[3])
            if H is not None:
                guess = (self.last[0], self.last[1] @ H)
        if guess:
            near = sorted(((self._distance(guess[1], k[1]), i) for i, k in enumerate(self.keyframes)
                           if k[0] == guess[0]))
            for dist, i in near[:2]:
                if dist > 0.7:
                    break
                k = self.keyframes[i]
                H = self._match(pts, desc, k[2], k[3])
                if H is not None:
                    found = (k[0], k[1] @ H, dist)
                    break
            found = found or (*guess, near[0][0] if near else 9.0)
        else:
            for k in reversed(self.keyframes[-60:]):
                H = self._match(pts, desc, k[2], k[3])
                if H is not None:
                    found = (k[0], k[1] @ H, self._distance(k[1] @ H, k[1]))
                    break
        if found is None:
            if desc is None or len(desc) < 60:
                return None     # blur, black frame or close-up
            found = (self.components, np.eye(3), 9.0)
            self.components += 1
        comp, H, dist = found
        H = H / np.linalg.norm(H)
        if dist > 0.22:
            self.keyframes.append((comp, H, pts, desc))
        self.last = (comp, H, pts, desc)
        return comp, H @ np.diag([self.scale, self.scale, 1.0])


def view_gap(Ha, Hb, size):
    """Distance between two registered views, in frame widths."""
    w, h = size
    corners = np.float32([(0, 0), (w, 0), (w, h), (0, h)])
    moved = project(np.linalg.inv(Hb) @ Ha, corners)
    return float(np.linalg.norm(moved - corners, axis=1).mean() / w) if np.isfinite(moved).all() else 99.0


def to_pitch(registrations, calibrations, size):
    """Image -> pitch homography per frame (None where the view is unknown).

    calibrations: list of (registration of the marked frame, its image -> pitch H)."""
    out = []
    for reg in registrations:
        best = None
        if reg is not None:
            for creg, Hc in calibrations:
                if creg is None or creg[0] != reg[0]:
                    continue
                gap = view_gap(reg[1], creg[1], size)
                if best is None or gap < best[0]:
                    best = (gap, Hc @ np.linalg.inv(creg[1]) @ reg[1])
        if best is None:
            out.append(None)
            continue
        H = best[1]
        s = H[2] @ (size[0] / 2, size[1] * 0.8, 1)
        out.append(H / s if abs(s) > 1e-12 else None)
    return out

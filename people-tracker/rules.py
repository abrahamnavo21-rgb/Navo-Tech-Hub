"""Stage 4: turns IDs and positions into counts and alerts."""
import cv2
import numpy as np


def _cross(a, b, p):
    """Positive on one side of the line a-b, negative on the other."""
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])


class LineCounter:
    """Counts people who walk across a line.

    `margin` is a strip on each side, in pixels, where a person has not yet chosen a side.
    It stops someone standing on the line from being counted again and again."""

    def __init__(self, start, end, margin):
        self.start, self.end, self.margin = start, end, margin
        self.length = float(np.hypot(end[0] - start[0], end[1] - start[1]))
        self.last = {}          # id -> last position clearly on one side
        self.count = {"in": 0, "out": 0}

    def update(self, person_id, feet):
        """Returns "in", "out" or None."""
        distance = _cross(self.start, self.end, feet) / self.length
        if abs(distance) < self.margin:
            return None
        before = self.last.get(person_id)
        self.last[person_id] = feet
        if before is None or (_cross(self.start, self.end, before) > 0) == (distance > 0):
            return None
        if _cross(before, feet, self.start) * _cross(before, feet, self.end) > 0:
            return None         # walked around the end of the line
        way = "in" if distance > 0 else "out"
        self.count[way] += 1
        return way

    def forget(self, remembered):
        self.last = {i: p for i, p in self.last.items() if i in remembered}


class ZoneAlert:
    """Raises one alert each time someone stays in an area too long."""

    GRACE = 1.0                 # seconds outside before a visit is over (boxes wobble at the edge)

    def __init__(self, corners, seconds):
        self.corners = np.array(corners, np.float32)
        self.seconds = seconds
        self.visits = {}        # id -> [entered, last inside, alerted]

    def update(self, person_id, feet, now):
        """Returns True at the moment an alert is due."""
        if cv2.pointPolygonTest(self.corners, feet, False) < 0:
            visit = self.visits.get(person_id)
            if visit and now - visit[1] > self.GRACE:
                del self.visits[person_id]
            return False
        visit = self.visits.setdefault(person_id, [now, now, False])
        visit[1] = now
        if visit[2] or now - visit[0] < self.seconds:
            return False
        visit[2] = True
        return True

    def alerting(self, person_id):
        return person_id in self.visits and self.visits[person_id][2]

    def forget(self, remembered):
        self.visits = {i: v for i, v in self.visits.items() if i in remembered}

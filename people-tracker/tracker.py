"""Stage 3: gives each person an ID and keeps it from frame to frame.

Follows the ByteTrack idea: match confident boxes first, then use the weak boxes
(people who are partly hidden) only to continue people who are already known."""
from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import linear_sum_assignment

SURE_AFTER = 3          # detections before someone gets an ID, so a one-frame mistake never does


@dataclass
class Person:
    box: np.ndarray                 # x1, y1, x2, y2
    last_seen: float
    id: int | None = None           # None until we are sure
    hits: int = 1
    speed: np.ndarray = field(default_factory=lambda: np.zeros(2))      # pixels per second

    @property
    def feet(self):
        return float((self.box[0] + self.box[2]) / 2), float(self.box[3])


def overlap(a, b):
    """Shared area divided by total area, for every pair of boxes."""
    a, b = a[:, None], b[None]
    shared = (np.minimum(a[..., 2:], b[..., 2:]) - np.maximum(a[..., :2], b[..., :2])).clip(0).prod(-1)
    total = (a[..., 2:] - a[..., :2]).prod(-1) + (b[..., 2:] - b[..., :2]).prod(-1) - shared
    return shared / np.maximum(total, 1e-9)


class Tracker:
    def __init__(self, confidence=0.5, remember_seconds=2.0):
        self.confidence = confidence
        self.remember = remember_seconds
        self.people = []
        self.total = 0

    def _match(self, people, boxes, now, least):
        """Pairs people with boxes. Returns the people and boxes left over."""
        if not people or not len(boxes):
            return people, boxes
        expected = np.array([p.box + np.tile(p.speed * (now - p.last_seen), 2) for p in people])
        score = overlap(expected, boxes[:, :4])
        rows, cols = linear_sum_assignment(np.where(score >= least, -score, 0))
        used_people, used_boxes = set(), set()
        for r, c in zip(rows, cols):
            if score[r, c] < least:
                continue
            p, new = people[r], boxes[c, :4]
            moved = (new[:2] + new[2:] - p.box[:2] - p.box[2:]) / 2
            p.speed = 0.7 * p.speed + 0.3 * moved / max(now - p.last_seen, 1e-3)
            p.box, p.last_seen, p.hits = new, now, p.hits + 1
            used_people.add(r), used_boxes.add(c)
        return ([p for i, p in enumerate(people) if i not in used_people],
                boxes[[i for i in range(len(boxes)) if i not in used_boxes]])

    def update(self, boxes, now):
        """Takes this frame's boxes and its time in seconds. Returns the people visible now."""
        strong = boxes[boxes[:, 4] >= self.confidence]
        weak = boxes[boxes[:, 4] < self.confidence]
        known = [p for p in self.people if p.id is not None]
        unsure = [p for p in self.people if p.id is None]
        previous = max((p.last_seen for p in self.people), default=now)

        missing, strong = self._match(known, strong, now, 0.2)
        recent = [p for p in missing if p.last_seen == previous]
        self._match(recent, weak, now, 0.5)
        _, strong = self._match(unsure, strong, now, 0.3)

        self.people = [p for p in self.people
                       if p.last_seen == now or (p.id is not None and now - p.last_seen <= self.remember)]
        self.people += [Person(b[:4], now) for b in strong]
        for p in self.people:
            if p.id is None and p.hits >= SURE_AFTER:
                self.total += 1
                p.id = self.total
        return [p for p in self.people if p.id is not None and p.last_seen == now]

    @property
    def remembered(self):
        """IDs still being followed, including people hidden right now."""
        return {p.id for p in self.people if p.id is not None}

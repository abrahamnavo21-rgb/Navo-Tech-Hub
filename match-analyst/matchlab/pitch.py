"""Pitch geometry. Metres, seen from the camera: x runs left to right,
y runs from the far touchline (0) to the near touchline (width)."""
import math

BOX_DEPTH, BOX_WIDTH = 16.5, 40.32
AREA_DEPTH, AREA_WIDTH = 5.5, 18.32
GOAL_WIDTH, SPOT, CIRCLE = 7.32, 11.0, 9.15


def landmarks(length=105.0, width=68.0):
    """Points a coach can recognise on a frame: id -> (label, x, y)."""
    mid = width / 2
    dy = math.sqrt(CIRCLE ** 2 - (BOX_DEPTH - SPOT) ** 2)
    pts = {
        "half_far": ("Halfway line × far touchline", length / 2, 0),
        "half_near": ("Halfway line × near touchline", length / 2, width),
        "circle_far": ("Centre circle × halfway line (far)", length / 2, mid - CIRCLE),
        "circle_near": ("Centre circle × halfway line (near)", length / 2, mid + CIRCLE),
        "centre": ("Centre spot", length / 2, mid),
    }
    for side, name in (("l", "Left"), ("r", "Right")):
        def x(d, side=side):
            return d if side == "l" else length - d
        for end, sign, word in (("far", -1, "far"), ("near", 1, "near")):
            pts[f"{side}_corner_{end}"] = (f"{name} corner flag ({word})", x(0), 0 if sign < 0 else width)
            pts[f"{side}_boxline_{end}"] = (f"{name} penalty area × goal line ({word})", x(0), mid + sign * BOX_WIDTH / 2)
            pts[f"{side}_box_{end}"] = (f"{name} penalty area corner ({word})", x(BOX_DEPTH), mid + sign * BOX_WIDTH / 2)
            pts[f"{side}_arc_{end}"] = (f"{name} penalty arc × area line ({word})", x(BOX_DEPTH), mid + sign * dy)
            pts[f"{side}_area_{end}"] = (f"{name} six-yard area corner ({word})", x(AREA_DEPTH), mid + sign * AREA_WIDTH / 2)
            pts[f"{side}_post_{end}"] = (f"{name} goalpost base ({word})", x(0), mid + sign * GOAL_WIDTH / 2)
        pts[f"{side}_spot"] = (f"{name} penalty spot", x(SPOT), mid)
    return pts


def markings(length=105.0, width=68.0):
    """Pitch lines as polylines, for overlays and drawings."""
    mid = width / 2
    lines = [
        [(0, 0), (length, 0), (length, width), (0, width), (0, 0)],
        [(length / 2, 0), (length / 2, width)],
        [(length / 2 + CIRCLE * math.cos(a), mid + CIRCLE * math.sin(a))
         for a in [i * math.pi / 24 for i in range(49)]],
    ]
    half = math.acos((BOX_DEPTH - SPOT) / CIRCLE)
    for flip in (False, True):
        def p(x, y, flip=flip):
            return (length - x if flip else x, y)
        for d, w in ((BOX_DEPTH, BOX_WIDTH), (AREA_DEPTH, AREA_WIDTH)):
            lines.append([p(0, mid - w / 2), p(d, mid - w / 2), p(d, mid + w / 2), p(0, mid + w / 2)])
        lines.append([p(SPOT + CIRCLE * math.cos(a), mid + CIRCLE * math.sin(a))
                      for a in [-half + 2 * half * i / 16 for i in range(17)]])
    return lines

"""Where the watermark goes. Plain arithmetic, so it can be tested on its own.

Placements (docs/BRIEF.md, "Watermark station"):
- action: near the people, never on a face, inside the platform's safe area (the default);
- centre: across the middle third, nudged up or down to stay off faces;
- corner: the safe-area corner with the least overlap, bottom left first.
"""

from dataclasses import dataclass

PLACEMENTS = ("action", "centre", "corner")
FACE_PAD = 0.2  # each face box is grown by this much on every side before checking overlap


@dataclass(frozen=True)
class Box:
    x: float
    y: float
    w: float
    h: float

    @property
    def cx(self) -> float:
        return self.x + self.w / 2

    @property
    def cy(self) -> float:
        return self.y + self.h / 2

    def grown(self, by: float) -> "Box":
        return Box(self.x - self.w * by, self.y - self.h * by, self.w * (1 + 2 * by), self.h * (1 + 2 * by))

    def overlap(self, other: "Box") -> float:
        w = min(self.x + self.w, other.x + other.w) - max(self.x, other.x)
        h = min(self.y + self.h, other.y + other.h) - max(self.y, other.y)
        return w * h if w > 0 and h > 0 else 0.0


def safe_area(width: int, height: int) -> Box:
    """The part of the frame the app's own buttons don't cover.

    For vertical video (TikTok, Reels, Shorts) the right edge and the bottom carry buttons and
    captions; elsewhere a plain margin is enough.
    """
    if height / width >= 1.5:
        left, right, top, bottom = 0.04, 0.18, 0.09, 0.20
    else:
        left = right = top = bottom = 0.05
    return Box(width * left, height * top, width * (1 - left - right), height * (1 - top - bottom))


def logo_box_size(width: int, size_pct: int, logo_w: int, logo_h: int, area: Box) -> tuple[float, float]:
    """The logo's size: size_pct of the frame's width, kept inside the safe area."""
    w = min(width * size_pct / 100, area.w)
    h = w * logo_h / logo_w
    if h > area.h:
        h = area.h
        w = h * logo_w / logo_h
    return w, h


def _covered(box: Box, faces: list[tuple[Box, float]]) -> float:
    """Share of the logo's area that sits over faces, weighted (video: by how often a face is there)."""
    area = box.w * box.h
    return sum(box.overlap(face) * weight for face, weight in faces) / area if area else 0.0


def _grid(area: Box, w: float, h: float, steps: int = 24) -> list[tuple[float, float]]:
    xs = [area.x + (area.w - w) * i / steps for i in range(steps + 1)]
    ys = [area.y + (area.h - h) * i / steps for i in range(steps + 1)]
    return [(x, y) for y in ys for x in xs]


def place(
    width: int,
    height: int,
    logo_w: int,
    logo_h: int,
    faces: list[tuple[Box, float]],
    placement: str = "action",
    size_pct: int = 34,
) -> Box:
    """The watermark's box in the frame. `faces` pairs each face box with a weight from 0 to 1."""
    if placement not in PLACEMENTS:
        raise ValueError(f"unknown placement {placement}")
    area = safe_area(width, height)
    w, h = logo_box_size(width, size_pct, logo_w, logo_h, area)
    padded = [(face.grown(FACE_PAD), weight) for face, weight in faces]
    diag = (width**2 + height**2) ** 0.5

    if placement == "corner":
        corners = [
            (area.x, area.y + area.h - h),
            (area.x + area.w - w, area.y + area.h - h),
            (area.x, area.y),
            (area.x + area.w - w, area.y),
        ]
        x, y = min(corners, key=lambda c: _covered(Box(c[0], c[1], w, h), padded))
        return Box(x, y, w, h)

    if placement == "centre":
        x = (width - w) / 2
        low, high = height / 3 - h / 2, 2 * height / 3 - h / 2
        ys = [low + (high - low) * i / 24 for i in range(25)]
        y = min(ys, key=lambda y: (round(_covered(Box(x, y, w, h), padded), 3), abs(y + h / 2 - height / 2)))
        return Box(x, y, w, h)

    # Near the action: off every face first, then as close to the people as possible,
    # preferring the middle of the frame over its top and bottom edges.
    if faces:
        total = sum(weight for _, weight in faces) or 1
        tx = sum(face.cx * weight for face, weight in faces) / total
        ty = sum(face.cy * weight for face, weight in faces) / total
    else:
        tx, ty = width / 2, height * 0.6

    def score(pos: tuple[float, float]) -> tuple[float, float]:
        box = Box(pos[0], pos[1], w, h)
        near = ((box.cx - tx) ** 2 + (box.cy - ty) ** 2) ** 0.5 / diag
        edge = max(0.0, abs(box.cy / height - 0.55) - 0.2)
        return (round(_covered(box, padded), 3), near + edge)

    x, y = min(_grid(area, w, h), key=score)
    return Box(x, y, w, h)

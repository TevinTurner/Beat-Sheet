import pytest

from beat_sheet_worker.placement import Box, place, safe_area

W, H = 1080, 1920
LOGO = (2000, 880)  # the full logo's shape


def inside(inner: Box, outer: Box) -> bool:
    eps = 0.5
    return (
        inner.x >= outer.x - eps
        and inner.y >= outer.y - eps
        and inner.x + inner.w <= outer.x + outer.w + eps
        and inner.y + inner.h <= outer.y + outer.h + eps
    )


@pytest.mark.parametrize("placement", ["action", "centre", "corner"])
def test_always_inside_the_safe_area(placement):
    face = Box(400, 500, 260, 320)
    box = place(W, H, *LOGO, [(face, 1.0)], placement)
    assert inside(box, safe_area(W, H))


@pytest.mark.parametrize("placement", ["action", "corner"])
def test_never_over_a_face(placement):
    faces = [(Box(380, 420, 300, 380), 1.0), (Box(560, 980, 260, 330), 1.0)]
    box = place(W, H, *LOGO, faces, placement)
    for face, _ in faces:
        assert box.overlap(face) == 0


def test_near_the_action_sits_close_to_the_people():
    face = Box(600, 500, 260, 320)
    box = place(W, H, *LOGO, [(face, 1.0)], "action")
    gap = ((box.cx - face.cx) ** 2 + (box.cy - face.cy) ** 2) ** 0.5
    assert gap < H * 0.3


def test_size_is_a_share_of_the_frame_width():
    box = place(W, H, *LOGO, [], "action", size_pct=34)
    assert box.w == pytest.approx(W * 0.34)
    assert box.h == pytest.approx(W * 0.34 * LOGO[1] / LOGO[0])


def test_centre_moves_off_a_face_in_the_middle():
    face = Box(420, 900, 240, 300)
    box = place(W, H, *LOGO, [(face, 1.0)], "centre")
    assert box.overlap(face) == 0
    assert H / 3 <= box.cy <= 2 * H / 3


def test_centre_stays_in_the_middle_third():
    box = place(W, H, *LOGO, [], "centre")
    assert box.cx == pytest.approx(W / 2)
    assert H / 3 <= box.cy <= 2 * H / 3


def test_corner_prefers_bottom_left_and_moves_off_a_face():
    area = safe_area(W, H)
    free = place(W, H, *LOGO, [], "corner")
    assert free.x == pytest.approx(area.x)
    assert free.y + free.h == pytest.approx(area.y + area.h)
    blocked = place(W, H, *LOGO, [(Box(area.x, area.y + area.h - 300, 400, 300), 1.0)], "corner")
    assert (blocked.x, blocked.y) != (free.x, free.y)
    assert blocked.overlap(Box(area.x, area.y + area.h - 300, 400, 300)) == 0


def test_landscape_uses_plain_margins():
    area = safe_area(1920, 1080)
    assert area.x == pytest.approx(96) and area.y == pytest.approx(54)


def test_unknown_placement_is_refused():
    with pytest.raises(ValueError):
        place(W, H, *LOGO, [], "everywhere")

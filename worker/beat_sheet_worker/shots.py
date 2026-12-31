"""Finds the shots in an episode: where each cut is, with PySceneDetect (colour-change detection
on the CPU). Kept free of Modal so it can be tested on its own.

Hard cuts are what these episodes mostly use, which is where PySceneDetect is strong. If real
episodes show missed dissolves, TransNetV2 is the planned upgrade (docs/RESEARCH.md).
"""

from pathlib import Path

TOOL = "pyscenedetect-0.7.4-content27"
THRESHOLD = 27.0  # PySceneDetect's default for ContentDetector
MIN_SHOT_SECONDS = 0.4  # shorter flickers (a flash, a glitch) stay part of the shot around them
MAX_SHOTS = 2000


def tidy_shots(cuts: list[float], duration: float, min_len: float = MIN_SHOT_SECONDS) -> list[dict]:
    """Turns cut times into shots [{start, end}] covering the whole video, in seconds.

    Cuts outside the video, repeated, or closer than `min_len` to the last kept cut (or to the end)
    are dropped, so every shot is at least `min_len` long (unless the whole video is shorter).
    """
    if duration <= 0:
        return []
    kept = [0.0]
    for t in sorted(cuts):
        if min_len <= t <= duration - min_len and t - kept[-1] >= min_len:
            kept.append(t)
        if len(kept) >= MAX_SHOTS:
            break
    edges = [*kept, duration]
    return [{"start": round(a, 3), "end": round(b, 3)} for a, b in zip(edges, edges[1:], strict=False)]


def find_shots(path: Path) -> dict:
    """{"duration", "fps", "shots": [{start, end}], "tool"} for a video file."""
    from scenedetect import ContentDetector, SceneManager, open_video

    video = open_video(str(path))
    fps = float(video.frame_rate)
    manager = SceneManager()
    manager.add_detector(
        ContentDetector(threshold=THRESHOLD, min_scene_len=max(1, round(MIN_SHOT_SECONDS * fps)))
    )
    manager.detect_scenes(video=video, show_progress=False)
    duration = video.duration.get_seconds() if video.duration else video.position.get_seconds()
    cuts = [scene[0].get_seconds() for scene in manager.get_scene_list(start_in_scene=True)[1:]]
    return {
        "duration": round(duration, 3),
        "fps": round(fps, 3),
        "shots": tidy_shots(cuts, duration),
        "tool": TOOL,
    }

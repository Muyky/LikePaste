"""CleanShot-style post-production pipeline for LikePaste demo recordings.

Reads raw MP4 recordings from docs/testvideos/, trims dead air, composites each
frame onto a 1440x810 ambient radial mesh gradient backdrop with soft drop
shadow, anti-aliased rounded corners, and 1px specular rim highlight, and encodes
web-optimized H.264 MP4 (+faststart) alongside 1440x810 poster JPEGs.
"""

from __future__ import annotations

import os
import subprocess
import sys
from dataclasses import dataclass

import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_W = 1440
OUT_H = 810
PAD_X = 48
PAD_Y = 40
RADIUS = 18
FADE_IN_FRAMES = 5


@dataclass(frozen=True)
class VideoSpec:
    src_name: str
    out_stem: str
    start_s: float
    end_s: float
    poster_s: float
    base_rgb: tuple[int, int, int]
    glow1_rgb: tuple[int, int, int]
    glow2_rgb: tuple[int, int, int]
    segments: tuple[tuple[int, int, int], ...] | None = None


SPECS: list[VideoSpec] = [
    VideoSpec(
        src_name="t1.mp4",
        out_stem="demo-layouts",
        start_s=0.80,
        end_s=10.60,
        poster_s=8.53,
        base_rgb=(15, 23, 42),      # #0f172a
        glow1_rgb=(29, 78, 216),    # #1d4ed8
        glow2_rgb=(79, 70, 229),    # #4f46e5
        segments=(
            (24, 64, 0),    # Desktop intro + initial Bottom Bar
            (76, 80, 16),   # Clean Top Bar (skip blank gray f=65..75)
            (113, 119, 16), # Clean Right Drawer (skip clipped ghost f=81..112)
            (120, 146, 0),  # Clean Left Drawer
            (161, 177, 6),  # Clean Center Spotlight (skip half-ghost f=147..160)
            (186, 207, 0),  # Clean Cursor Popover (skip blank gray f=178..185)
            (209, 318, 0),  # Clean final Bottom Bar + colorful cards
        ),
    ),
    VideoSpec(
        src_name="t2.mp4",
        out_stem="demo-spatial",
        start_s=0.30,
        end_s=12.70,
        poster_s=6.50,
        base_rgb=(17, 24, 39),      # #111827
        glow1_rgb=(109, 40, 217),   # #6d28d9
        glow2_rgb=(37, 99, 235),    # #2563eb
    ),
    VideoSpec(
        src_name="t3.mp4",
        out_stem="demo-pin-image",
        start_s=0.25,
        end_s=14.43,
        poster_s=7.20,
        base_rgb=(11, 19, 32),      # #0b1320
        glow1_rgb=(13, 148, 136),   # #0d9488
        glow2_rgb=(37, 99, 235),    # #2563eb
    ),
    VideoSpec(
        src_name="t4.mp4",
        out_stem="demo-smart-link",
        start_s=1.10,
        end_s=4.85,
        poster_s=3.60,
        base_rgb=(15, 23, 42),      # #0f172a
        glow1_rgb=(2, 132, 199),    # #0284c7
        glow2_rgb=(124, 58, 237),   # #7c3aed
    ),
]


def build_backdrop(spec: VideoSpec) -> np.ndarray:
    """Create a 1440x810 ambient radial mesh gradient with subtle dither."""
    yy, xx = np.mgrid[0:OUT_H, 0:OUT_W].astype(np.float32)
    nx = xx / OUT_W
    ny = yy / OUT_H

    # Two overlapping radial glows + subtle diagonal ambient wash
    d1 = ((nx - 0.22) / 0.62) ** 2 + ((ny - 0.18) / 0.72) ** 2
    w1 = np.exp(-d1 * 1.45) * 0.42

    d2 = ((nx - 0.82) / 0.58) ** 2 + ((ny - 0.82) / 0.68) ** 2
    w2 = np.exp(-d2 * 1.55) * 0.36

    base = np.array(spec.base_rgb, dtype=np.float32)
    g1 = np.array(spec.glow1_rgb, dtype=np.float32)
    g2 = np.array(spec.glow2_rgb, dtype=np.float32)

    img = (
        base[None, None, :] * (1.0 - w1[:, :, None] - w2[:, :, None])
        + g1[None, None, :] * w1[:, :, None]
        + g2[None, None, :] * w2[:, :, None]
    )

    # Subtle deterministic film grain to prevent 8-bit gradient banding
    rng = np.random.default_rng(seed=42)
    noise = rng.normal(0.0, 0.9, size=(OUT_H, OUT_W, 1)).astype(np.float32)
    return np.clip(img + noise, 0, 255).astype(np.uint8)


def fit_inner_box(src_w: int, src_h: int) -> tuple[int, int, int, int]:
    """Fit source frame proportionally within 1440x810 with generous padding."""
    max_w = OUT_W - 2 * PAD_X
    max_h = OUT_H - 2 * PAD_Y
    scale = min(max_w / src_w, max_h / src_h)
    w = int(round(src_w * scale))
    h = int(round(src_h * scale))
    # Ensure even dimensions
    w -= w % 2
    h -= h % 2
    x = (OUT_W - w) // 2
    y = (OUT_H - h) // 2
    return x, y, w, h


def build_frame_assets(
    backdrop: np.ndarray, x: int, y: int, w: int, h: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Pre-render backdrop+shadow, anti-aliased rounded mask, and 1px rim overlay."""
    # 1. Multi-layer Gaussian drop shadow on backdrop
    shadow_canvas = Image.new("L", (OUT_W, OUT_H), 0)
    draw_s = ImageDraw.Draw(shadow_canvas)
    draw_s.rounded_rectangle([x, y + 14, x + w - 1, y + h + 13], radius=RADIUS, fill=255)
    shadow_blur = shadow_canvas.filter(ImageFilter.GaussianBlur(radius=24))
    shadow_alpha = (np.asarray(shadow_blur, dtype=np.float32) / 255.0) * 0.56

    # Tighter contact shadow
    contact_canvas = Image.new("L", (OUT_W, OUT_H), 0)
    draw_c = ImageDraw.Draw(contact_canvas)
    draw_c.rounded_rectangle([x, y + 4, x + w - 1, y + h + 3], radius=RADIUS, fill=255)
    contact_blur = contact_canvas.filter(ImageFilter.GaussianBlur(radius=8))
    contact_alpha = (np.asarray(contact_blur, dtype=np.float32) / 255.0) * 0.30

    total_shadow = np.clip(shadow_alpha + contact_alpha * (1.0 - shadow_alpha), 0.0, 0.78)
    bg_with_shadow = (backdrop.astype(np.float32) * (1.0 - total_shadow[:, :, None])).astype(np.float32)

    # 2. 2x supersampled anti-aliased rounded-rectangle mask for inner window (w x h)
    mask_2x = Image.new("L", (w * 2, h * 2), 0)
    draw_m = ImageDraw.Draw(mask_2x)
    draw_m.rounded_rectangle([0, 0, w * 2 - 1, h * 2 - 1], radius=RADIUS * 2, fill=255)
    mask_1x = mask_2x.resize((w, h), Image.LANCZOS)
    inner_alpha = (np.asarray(mask_1x, dtype=np.float32) / 255.0)[:, :, None]

    # 3. 1px specular rim highlight (rgba(255,255,255,0.16)) at 2x then downsampled
    rim_2x = Image.new("L", (w * 2, h * 2), 0)
    draw_r = ImageDraw.Draw(rim_2x)
    draw_r.rounded_rectangle(
        [0, 0, w * 2 - 1, h * 2 - 1],
        radius=RADIUS * 2,
        outline=255,
        width=2,
    )
    rim_1x = rim_2x.resize((w, h), Image.LANCZOS)
    rim_alpha = (np.asarray(rim_1x, dtype=np.float32) / 255.0 * 0.16)[:, :, None]

    return bg_with_shadow, inner_alpha, rim_alpha


def composite_frame(
    bg_with_shadow: np.ndarray,
    inner_alpha: np.ndarray,
    rim_alpha: np.ndarray,
    frame_rgb: np.ndarray,
    x: int,
    y: int,
    w: int,
    h: int,
    fade: float,
) -> np.ndarray:
    """Composite a resized video frame onto the studio canvas."""
    canvas = bg_with_shadow.copy()
    alpha = inner_alpha * fade
    roi = canvas[y : y + h, x : x + w]
    blended = roi * (1.0 - alpha) + frame_rgb.astype(np.float32) * alpha
    # Add 1px specular rim highlight
    r_alpha = rim_alpha * fade
    blended = blended * (1.0 - r_alpha) + 255.0 * r_alpha
    canvas[y : y + h, x : x + w] = blended
    return np.clip(canvas, 0, 255).astype(np.uint8)


def process_one(spec: VideoSpec, root: str, ffmpeg_exe: str) -> None:
    src_path = os.path.join(root, "docs", "testvideos", spec.src_name)
    out_dir = os.path.join(root, "docs", "assets", "media")
    os.makedirs(out_dir, exist_ok=True)
    out_mp4 = os.path.join(out_dir, f"{spec.out_stem}.mp4")
    out_poster = os.path.join(out_dir, f"{spec.out_stem}-poster.jpg")

    cap = cv2.VideoCapture(src_path)
    if not cap.isOpened():
        raise RuntimeError(f"Failed to open {src_path}")

    src_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    src_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    start_f = max(0, int(round(spec.start_s * fps)))
    end_f = min(total_frames - 1, int(round(spec.end_s * fps)))
    poster_f = min(end_f, max(start_f, int(round(spec.poster_s * fps))))

    x, y, w, h = fit_inner_box(src_w, src_h)
    backdrop = build_backdrop(spec)
    bg_with_shadow, inner_alpha, rim_alpha = build_frame_assets(backdrop, x, y, w, h)

    cmd = [
        ffmpeg_exe,
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-s", f"{OUT_W}x{OUT_H}",
        "-pix_fmt", "rgb24",
        "-r", f"{fps:.6f}",
        "-i", "-",
        "-c:v", "libx264",
        "-profile:v", "high",
        "-level", "4.1",
        "-pix_fmt", "yuv420p",
        "-crf", "24",
        "-preset", "slow",
        "-movflags", "+faststart",
        "-an",
        "-y",
        out_mp4,
    ]

    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    assert proc.stdin is not None

    written = 0
    poster_saved = False

    if spec.segments:
        needed: set[int] = set()
        for s_f, e_f, _ in spec.segments:
            needed.update(range(s_f, min(total_frames - 1, e_f) + 1))
        cache: dict[int, np.ndarray] = {}
        min_f, max_f = min(needed), max(needed)
        cap.set(cv2.CAP_PROP_POS_FRAMES, min_f)
        for f_idx in range(min_f, max_f + 1):
            ret, frame_bgr = cap.read()
            if not ret:
                break
            if f_idx in needed:
                rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                cache[f_idx] = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA)

        seq: list[tuple[np.ndarray, int]] = []
        crossfade_n = 5
        for seg_idx, (s_f, e_f, hold_n) in enumerate(spec.segments):
            s_clamped = max(min_f, s_f)
            e_clamped = min(max_f, e_f)
            if seg_idx > 0 and seq:
                prev_rgb = seq[-1][0].astype(np.float32)
                next_rgb = cache[s_clamped].astype(np.float32)
                for cf in range(1, crossfade_n + 1):
                    t = cf / float(crossfade_n + 1)
                    alpha = 0.5 * (1.0 - float(np.cos(np.pi * t)))
                    blended = np.clip(prev_rgb * (1.0 - alpha) + next_rgb * alpha, 0, 255).astype(np.uint8)
                    seq.append((blended, -1))
            for f_idx in range(s_clamped, e_clamped + 1):
                seq.append((cache[f_idx], f_idx))
            for _ in range(hold_n):
                seq.append((cache[e_clamped], e_clamped))

        for resized, src_idx in seq:
            fade = min(1.0, (written + 1) / float(FADE_IN_FRAMES))
            out_frame = composite_frame(
                bg_with_shadow, inner_alpha, rim_alpha, resized, x, y, w, h, fade
            )
            proc.stdin.write(out_frame.tobytes())
            written += 1
            if not poster_saved and src_idx >= poster_f:
                Image.fromarray(out_frame).save(out_poster, quality=88, optimize=True)
                poster_saved = True
    else:
        cap.set(cv2.CAP_PROP_POS_FRAMES, start_f)
        for f_idx in range(start_f, end_f + 1):
            ret, frame_bgr = cap.read()
            if not ret:
                break
            frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
            resized = cv2.resize(frame_rgb, (w, h), interpolation=cv2.INTER_AREA)

            fade = min(1.0, (written + 1) / float(FADE_IN_FRAMES))
            out_frame = composite_frame(
                bg_with_shadow, inner_alpha, rim_alpha, resized, x, y, w, h, fade
            )
            proc.stdin.write(out_frame.tobytes())
            written += 1

            if not poster_saved and f_idx >= poster_f:
                Image.fromarray(out_frame).save(out_poster, quality=88, optimize=True)
                poster_saved = True

    cap.release()
    proc.stdin.close()
    _, stderr = proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(
            f"ffmpeg failed for {spec.src_name} ({proc.returncode}):\n{stderr.decode('utf-8', 'ignore')}"
        )

    size_mb = os.path.getsize(out_mp4) / (1024 * 1024)
    print(
        f"[OK] {spec.out_stem}.mp4 ({written} frames, inner {w}x{h} @ ({x},{y}), {size_mb:.2f} MB) + poster"
    )


def main() -> int:
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    targets = set(sys.argv[1:])
    selected = [s for s in SPECS if not targets or s.out_stem in targets]
    if not selected:
        print(f"No matching video specs for: {', '.join(sorted(targets))}")
        return 1
    print(f"Using ffmpeg: {ffmpeg_exe}")
    for spec in selected:
        process_one(spec, root, ffmpeg_exe)
    return 0


if __name__ == "__main__":
    sys.exit(main())

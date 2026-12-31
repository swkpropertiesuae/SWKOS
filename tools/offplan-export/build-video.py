#!/usr/bin/env python3
"""
Builds Arts-District-grade Studio Voice-Narrated Off-Plan Cinema Film (16:9 1280x720)
and Vertical Social Reel (9:16 720x1280) with:
  - Executive British voiceover narration (edge-tts en-GB-RyanNeural)
  - Synthesized warm harmonic ambient piano/pad musical underscore mixed gently beneath narration
  - Smooth Ken Burns architectural camera motion across project renders
  - SWK Properties Executive Gold logo lockup, Deep Architectural Navy & Champagne typography cards
  - Fast-start mobile-ready H.264 MP4 output (<=4.5MB film, <=3.5MB reel)
"""
import argparse, asyncio, json, math, os, subprocess, tempfile, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import edge_tts
import imageio_ffmpeg

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
NAVY = (14, 25, 37)
SLATE = (22, 36, 54)
CERULEAN = (18, 115, 197)
SKY = (96, 198, 244)
GOLD = (181, 161, 128)
WHITE = (255, 255, 255)


def pick_font(serif: bool, size: int) -> ImageFont.FreeTypeFont:
    cands = (
        ["/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"]
        if serif
        else ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]
    )
    for c in cands:
        if os.path.exists(c):
            return ImageFont.truetype(c, size)
    return ImageFont.load_default()


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font, max_w: int) -> list[str]:
    lines, cur = [], ""
    for w in text.split():
        nxt = f"{cur} {w}".strip()
        if draw.textlength(nxt, font=font) <= max_w or not cur:
            cur = nxt
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def load_swk_logo(target_h: int) -> Image.Image | None:
    for rel in ["public/brand/swk-logo-gold.png", "public/brand/swk-logo-white.png"]:
        p = os.path.join(REPO_ROOT, rel)
        if os.path.exists(p):
            im = Image.open(p).convert("RGBA")
            bb = im.getbbox()
            if bb:
                im = im.crop(bb)
            return im.resize((round(im.width * target_h / im.height), target_h), Image.LANCZOS)
    return None


def make_ambient_wav(duration_sec: float, wav_path: str, sr: int = 44100):
    """Synthesize warm architectural ambient pad chord progression (Cmaj9 -> Am9 -> Fmaj9 -> G6)."""
    n = int(duration_sec * sr)
    t = np.linspace(0, duration_sec, n, endpoint=False, dtype=np.float32)
    chords = [
        [130.81, 196.00, 246.94, 293.66, 329.63],  # Cmaj9
        [110.00, 164.81, 220.00, 246.94, 329.63],  # Am9
        [87.31, 174.61, 220.00, 261.63, 329.63],   # Fmaj9
        [98.00, 196.00, 246.94, 293.66, 329.63],   # G6
    ]
    seg = max(duration_sec / len(chords), 1.0)
    sig = np.zeros(n, dtype=np.float32)
    for ci, freqs in enumerate(chords):
        i0 = int(ci * seg * sr)
        i1 = min(n, int((ci + 1) * seg * sr))
        if i1 <= i0:
            continue
        lt = t[i0:i1] - t[i0]
        dur = max(lt[-1], 0.1)
        env = np.maximum(0.0, np.sin(np.pi * np.clip(lt / dur, 0, 1))) ** 0.55
        chord_wave = sum(np.sin(2 * math.pi * f * lt) * (0.18 if fi == 0 else 0.11) for fi, f in enumerate(freqs))
        shimmer = 0.04 * np.sin(2 * math.pi * (freqs[-1] * 2) * lt) * (0.5 + 0.5 * np.sin(2 * math.pi * 0.35 * lt))
        sig[i0:i1] += (chord_wave + shimmer) * env
    # Soft fade in/out
    fade = min(int(1.2 * sr), n // 4)
    sig[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
    sig[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    sig = np.clip(sig * 0.42, -0.95, 0.95)
    pcm = (sig * 32767).astype(np.int16)
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


async def synth_scene_voice(text: str, out_mp3: str, voice: str = "en-GB-RyanNeural"):
    comm = edge_tts.Communicate(text, voice=voice, rate="-4%")
    await comm.save(out_mp3)


def probe_duration(path: str) -> float:
    res = subprocess.run([FFMPEG, "-i", path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    for line in res.stderr.splitlines():
        if "Duration:" in line:
            part = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = part.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    return 4.5


def make_overlay(W: int, H: int, scene: dict, logo: Image.Image | None, tall: bool) -> Image.Image:
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    # Top bar & bottom editorial gradient scrim
    top_h = 104 if tall else 76
    d.rectangle([(0, 0), (W, top_h)], fill=NAVY + (205,))
    d.rectangle([(0, top_h), (W, top_h + 3)], fill=GOLD + (235,))

    if logo:
        lh = 50 if tall else 42
        lg = logo.resize((round(logo.width * lh / logo.height), lh), Image.LANCZOS)
        ov.alpha_composite(lg, (36 if tall else 44, (top_h - lh) // 2))

    f_orn = pick_font(False, 17 if tall else 15)
    d.text((W - (36 if tall else 44), top_h // 2), "RERA ORN 51517", font=f_orn, fill=GOLD + (255,), anchor="rm")

    # Bottom luxury card scrim
    scrim_top = int(H * (0.58 if tall else 0.56))
    for y in range(scrim_top, H):
        a = int(235 * ((y - scrim_top) / max(1, H - scrim_top)) ** 1.25)
        d.line([(0, y), (W, y)], fill=NAVY + (a,))

    pad_x = 44 if tall else 58
    max_w = W - pad_x * 2
    f_kick = pick_font(False, 18 if tall else 16)
    f_head = pick_font(True, 46 if tall else 48)
    f_sub = pick_font(False, 24 if tall else 22)

    head_lines = wrap_text(d, scene.get("headline") or scene.get("title") or "", f_head, max_w)[:2]
    sub_lines = wrap_text(d, scene.get("sub") or "", f_sub, max_w)[:2]

    y_cur = H - (120 if tall else 84) - len(sub_lines) * (34 if tall else 30) - len(head_lines) * (54 if tall else 56) - 34
    d.rectangle([(pad_x, y_cur - 12), (pad_x + 48, y_cur - 9)], fill=GOLD + (255,))
    d.text((pad_x, y_cur), (scene.get("kicker") or "SWK PROPERTIES").upper(), font=f_kick, fill=SKY + (255,))
    y_cur += 30
    for hl in head_lines:
        d.text((pad_x, y_cur), hl, font=f_head, fill=WHITE + (255,))
        y_cur += 54 if tall else 56
    y_cur += 8
    for sl in sub_lines:
        d.text((pad_x, y_cur), sl, font=f_sub, fill=(230, 236, 242, 245))
        y_cur += 34 if tall else 30

    # Bottom gold bar
    d.rectangle([(0, H - 6), (W, H)], fill=GOLD + (240,))
    return ov


def render_variant(spec: dict, media_dir: str, voice_clips: list[tuple[dict, str, float]], out_mp4: str, tall: bool):
    W, H = (720, 1280) if tall else (1280, 720)
    FPS = 24
    logo = load_swk_logo(60)
    renders = [r["file"] for r in spec.get("brochureRenders", []) if os.path.exists(os.path.join(media_dir, r["file"]))]

    with tempfile.TemporaryDirectory() as tmp:
        # 1. Concatenate voice clips with clean 0.45s pauses + mix ambient music
        concat_list = os.path.join(tmp, "voice.txt")
        sil = os.path.join(tmp, "sil.wav")
        subprocess.run([FFMPEG, "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "0.45", sil], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        scene_durs = []
        with open(concat_list, "w") as cf:
            for idx, (sc, mp3, dur) in enumerate(voice_clips):
                wav_i = os.path.join(tmp, f"v{idx}.wav")
                subprocess.run([FFMPEG, "-y", "-i", mp3, "-ar", "44100", "-ac", "1", wav_i], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                cf.write(f"file '{wav_i}'\nfile '{sil}'\n")
                scene_durs.append(dur + 0.45)

        voice_all = os.path.join(tmp, "voice_all.wav")
        subprocess.run([FFMPEG, "-y", "-f", "concat", "-safe", "0", "-i", concat_list, "-c", "copy", voice_all], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        total_dur = sum(scene_durs)

        music_wav = os.path.join(tmp, "music.wav")
        make_ambient_wav(total_dur + 0.5, music_wav)
        mixed_aac = os.path.join(tmp, "audio.m4a")
        subprocess.run(
            [
                FFMPEG, "-y", "-i", voice_all, "-i", music_wav,
                "-filter_complex", "[0:a]volume=1.15[v];[1:a]volume=0.22[m];[v][m]amix=inputs=2:duration=first:dropout_transition=2[a]",
                "-map", "[a]", "-c:a", "aac", "-b:a", "96k", mixed_aac,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )

        # 2. Render frames streaming straight to ffmpeg stdin (fast, low RAM, silky Ken Burns)
        proc = subprocess.Popen(
            [
                FFMPEG, "-y",
                "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                "-i", mixed_aac,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "26" if not tall else "27",
                "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", "-movflags", "+faststart",
                out_mp4,
            ],
            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )

        prev_tail = None
        xfade_frames = 10
        for s_idx, ((sc, _, _), dur) in enumerate(zip(voice_clips, scene_durs)):
            cand = sc.get("render") or sc.get("file") or ""
            rfile = cand if cand and os.path.exists(os.path.join(media_dir, cand)) else (renders[s_idx % len(renders)] if renders else "")
            if rfile:
                src = Image.open(os.path.join(media_dir, rfile)).convert("RGB")
            else:
                src = Image.new("RGB", (W, H), NAVY)
            # Upscale source with 16% headroom for smooth Ken Burns zoom/pan
            scale = max(W / src.width, H / src.height) * 1.16
            src = src.resize((round(src.width * scale), round(src.height * scale)), Image.LANCZOS)
            sw, sh = src.size
            ov = make_overlay(W, H, sc, logo, tall)
            n_frames = max(int(round(dur * FPS)), FPS)

            for f in range(n_frames):
                u = f / max(1, n_frames - 1)
                zoom = (1.14 - 0.11 * u) if s_idx % 2 == 0 else (1.03 + 0.11 * u)
                vw, vh = W * zoom, H * zoom
                q = min(sw / vw, sh / vh, 1.0)
                vw, vh = vw * q, vh * q
                dx = (0.18 if s_idx % 2 == 0 else -0.18) * (2 * u - 1)
                cx = sw / 2 + (sw - vw) / 2 * dx
                cy = sh / 2
                crop = src.crop((cx - vw / 2, cy - vh / 2, cx + vw / 2, cy + vh / 2)).resize((W, H), Image.BILINEAR)
                frame = Image.alpha_composite(crop.convert("RGBA"), ov).convert("RGB")
                if prev_tail is not None and f < xfade_frames:
                    alpha = (f + 1) / (xfade_frames + 1)
                    frame = Image.blend(prev_tail, frame, alpha)
                proc.stdin.write(frame.tobytes())
                if f == n_frames - 1:
                    prev_tail = frame

        proc.stdin.close()
        err = proc.stderr.read() if proc.stderr else b""
        proc.wait()
        if proc.returncode != 0:
            raise RuntimeError(f"ffmpeg failed ({proc.returncode}): {err.decode(errors='ignore')[-500:]}")


async def build_videos(spec: dict, media_dir: str, out_dir: str):
    os.makedirs(out_dir, exist_ok=True)
    scenes = spec.get("narrationScript") or []
    if not scenes:
        raise ValueError("Spec missing narrationScript")
    with tempfile.TemporaryDirectory() as tmp:
        voice_clips = []
        for idx, sc in enumerate(scenes):
            mp3 = os.path.join(tmp, f"scene_{idx}.mp3")
            await synth_scene_voice(sc["voice"], mp3)
            dur = max(3.2, probe_duration(mp3))
            voice_clips.append((sc, mp3, dur))
        film_path = os.path.join(out_dir, "film.mp4")
        reel_path = os.path.join(out_dir, "reel.mp4")
        render_variant(spec, media_dir, voice_clips, film_path, tall=False)
        render_variant(spec, media_dir, voice_clips, reel_path, tall=True)
        print(f"film -> {film_path} ({os.path.getsize(film_path)//1024} KB)")
        print(f"reel -> {reel_path} ({os.path.getsize(reel_path)//1024} KB)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--media", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    spec = json.load(open(args.spec))
    asyncio.run(build_videos(spec, args.media, args.out))


if __name__ == "__main__":
    main()

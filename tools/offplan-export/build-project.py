#!/usr/bin/env python3
"""
Reusable CLI to generate the complete SWK Properties Off-Plan Collateral Pack
(Brochure PDF + Payment Plan PDF + Editable PowerPoint Deck + Voice-Narrated 16:9 Film & 9:16 Reel)
for any project spec JSON, matching The Arts District by Binghatti & KYOMI by ANAX quality bar.
"""
import argparse, glob, json, os, subprocess, sys

DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(DIR, "..", ".."))


def build_one(spec_path: str, media_dir: str, out_dir: str, base_url: str, skip_video: bool = False):
    spec = json.load(open(spec_path))
    slug = spec["slug"]
    share_url = f"{base_url.rstrip('/')}/p/{slug}"
    env = dict(os.environ)
    env["PYTHONPATH"] = DIR + (":" + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    os.makedirs(out_dir, exist_ok=True)
    cmds = [
        ["uv", "run", "--with", "segno", "--with", "pillow", "python3", os.path.join(DIR, "build-brochure.py"), "--spec", spec_path, "--media", media_dir, "--out", os.path.join(out_dir, "brochure.pdf"), "--url", share_url],
        ["uv", "run", "--with", "segno", "--with", "pillow", "python3", os.path.join(DIR, "build-payment-plan.py"), "--spec", spec_path, "--media", media_dir, "--out", os.path.join(out_dir, "payment-plan.pdf"), "--url", share_url],
        ["uv", "run", "--with", "python-pptx", "--with", "pillow", "--with", "segno", "python3", os.path.join(DIR, "build-deck.py"), "--spec", spec_path, "--media", media_dir, "--out", os.path.join(out_dir, "presentation.pptx"), "--url", share_url],
    ]
    if not skip_video:
        cmds.append(["uv", "run", "--with", "edge-tts", "--with", "imageio-ffmpeg", "--with", "pillow", "--with", "numpy", "python3", os.path.join(DIR, "build-video.py"), "--spec", spec_path, "--media", media_dir, "--out", out_dir])
    for cmd in cmds:
        subprocess.run(cmd, cwd=REPO_ROOT, env=env, check=True)
    print(f"PACK_COMPLETE: {slug} -> {out_dir}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", help="Path to single spec JSON")
    ap.add_argument("--all-specs", action="store_true", help="Build all JSON specs in tools/offplan-export/specs/")
    ap.add_argument("--base-url", default="https://os.swk.properties")
    ap.add_argument("--skip-video", action="store_true")
    args = ap.parse_args()
    specs = sorted(glob.glob(os.path.join(DIR, "specs", "*.json"))) if args.all_specs else ([args.spec] if args.spec else [])
    if not specs:
        sys.exit("Pass --spec <file> or --all-specs")
    for sp in specs:
        slug = json.load(open(sp))["slug"]
        media = os.path.join(REPO_ROOT, "public/media/launches", slug)
        build_one(sp, media, media, args.base_url, skip_video=args.skip_video)


if __name__ == "__main__":
    main()

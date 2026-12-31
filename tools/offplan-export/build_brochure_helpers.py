"""Shared helpers imported by build-payment-plan.py & build-brochure.py."""
import base64, json, os, subprocess, tempfile

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def data_uri(path: str, mime: str) -> str:
    if not path or not os.path.exists(path):
        return ""
    return f"data:{mime};base64,{base64.b64encode(open(path, 'rb').read()).decode()}"


def img_uri(media_dir: str, rel: str, max_w: int = 1400, quality: int = 82) -> str:
    p = os.path.join(media_dir, rel)
    if not os.path.exists(p):
        return ""
    ext = os.path.splitext(p)[1].lower()
    if ext == ".svg":
        return data_uri(p, "image/svg+xml")
    try:
        import io
        from PIL import Image
        im = Image.open(p)
        if im.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", im.size, (255, 255, 255))
            im_rgba = im.convert("RGBA")
            bg.paste(im_rgba, mask=im_rgba.split()[-1])
            im = bg
        else:
            im = im.convert("RGB")
        if im.width > max_w:
            im = im.resize((max_w, int(im.height * max_w / im.width)), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
        return f"data:image/jpeg;base64,{base64.b64encode(buf.getvalue()).decode()}"
    except Exception:
        mime = {".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}.get(ext, "image/webp")
        return data_uri(p, mime)


def font_face_css() -> str:
    faces = [
        ("SWKSerif", "400", "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-normal.woff2"),
        ("SWKSerif", "600", "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff2"),
        ("SWKSans", "400", "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"),
        ("SWKSans", "600", "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"),
        ("SWKMono", "500", "node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2"),
    ]
    out = []
    for fam, wt, rel in faces:
        p = os.path.join(REPO_ROOT, rel)
        if os.path.exists(p):
            out.append(f"@font-face{{font-family:'{fam}';font-weight:{wt};src:url('{data_uri(p,'font/woff2')}') format('woff2');}}")
    return "\n".join(out)


def fmt_aed(n) -> str:
    return f"AED {int(round(n)):,}" if n else "On Request"


def html_to_pdf(html_str: str, out_pdf: str, landscape: bool = True):
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as tf:
        tf.write(html_str)
        html_path = tf.name
    try:
        js = f"""
        const {{ chromium }} = require('playwright-core');
        (async () => {{
          const browser = await chromium.launch({{ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] }});
          const page = await browser.newPage();
          await page.goto('file://{html_path}', {{ waitUntil: 'networkidle' }});
          await page.evaluate(() => document.fonts.ready);
          await page.pdf({{ path: {json.dumps(out_pdf)}, format: 'A4', landscape: {str(landscape).lower()}, printBackground: true, preferCSSPageSize: true, margin: {{ top: 0, right: 0, bottom: 0, left: 0 }} }});
          await browser.close();
        }})().catch(e => {{ console.error(e); process.exit(1); }});
        """
        subprocess.run(["node", "-e", js], cwd=REPO_ROOT, check=True)
    finally:
        if os.path.exists(html_path):
            os.remove(html_path)

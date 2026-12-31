/* Runs in front of the static pages for a few addresses only (see _routes.json):
   the projects staff add in SWK OS, their pictures, the enquiry form, the chat, and films in parts for iPhones. */
const OS = "https://os.swk.properties", MAIN = "https://www.swkpropertiesuae.com";
const NOINDEX = { "X-Robots-Tag": "noindex, nofollow" };
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", ...NOINDEX, ...h } });

/** Taken out by the Owner on 31/12/2026. SWK OS deletes them at its next update; this hides them already before that. */
const GONE = new Set(["os-6080", "os-6079", "os-6077", "os-6076", "os-6075", "os-6074", "os-5858"]);

/** The list from SWK OS. No answer means no extra projects, the 202 pages never depend on it. */
async function feed() {
  try {
    const r = await fetch(OS + "/api/public/offplan", { signal: AbortSignal.timeout(6000), cf: { cacheTtlByStatus: { "200-299": 60, "300-599": 0 }, cacheEverything: true } });
    const d = r.ok ? await r.json() : null;
    return { items: Array.isArray(d?.items) ? d.items.filter((i) => !GONE.has(i.slug)) : [], off: Array.isArray(d?.off) ? d.off : [] };
  } catch { return { items: [], off: [] }; }
}

/** The main website answers the form and the chat. shortcut: it counts all visitors of this site as one address (5 enquiries a minute); give this site its own counter when more come in. */
async function forward(req, path) {
  const own = new URL(req.url).origin;
  if (req.method !== "POST" || req.headers.get("Origin") !== own || +(req.headers.get("Content-Length") || 0) > 16384) return json({ ok: false, error: "Not allowed." }, 403);
  let body = await req.text();
  if (body.length > 16384) return json({ ok: false, error: "The message is too long." }, 413);
  const by = /(?:^|;\s*)by=([^;]+)/.exec(req.headers.get("Cookie") || "");
  if (by && path === "/api/enquiries") {
    try {
      const d = JSON.parse(body), who = decodeURIComponent(by[1]).replace(/[^\p{L}\p{M} .'-]/gu, "").trim().slice(0, 40);
      if (who) body = JSON.stringify({ ...d, message: `${d.message || ""}\nLink shared by ${who}, projects.swk.properties`.trim() });
    } catch { /* the main website says what is wrong with it */ }
  }
  try {
    const r = await fetch(MAIN + path, { method: "POST", body, headers: { "Content-Type": "application/json", Origin: MAIN, "User-Agent": req.headers.get("User-Agent") || "" } });
    return new Response(r.body, { status: r.status, headers: { "Content-Type": r.headers.get("Content-Type") || "application/json", ...NOINDEX } });
  } catch { return json({ ok: false, error: "We could not send it. Please write to us on WhatsApp: 055 155 4680." }, 502); }
}

/** Cloudflare Pages sends films whole, but an iPhone asks for parts. */
async function film(req, env) {
  const r = await env.ASSETS.fetch(new Request(req.url, { method: "GET" }));
  if (!r.ok) return r;
  const b = await r.arrayBuffer(), n = b.byteLength, h = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400", ...NOINDEX };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") || "");
  if (!m || (!m[1] && !m[2])) return new Response(req.method === "HEAD" ? null : b, { headers: { ...h, "Content-Length": String(n) } });
  const from = m[1] ? +m[1] : Math.max(0, n - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (from > to || from >= n) return new Response(null, { status: 416, headers: { ...h, "Content-Range": `bytes */${n}` } });
  return new Response(req.method === "HEAD" ? null : b.slice(from, to + 1), { status: 206, headers: { ...h, "Content-Range": `bytes ${from}-${to}/${n}`, "Content-Length": String(to - from + 1) } });
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname;
    if (p.endsWith(".mp4")) return film(req, env);
    if (p === "/live.json") return json(await feed(), 200, { "Cache-Control": "public, max-age=60" });
    if (p === "/api/enquiries" || p === "/api/chat") return forward(req, p);
    const pic = /^\/live\/(\d{1,9})\/(\d{1,2})$/.exec(p);
    if (pic) {
      const r = await fetch(`${OS}/api/public/offplan/${pic[1]}/photo/${pic[2]}`, { cf: { cacheTtlByStatus: { "200-299": 3600, "300-599": 0 }, cacheEverything: true } }).catch(() => null);
      return r?.ok ? new Response(r.body, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600", ...NOINDEX } }) : new Response(null, { status: 404 });
    }
    const page = await env.ASSETS.fetch(req);
    if (p !== "/new/" || !u.searchParams.get("p")) return page;
    // WhatsApp shows the name and picture of the project, so they have to be in the page itself
    const x = (await feed()).items.find((i) => i.slug === u.searchParams.get("p"));
    if (!x) return page;
    const title = `${x.title}, ${x.area} | SWK Properties`, text = `${x.priceText}. Handover: ${x.handfact}. Ask SWK Properties for plans and prices.`, img = x.pics?.[0]?.[1] ? u.origin + x.pics[0][1] : "";
    const set = (v) => ({ element: (e) => { if (v) e.setAttribute("content", v); } });
    return new HTMLRewriter().on("title", { element: (e) => { e.setInnerContent(title); } }).on('meta[property="og:title"],meta[name="twitter:title"]', set(title)).on('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]', set(text)).on('meta[property="og:image"],meta[name="twitter:image"]', set(img)).transform(page);
  },
};

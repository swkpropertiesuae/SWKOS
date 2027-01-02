/* Runs in front of the static pages for a few addresses only (see _routes.json):
   the projects and secondary homes staff add in SWK OS, their pictures, the enquiry form, the chat, and films in parts for iPhones. */
const OS = "https://os.swk.properties", MAIN = "https://www.swkpropertiesuae.com";
const NOINDEX = { "X-Robots-Tag": "noindex, nofollow" };
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", ...NOINDEX, ...h } });

/** Taken out by the Owner on 31/12/2026. SWK OS deletes them at its next update; this hides them already before that. */
const GONE = new Set(["os-6079", "os-6076", "os-6075", "os-6074", "os-5858"]);

/** Projects that got a page of their own on 31/12/2026. Until SWK OS knows it, this keeps them from showing twice; links that were already sent go to the new page. */
const OWN = { "os-6287": "garden-living-by-dugasta", "os-6286": "park-gate-residences-by-wasl", "os-6285": "one-residences-by-wasl", "os-6284": "hillside-residences-by-wasl", "os-6283": "pinewood-estates-by-wasl", "os-6282": "cedarwood-estates-south-by-wasl", "os-6281": "avenue-park-towers-by-wasl", "os-6280": "nine-collective-by-wasl", "os-6279": "red-square-by-tiger", "os-6278": "guzel-tower-by-tiger", "os-6277": "auresta-tower-by-tiger", "os-6276": "jade-tower-by-tiger", "os-6275": "sky-gate-tower-by-tiger", "os-6274": "volga-tower-by-tiger", "os-6273": "tiger-sky-tower-by-tiger", "os-6272": "faradis-tower-by-tiger", "os-6271": "orchid-towers-by-tiger", "os-6270": "al-ghaf-tower-by-tiger", "os-6269": "ananda-residences-by-tiger", "os-6268": "lily-tower-by-tiger", "os-6267": "reef-1000-by-reef", "os-6266": "reef-999-by-reef", "os-6265": "reef-998-by-reef", "os-6264": "reef-997-by-reef", "os-6263": "reef-996-by-reef", "os-6262": "reef-995-by-reef", "os-6261": "the-archive-by-imtiaz", "os-6260": "zeta-by-acube", "os-6259": "miorah-maison-by-zoya", "os-6258": "loriza-by-zoya", "os-6257": "elvora-by-zoya", "os-6256": "cellista-by-zoya", "os-6255": "volante-by-zoya", "os-6254": "siana-by-zoya", "os-6253": "eterea-by-zoya", "os-6252": "mirari-lagoons-by-zoya", "os-6251": "greenfield-dubai-south", "os-6250": "the-hudson-by-crystal", "os-6249": "v-suites-by-anax", "os-5429": "orla-infinity", "os-6077": "kyomi-by-anax", "os-6080": "izel-by-zoya" };

/** The list from SWK OS. No answer means no extra projects, the other pages never depend on it. */
async function feed() {
  try {
    const r = await fetch(OS + "/api/public/offplan", { signal: AbortSignal.timeout(6000), cf: { cacheTtlByStatus: { "200-299": 60, "300-599": 0 }, cacheEverything: true } });
    const d = r.ok ? await r.json() : null;
    return { items: Array.isArray(d?.items) ? d.items.filter((i) => !GONE.has(i.slug) && !OWN[i.slug]) : [], off: Array.isArray(d?.off) ? d.off : [] };
  } catch { return { items: [], off: [] }; }
}

/** The secondary homes from SWK OS. failed: no answer, so the page does not say that there are none. */
async function secondary() {
  try {
    const r = await fetch(OS + "/api/public/secondary", { signal: AbortSignal.timeout(6000), cf: { cacheTtlByStatus: { "200-299": 60, "300-599": 0 }, cacheEverything: true } });
    const d = r.ok ? await r.json() : null;
    // 404: SWK OS before its update with the secondary homes, so there are none yet
    return { items: Array.isArray(d?.items) ? d.items : [], failed: !d && r.status !== 404 };
  } catch { return { items: [], failed: true }; }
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
    if (p === "/secondary.json") return json(await secondary(), 200, { "Cache-Control": "public, max-age=60" });
    if (p === "/api/enquiries" || p === "/api/chat") return forward(req, p);
    const pic = /^\/live\/(\d{1,9})\/(\d{1,2}|share\.jpg)$/.exec(p);
    if (pic) {
      const get = (f) => fetch(`${OS}/api/public/offplan/${pic[1]}/${f}`, { cf: { cacheTtlByStatus: { "200-299": 3600, "300-599": 0 }, cacheEverything: true } }).catch(() => null);
      let r = await get(pic[2] === "share.jpg" ? pic[2] : `photo/${pic[2]}`);
      if (!r?.ok && pic[2] === "share.jpg") r = await get("photo/0"); // SWK OS before its update of 31/12/2026
      return r?.ok ? new Response(r.body, { headers: { "Content-Type": r.headers.get("Content-Type") || "image/webp", "Cache-Control": "public, max-age=3600", ...NOINDEX } }) : new Response(null, { status: 404 });
    }
    const file = /^\/live\/sec\/(\d{1,9})\/(\d{1,2}|share\.jpg|video|plan\/\d)$/.exec(p);
    if (file) {
      const range = req.headers.get("Range"), video = file[2] === "video"; // films go through in parts and are not kept here
      const r = await fetch(`${OS}/api/public/secondary/${file[1]}/${/^\d/.test(file[2]) ? `photo/${file[2]}` : file[2]}`, video ? { headers: range ? { Range: range } : {} } : { cf: { cacheTtlByStatus: { "200-299": 3600, "300-599": 0 }, cacheEverything: true } }).catch(() => null);
      if (!r?.ok) return new Response(null, { status: r?.status === 416 ? 416 : 404 });
      const h = { "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", ...NOINDEX };
      for (const k of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Content-Disposition"]) if (r.headers.get(k)) h[k] = r.headers.get(k);
      return new Response(r.body, { status: r.status, headers: h });
    }
    const own = p === "/new/" && OWN[u.searchParams.get("p")];
    if (own) { u.searchParams.delete("p"); return new Response(null, { status: 302, headers: { Location: `/${own}/${u.search}` } }); }
    const page = await env.ASSETS.fetch(req);
    const sec = p === "/secondary/";
    if ((p !== "/new/" && !sec) || !u.searchParams.get("p")) return page;
    // WhatsApp shows the name and picture of the project or the home, so they have to be in the page itself
    const x = (await (sec ? secondary() : feed())).items.find((i) => i.slug === u.searchParams.get("p"));
    if (!x) return page;
    const title = `${x.title}, ${x.area} | SWK Properties`, text = sec ? `${[x.priceText, x.sale, x.size].filter(Boolean).join(". ")}. Ask SWK Properties for a viewing.` : `${x.priceText}. Handover: ${x.handfact}. Ask SWK Properties for plans and prices.`, img = x.pics?.length ? `${u.origin}/live/${sec ? `sec/${x.slug.slice(4)}` : x.slug.slice(3)}/share.jpg` : ""; // a JPEG of 1200 x 630: WhatsApp often shows no WebP
    const set = (v) => ({ element: (e) => { if (v) e.setAttribute("content", v); } });
    return new HTMLRewriter().on("title", { element: (e) => { e.setInnerContent(title); } }).on('meta[property="og:title"],meta[name="twitter:title"]', set(title)).on('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]', set(text)).on('meta[property="og:image"],meta[name="twitter:image"]', set(img)).transform(page);
  },
};

"use client";
/* Resale homes from SWK OS. The site asks its own address /secondary.json; SWK OS sends only what a client may see. */
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, FileText, KeyRound, Link2, Search, Share2, ShieldCheck } from "lucide-react";
import { AvenloPageHeader } from "@/components/avenlo/page-header";
import { BracketLink } from "@/components/avenlo/bracket-button";
import { SectionEyebrow, SplitHeading } from "@/components/avenlo/motion";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { EnquiryForm } from "@/components/site/enquiry-form";
import { ListingDisclaimer } from "@/components/site/listing-disclaimer";
import { usePrefs } from "@/lib/prefs";
import { SITE } from "@/lib/swk";
import { offPlanMessage, type OffPlanFacts } from "./offplan-message";
import { Sections } from "./sections";
import { NO_PIC, WHO } from "./types";
import { cleanName, useAsk, useBy } from "./who";

type Home = {
  slug: string; title: string; name: string; area: string; dev: string; sale: string; beds: string; type: string; usage: string; size: string; price: number; priceText: string;
  facts: [string, string][]; message: OffPlanFacts; pics: string[]; plans: { url: string; pdf: boolean }[]; film: string | null; watch: string | null;
};
const CARD = "rounded-2xl border border-white/80 bg-white/88 backdrop-blur-xl shadow-[0_14px_40px_rgba(12,56,96,0.08)]";
const FIELD = "w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0e1925] placeholder:text-[#64748b] focus:border-[#0e1925] focus:outline-none";
const PAGE_SIZE = 24;
const SALES = [["", "All homes"], ["ready", "Resale ready"], ["offplan", "Off-plan resale"]] as const;
const isOffPlan = (h: Home) => /off-?\s?plan/i.test(h.sale);
const hrefOf = (h: Home) => `/./secondary/?p=${h.slug}`;
const messageOf = (h: Home, by: string) => offPlanMessage(h.message, `https://projects.swk.properties/secondary/?p=${h.slug}${by ? `&by=${encodeURIComponent(by)}` : ""}`, { name: by || WHO, phone: "+971 55 155 4680", email: "info@swkpropertiesuae.com" });
const noPic = (e: React.SyntheticEvent<HTMLImageElement>) => { if (!e.currentTarget.src.endsWith(NO_PIC)) e.currentTarget.src = NO_PIC; };

/** null: still loading. failed: SWK OS did not answer. */
function useHomes(): { items: Home[]; failed: boolean } | null {
  const [d, setD] = useState<{ items: Home[]; failed: boolean } | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/secondary.json").then((r) => r.json()).then((x) => on && setD({ items: x.items, failed: !!x.failed })).catch(() => on && setD({ items: [], failed: true }));
    return () => { on = false; };
  }, []);
  return d;
}

export function SecondaryView() {
  const slug = useSearchParams().get("p"), homes = useHomes();
  if (!slug) return <List homes={homes} />;
  const h = homes?.items.find((x) => x.slug === slug);
  if (h) return <Detail key={h.slug} h={h} related={homes!.items.filter((x) => x.slug !== h.slug).sort((a, b) => Number(b.area === h.area) - Number(a.area === h.area)).slice(0, 3)} />;
  const [eyebrow, text] = !homes ? ["ONE MOMENT", "Opening the home"] : homes.failed ? ["PLEASE TRY AGAIN", "The home did not load"] : ["NOT FOUND", "This home is no longer listed"];
  return (
    <section className="flex min-h-[75vh] items-center justify-center bg-white/20 px-4 py-24 backdrop-blur-[2px]" aria-live="polite">
      <div className="mx-auto max-w-2xl text-center">
        <SectionEyebrow align="center">{eyebrow}</SectionEyebrow>
        <h1 className="mt-6 text-[34px] font-medium leading-[1.04] tracking-[-0.04em] text-[#0e1925] sm:text-[50px]">{text}</h1>
        {homes ? <div className="mt-8 flex justify-center"><BracketLink href="/buy" variant="light" size="md">See All Secondary Homes</BracketLink></div> : null}
      </div>
    </section>
  );
}

function List({ homes }: { homes: ReturnType<typeof useHomes> }) {
  const all = useMemo(() => homes?.items ?? [], [homes]), ask = useAsk();
  const [sale, setSale] = useState(""), [beds, setBeds] = useState(""), [type, setType] = useState(""), [area, setArea] = useState(""), [q, setQ] = useState(""), [sort, setSort] = useState("n"), [n, setN] = useState(PAGE_SIZE), [by, setBy] = useState("");
  useEffect(() => { try { setBy(localStorage.getItem("by") || ""); } catch { /* private mode */ } }, []);
  const values = (k: "beds" | "type" | "area") => [...new Set(all.map((h) => h[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const list = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const r = all.filter((h) => (!sale || isOffPlan(h) === (sale === "offplan")) && (!beds || h.beds === beds) && (!type || h.type === type) && (!area || h.area === area) && w.every((x) => `${h.title} ${h.dev} ${h.area} ${h.facts.map((f) => f[1]).join(" ")}`.toLowerCase().includes(x)));
    return sort === "n" ? r : r.sort((a, b) => (sort === "p" ? 1 : -1) * ((a.price || (sort === "p" ? 9e15 : 0)) - (b.price || (sort === "p" ? 9e15 : 0))));
  }, [all, sale, beds, type, area, q, sort]);
  const set = (f: (v: string) => void) => (v: string) => { f(v); setN(PAGE_SIZE); };
  const clear = () => { for (const f of [setSale, setBeds, setType, setArea, setQ]) f(""); setN(PAGE_SIZE); };
  return (
    <div className="bg-transparent">
      <AvenloPageHeader
        eyebrow={all.length ? `SECONDARY · ${all.length} ${all.length === 1 ? "HOME" : "HOMES"} FOR RESALE` : "SECONDARY · HOMES FOR RESALE"}
        title="Secondary homes" italic="for resale"
        lead="Homes sold by their owners: ready to move in, rented with income, or off-plan before handover. Each one with its photos, its facts and the asking price."
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Secondary" }]}
      />
      <Sections on="secondary" />
      <section id="homes" className="mx-auto max-w-[1260px] scroll-mt-24 px-4 pt-2 pb-12 sm:px-8">
        {all.length ? (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {SALES.map(([k, t]) => <button key={k} type="button" aria-pressed={sale === k} onClick={() => set(setSale)(k)} className={`min-h-[40px] cursor-pointer rounded-full px-5 py-2 text-xs font-medium transition-colors ${sale === k ? "bg-[#0e1925] text-white" : "border border-black/12 bg-white text-[#4a5768] hover:border-[#0e1925] hover:text-[#0e1925]"}`}>{t}</button>)}
            </div>
            <div className={`${CARD} mt-8 p-4`}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative sm:col-span-2 lg:col-span-1"><Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#546272]" /><input type="search" value={q} onChange={(e) => set(setQ)(e.target.value)} placeholder="Project, area or view" aria-label="Search secondary homes" className={`${FIELD} pl-10`} /></div>
                <select aria-label="Filter by bedrooms" value={beds} onChange={(e) => set(setBeds)(e.target.value)} className={FIELD}><option value="">Any bedrooms</option>{values("beds").map((v) => <option key={v}>{v}</option>)}</select>
                <select aria-label="Filter by type" value={type} onChange={(e) => set(setType)(e.target.value)} className={FIELD}><option value="">Any type</option>{values("type").map((v) => <option key={v}>{v}</option>)}</select>
                <select aria-label="Filter by community" value={area} onChange={(e) => set(setArea)(e.target.value)} className={FIELD}><option value="">All communities</option>{values("area").map((v) => <option key={v}>{v}</option>)}</select>
                <select aria-label="Show first" value={sort} onChange={(e) => set(setSort)(e.target.value)} className={FIELD}><option value="n">Newest first</option><option value="p">Lowest price first</option><option value="h">Highest price first</option></select>
              </div>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-4 px-1">
                <div className="w-full sm:w-72"><label htmlFor="by" className="text-xs font-medium text-[#334155]">Your name on links you copy (staff)</label><input id="by" value={by} maxLength={40} autoComplete="name" placeholder={WHO} onChange={(e) => { setBy(e.target.value); try { localStorage.setItem("by", cleanName(e.target.value)); } catch { /* private mode */ } }} className={`${FIELD} mt-1.5`} /></div>
                <p className="flex items-center gap-3 pb-2.5 text-xs"><span aria-live="polite" className="font-medium text-[#0e1925] tabular-nums">{list.length} {list.length === 1 ? "home" : "homes"}</span>{sale || beds || type || area || q ? <button type="button" onClick={clear} className="cursor-pointer font-medium text-[#0f4f78] underline underline-offset-4">Reset</button> : null}</p>
              </div>
            </div>
          </>
        ) : null}
        {list.length ? (
          <>
            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{list.slice(0, n).map((h) => <HomeCard key={h.slug} h={h} by={cleanName(by)} copy />)}</div>
            {n < list.length ? <div className="mt-10 flex justify-center"><button type="button" onClick={() => setN((x) => x + PAGE_SIZE)} className="cursor-pointer rounded-full bg-[#0e1925] px-7 py-3 text-xs font-semibold uppercase tracking-[0.15em] text-white transition-colors hover:bg-[#1c75ab]">Load more homes ({list.length - n} remaining)</button></div> : null}
          </>
        ) : (
          <div className={`${CARD} p-12 text-center ${all.length ? "mt-10" : ""}`} aria-live="polite">
            <h2 className="text-2xl font-medium tracking-[-0.03em] text-[#0e1925]">{!homes ? "Loading the homes" : homes.failed ? "The homes did not load" : all.length ? "No home matches" : "New homes are on the way"}</h2>
            {homes ? <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#4a5768]">{all.length ? "Try a shorter word, or message us and we find it for you." : homes.failed ? "Please open the page again in a minute, or message us." : "Tell us the community, the bedrooms and the budget, and we send you the resale homes that fit."}</p> : null}
            {homes ? <div className="mt-6 flex flex-wrap justify-center gap-3">{all.length ? <button type="button" onClick={clear} className="cursor-pointer rounded-full bg-[#0e1925] px-6 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-white">Reset Filters</button> : null}<BracketLink href={ask("I am looking for a secondary home in Dubai. Please send me what is available.")} external variant="light" size="md">WhatsApp</BracketLink><BracketLink href={`${MAIN}/buy`} external variant="light" size="md">Ready Homes on Our Main Website</BracketLink></div> : null}
          </div>
        )}
        <div className="mt-10"><ListingDisclaimer variant="secondary" /></div>
      </section>
    </div>
  );
}
const MAIN = "https://www.swkpropertiesuae.com";

function HomeCard({ h, by = "", copy }: { h: Home; by?: string; copy?: boolean }) {
  const { notify } = usePrefs();
  const copyLink = async () => {
    const text = messageOf(h, by);
    try { await navigator.clipboard.writeText(text); notify(by ? `Message and link copied with the name ${by}` : "Message and link copied"); } catch { window.prompt("Copy this message", text); }
  };
  return (
    <SpotlightCard className="h-full">
      <Link href={hrefOf(h)} className="group flex h-full flex-col">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#e4ecf3]">
          <img src={h.pics[0] ?? NO_PIC} alt={h.title} loading="lazy" onError={noPic} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
          {h.sale ? <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#0e1925]/84 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md"><KeyRound className="h-3 w-3 text-[#60c6f4]" aria-hidden="true" />{h.sale}</span> : null}
        </div>
        <div className="flex flex-1 flex-col justify-between p-6">
          <div>
            <div className="flex items-center justify-between gap-2 text-[12px] text-[#546272]"><span className="truncate">{h.area}</span><span className="truncate">{h.dev}</span></div>
            <h3 className="mt-3 text-[21px] font-medium tracking-[-0.03em] text-[#0e1925] transition-colors group-hover:text-[#1c75ab]">{h.title}</h3>
            <p className="mt-2 text-base font-semibold text-[#0e1925] tabular-nums">{h.priceText}</p>
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
            <div className="flex flex-wrap gap-1.5">{[h.beds, h.size].filter(Boolean).map((t) => <span key={t} className="rounded-full bg-[#eef4f9] px-2.5 py-1 text-[11px] font-medium text-[#334155]">{t}</span>)}</div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0e1925] group-hover:text-[#1c75ab]"><span>View</span><ArrowUpRight className="h-3.5 w-3.5" /></span>
          </div>
        </div>
      </Link>
      {copy ? <button type="button" onClick={copyLink} aria-label={`Copy the message and link of ${h.title}`} title="Copy message and link" className="absolute top-3 right-3 z-20 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/92 text-[#0e1925] shadow-md backdrop-blur-md transition-colors hover:bg-[#0e1925] hover:text-white"><Link2 className="h-4 w-4" /></button> : null}
    </SpotlightCard>
  );
}

function Detail({ h, related }: { h: Home; related: Home[] }) {
  const { notify } = usePrefs(), by = useBy(), ask = useAsk();
  const [pic, setPic] = useState(0);
  const share = async () => {
    const text = messageOf(h, by);
    try { if (navigator.share) await navigator.share({ title: h.title, text }); else { await navigator.clipboard.writeText(text); notify("Message and link copied"); } } catch { /* cancelled */ }
  };
  return (
    <div className="bg-transparent">
      <AvenloPageHeader
        eyebrow={[h.sale, h.area].filter(Boolean).join(" · ")} title={h.title}
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Secondary", href: "/buy" }, { label: h.name }]}
        meta={<><span className="font-semibold text-[#0e1925]">{h.priceText}</span>{h.size ? <><span className="text-[#c8d3de]">·</span><span>{h.size}</span></> : null}</>}
        actions={<>
          <BracketLink href={ask(`I am looking at the ${h.title} in ${h.area}. Is it still available?`)} external variant="light" size="md">WhatsApp</BracketLink>
          <BracketLink href="#ask" variant="light" size="md">Book a Viewing</BracketLink>
          <button type="button" onClick={share} aria-label="Share this home" className="ml-1 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-black/12 bg-white text-[#0e1925] hover:bg-[#f4f8fb]"><Share2 className="h-4 w-4" /></button>
        </>}
      />
      <section className="mx-auto max-w-[1260px] px-4 py-10 sm:px-8 sm:py-14">
        <div className="overflow-hidden rounded-2xl bg-[#eef4f9]"><img src={h.pics[pic] ?? NO_PIC} alt={h.title} fetchPriority="high" onError={noPic} className="h-[340px] w-full object-cover sm:h-[520px] md:h-[620px]" /></div>
        {h.pics.length > 1 ? <div className="mt-4 flex gap-3 overflow-x-auto pb-2">{h.pics.map((s, i) => <button key={s} type="button" aria-label={`View picture ${i + 1} of ${h.pics.length}`} aria-pressed={pic === i} onClick={() => setPic(i)} className={`h-20 w-28 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 sm:h-24 sm:w-36 ${pic === i ? "border-[#0e1925]" : "border-transparent"}`}><img src={s} alt="" loading="lazy" className="h-full w-full object-cover" /></button>)}</div> : null}
      </section>
      <section id="ask" className="mx-auto max-w-[1260px] scroll-mt-24 px-4 pb-16 sm:px-8">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            <div className={`${CARD} p-6 sm:p-8`}>
              <h2 className="text-2xl font-medium tracking-[-0.03em] text-[#0e1925]">About this home</h2>
              <dl className="mt-4 divide-y divide-black/[0.08] text-sm">{[["Asking price", h.priceText] as [string, string], ...h.facts].map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 py-3"><dt className="text-[#4a5768]">{k}</dt><dd className="text-right font-medium text-[#0e1925]">{v}</dd></div>)}</dl>
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-black/[0.08] bg-white p-4 text-xs leading-relaxed text-[#4a5768]"><ShieldCheck className="h-4 w-4 shrink-0 text-[#1c75ab]" aria-hidden="true" /><span><b className="font-medium text-[#0e1925]">RERA ORN {SITE.reraOrn}.</b> We check the seller, the papers and the contract with you before you pay.</span></p>
            </div>
            {h.plans.length ? <div><h2 className="text-2xl font-medium tracking-[-0.03em] text-[#0e1925]">Floor plan</h2><div className="mt-4 grid gap-5">{h.plans.map((p, i) => p.pdf
              ? <a key={p.url} href={p.url} target="_blank" rel="noopener" className={`${CARD} flex items-center gap-3 px-5 py-4 text-sm font-medium text-[#0e1925] hover:text-[#1c75ab]`}><FileText className="h-5 w-5 text-[#1c75ab]" aria-hidden="true" />Open the floor plan{h.plans.length > 1 ? ` ${i + 1}` : ""} (PDF)</a>
              : <a key={p.url} href={p.url} target="_blank" rel="noopener" className={`${CARD} overflow-hidden`}><img src={p.url} alt={`Floor plan of the ${h.title}`} loading="lazy" className="max-h-[640px] w-full bg-white object-contain p-4" /></a>)}</div></div> : null}
            {h.film || h.watch ? <div><h2 className="text-2xl font-medium tracking-[-0.03em] text-[#0e1925]">Video</h2>{h.film ? <video src={h.film} controls playsInline preload="metadata" aria-label={`Video of the ${h.title}`} className="mt-4 max-h-[640px] w-full rounded-2xl bg-black" /> : <div className="mt-4"><BracketLink href={h.watch!} external variant="light" size="md">Watch the Video</BracketLink></div>}</div> : null}
          </div>
          <div className="lg:sticky lg:top-28 lg:col-span-5"><EnquiryForm context="viewing" heading="Ask or book a viewing" subheading="We confirm that the home is still available and agree a time with you." propertyTitle={h.title} community={h.area} developer={h.dev || undefined} compact /></div>
        </div>
        <div className="mt-10"><ListingDisclaimer variant="secondary" /></div>
      </section>
      {related.length ? <section className="border-t border-white/60 bg-white/24 py-16 backdrop-blur-[2px]"><div className="mx-auto max-w-[1260px] px-4 sm:px-8"><SplitHeading primary="More homes" muted="for resale" size="md" inline /><div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{related.map((x) => <HomeCard key={x.slug} h={x} />)}</div></div></section> : null}
    </div>
  );
}

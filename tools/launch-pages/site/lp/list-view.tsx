"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { AvenloPageHeader } from "@/components/avenlo/page-header";
import { BracketLink } from "@/components/avenlo/bracket-button";
import { CtaBanner, SectionEyebrow, SplitHeading } from "@/components/avenlo/motion";
import { HoverExpand } from "@/components/ui/hover-expand";
import { LogoCloudMarquee } from "@/components/ui/logo-cloud-marquee";
import { OrbitalShowcaseCarousel } from "@/components/ui/orbital-showcase-carousel";
import { RangeField } from "@/components/investor/ui";
import { ListingDisclaimer } from "@/components/site/listing-disclaimer";
import { aed, toCard, WHO, type Card } from "./types";
import { cardHref, ProjectCard } from "./project-card";
import { cleanName } from "./who";
import { useLive } from "./live";
import { Sections } from "./sections";

const PAGE_SIZE = 24, MAX = 10_000_000;
const KINDS = [["", "All homes"], ["Apartment", "Apartments"], ["Villa", "Villas and townhouses"], ["Office", "Offices"]] as const;
const FIELD = "w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0e1925] placeholder:text-[#64748b] focus:border-[#0e1925] focus:outline-none";

export function ListView({ cards, logos, areas }: { cards: Card[]; logos: { slug: string; name: string; logo: string }[]; areas: { name: string; n: number; image: string; from: number }[] }) {
  const live = useLive();
  const all = useMemo(() => {
    const off = new Set(live?.off);
    return [...(live?.items ?? []).map((p) => ({ ...toCard(p), live: true })), ...cards.filter((c) => !off.has(c.slug))];
  }, [cards, live]);
  const [kind, setKind] = useState("");
  const [dev, setDev] = useState("");
  const [area, setArea] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("s");
  const [bud, setBud] = useState(MAX);
  const [n, setN] = useState(PAGE_SIZE);
  const [by, setBy] = useState("");
  useEffect(() => { try { setBy(localStorage.getItem("by") || ""); } catch { /* private mode */ } }, []);
  const devs = useMemo(() => [...new Set(all.map((c) => c.dev).filter(Boolean))].sort(), [all]);
  const list = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const r = all.filter((c) => (!kind || c.kind === kind) && (!dev || c.dev === dev) && (!area || c.area === area) && (bud >= MAX || (c.price > 0 && c.price <= bud)) && w.every((x) => `${c.title} ${c.name} ${c.dev} ${c.area} ${c.things}`.toLowerCase().includes(x)));
    if (sort === "p") r.sort((a, b) => (a.price || 9e15) - (b.price || 9e15));
    if (sort === "h") r.sort((a, b) => a.iso.localeCompare(b.iso));
    return r;
  }, [all, kind, dev, area, q, sort, bud]);
  const set = <T,>(f: (v: T) => void) => (v: T) => { f(v); setN(PAGE_SIZE); };
  const clear = () => { setKind(""); setDev(""); setArea(""); setQ(""); setBud(MAX); setN(PAGE_SIZE); };
  const pickArea = (a: string) => { clear(); setArea(a); document.getElementById("projects")?.scrollIntoView({ behavior: "smooth" }); };
  const top = cards.filter((c) => !c.illus && c.note === "").slice(0, 9);
  return (
    <div className="bg-transparent">
      <AvenloPageHeader
        eyebrow={`OFF-PLAN LAUNCHES · ${all.length} PROJECTS IN DUBAI`}
        title="New projects"
        italic="rising now"
        lead="The off-plan projects buyers in Dubai are choosing now, with films, floor plans in 3D, payment plans, brochures and presentations."
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Off-Plan Launches" }]}
        actions={<><BracketLink href="#projects" variant="light" size="md">See All Projects</BracketLink><BracketLink href="/calculators" variant="light" size="md">Payment Plan Calculator</BracketLink></>}
      />

      <Sections on="offplan" />
      <OrbitalShowcaseCarousel ariaLabel="Projects buyers choose most" items={top.map((c) => ({ title: c.name, developer: c.dev || c.area, status: c.handfact.split(",")[0].replace(" (advertised)", ""), tone: "launch" as const, specs: [c.area, c.planLine && `${c.planLine} payment plan`].filter(Boolean).join(" · "), href: cardHref(c), image: c.image.replace("s.webp", ".jpg"), priceTag: c.priceText }))} />

      <section id="projects" className="mx-auto max-w-[1260px] scroll-mt-24 px-4 py-12 sm:px-8">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {KINDS.map(([k, t]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => set(setKind)(k)} className={`min-h-[40px] cursor-pointer rounded-full px-5 py-2 text-xs font-medium transition-colors ${kind === k ? "bg-[#0e1925] text-white" : "border border-black/12 bg-white text-[#4a5768] hover:border-[#0e1925] hover:text-[#0e1925]"}`}>{t}</button>
          ))}
        </div>
        <div className="mt-8 rounded-2xl border border-white/80 bg-white/88 p-4 shadow-[0_14px_40px_rgba(12,56,96,0.08)] backdrop-blur-xl">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-5"><Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#546272]" /><input type="search" value={q} onChange={(e) => set(setQ)(e.target.value)} placeholder="Search a project, an area or a developer" aria-label="Search off-plan projects" className={`${FIELD} pl-10`} /></div>
            <select aria-label="Filter by developer" value={dev} onChange={(e) => set(setDev)(e.target.value)} className={`${FIELD} sm:col-span-4`}><option value="">All developers</option>{devs.map((d) => <option key={d}>{d}</option>)}</select>
            <select aria-label="Show first" value={sort} onChange={(e) => set(setSort)(e.target.value)} className={`${FIELD} sm:col-span-3`}><option value="s">Most sales first</option><option value="p">Lowest price first</option><option value="h">Earliest handover first</option></select>
          </div>
          <div className="mt-4 grid grid-cols-1 items-end gap-5 px-1 sm:grid-cols-12">
            <div className="sm:col-span-5"><RangeField id="bud" label="Budget up to" value={bud} min={500_000} max={MAX} step={100_000} display={bud >= MAX ? "Any price" : aed(bud)} onChange={set(setBud)} /></div>
            <div className="sm:col-span-4"><label htmlFor="by" className="text-xs font-medium text-[#334155]">Your name on links you copy (staff)</label><input id="by" value={by} maxLength={40} autoComplete="name" placeholder={WHO} onChange={(e) => { setBy(e.target.value); try { localStorage.setItem("by", cleanName(e.target.value)); } catch { /* private mode */ } }} className={`${FIELD} mt-1.5`} /></div>
            <div className="flex items-center justify-between gap-3 pb-2.5 text-xs text-[#4a5768] sm:col-span-3 sm:justify-end"><span aria-live="polite" className="font-medium text-[#0e1925] tabular-nums">{list.length} {list.length === 1 ? "project" : "projects"}</span>{kind || dev || area || q || bud < MAX ? <button type="button" onClick={clear} className="cursor-pointer font-medium text-[#0f4f78] underline underline-offset-4">Reset</button> : null}</div>
          </div>
          {area ? <p className="mt-2 px-1 text-xs text-[#334155]">Showing {area} only.</p> : null}
        </div>

        {list.length ? (
          <>
            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{list.slice(0, n).map((c) => <ProjectCard key={c.slug} c={c} by={cleanName(by)} copy />)}</div>
            {n < list.length ? (
              <div className="mt-10 flex flex-col items-center gap-2">
                <button type="button" onClick={() => setN((x) => x + PAGE_SIZE)} className="cursor-pointer rounded-full bg-[#0e1925] px-7 py-3 text-xs font-semibold uppercase tracking-[0.15em] text-white transition-colors hover:bg-[#1c75ab]">Load More Projects ({list.length - n} remaining)</button>
                <p className="text-xs text-[#546272]">Showing {n} of {list.length} releases</p>
              </div>
            ) : null}
          </>
        ) : (
          <div className="mt-12 rounded-2xl border border-white/80 bg-white/88 p-12 text-center shadow-[0_14px_40px_rgba(12,56,96,0.08)] backdrop-blur-xl">
            <h2 className="text-2xl font-medium tracking-[-0.03em] text-[#0e1925]">No project matches</h2>
            <p className="mt-2 text-sm text-[#4a5768]">Try a shorter word or a higher budget, or message us and we find it for you.</p>
            <button type="button" onClick={clear} className="mt-6 cursor-pointer rounded-full bg-[#0e1925] px-6 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-white">Reset Filters</button>
          </div>
        )}
        <div className="mt-10"><ListingDisclaimer variant="off-plan" /><p className="mt-3 px-1 text-xs leading-relaxed text-[#475569]">Sales and typical prices: Dubai Real Estate Data, based on Dubai Land Department open data to 28/12/2026. They are the middle of registered sales, not an offer. Payment plans are advertised plans, checked 30/12/2026 or 31/12/2026. Pictures are the developers’ images.</p></div>
      </section>

      <section className="border-t border-white/60 bg-white/24 py-20 backdrop-blur-[2px]"><div className="mx-auto max-w-[1260px] px-4 sm:px-8"><LogoCloudMarquee developers={logos} title="Developers on this page" subtitle="Open a developer to see its profile on our main website." /></div></section>

      <section className="bg-[#0b131e]/95 py-20 text-white backdrop-blur-xl">
        <div className="mx-auto max-w-[1260px] px-4 sm:px-8">
          <SectionEyebrow tone="dark">BROWSE BY AREA</SectionEyebrow>
          <SplitHeading tone="dark" primary="Off-plan launches" muted="by Dubai area" size="md" inline className="mt-4" />
          <HoverExpand className="mt-8" expandedFlex={4.2} collapsedFlex={1} items={areas.slice(0, 5).map((a) => ({ id: a.name, title: a.name, tag: `${a.n} PROJECTS`, description: a.from ? `Typical registered prices start around ${aed(a.from)}.` : undefined, image: a.image, href: `/./?area=${encodeURIComponent(a.name)}` }))} />
          <div className="mt-8 flex flex-wrap gap-2.5">
            {areas.map((a) => <button key={a.name} type="button" onClick={() => pickArea(a.name)} className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-white/[0.08] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white hover:text-[#0e1925]"><span>{a.name}</span><span className="font-mono text-[11px] opacity-75">{a.n}</span></button>)}
          </div>
        </div>
      </section>
      <Suspense><AreaFromLink pick={pickArea} /></Suspense>
      <CtaBanner />
    </div>
  );
}

/** Opens the list on one area when the address says ?area=. */
function AreaFromLink({ pick }: { pick: (a: string) => void }) {
  const area = useSearchParams().get("area");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (area) pick(area); }, [area]);
  return null;
}

"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, Link2 } from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { usePrefs } from "@/lib/prefs";
import { NO_PIC, type Card } from "./types";

export const cardHref = (c: Pick<Card, "slug" | "live">) => (c.live ? `/./new/?p=${c.slug}` : `/./${c.slug}/`);

/** The off-plan card of the main website, with the price and a button that copies the link under the staff member's name. */
export function ProjectCard({ c, by, copy }: { c: Card; by?: string; copy?: boolean }) {
  const { notify } = usePrefs();
  const copyLink = async () => {
    const path = c.live ? `/new/?p=${c.slug}` : `/${c.slug}/`;
    const url = window.location.origin + path + (by ? `${c.live ? "&" : "?"}by=${encodeURIComponent(by)}` : "");
    try { await navigator.clipboard.writeText(url); notify(by ? `Link copied with the name ${by}` : "Link copied"); } catch { window.prompt("Copy this link", url); }
  };
  return (
    <SpotlightCard className="h-full">
      <Link href={cardHref(c)} className="group flex h-full flex-col">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#e4ecf3]">
          <img src={c.image} alt={c.title} loading="lazy" onError={(e) => { if (!e.currentTarget.src.endsWith(NO_PIC)) e.currentTarget.src = NO_PIC; }} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
          {c.note ? <span className="absolute right-3 bottom-3 left-3 w-fit rounded-full bg-[#0e1925]/84 px-3 py-1 text-[11px] text-white backdrop-blur-md">{c.note}</span> : null}
          <div className="absolute top-3.5 left-3.5 flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0e1925]/84 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.15em] text-white backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-[2px] bg-[#60c6f4]" aria-hidden="true" />{c.live ? "New" : "Off-Plan"}
            </span>
            {c.film ? <span className="rounded-full bg-[#60c6f4] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#08131f]">Film</span> : null}
          </div>
        </div>
        <div className="flex flex-1 flex-col justify-between p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              {c.logo ? <img src={c.logo} alt={c.dev} loading="lazy" className="h-6 w-auto max-w-[108px] object-contain" /> : <span className="truncate text-[11px] font-medium uppercase tracking-[0.16em] text-[#546272]">{c.dev || c.things}</span>}
              <span className="truncate text-[11px] text-[#546272]">{c.area}</span>
            </div>
            <h3 className="mt-3 text-[21px] font-medium tracking-[-0.03em] text-[#0e1925] transition-colors group-hover:text-[#1c75ab]">{c.name}</h3>
            <p className="mt-2 text-base font-semibold text-[#0e1925] tabular-nums">{c.priceText}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#475569]">{c.priceKind ? c.priceKind.charAt(0).toUpperCase() + c.priceKind.slice(1) : "Ask us for today’s price"}</p>
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
            <div className="flex flex-wrap gap-1.5">
              {[c.planLine && `${c.planLine} plan`, c.handfact.split(",")[0].replace(" (advertised)", "")].filter(Boolean).slice(0, 2).map((t) => <span key={t as string} className="rounded-full bg-[#eef4f9] px-2.5 py-1 text-[10.5px] font-medium text-[#334155]">{t}</span>)}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0e1925] group-hover:text-[#1c75ab]"><span>View</span><ArrowUpRight className="h-3.5 w-3.5" /></span>
          </div>
        </div>
      </Link>
      {copy ? <button type="button" onClick={copyLink} aria-label={`Copy the link to ${c.name}`} title="Copy link" className="absolute top-3 right-3 z-20 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/92 text-[#0e1925] shadow-md backdrop-blur-md transition-colors hover:bg-[#0e1925] hover:text-white"><Link2 className="h-4 w-4" /></button> : null}
    </SpotlightCard>
  );
}

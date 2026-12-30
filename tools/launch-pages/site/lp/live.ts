"use client";
/* Projects that staff add in SWK OS. The site asks its own address /live.json, which reads the OS. No answer means no extra projects. */
import { useEffect, useState } from "react";
import type { Project } from "./types";

type Feed = Partial<Project> & { slug: string; name: string };
export const full = (x: Feed): Project => ({
  title: x.name, dev: "", devSlug: null, logo: null, area: "Dubai", kind: "Apartment", things: "Homes", say: "", intro: "", tagline: "", sales: 0, total: null, unitsWord: "Homes", built: null, builtAsOf: null,
  hand: null, handfact: "To be confirmed", price: 0, priceText: "Price on request", priceKind: "", priceNote: "", start: null, few: [], prices: [], units: [], homes: [], plan: [], planLine: "", alt: "", months: 0, own: -1,
  amen: [], amenShared: null, pics: [], note: "", illus: false, plans: [], drive: [], geo: null, geoOwn: true, film: null, reel: null, secs: 0, map: null, files: [], related: [],
  notes: ["Prices, plans and dates come from the developer and can change without notice. Confirm them before you book."], ...x,
});
/** items: projects without a page of their own. off: listed projects that staff took out of SWK OS. */
export function useLive(): { items: Project[]; off: string[] } | null {
  const [list, setList] = useState<{ items: Project[]; off: string[] } | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/live.json").then((r) => r.json()).then((d) => on && setList({ items: d.items.filter((x: Feed) => x.slug && x.name).map(full), off: d.off })).catch(() => on && setList({ items: [], off: [] }));
    return () => { on = false; };
  }, []);
  return list;
}

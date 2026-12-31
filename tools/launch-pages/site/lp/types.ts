import { offPlanMessage, type OffPlanFacts } from "./offplan-message";

export type Home = { k: string; name: string; sqft: number | null; word?: string; size?: string; price: number | null; sales: number | null; plan: string; d3: string; sheet: string | null; schedule?: { t: string; p: string; a: number }[] };
export type Unit = { name: string; cat: string; lvl: string; area: [number, number]; views: string[]; feat: string[]; price: number; img: string };
export type Project = {
  slug: string; name: string; title: string; dev: string; devSlug: string | null; logo: string | null; area: string; kind: string; things: string;
  city?: string; adv?: boolean; checked?: string; say: string; intro: string; tagline: string; sales: number; total: number | null; unitsWord: string; built: number | null; builtAsOf: string | null;
  hand: { iso: string; text: string; src: string } | null; handfact: string; price: number; priceText: string; priceKind: string; priceNote: string; start: number | null;
  few: string[]; prices: { unit: string; price: number; sqft: number | null; psf: number | null; sales: number }[]; units: Unit[]; homes: Home[];
  plan: { l: string; p: number; k: string }[]; planLine: string; alt: string; months: number; own: number; amen: [string, string[]][]; amenShared: string | null;
  pics: [string, string][]; note: string; illus: boolean; plans: { name: string; sqft: number | null; img: string }[]; drive: { n: string; m: number; k: number }[]; geo: [number, number] | null; geoOwn: boolean;
  film: string | null; reel: string | null; secs: number; map: [string, string] | null; files: { url: string; name: string; text: string; size: string; thumb: string }[]; notes: string[]; related: string[]; custom?: boolean; facts?: OffPlanFacts;
};
/** Shown when staff added a project without a photo, or a photo cannot be opened. */
export const NO_PIC = "/no-picture.webp";
export type Card = Pick<Project, "slug" | "name" | "title" | "dev" | "devSlug" | "logo" | "area" | "kind" | "things" | "price" | "priceText" | "priceKind" | "planLine" | "handfact" | "sales" | "built" | "illus"> & { image: string; iso: string; film: boolean; live?: boolean; say: string; note: string; facts?: OffPlanFacts };
export const toCard = (p: Project): Card => ({
  slug: p.slug, name: p.name, title: p.title, dev: p.dev, devSlug: p.devSlug, logo: p.logo, area: p.area, kind: p.kind, things: p.things, price: p.price, priceText: p.priceText, priceKind: p.priceKind,
  planLine: p.planLine, handfact: p.handfact, sales: p.sales, built: p.built, illus: p.illus, image: p.pics[0]?.[0] ?? NO_PIC, iso: p.hand?.iso ?? "9999", film: !!p.film, note: p.note === "Developer’s image" ? "" : p.note, say: p.say || p.intro, facts: p.facts,
});
export const aed = (n: number) => `AED ${Math.round(n).toLocaleString("en-US")}`;
export const WHO = "Shabib Siraj";
/** The link of a project and the message that goes with it. Always this site's own address, also on a test copy. by: the member of staff who shares. */
export const shareText = (p: Pick<Card, "slug" | "title" | "live" | "facts">, by = "") => {
  const live = p.live ?? p.slug.startsWith("os-"), url = `https://projects.swk.properties${live ? `/new/?p=${p.slug}` : `/${p.slug}/`}${by ? `${live ? "&" : "?"}by=${encodeURIComponent(by)}` : ""}`;
  return p.facts ? offPlanMessage(p.facts, url, { name: by || WHO, phone: "+971 55 155 4680", email: "info@swkpropertiesuae.com" }) : `${p.title}\n${url}`;
};
export const WA = "https://wa.me/971551554680";

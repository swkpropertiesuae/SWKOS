"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Check, Download, MapPin, Phone, Play, Send, Share2, ShieldCheck } from "lucide-react";
import { AvenloPageHeader } from "@/components/avenlo/page-header";
import { BracketLink } from "@/components/avenlo/bracket-button";
import { BlurReveal, SectionEyebrow, SplitHeading } from "@/components/avenlo/motion";
import { BorderBeam } from "@/components/ui/border-beam";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { RangeField } from "@/components/investor/ui";
import { EnquiryForm } from "@/components/site/enquiry-form";
import { ListingDisclaimer } from "@/components/site/listing-disclaimer";
import { WhatsAppIcon } from "@/components/site/whatsapp-icon";
import { usePrefs } from "@/lib/prefs";
import { SITE } from "@/lib/swk";
import { aed, shareText, type Card, type Home, type Project } from "./types";
import { useAsk, useBy, Who } from "./who";
import { ProjectCard } from "./project-card";

const CARD = "rounded-2xl border border-white/80 bg-white/88 backdrop-blur-xl shadow-[0_14px_40px_rgba(12,56,96,0.08)]";
const LABEL = "text-[11px] font-medium uppercase tracking-[0.18em] text-[#546272]";
const EASE = [0.22, 1, 0.36, 1] as const;
const pill = (on: boolean) =>
  `cursor-pointer rounded-full px-5 py-2.5 text-xs font-medium transition-colors ${on ? "bg-[#0e1925] text-white" : "border border-black/12 bg-white text-[#4a5768] hover:text-[#0e1925]"}`;
const Section = ({ id, tint, children }: { id?: string; tint?: boolean; children: React.ReactNode }) => (
  <section id={id} className={`scroll-mt-24 ${tint ? "border-y border-white/60 bg-white/24 backdrop-blur-[2px] py-16" : "py-16"}`}>
    <div className="mx-auto max-w-[1260px] px-4 sm:px-8">{children}</div>
  </section>
);

function Film({ p }: { p: Project }) {
  const [on, setOn] = useState(false);
  const phone = on && window.matchMedia("(max-width:767px)").matches && p.reel;
  const poster = p.pics[1]?.[1] ?? p.pics[0]?.[1];
  return (
    <div id="film" className="scroll-mt-28 overflow-hidden rounded-2xl border border-white/80 bg-[#08131f] shadow-[0_18px_48px_rgba(12,56,96,0.14)]">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 text-white">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#60c6f4]">PROJECT FILM</span>
        <span className="text-[11px] text-white/70">{p.secs ? `${p.secs} seconds, with music and narration` : "With music"}</span>
      </div>
      <div className={`relative w-full bg-black ${phone ? "aspect-[9/16]" : "aspect-[16/9]"}`}>
        {on ? (
          <video src={phone || p.film!} poster={poster} controls autoPlay playsInline className="h-full w-full" aria-label={`Film about ${p.name}`} />
        ) : (
          <button type="button" onClick={() => setOn(true)} aria-label={`Play the film about ${p.name}`} className="group relative block h-full w-full cursor-pointer text-left">
            <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />
            <span className="absolute inset-0 bg-[#060f1a]/45 transition-colors group-hover:bg-[#060f1a]/30" />
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
              <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#60c6f4] text-[#08131f] shadow-[0_14px_34px_rgba(96,198,244,0.45)] transition-transform duration-200 group-hover:scale-105 group-hover:bg-white">
                <Play className="h-6 w-6 translate-x-0.5 fill-current" />
              </span>
              <span className="rounded-full bg-[#08131f]/80 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] backdrop-blur-md">Play the film</span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

function Homes({ p, ask, onPick }: { p: Project; ask: (t: string) => string; onPick: (h: Home) => void }) {
  const [i, setI] = useState(0);
  const [view, setView] = useState<"d3" | "plan">("d3");
  const still = useReducedMotion();
  const h = p.homes[i];
  const book = p.plan.find((x) => x.k === "book");
  const facts: [string, string][] = [];
  if (h.sqft || h.size) facts.push([h.sqft ? h.word ?? "Typical size" : "Size", h.size ?? `${h.sqft!.toLocaleString("en-US")} sq ft`]);
  if (h.price) facts.push([p.custom ? "Launch price" : p.adv ? "Start price" : "Registered price", aed(h.price)]);
  if (h.price && book) facts.push([`On booking, ${book.p}%`, aed((h.price * book.p) / 100)]);
  if (h.sales) facts.push(["Registered sales", h.sales.toLocaleString("en-US")]);
  facts.push(["Handover", p.handfact]);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <SectionEyebrow>FLOOR PLANS &amp; PRICES</SectionEyebrow>
          <SplitHeading primary={p.kind === "Office" ? "Step inside the office" : "Step inside your home"} muted="from plan to 3D" size="md" inline className="mt-4" />
        </div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Home types">
          {p.homes.map((x, n) => (
            <button key={x.k} type="button" role="tab" aria-selected={n === i} onClick={() => setI(n)} className={pill(n === i)}>{x.name}</button>
          ))}
        </div>
      </div>
      <div className={`${CARD} mt-8 grid grid-cols-1 overflow-hidden lg:grid-cols-12`} role="tabpanel">
        <div className="relative min-h-[300px] bg-gradient-to-br from-white via-[#eaf6fd] to-[#c9e9fa] lg:col-span-8">
          <div className="relative aspect-[4/3] w-full sm:aspect-[16/10]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.img
                key={h[view]}
                src={h[view]}
                alt={view === "d3" ? `${h.name} at ${p.name}, cut open to show the rooms in 3D` : `${h.name} at ${p.name}, floor plan`}
                initial={still ? false : { opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={still ? undefined : { opacity: 0, scale: 1.01 }}
                transition={{ duration: 0.36, ease: EASE }}
                className={`absolute inset-0 h-full w-full ${p.custom ? (view === "d3" ? "object-cover" : "bg-[#0a0a0f] object-contain") : view === "d3" ? "object-contain p-3 pt-14 sm:p-6 sm:pt-12" : "bg-white object-contain p-4 pt-16 sm:p-8 sm:pt-14"}`}
              />
            </AnimatePresence>
          </div>
          <div className="absolute top-4 left-4 inline-flex rounded-full border border-black/10 bg-white/92 p-1 shadow-sm backdrop-blur-md" role="group" aria-label="View">
            {([["d3", "3D"], ["plan", "Plan"]] as const).map(([k, t]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`min-h-[36px] cursor-pointer rounded-full px-5 text-xs font-semibold transition-colors ${view === k ? "bg-[#0e1925] text-white" : "text-[#0e1925] hover:bg-[#eaf6fd]"}`}>{t}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-col p-6 sm:p-8 lg:col-span-4">
          <h3 className="text-2xl font-medium tracking-[-0.03em] text-[#0e1925]">{h.name}</h3>
          <dl className="mt-4 divide-y divide-black/[0.08] text-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[#4a5768]">{k}</dt>
                <dd className="text-right font-medium text-[#0e1925] tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {!h.price ? <p className="mt-3 text-sm leading-relaxed text-[#334155]">Too few registered sales for a fair price. Ask us for the developer’s price today.</p> : null}
          <div className="mt-auto flex flex-wrap gap-3 pt-6">
            <a href={ask(`I am looking at ${p.title}. Please send me the price and the available units for: ${h.name}.`)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#0e1925] px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-white hover:bg-[#1c75ab]">
              <WhatsAppIcon className="h-4 w-4 text-[#60c6f4]" /> Ask about it
            </a>
            {h.price && p.plan.length ? (
              <a href="#payment" onClick={() => onPick(h)} className="inline-flex items-center rounded-full border border-black/12 bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-[#0e1925] hover:bg-[#f4f8fb]">See payments</a>
            ) : null}
          </div>
          {h.sheet ? (
            <a href={h.sheet} download={`${p.name} ${h.name}.webp`} className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4f78] underline underline-offset-4"><Download className="h-3.5 w-3.5" /> Save this plan as a picture</a>
          ) : null}
        </div>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-[#475569]">
        {p.custom ? "Plans and 3D views follow the developer’s layouts. " : `Typical ${p.kind === "Office" ? "office" : "home"} layouts drawn by SWK Properties at the sizes ${p.adv ? "advertised" : "sold"} here, not the developer’s plan. Finishes and furniture are illustrations. `}
        {p.priceNote}
      </p>
    </>
  );
}

function Units({ p, ask }: { p: Project; ask: (t: string) => string }) {
  const cats = [["all", "All homes"], ["studio", "Studios"], ["1", "1 bedroom"], ["2", "2 bedrooms"], ["3", "3 bedrooms"], ["ph", "Penthouses"]].filter(([k]) => k === "all" || p.units.some((u) => u.cat === k));
  const hi = Math.ceil(Math.max(...p.units.map((u) => u.price)) / 1e5) * 1e5, lo = Math.floor(Math.min(...p.units.map((u) => u.price)) / 1e5) * 1e5;
  const [cat, setCat] = useState("all");
  const [bud, setBud] = useState(hi);
  const list = p.units.filter((u) => (cat === "all" || u.cat === cat) && u.price <= bud);
  return (
    <div className={`${CARD} mt-10 p-6 sm:p-8`}>
      <p className={LABEL}>DEVELOPER PRICE LIST</p>
      <div className="mt-5 grid gap-6 lg:grid-cols-12">
        <div className="flex flex-wrap gap-2 lg:col-span-8">{cats.map(([k, t]) => <button key={k} type="button" aria-pressed={cat === k} onClick={() => setCat(k)} className={pill(cat === k)}>{t}</button>)}</div>
        <div className="lg:col-span-4"><RangeField id="bud" label="Budget up to" value={bud} min={lo} max={hi} step={50000} display={aed(bud)} onChange={setBud} /></div>
      </div>
      <ul className="mt-6 divide-y divide-black/[0.08]">
        {list.map((u, n) => (
          <li key={n} className="grid grid-cols-[84px_1fr] items-center gap-4 py-4 sm:grid-cols-[96px_1.3fr_1.2fr_1fr_auto]">
            <a href={u.img} target="_blank" rel="noopener" aria-label={`Open the floor plan of ${u.name}`} className="overflow-hidden rounded-xl border border-black/[0.06] bg-white"><img src={u.img} alt="" loading="lazy" className="h-20 w-full object-contain transition-transform duration-500 hover:scale-105" /></a>
            <div><p className="text-sm font-medium text-[#0e1925]">{u.name}</p><p className="mt-0.5 text-xs text-[#4a5768]">{[u.views.join(", ") + " view", u.lvl].filter(Boolean).join(", ")}</p></div>
            <p className="col-start-2 text-xs text-[#4a5768] sm:col-start-auto">{u.area[0] === u.area[1] ? u.area[0].toLocaleString("en-US") : `${u.area[0].toLocaleString("en-US")} to ${u.area[1].toLocaleString("en-US")}`} sq ft<br />{u.feat.join(", ")}</p>
            <p className="col-start-2 text-sm font-semibold text-[#0e1925] tabular-nums sm:col-start-auto">{aed(u.price)}</p>
            <a href={ask(`I am looking at ${p.title}. Is this home still available: ${u.name}, ${aed(u.price)}?`)} target="_blank" rel="noopener noreferrer" className="col-start-2 justify-self-start rounded-full border border-black/12 bg-white px-4 py-2 text-xs font-medium text-[#0e1925] hover:bg-[#0e1925] hover:text-white sm:col-start-auto">Ask</a>
          </li>
        ))}
      </ul>
      {list.length ? null : <p className="py-6 text-sm text-[#334155]">Nothing at this price here. Ask us for similar projects.</p>}
    </div>
  );
}

/** Outside Dubai the 4% fee of the Dubai Land Department does not apply. */
const outside = (p: Project) => (p.city && p.city !== "Dubai" ? `The land department of ${p.city} adds its registration fee. Ask us for today’s rate.` : "");
const SHADE: Record<string, string> = { book: "#0e1925", mid: "#1c75ab", hand: "#60c6f4", after: "#b9e4f9" };

function Payment({ p, home, setHome, ask }: { p: Project; home: Home | null; setHome: (h: Home | null) => void; ask: (t: string) => string }) {
  const priced = p.homes.filter((h) => h.price);
  const base = home?.price ?? priced[0]?.price ?? p.start ?? 1_000_000;
  const [own, setOwn] = useState<number | null>(null);
  const price = own ?? base;
  const max = Math.max(5_000_000, Math.ceil((Math.max(base, ...priced.map((h) => h.price!)) * 1.5) / 1e6) * 1e6);
  const cur = home ?? priced[0];
  const sched = own === null && cur?.schedule;
  return (
    <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className={`${CARD} space-y-6 p-6 sm:p-8 lg:col-span-5`}>
        {priced.length ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Home">
            {priced.map((h) => <button key={h.k} type="button" aria-pressed={own === null && h === cur} onClick={() => { setHome(h); setOwn(null); }} className={pill(own === null && h === cur)}>{h.name}</button>)}
          </div>
        ) : null}
        <RangeField id="price" label="Price of the home" value={price} min={200_000} max={max} step={10_000} display={aed(price)} onChange={setOwn} />
        <div>
          <div className="flex h-3 overflow-hidden rounded-full" role="img" aria-label={p.plan.map((s) => `${s.p}% ${s.l}`).join(", ")}>
            {p.plan.map((s, n) => <motion.span key={n} initial={{ width: 0 }} whileInView={{ width: `${s.p}%` }} viewport={{ once: true }} transition={{ duration: 0.8, delay: n * 0.12, ease: EASE }} style={{ background: SHADE[s.k] }} />)}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#334155]">
            {p.plan.map((s, n) => <li key={n} className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: SHADE[s.k] }} />{s.p}% {s.l.charAt(0).toLowerCase() + s.l.slice(1)}</li>)}
          </ul>
        </div>
        <dl className="divide-y divide-black/[0.08] border-t border-black/[0.08] text-sm">
          {outside(p) ? <p className="py-3 leading-relaxed text-[#4a5768]">{outside(p)}</p> : <><div className="flex justify-between gap-4 py-3"><dt className="text-[#4a5768]">Dubai Land Department fee, 4%</dt><dd className="font-medium tabular-nums">{aed(price * 0.04)}</dd></div>
          <div className="flex justify-between gap-4 py-3"><dt className="font-medium text-[#0e1925]">Price and fee together</dt><dd className="font-semibold tabular-nums">{aed(price * 1.04)}</dd></div></>}
        </dl>
      </div>
      <div className="relative overflow-hidden rounded-2xl bg-[#0e1925] p-6 text-white shadow-[0_24px_64px_rgba(8,25,44,0.32)] sm:p-8 lg:col-span-7">
        <BorderBeam duration={9} borderWidth={1.25} colorFrom="#2a92ce" colorMid="#60c6f4" colorTo="#ffffff" />
        <ol className="relative divide-y divide-white/[0.12]">
          {sched
            ? sched.map((s, n) => <li key={n} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-3 sm:grid-cols-[1fr_90px_130px]"><span className="text-sm text-white">{s.t}</span><span className="text-xs text-[#9dd8f7] sm:text-right">{s.p}</span><span className="col-span-2 text-sm font-semibold tabular-nums sm:col-span-1 sm:text-right">{aed(s.a)}</span></li>)
            : p.plan.map((s, n) => (
                <li key={n} className="grid grid-cols-[72px_1fr] items-center gap-x-5 gap-y-1 py-5 sm:grid-cols-[96px_1fr_auto]">
                  <span className="text-[34px] font-medium leading-none tracking-[-0.04em] text-[#60c6f4]">{s.p}%</span>
                  <span><span className="block text-base font-medium">{s.l}</span>
                    {s.l === "On handover" && p.hand ? <span className="text-xs text-[#b6c6d8]">{p.hand.text}</span> : null}
                    {n === p.own && p.months > 1 ? <span className="text-xs text-[#b6c6d8]">About {aed((price * s.p) / 100 / p.months)} a month if spread evenly over {p.months} months</span> : null}</span>
                  <span className="col-start-2 text-lg font-semibold tabular-nums sm:col-start-auto">{aed((price * s.p) / 100)}</span>
                </li>
              ))}
        </ol>
        <a href={ask(`Please send me the current payment plan with dates for ${p.title}.`)} target="_blank" rel="noopener noreferrer" className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-[#0e1925] hover:bg-[#60c6f4]"><WhatsAppIcon className="h-4 w-4" /> Ask for the dates</a>
      </div>
    </div>
  );
}

export function ProjectView({ p, related }: { p: Project; related: Card[] }) {
  const { notify } = usePrefs();
  const by = useBy(), ask = useAsk();
  const [pic, setPic] = useState(0);
  const [home, setHome] = useState<Home | null>(null);
  const hero = useRef<HTMLDivElement>(null);
  const share = async () => {
    const text = shareText(p, by);
    try { if (navigator.share) await navigator.share({ title: p.title, text }); else { await navigator.clipboard.writeText(text); notify("Message and link copied"); } } catch { /* cancelled */ }
  };
  const faqs = [
    { q: `Where is ${p.name}?`, a: `${p.title} is in ${p.area}, ${p.city ?? "Dubai"}.${p.drive.length ? ` By road in clear traffic${p.geoOwn ? "" : ", from the middle of the area"}: ${p.drive.slice(0, 3).map((d) => `${d.m} minutes to ${d.n}`).join(", ")}.` : ""}` },
    { q: "What is the payment plan?", a: p.plan.length ? `${p.plan.map((s) => `${s.p}% ${s.l.charAt(0).toLowerCase() + s.l.slice(1)}`).join(", ")}. This is the advertised plan. ${p.alt} ${outside(p) || "The Dubai Land Department fee is 4% of the price."}` : "We found no published plan. Ask us and we get the current one from the developer." },
    { q: "When is handover?", a: p.hand?.src === "ready" ? (p.hand.text ? `The building was completed in ${p.hand.text}.` : "The building is completed and ready to move in.") : p.hand ? `${p.hand.src === "register" ? "The date on the Dubai register is" : "The advertised date is"} ${p.hand.text}.${p.built !== null ? ` ${p.built >= 1 ? `${Math.round(p.built)}% was built` : "Building had not started, or was under 1%,"} on ${p.builtAsOf}.` : ""} Dates can move.` : "The date is not confirmed. Ask us for the latest from the developer." },
    { q: "Can I buy from abroad?", a: `Yes. You can see the project by video call, choose the home, sign and pay from abroad. ${p.hand?.src === "ready" ? "Payments go to the seller named in the contract, never to an agent. We check the contract" : "Payments go to the project’s escrow account, never to an agent. We check the account"} with you before you pay.` },
  ];
  return (
    <div className="bg-transparent">
      <AvenloPageHeader
        eyebrow={[p.dev, p.area].filter(Boolean).join(" · ")}
        title={p.name}
        lead={[p.say, p.intro].filter(Boolean).join(" ")}
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Off-Plan", href: "/off-plan" }, ...(p.devSlug ? [{ label: p.dev, href: `/developers/${p.devSlug}` }] : []), { label: p.name }]}
        meta={<><span>{p.things}</span><span className="text-[#c8d3de]">·</span><span className="font-semibold text-[#0e1925]">{p.priceText}</span><span className="text-[#c8d3de]">·</span><span>{p.planLine ? `${p.planLine} payment plan` : p.handfact}</span></>}
        actions={
          <>
            {p.film ? <BracketLink href="#film" variant="light" size="md">Watch the Film</BracketLink> : null}
            {p.homes.length ? <BracketLink href="#homes" variant="light" size="md">Floor Plans &amp; Prices</BracketLink> : null}
            <BracketLink href={ask(`I am looking at ${p.title} in ${p.area}. Please send me today’s price list and the units still available.`)} external variant="light" size="md">WhatsApp</BracketLink>
            <button type="button" onClick={share} aria-label="Share this project" className="ml-1 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-black/12 bg-white text-[#0e1925] hover:bg-[#f4f8fb]"><Share2 className="h-4 w-4" /></button>
          </>
        }
      />

      <section className="mx-auto max-w-[1260px] px-4 py-10 sm:px-8 sm:py-14">
        <div ref={hero} className="relative scroll-mt-28 overflow-hidden rounded-2xl bg-[#eef4f9]">
          <img src={p.pics[pic]?.[1]} alt={p.note ? `${p.name}, ${p.note.charAt(0).toLowerCase() + p.note.slice(1)}` : p.name} fetchPriority="high" className="h-[340px] w-full object-cover sm:h-[520px] md:h-[620px]" />
          {p.note ? <span className="absolute bottom-4 left-4 rounded-full bg-[#0e1925]/82 px-3.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-md">{p.note}</span> : null}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[["Developer", p.dev || "On request"], ["Area", p.area], [p.priceKind ? p.priceKind.charAt(0).toUpperCase() + p.priceKind.slice(1) : "Price", p.priceText], ["Handover", p.handfact]].map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-white/80 bg-white/86 p-5 shadow-[0_14px_40px_rgba(12,56,96,0.08)] backdrop-blur-xl">
              <p className={LABEL}>{k}</p>
              <p className="mt-2 text-base font-medium tracking-[-0.02em] text-[#0e1925] sm:text-lg">{v}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[1260px] px-4 pb-12 sm:px-8">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {p.film || p.pics[1] ? <div className="lg:col-span-7">{p.film ? <BlurReveal><Film p={p} /></BlurReveal> : <BlurReveal><img src={p.pics[1][1]} alt="" className="aspect-[16/10] w-full rounded-2xl object-cover" /></BlurReveal>}</div> : null}
          <div className={p.film || p.pics[1] ? "lg:col-span-5" : "lg:col-span-12"}>
            <div className={`${CARD} space-y-5 p-6 sm:p-8`}>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#546272]">KEY PARTICULARS</p>
              <dl className="divide-y divide-black/[0.08] text-sm">
                {([["Developer", p.dev], ["Area", `${p.area}, ${p.city ?? "Dubai"}`], ["Type", p.things], p.total ? [`${p.unitsWord} in the project`, p.total.toLocaleString("en-US")] : null, p.sales ? ["Sales in 12 months", p.sales.toLocaleString("en-US")] : null, p.built !== null ? ["Built so far", `${p.built >= 1 ? `${Math.round(p.built)}%` : "Not started, or under 1%"}`] : null, ["Handover", p.handfact], p.planLine ? ["Payment plan", p.planLine] : null].filter((r) => r && r[1]) as [string, string][]).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 py-3"><dt className="text-[#546272]">{k}</dt><dd className="text-right font-medium text-[#0e1925]">{v}</dd></div>
                ))}
              </dl>
              {p.built !== null && p.built >= 1 ? <div className="h-2 overflow-hidden rounded-full bg-[#dee7ef]"><motion.div initial={{ width: 0 }} whileInView={{ width: `${p.built}%` }} viewport={{ once: true }} transition={{ duration: 0.9, ease: EASE }} className="h-full rounded-full bg-[#2a92ce]" /></div> : null}
              <div className="rounded-xl border border-black/[0.08] bg-white p-4 text-xs text-[#4a5768]">
                <div className="flex items-center gap-2 font-medium text-[#0e1925]"><ShieldCheck className="h-4 w-4 text-[#1c75ab]" /><span>RERA ORN {SITE.reraOrn}</span></div>
                <p className="mt-1.5 leading-relaxed">{p.built !== null ? `Construction progress is from the Dubai register on ${p.builtAsOf}. ` : ""}We check the {p.hand?.src === "ready" ? "seller and the contract" : "escrow account and the registration"} with you before you pay.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {p.homes.length ? <Section id="homes" tint><Homes p={p} ask={ask} onPick={setHome} />{p.units.length ? <Units p={p} ask={ask} /> : null}
        {p.plans.length ? (
          <div className="mt-10">
            <p className={LABEL}>FROM THE DEVELOPER</p>
            <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {p.plans.map((x, n) => <a key={n} href={x.img} target="_blank" rel="noopener" className="group overflow-hidden rounded-2xl border border-white/80 bg-white shadow-[0_14px_40px_rgba(12,56,96,0.08)]"><img src={x.img} alt={`${x.name} floor plan from the developer`} loading="lazy" className="h-60 w-full object-contain p-4 transition-transform duration-500 group-hover:scale-105" /><span className="block border-t border-black/[0.06] px-5 py-4 text-sm font-medium text-[#0e1925]">{x.name}{x.sqft ? <span className="block text-xs font-normal text-[#4a5768]">{x.sqft.toLocaleString("en-US")} sq ft in total</span> : null}</span></a>)}
            </div>
          </div>
        ) : null}</Section> : null}

      {p.plan.length ? <Section id="payment"><SectionEyebrow>PAYMENT PLAN</SectionEyebrow><SplitHeading primary="How you pay," muted="step by step" size="md" inline className="mt-4" /><Payment p={p} home={home} setHome={setHome} ask={ask} /><p className="mt-4 text-xs leading-relaxed text-[#475569]">{p.custom ? p.notes[0] : `Advertised plan${p.slug.startsWith("os-") ? "" : `, checked ${p.checked ?? "30/12/2026"}`}. ${p.alt} The developer sets the exact dates.`}</p></Section> : null}

      {p.pics.length > 1 ? (
        <Section tint>
          <SectionEyebrow>GALLERY</SectionEyebrow>
          <SplitHeading primary="A look around," muted="before you visit" size="md" inline className="mt-4" />
          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
            {p.pics.map(([s], i) => (
              <button key={s} type="button" aria-label={`View picture ${i + 1} of ${p.name}`} onClick={() => { setPic(i); hero.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className={`group cursor-pointer overflow-hidden rounded-2xl border transition-all ${pic === i ? "border-[#0e1925] ring-2 ring-[#0e1925]/20" : "border-black/[0.06]"}`}>
                <img src={s} alt={`${p.name}, picture ${i + 1}`} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-[#475569]">{p.note ? `${p.note}. ` : ""}The finished building can be different.</p>
        </Section>
      ) : null}

      {p.amen.length ? (
        <Section>
          <SectionEyebrow>AMENITIES &amp; FEATURES</SectionEyebrow>
          <SplitHeading primary="Everything included" muted={p.amenShared ? "in the community" : "in the project"} size="md" inline className="mt-4" />
          <div className="mt-8 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            {p.amen.flatMap(([, v]) => v).map((x) => <div key={x} className="flex items-center gap-3 rounded-xl border border-black/[0.06] bg-[#f4f8fb] px-3 py-3 text-[13px] text-[#0e1925] sm:px-4 sm:py-3.5 sm:text-sm"><Check className="h-4 w-4 shrink-0 text-[#1c75ab]" /><span>{x}</span></div>)}
          </div>
        </Section>
      ) : null}

      {p.map ? (
        <section id="location" className="scroll-mt-24 bg-[#0b131e]/95 py-16 text-white backdrop-blur-xl sm:py-20">
          <div className="mx-auto max-w-[1260px] px-4 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div><SectionEyebrow tone="dark">LOCATION</SectionEyebrow><SplitHeading tone="dark" primary={p.area} muted="and what is close" size="md" inline className="mt-4" /></div>
              {p.geo ? <BracketLink href={`https://www.google.com/maps/search/?api=1&query=${p.geo[0]},${p.geo[1]}`} external variant="white" size="sm">Open in Google Maps</BracketLink> : null}
            </div>
            <BlurReveal className="relative mt-8 overflow-hidden rounded-2xl border border-white/[0.12]">
              <picture><source media="(max-width:767px)" srcSet={p.map[1]} /><img src={p.map[0]} alt={`Map of ${p.city ?? "Dubai"} with ${p.name} in ${p.area} and drive times`} loading="lazy" className="w-full" /></picture>
            </BlurReveal>
            <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {p.drive.slice(0, 8).map((d) => <li key={d.n} className="flex items-center gap-3 rounded-xl border border-white/[0.12] bg-white/[0.06] px-4 py-3.5"><MapPin className="h-4 w-4 shrink-0 text-[#60c6f4]" /><span className="min-w-0 text-sm"><b className="block font-semibold text-white">{d.m} min</b><span className="block text-xs text-[#c8d6e3]">{d.n}</span></span></li>)}
            </ul>
          </div>
        </section>
      ) : null}

      {p.files.length ? (
        <Section id="downloads">
          <SectionEyebrow>DOWNLOADS</SectionEyebrow>
          <SplitHeading primary="Take it with you," muted="film, poster, brochure and plan" size="md" inline className="mt-4" />
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {p.files.map((f) => (
              <SpotlightCard key={f.url}>
                <a href={f.url} download={`${p.name} ${f.name.toLowerCase()}.${f.url.split(".").pop()}`} className="group flex h-full flex-col">
                  <span className="block h-52 w-full overflow-hidden bg-[#dcebf6]"><img src={f.thumb} alt="" loading="lazy" className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.04]" /></span>
                  <span className="flex flex-1 items-start justify-between gap-4 p-6"><span><span className="block text-[19px] font-medium tracking-[-0.03em] text-[#0e1925] group-hover:text-[#1c75ab]">{f.name}</span><span className="mt-1.5 block text-xs leading-relaxed text-[#475569]">{f.text}. {f.size}</span></span><span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0e1925] text-white transition-colors group-hover:bg-[#1c75ab]"><Download className="h-4 w-4" /></span></span>
                </a>
              </SpotlightCard>
            ))}
          </div>
        </Section>
      ) : null}

      <Section id="enquire" tint>
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-white/20 bg-gradient-to-br from-[#0b1929] via-[#0f253c] to-[#0e1925] p-6 text-white shadow-[0_24px_64px_rgba(8,25,44,0.32)] sm:p-8">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9dd8f7]">YOUR CONTACT</p>
              <p className="mt-3 text-3xl font-medium tracking-[-0.03em]"><Who /></p>
              <a href={`tel:${SITE.phoneRaw}`} className="mt-1 inline-block text-xl font-medium text-[#60c6f4] tabular-nums hover:text-white">055 155 4680</a>
              <p className="mt-3 text-sm text-[#c8d6e3]">SWK Properties LLC, RERA ORN {SITE.reraOrn}. 25th Floor, Al Saqr Business Tower, Sheikh Zayed Road, Dubai.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href={ask(`I am looking at ${p.title} in ${p.area}. Please send me today’s price list and the units still available.`)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-[#0e1925] hover:bg-[#60c6f4]"><WhatsAppIcon className="h-4 w-4" /> WhatsApp</a>
                <a href={`tel:${SITE.phoneRaw}`} className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-white hover:bg-white/10"><Phone className="h-4 w-4" /> Call</a>
                <button type="button" onClick={share} className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/30 px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-white hover:bg-white/10"><Send className="h-4 w-4" /> Share</button>
              </div>
            </div>
            <div className={`${CARD} space-y-5 p-6 sm:p-8`}>
              <div><p className={LABEL}>QUESTIONS BUYERS ASK</p><h2 className="mt-1.5 text-2xl font-medium tracking-[-0.025em] text-[#0e1925]">About {p.name}</h2></div>
              <div className="divide-y divide-black/[0.07]">
                {faqs.map((x) => (
                  <details key={x.q} className="group py-3.5 first:pt-0 last:pb-0">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-[#0e1925]"><span>{x.q}</span><span className="text-base leading-none text-[#2a92ce] transition-transform group-open:rotate-45">+</span></summary>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#4a5768]">{x.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
          <div className="lg:sticky lg:top-28 lg:col-span-6">
            <EnquiryForm context="brochure" heading={`Ask about ${p.name}`} subheading="We send you today’s prices, the units still available and the payment dates." propertyTitle={p.title} community={p.area} developer={p.dev || undefined} compact />
          </div>
        </div>
        <div className="mt-10 space-y-4"><ListingDisclaimer variant="off-plan" /><p className="px-1 text-xs leading-relaxed text-[#475569]">{p.notes.join(" ")}</p></div>
      </Section>

      {related.length ? (
        <Section>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div><SectionEyebrow>RELATED RELEASES</SectionEyebrow><SplitHeading primary="Compare neighbouring" muted="launches" size="md" inline className="mt-4" /></div>
            <Link href="/off-plan" className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-[#0e1925] underline underline-offset-4 hover:text-[#1c75ab]"><span>All projects</span><ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{related.map((c) => <ProjectCard key={c.slug} c={c} />)}</div>
        </Section>
      ) : null}
    </div>
  );
}

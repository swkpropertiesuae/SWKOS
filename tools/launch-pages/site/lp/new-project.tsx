"use client";

import React, { useEffect, useState } from "react";
import { BracketLink } from "@/components/avenlo/bracket-button";
import { SectionEyebrow } from "@/components/avenlo/motion";
import { ProjectView } from "./project-view";
import { NO_PIC, toCard, type Project } from "./types";
import { useLive } from "./live";

export function NewProject() {
  const live = useLive();
  const [slug, setSlug] = useState("");
  useEffect(() => setSlug(new URLSearchParams(window.location.search).get("p") || ""), []);
  const found = live?.items.find((x) => x.slug === slug);
  const [p, setP] = useState<Project | null>(null);
  // staff can add a photo that a browser cannot open: only the ones that open are shown
  useEffect(() => {
    if (!found) return;
    const opens = (src: string) => new Promise<boolean>((done) => { const i = new Image(); i.onload = () => done(true); i.onerror = () => done(false); i.src = src; });
    let on = true;
    Promise.all(found.pics.map(([src]) => opens(src))).then((ok) => { const pics = found.pics.filter((_, n) => ok[n]); if (on) setP({ ...found, pics: pics.length ? pics : [[NO_PIC, NO_PIC]] }); });
    return () => { on = false; };
  }, [found]);
  if (p) return <ProjectView p={p} related={live!.items.filter((x) => x.slug !== p.slug).slice(0, 3).map((x) => ({ ...toCard(x), live: true }))} />;
  return (
    <section className="flex min-h-[75vh] items-center justify-center bg-white/20 px-4 py-24 backdrop-blur-[2px]" aria-live="polite">
      <div className="mx-auto max-w-2xl text-center">
        <SectionEyebrow align="center">{live && !found ? "NOT FOUND" : "ONE MOMENT"}</SectionEyebrow>
        <h1 className="mt-6 text-[34px] font-medium leading-[1.04] tracking-[-0.04em] text-[#0e1925] sm:text-[50px]">{live && !found ? "This project is no longer listed" : "Opening the project"}</h1>
        {live && !found ? <div className="mt-8 flex justify-center"><BracketLink href="/off-plan" variant="light" size="md">See All Projects</BracketLink></div> : null}
      </div>
    </section>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { BracketLink } from "@/components/avenlo/bracket-button";
import { SectionEyebrow } from "@/components/avenlo/motion";
import { ProjectView } from "./project-view";
import { toCard } from "./types";
import { useLive } from "./live";

export function NewProject() {
  const live = useLive();
  const [slug, setSlug] = useState("");
  useEffect(() => setSlug(new URLSearchParams(window.location.search).get("p") || ""), []);
  const p = live?.items.find((x) => x.slug === slug);
  if (p) return <ProjectView p={p} related={live!.items.filter((x) => x !== p).slice(0, 3).map((x) => ({ ...toCard(x), live: true }))} />;
  return (
    <section className="flex min-h-[75vh] items-center justify-center bg-white/20 px-4 py-24 backdrop-blur-[2px]" aria-live="polite">
      <div className="mx-auto max-w-2xl text-center">
        <SectionEyebrow align="center">{live ? "NOT FOUND" : "ONE MOMENT"}</SectionEyebrow>
        <h1 className="mt-6 text-[34px] font-medium leading-[1.04] tracking-[-0.04em] text-[#0e1925] sm:text-[50px]">{live ? "This project is no longer listed" : "Opening the project"}</h1>
        {live ? <div className="mt-8 flex justify-center"><BracketLink href="/off-plan" variant="light" size="md">See All Projects</BracketLink></div> : null}
      </div>
    </section>
  );
}

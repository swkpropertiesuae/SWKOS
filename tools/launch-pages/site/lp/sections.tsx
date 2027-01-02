"use client";
import React from "react";
import Link from "next/link";

const TABS = [["offplan", "Off-plan", "/off-plan"], ["secondary", "Secondary", "/./secondary/"]] as const;
/** The two parts of this site, on top of both lists. */
export function Sections({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="Kind of homes" className="mx-auto flex max-w-[1260px] justify-center px-4 py-8 sm:px-8">
      <div className="inline-flex rounded-full border border-black/10 bg-white/92 p-1 shadow-sm backdrop-blur-md">
        {TABS.map(([k, t, href]) => <Link key={k} href={href} aria-current={on === k ? "page" : undefined} className={`inline-flex min-h-[44px] items-center rounded-full px-7 text-sm font-semibold transition-colors ${on === k ? "bg-[#0e1925] text-white" : "text-[#0e1925] hover:bg-[#eef4f9]"}`}>{t}</Link>)}
      </div>
    </nav>
  );
}

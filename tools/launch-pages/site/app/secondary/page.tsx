import type { Metadata } from "next";
import { Suspense } from "react";
import { SecondaryView } from "@/lp/secondary-view";

const title = "Secondary homes in Dubai", description = "Resale homes in Dubai, ready and off-plan, with photos, floor plans and the asking price.";
export const metadata: Metadata = { title, description, openGraph: { title: `${title} | SWK Properties`, description, images: [{ url: "/og-default.jpg", width: 1200, height: 630 }] } };

/** Every resale home that staff put online in SWK OS; /secondary/?p=sec-<id> is the page of one. */
export default function Page() {
  return <Suspense><SecondaryView /></Suspense>;
}

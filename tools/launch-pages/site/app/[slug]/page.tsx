import type { Metadata } from "next";
import { notFound } from "next/navigation";
import data from "@/data/offplan.json";
import { ProjectView } from "@/lp/project-view";
import { toCard, type Project } from "@/lp/types";

const projects = data as unknown as Project[];
const get = (slug: string) => projects.find((p) => p.slug === slug);
type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => projects.map((p) => ({ slug: p.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = get((await params).slug)!;
  const title = `${p.title}, ${p.area}`, description = `${p.tagline} ${/^Ready/.test(p.handfact) ? p.handfact : `Handover: ${p.handfact}`}. Prices, 3D floor plans, payment plan, film and brochure.`;
  return { title, description, openGraph: { title, description, type: "website", url: `/${p.slug}/`, images: [{ url: `/${p.slug}/og.jpg`, width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", title, description, images: [`/${p.slug}/og.jpg`] } };
}

export default async function Page({ params }: Props) {
  const p = get((await params).slug);
  if (!p) notFound();
  return <ProjectView p={p} related={p.related.map(get).filter((x): x is Project => !!x).map(toCard)} />;
}

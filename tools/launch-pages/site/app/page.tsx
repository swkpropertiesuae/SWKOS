import data from "@/data/offplan.json";
import { ListView } from "@/lp/list-view";
import { toCard, type Project } from "@/lp/types";

const projects = data as unknown as Project[];
const logos = [...new Map(projects.filter((p) => p.logo && p.devSlug).map((p) => [p.devSlug!, { slug: p.devSlug!, name: p.dev, logo: p.logo! }])).values()];
const by = new Map<string, Project[]>();
for (const p of projects) by.set(p.area, [...(by.get(p.area) ?? []), p]);
const areas = [...by].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([name, l]) => ({ name, n: l.length, image: (l.find((p) => !p.illus) ?? l[0]).pics[0][0], from: Math.min(...l.map((p) => p.prices[0]?.price ?? Infinity)) })).map((a) => ({ ...a, from: Number.isFinite(a.from) ? a.from : 0 }));

export default function Page() {
  return <ListView cards={projects.map(toCard)} logos={logos} areas={areas} />;
}

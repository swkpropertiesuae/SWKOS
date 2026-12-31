"""Turns a copy of the main website into this site: keeps its layout, look and components, and swaps the pages.
Every replacement must match exactly once, so a change on the main website stops the build instead of breaking a page."""
import os,re,shutil,glob
B=os.environ['SITE_BUILD']+'/'; H=os.path.dirname(os.path.abspath(__file__))+'/'
def edit(f,*pairs):
    s=open(B+f).read()
    for a,b in pairs:
        assert s.count(a)==1,f'{f}: found {s.count(a)} times: {a[:70]}'
        s=s.replace(a,b)
    open(B+f,'w').write(s)
keep={'globals.css','layout.tsx','template.tsx','not-found.tsx'}
for f in os.listdir(B+'src/app'):
    if f not in keep: p=B+'src/app/'+f; shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
shutil.copytree(H+'app',B+'src/app',dirs_exist_ok=True); shutil.copytree(H+'lp',B+'src/lp',dirs_exist_ok=True); shutil.copy(H+'../../../src/shared/offplan-message.ts',B+'src/lp/offplan-message.ts')
s=open(B+'src/app/layout.tsx').read(); a=s.index('export const metadata: Metadata = {'); b=s.index('export default function RootLayout'); ic=s[s.index('  icons: {',a):s.index('  openGraph: {',a)]
s=s[:a]+'''export const metadata: Metadata = {
  metadataBase: new URL("https://projects.swk.properties"),
  title: { default: "New projects in Dubai | SWK Properties", template: "%s | SWK Properties" },
  description: "Off-plan projects in Dubai, each with a film, 3D floor plans, a payment plan, a brochure and a presentation.",
  robots: { index: false, follow: false },
'''+ic+'''  openGraph: { type: "website", siteName: SITE.name, title: "New projects in Dubai | SWK Properties", images: [{ url: "/og-default.jpg", width: 1200, height: 630 }] },
};

'''+s[b:]
s=re.sub(r'\s*<link rel="alternate"[^>]*/>','',s); s=re.sub(r'import \{ KEYWORDS, OG_DEFAULT, languageAlternates, organizationLd, websiteLd \}','import { organizationLd, websiteLd }',s); open(B+'src/app/layout.tsx','w').write(s)
edit('next.config.ts',('const nextConfig: NextConfig = {','const nextConfig: NextConfig = {\n  output: "export",\n  trailingSlash: true,\n  typescript: { ignoreBuildErrors: false },'),('  turbopack: {','  turbopack: {\n    root: __dirname,'))
s=open(B+'next.config.ts').read(); i=s.index('  async headers() {'); j=s.index('  turbopack: {'); s=s[:i]+s[j:]; s=re.sub(r'const securityHeaders = \[.*?\n\];\n','',s,flags=re.S); s=re.sub(r'const isDev = .*?\nconst cspValue = \[.*?\]\.join\("; "\);\n','',s,flags=re.S); open(B+'next.config.ts','w').write(s)
edit('tsconfig.json',('"exclude": [','"exclude": [\n    "scripts", "worker", "open-next.config.ts",'))
# the site's own link and address rules, in every component taken over from the main website
import glob
for f in glob.glob(B+'src/**/*.tsx',recursive=True):
    s=t=open(f).read()
    if f.endswith('lp/link.tsx'): continue
    t=t.replace('from "next/link"','from "@/lp/link"')
    if 'usePathname' in t: t=t.replace('from "next/navigation"','from "@/lp/navigation"')
    if t!=s: open(f,'w').write(t)
# old and typed addresses of the main website lead there
D=B+'deploy/'; os.makedirs(D,exist_ok=True)
paths=sorted({l.split('/')[2] for l in open(B+'app-files.txt').read().split('\n') if l.count('/')>2 and '[' not in l.split('/')[2]}-{'api','fonts'})
R=[r for p in paths for r in (f'/{p} https://www.swkpropertiesuae.com/{p} 302',f'/{p}/* https://www.swkpropertiesuae.com/{p}/:splat 302')]+[f'/{p} https://www.swkpropertiesuae.com/{p} 302' for p in ('feed.xml','llms.txt')]
open(D+'_redirects','w').write('\n'.join(R)+'\n')
for f in ('_worker.js','_routes.json'): shutil.copy(H+f,D+f)
shutil.copy(H+'../_headers',D+'_headers'); shutil.copy(H+'no-picture.webp',B+'public/no-picture.webp'); print('ready',len(R),'redirects')

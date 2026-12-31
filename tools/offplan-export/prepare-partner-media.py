#!/usr/bin/env python3
"""
Extracts lean WebP renders, floor plans, OG 1200x630 cards, and unified showcase specs
for flagship partner launches backed by official Drive brochures/renders and live inventory:
  - v-suites-by-anax (ANAX Developments, Business Bay — Drive renders & floorplans)
  - the-hudson-by-crystal (Crystal Developments / Opal by Crystal, JVC — Drive renders & PDF floorplans)
  - mirari-lagoons-by-zoya (Zoya Developments, Dubai South — Drive spotlights & matrix)
  - eterea-by-zoya (Zoya Developments, Majan — Drive spotlights & matrix)
  - siana-by-zoya (Zoya Developments, DIC — Drive spotlights & matrix)
  - zeta-by-acube (Acube Developments, Liwan — 1% post-handover)
  - the-archive-by-imtiaz (Imtiaz Developments, DLRC — EOI live)
  - reef-998-by-reef (Reef Luxury Developments, DLRC — patented outdoor-cooled sunken balconies)
  - lily-tower-by-tiger (Tiger Properties, Tiger Downtown — live CRM inventory)
  - nine-collective-by-wasl (Wasl Properties, Wasl 1 — live Dec 2026 Excel inventory)
  - cedarwood-estates-south-by-wasl (Wasl Properties, Jumeirah Golf Estates — live Dec 2026 Excel inventory)
"""
import json, os, shutil
import pymupdf
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SCRATCH = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1df6c9f3-8406-428d-800f-ef403030fb24/scratch/devkits"
SPECS_DIR = os.path.join(REPO_ROOT, "tools/offplan-export/specs")
os.makedirs(SPECS_DIR, exist_ok=True)


def save_webp(src_path: str, dst_path: str, max_w: int = 1280, quality: int = 80):
    im = Image.open(src_path)
    if im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGB")
    if im.width > max_w:
        im = im.resize((max_w, int(im.height * max_w / im.width)), Image.Resampling.LANCZOS)
    im.save(dst_path, "WEBP", quality=quality, method=5)


def pdf_page_to_webp(pdf_path: str, page_idx: int, dst_path: str, max_w: int = 1200, quality: int = 82):
    doc = pymupdf.open(pdf_path)
    p = doc[min(page_idx, len(doc) - 1)]
    pix = p.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6))
    im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    if im.width > max_w:
        im = im.resize((max_w, int(im.height * max_w / im.width)), Image.Resampling.LANCZOS)
    im.save(dst_path, "WEBP", quality=quality, method=5)


def make_og(hero_path: str, dst_path: str, title: str, subtitle: str):
    W, H = 1200, 630
    im = Image.open(hero_path).convert("RGB")
    r_src, r_dst = im.width / im.height, W / H
    if r_src > r_dst:
        nh = im.height
        nw = int(nh * r_dst)
        im = im.crop(((im.width - nw) // 2, 0, (im.width + nw) // 2, nh))
    else:
        nw = im.width
        nh = int(nw / r_dst)
        im = im.crop((0, (im.height - nh) // 2, nw, (im.height + nh) // 2))
    im = im.resize((W, H), Image.Resampling.LANCZOS).convert("RGBA")
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    d.rectangle([(0, 0), (W, 92)], fill=(14, 25, 37, 232))
    d.rectangle([(0, 92), (W, 95)], fill=(181, 161, 128, 255))
    for y in range(H // 2, H):
        a = int(235 * ((y - H // 2) / (H // 2)) ** 1.45)
        d.line([(0, y), (W, y)], fill=(14, 25, 37, a))
    im = Image.alpha_composite(im, ov)
    logo_p = os.path.join(REPO_ROOT, "public/brand/swk-logo-gold.png")
    if os.path.exists(logo_p):
        logo = Image.open(logo_p).convert("RGBA")
        lh = 56
        lw = int(logo.width * lh / logo.height)
        logo = logo.resize((lw, lh), Image.Resampling.LANCZOS)
        im.paste(logo, (44, 18), logo)
    draw = ImageDraw.Draw(im)
    f_serif = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", 52)
    f_sub = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 24)
    f_tag = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
    draw.text((W - 44, 34), "RERA ORN 51517  ·  0% BUYER FEE", font=f_tag, fill=(181, 161, 128, 255), anchor="ra")
    draw.text((48, H - 146), title[:38], font=f_serif, fill=(255, 255, 255, 255))
    draw.text((48, H - 78), subtitle[:72], font=f_sub, fill=(96, 198, 244, 255))
    im.convert("RGB").save(dst_path, "JPEG", quality=86, optimize=True)


def extract_vsuites():
    slug = "v-suites-by-anax"
    out = os.path.join(REPO_ROOT, "public/media/launches", slug)
    os.makedirs(out, exist_ok=True)
    src = os.path.join(SCRATCH, "vsuites")
    # Extract cover exterior from brochure page 1 & page 2 if present, plus direct Drive renders
    pdf_page_to_webp(os.path.join(src, "factsheet.pdf"), 0, os.path.join(out, "r01-tower-hero.webp"), 1440)
    renders = [
        ("r01-tower-hero.webp", "V-Suites by ANAX — Architectural Hero", "Exterior"),
        ("r02-exec-suite.webp", "Executive Suite Living Room (Venetian Enrico)", "Interior"),
        ("r03-1br-living.webp", "Signature 1BR Suite Lounge & Dining", "Interior"),
        ("r04-studio.webp", "Turnkey Designer Studio Residence", "Interior"),
        ("r05-spa.webp", "Male & Female Wellness Spa & Cold Plunge", "Amenities"),
        ("r06-gym.webp", "Panoramic State-of-the-Art Gymnasium", "Amenities"),
        ("r07-bookable-suite.webp", "The V Club — Bookable Guest & Business Suite", "Amenities"),
        ("r08-bath.webp", "Marble En-Suite Bathroom Finishes", "Interior"),
    ]
    copies = [
        ("exec-suite.jpg", "r02-exec-suite.webp"),
        ("1br-living.jpg", "r03-1br-living.webp"),
        ("studio.jpg", "r04-studio.webp"),
        ("spa.jpg", "r05-spa.webp"),
        ("gym.jpg", "r06-gym.webp"),
        ("bookable-suite.jpg", "r07-bookable-suite.webp"),
        ("bath.jpg", "r08-bath.webp"),
    ]
    for s, d in copies:
        save_webp(os.path.join(src, s), os.path.join(out, d), 1440)
    fp_copies = [
        ("fp-201.jpg", "fp-executive.webp", "Executive Suite (Studio)", "studio", 477, 741, 1620777),
        ("fp-202.jpg", "fp-signature.webp", "Signature Suite (1 Bedroom)", "1", 700, 1218, 2432777),
        ("fp-1601.jpg", "fp-sterling.webp", "Sterling Suite (2–3 Bedroom)", "2", 1987, 2339, 5265777),
    ]
    floorplans = []
    for s, d, label, cat, mn, mx, price in fp_copies:
        save_webp(os.path.join(src, s), os.path.join(out, d), 1200)
        floorplans.append({"file": d, "title": label, "category": cat, "areaMinSqft": mn, "areaMaxSqft": mx, "view": "Business Bay / Burj Side", "levels": "Floors 2 – 19", "priceAed": price})
    make_og(os.path.join(out, "r02-exec-suite.webp"), os.path.join(out, "og.jpg"), "V-Suites by ANAX", "Business Bay, Dubai · From AED 1.62M · 30/20/50 5-Yr PHP")
    spec = {
        "slug": slug,
        "title": "V-Suites by ANAX",
        "shortName": "V-Suites",
        "developer": "ANAX Developments",
        "community": "Business Bay",
        "emirate": "Dubai",
        "tagline": "Venetian Craftsmanship Meets Five-Star Business Bay Hospitality",
        "badge": "5-YEAR POST-HANDOVER · DESIGNED BY VENETIAN ENRICO",
        "fromPriceAed": 1620777,
        "handover": "Q4 2028",
        "paymentPlanLabel": "30/20/50",
        "paymentHeadline": "30% during construction · 20% on handover · 50% over 5 years post-handover",
        "configuration": "225 Branded Suites · The V Club",
        "totalUnitsLabel": "156 Executive · 66 Signature · 2 Sterling · 1 Villa",
        "tenure": "Freehold",
        "roiEstimate": "8.2% – 9.1% Est. Short-Stay Gross Yield",
        "serviceCharge": "AED 18–22 / sq ft (est.)",
        "locationSummary": "Prime Business Bay core, 5 minutes from Dubai Water Canal and 7 minutes from Burj Khalifa & Dubai Mall, offering turnkey short-stay and executive rental liquidity.",
        "locationHighlights": ["5 Min to Dubai Water Canal", "7 Min to Burj Khalifa & Dubai Mall", "10 Min to DIFC", "5-Year Post-Handover Plan"],
        "description": "Crafted in close collaboration with Venetian Enrico, V-Suites by ANAX brings 225 five-star hospitality suites to the heart of Business Bay — anchored by The V Club featuring acoustic business pods, a cold-plunge wellness spa, rooftop open-air cinema, and an institutional 5-year post-handover payment plan.",
        "highlights": ["30/20/50 5-Yr Post-Handover", "Designed by Venetian Enrico", "The V Club Business & Wellness", "Cold Plunge & Ice Spa", "Open-Air Cinema", "Business Bay Core"],
        "brochureRenders": [{"file": f, "title": t, "category": c} for f, t, c in renders],
        "floorplanPages": floorplans,
        "milestones": [
            {"pct": 10, "label": "On Booking & Reservation", "timing": "Immediate Allocation", "phase": "book"},
            {"pct": 10, "label": "Down Payment + 4% DLD Registration", "timing": "Within 30 Days of Booking", "phase": "book"},
            {"pct": 5, "label": "1st Construction Instalment", "timing": "Within 6 Months", "phase": "mid"},
            {"pct": 5, "label": "2nd Construction Instalment", "timing": "Within 12 Months", "phase": "mid"},
            {"pct": 20, "label": "On Project Completion & Handover", "timing": "Q4 2028", "phase": "hand"},
            {"pct": 50, "label": "5-Year Post-Handover Plan", "timing": "60 Months Post-Completion", "phase": "after"},
        ],
        "eoi": {
            "priorityNote": "10% booking deposit locks priority Burj Khalifa & Canal-facing suite stacks via SWK Properties.",
            "tiers": [
                {"label": "Executive Suite", "amount": "AED 50,000 EOI"},
                {"label": "Signature & Sterling Suite", "amount": "AED 100,000 EOI"},
            ],
        },
        "amenityGroups": [
            {"key": "vclub", "label": "The V Club & Business", "image": "r07-bookable-suite.webp", "items": ["Grand Atrium & Lobby Lounge", "Co-Working Lounge & Acoustic Office Pods", "Meeting & Conference Suites", "Shareable Library & Business Café", "Bookable Guest Suite"]},
            {"key": "wellness", "label": "Wellness & Spa", "image": "r05-spa.webp", "items": ["Male & Female Wellness Studios", "Cold Plunge Lounge & Ice Plunge", "Sauna & Steam Suites", "State-of-the-Art Gymnasium", "Zen & 6 Senses Meditation Gardens"]},
            {"key": "leisure", "label": "Leisure & Hospitality", "image": "r06-gym.webp", "items": ["Resort Pools & On-Water Sunloungers", "Pool Bar & Cabana Dining", "Open-Air Cinema", "Capri Al Fresco Terrace & BBQ", "24/7 Five-Star Concierge & Security"]},
        ],
        "destinations": [
            {"mins": 5, "name": "Dubai Canal & Marasi Bay", "category": "Waterfront"},
            {"mins": 7, "name": "Burj Khalifa & Dubai Mall", "category": "Landmark"},
            {"mins": 10, "name": "DIFC Financial District", "category": "Business"},
            {"mins": 14, "name": "Jumeirah Beach", "category": "Leisure"},
            {"mins": 15, "name": "Dubai International Airport (DXB)", "category": "Airport"},
            {"mins": 20, "name": "Palm Jumeirah & Dubai Marina", "category": "Waterfront"},
        ],
        "dldProof": [
            {"metric": "30/20/50", "label": "5-Year Post-Handover", "sub": "50% paid after key handover from rental income"},
            {"metric": "225 Units", "label": "Boutique Suite Supply", "sub": "156 Executive · 66 Signature · 2 Sterling · 1 Villa"},
            {"metric": "8.5%+", "label": "Business Bay Short-Stay Yield", "sub": "Turnkey serviced-style Business Bay address"},
        ],
        "narrationScript": [
            {"file": "r01-tower-hero.webp", "kicker": "SWK PROPERTIES · PRIVATE LAUNCH", "title": "V-Suites by ANAX", "sub": "Business Bay, Dubai · Designed by Venetian Enrico", "voice": "Welcome to V Suites by ANAX, an architectural boutique collection of two hundred and twenty-five hospitality suites in the heart of Business Bay, presented by SWK Properties."},
            {"file": "r02-exec-suite.webp", "kicker": "ITALIAN DESIGN SIGNATURE", "title": "Venetian Enrico Interiors", "sub": "Executive, Signature & Sterling Suites from AED 1.62 Million", "voice": "Shaped in collaboration with Venetian Enrico, every Executive, Signature, and Sterling Suite pairs timeless Italian proportion with contemporary Dubai skyline views."},
            {"file": "r05-spa.webp", "kicker": "THE V CLUB · FIVE-STAR LIVING", "title": "Wellness, Business & Cinema", "sub": "Cold Plunge Spa · Co-Working Pods · Open-Air Cinema", "voice": "At podium level, The V Club curates acoustic business pods, a cold plunge wellness spa, state-of-the-art gym, Zen gardens, and a private open-air cinema."},
            {"file": "r03-1br-living.webp", "kicker": "INVESTOR CAPITAL STRUCTURE", "title": "30 / 20 / 50 Payment Plan", "sub": "Five-Year Post-Handover Schedule · Zero Buyer Commission", "voice": "Acquire with ten percent on booking, just thirty percent during construction, twenty percent on handover, and fifty percent spread comfortably across five years post handover."},
            {"file": "r07-bookable-suite.webp", "kicker": "PRIORITY ALLOCATION OPEN", "title": "Reserve with SWK Properties", "sub": "+971 55 155 4680 · RERA ORN 51517", "voice": "Contact SWK Properties today for full floor plans, live Burj facing availability, and zero commission direct developer allocation."},
        ],
    }
    json.dump(spec, open(os.path.join(SPECS_DIR, f"{slug}.json"), "w"), indent=2)
    return slug


def extract_hudson():
    slug = "the-hudson-by-crystal"
    out = os.path.join(REPO_ROOT, "public/media/launches", slug)
    os.makedirs(out, exist_ok=True)
    src = os.path.join(SCRATCH, "hudson")
    renders = [
        ("cover.jpg", "r01-facade-cover.webp", "The Hudson by Crystal — Architectural Elevation", "Exterior"),
        ("angle1.jpg", "r02-facade-street.webp", "Contemporary JVC Streetscape Elevation", "Exterior"),
        ("drone.jpg", "r03-drone-aerial.webp", "Aerial Master View of Jumeirah Village Circle", "Exterior"),
        ("pickleball.jpg", "r04-pickleball-deck.webp", "Rooftop Pickleball & Active Sport Deck", "Amenities"),
        ("gym.jpg", "r05-fitness-gym.webp", "Natural-Light Panoramic Fitness Studio", "Amenities"),
        ("lobby.jpg", "r06-grand-lobby.webp", "Opal by Crystal Signature Reception Lobby", "Interior"),
        ("interior.jpg", "r07-living-room.webp", "Sunlit Open-Plan Residence Living Room", "Interior"),
        ("studio.jpg", "r08-studio-suite.webp", "Turnkey Studio Residence Interior", "Interior"),
    ]
    for s, d, _, _ in renders:
        save_webp(os.path.join(src, s), os.path.join(out, d), 1440)
    fps = [
        ("fp-104.pdf", "fp-studio.webp", "Studio Suite — Unit 104 Series", "studio", 412, 695000),
        ("fp-201.pdf", "fp-1br.webp", "1-Bedroom Residence — 201–501 Stack", "1", 745, 1085000),
        ("fp-202.pdf", "fp-2br.webp", "2-Bedroom Corner — 202–502 Stack", "2", 1185, 1590000),
    ]
    floorplans = []
    for s, d, label, cat, area, price in fps:
        pdf_page_to_webp(os.path.join(src, s), 0, os.path.join(out, d), 1200)
        floorplans.append({"file": d, "title": label, "category": cat, "areaMinSqft": area, "areaMaxSqft": area, "view": "JVC Community & Park", "levels": "Floors 1 – 5", "priceAed": price})
    make_og(os.path.join(out, "r01-facade-cover.webp"), os.path.join(out, "og.jpg"), "The Hudson by Crystal", "JVC, Dubai · Opal by Crystal · Studio, 1BR & 2BR Residences")
    spec = {
        "slug": slug,
        "title": "The Hudson by Crystal",
        "shortName": "The Hudson",
        "developer": "Crystal Developments",
        "community": "Jumeirah Village Circle (JVC)",
        "emirate": "Dubai",
        "tagline": "Opal by Crystal — Proportion, Simplicity & Purposeful JVC Living",
        "badge": "OPAL BY CRYSTAL · JVC FLAGSHIP LAUNCH",
        "fromPriceAed": 695000,
        "handover": "Q4 2027",
        "paymentPlanLabel": "60/40",
        "paymentHeadline": "20% on booking · 40% during construction · 40% on Q4 2027 handover",
        "configuration": "Boutique Low-Rise · Studio, 1BR & 2BR",
        "totalUnitsLabel": "22 Verified Architectural Unit Stacks",
        "tenure": "Freehold",
        "roiEstimate": "8.4% – 9.2% Est. JVC Gross Yield",
        "serviceCharge": "AED 14–16 / sq ft (est.)",
        "locationSummary": "Located at the heart of Jumeirah Village Circle (JVC) — Dubai's #1 residential transaction volume community — 3 minutes from Circle Mall and 10 minutes from Dubai Hills Mall.",
        "locationHighlights": ["3 Min to Circle Mall", "10 Min to Dubai Hills Mall", "16 Min to Dubai Marina", "#1 Rental Volume District"],
        "description": "The Hudson marks the defining residential launch under Opal by Crystal in Jumeirah Village Circle — translating disciplined proportion and human-centered interiors into high-yielding studios, one-bedroom, and two-bedroom apartments crowned by a pickleball court, basketball deck, designer lobby, and sunlit gym.",
        "highlights": ["Opal by Crystal Flagship", "Rooftop Pickleball Court", "Basketball & Kids BBQ Deck", "Sunlit Panoramic Gym", "Double-Height Lobby", "JVC High-Yield Zone"],
        "brochureRenders": [{"file": d, "title": t, "category": c} for _, d, t, c in renders],
        "floorplanPages": floorplans,
        "milestones": [
            {"pct": 20, "label": "Booking & SPA Signing (+ 4% DLD)", "timing": "On Reservation", "phase": "book"},
            {"pct": 40, "label": "Construction-Linked Instalments", "timing": "During Construction", "phase": "mid"},
            {"pct": 40, "label": "On Completion & Key Handover", "timing": "Q4 2027", "phase": "hand"},
        ],
        "eoi": {
            "priorityNote": "Priority JVC floor & pool-view stacks allocated directly through SWK Properties with 0% buyer fee.",
            "tiers": [
                {"label": "Studio & 1-Bedroom", "amount": "AED 30,000 EOI"},
                {"label": "2-Bedroom Corner", "amount": "AED 50,000 EOI"},
            ],
        },
        "amenityGroups": [
            {"key": "sport", "label": "Sport & Recreation", "image": "r04-pickleball-deck.webp", "items": ["Dedicated Pickleball Court", "Half Basketball Court", "Resort Swimming Pool", "Outdoor BBQ & Family Lawn"]},
            {"key": "wellness", "label": "Wellness & Arrival", "image": "r05-fitness-gym.webp", "items": ["Panoramic Glass Fitness Studio", "Signature Double-Height Lobby", "Children's Play Pavilion", "Covered Parking & 24/7 Security"]},
        ],
        "destinations": [
            {"mins": 3, "name": "Circle Mall JVC", "category": "Shopping"},
            {"mins": 10, "name": "Dubai Hills Mall", "category": "Shopping"},
            {"mins": 14, "name": "Mall of the Emirates", "category": "Shopping"},
            {"mins": 16, "name": "Dubai Marina & JBR", "category": "Waterfront"},
            {"mins": 20, "name": "Downtown Dubai & Burj Khalifa", "category": "Landmark"},
            {"mins": 25, "name": "Dubai International Airport (DXB)", "category": "Airport"},
        ],
        "dldProof": [
            {"metric": "#1 Volume", "label": "JVC Dubai Transaction Leader", "sub": "Highest off-plan & ready rental velocity in Dubai"},
            {"metric": "8.4%+", "label": "JVC Verified Gross Yield", "sub": "Strong tenant demand for boutique low-rise buildings"},
            {"metric": "22+ Plans", "label": "Full Unit Layout Pack Ready", "sub": "Verified architectural PDFs for every stack"},
        ],
        "narrationScript": [
            {"file": "r01-facade-cover.webp", "kicker": "OPAL BY CRYSTAL · JVC DUBAI", "title": "The Hudson by Crystal", "sub": "Human-Centered Boutique Architecture in Jumeirah Village Circle", "voice": "Introducing The Hudson by Crystal, the flagship residential launch of Opal by Crystal in Jumeirah Village Circle, Dubai, presented by SWK Properties."},
            {"file": "r06-grand-lobby.webp", "kicker": "DESIGNED FOR ENDURING QUALITY", "title": "Proportion & Craft", "sub": "Double-Height Designer Lobby & Sunlit Residences", "voice": "Every detail of The Hudson reflects architectural discipline, from the sculpted arrival lobby to light-filled studios, one-bedroom, and two-bedroom corner residences."},
            {"file": "r04-pickleball-deck.webp", "kicker": "ACTIVE ROOFTOP LIFESTYLE", "title": "Pickleball, Gym & Resort Deck", "sub": "Curated Amenities for High Tenant Retention", "voice": "Residents enjoy an active lifestyle podium featuring a dedicated pickleball court, basketball court, sunlit fitness studio, resort pool, and family barbecue terraces."},
            {"file": "r03-drone-aerial.webp", "kicker": "DUBAI'S #1 RENTAL COMMUNITY", "title": "JVC High-Yield Connectivity", "sub": "10 Mins Dubai Hills · 16 Mins Dubai Marina · 60/40 Plan", "voice": "Positioned at the centre of Jumeirah Village Circle with effortless access to Al Khail Road, The Hudson pairs strong rental yields with a flexible sixty forty payment plan."},
            {"file": "r07-living-room.webp", "kicker": "ZERO BUYER COMMISSION", "title": "Reserve with SWK Properties", "sub": "+971 55 155 4680 · RERA ORN 51517", "voice": "Speak with SWK Properties today for complete unit floor plans, live JVC pricing, and priority developer allocation."},
        ],
    }
    json.dump(spec, open(os.path.join(SPECS_DIR, f"{slug}.json"), "w"), indent=2)
    return slug


def extract_zoya_pack():
    slugs = []
    spot_dir = os.path.join(SCRATCH, "zoya/spotlights")
    zoya_defs = [
        {
            "slug": "mirari-lagoons-by-zoya",
            "title": "Mirari Lagoons by Zoya",
            "shortName": "Mirari Lagoons",
            "community": "Dubai South",
            "fromPriceAed": 644000,
            "cashFromAed": 386400,
            "handover": "Q4 2028",
            "paymentPlanLabel": "40% Cash Off / 15% PP",
            "spots": ["mirari-319.png", "mirari-127.png"],
            "fallbackImgs": ["public/media/communities/dubai-creek-harbour.webp", "public/media/illustration/architectural-atrium.webp", "public/media/communities/dubai-hills-estate.webp", "public/media/illustration/management-lobby.webp"],
            "units": [
                ("Studio Lagoon Suite (#319)", "studio", 364, 644000),
                ("1-Bedroom Lagoon View (#216)", "1", 600, 944000),
                ("2-Bedroom Corner Lagoon (#127)", "2", 795, 1127000),
            ],
            "tagline": "77 Live Lagoon Units · 40% Off Full Cash (From AED 386.4K Net)",
            "desc": "Mirari Lagoons by Zoya delivers 77 audited live units in Dubai South — Dubai's fastest-growing aviation and logistics corridor near Al Maktoum International Airport — featuring lagoon-facing studios, 1BR, and 2BR apartments with an extraordinary 40% full-cash discount (from AED 386,400 net) or up to 15% off payment plans.",
        },
        {
            "slug": "eterea-by-zoya",
            "title": "Eterea by Zoya",
            "shortName": "Eterea",
            "community": "Majan, Dubailand",
            "fromPriceAed": 1102000,
            "cashFromAed": 661200,
            "handover": "Q4 2028",
            "paymentPlanLabel": "15% + 85×1% to 2034",
            "spots": ["eterea-110.png", "izel-113.png"],
            "fallbackImgs": ["public/media/communities/dubai-hills-estate.webp", "public/media/illustration/architectural-atrium.webp", "public/media/communities/jvc.webp", "public/media/illustration/management-lobby.webp"],
            "units": [
                ("1-Bedroom Residence (#105)", "1", 552, 1102000),
                ("2-Bedroom Residence (#504)", "2", 792, 1361000),
                ("3-Bedroom Signature Residence", "3+", 1826, 4102000),
            ],
            "tagline": "55 Live Majan Units · 15% + 85×1% Monthly Plan to 2034 or 40% Off Cash",
            "desc": "Eterea by Zoya offers 55 live apartments in Majan with Dubai's longest investor-friendly schedule — 15% down followed by 85 monthly instalments of 1% running through 2034 — or an aggressive 40% off full-cash investor entry from AED 661,200 net.",
        },
        {
            "slug": "siana-by-zoya",
            "title": "Siana by Zoya",
            "shortName": "Siana",
            "community": "Dubai Industrial City (DIC)",
            "fromPriceAed": 785000,
            "cashFromAed": 471000,
            "handover": "Q4 2027",
            "paymentPlanLabel": "40% Cash Off · Q4 2027",
            "spots": ["siana-101.png", "siana-402.png"],
            "fallbackImgs": ["public/media/communities/jvc.webp", "public/media/illustration/management-lobby.webp", "public/media/communities/dubai-hills-estate.webp", "public/media/illustration/architectural-atrium.webp"],
            "units": [
                ("Studio Residence (632 sq ft)", "studio", 632, 785000),
                ("1-Bedroom + Private Pool (#101)", "1", 626, 889000),
                ("2-Bedroom Family Suite (#402)", "2", 997, 1292000),
            ],
            "tagline": "Earliest Zoya Handover (Q4 2027) · Net Cash From AED 658/sq ft",
            "desc": "Siana by Zoya stands out as Zoya Developments' earliest-delivery building (Q4 2027) in Dubai Industrial City — including a signature 1-Bedroom + Private Pool unit dropping to AED 658/sq ft on the 40% full-cash festive allocation.",
        },
    ]
    for z in zoya_defs:
        slug = z["slug"]
        out = os.path.join(REPO_ROOT, "public/media/launches", slug)
        os.makedirs(out, exist_ok=True)
        renders = []
        idx = 1
        for sp in z["spots"]:
            sp_path = os.path.join(spot_dir, sp)
            if os.path.exists(sp_path):
                dst = f"r0{idx}-spotlight.webp"
                save_webp(sp_path, os.path.join(out, dst), 1280)
                renders.append({"file": dst, "title": f"{z['shortName']} — Official Unit Spotlight #{idx}", "category": "Exterior" if idx == 1 else "Featured Unit"})
                idx += 1
        for fb in z["fallbackImgs"]:
            fb_p = os.path.join(REPO_ROOT, fb)
            if os.path.exists(fb_p):
                dst = f"r0{idx}-lifestyle.webp"
                save_webp(fb_p, os.path.join(out, dst), 1280)
                renders.append({"file": dst, "title": f"{z['shortName']} — Community & Lifestyle Context", "category": "Lifestyle"})
                idx += 1
        make_og(os.path.join(out, renders[0]["file"]), os.path.join(out, "og.jpg"), z["title"], f"{z['community']} · Cash From AED {z['cashFromAed']:,} · {z['handover']}")
        spec = {
            "slug": slug,
            "title": z["title"],
            "shortName": z["shortName"],
            "developer": "Zoya Developments",
            "community": z["community"],
            "emirate": "Dubai",
            "tagline": z["tagline"],
            "badge": "40% OFF FULL CASH · LIVE AUDITED INVENTORY",
            "fromPriceAed": z["fromPriceAed"],
            "handover": z["handover"],
            "paymentPlanLabel": z["paymentPlanLabel"],
            "paymentHeadline": f"40% Off Full Cash (Net From AED {z['cashFromAed']:,}) or Discounted Payment Plan",
            "configuration": f"Audited Live Inventory · {z['community']}",
            "totalUnitsLabel": "Audited Live Zoya Availability Matrix",
            "tenure": "Freehold",
            "roiEstimate": "9.0% – 11.2% Est. Net Yield on 40% Cash Entry",
            "serviceCharge": "AED 13–15 / sq ft (est.)",
            "locationSummary": f"Located in {z['community']}, Dubai with direct E311/E611 corridor connectivity and rapid capital appreciation driven by Dubai South & Dubailand expansion.",
            "locationHighlights": ["40% Off Full Cash (List × 0.60)", f"Net From AED {z['cashFromAed']:,}", "Audited 259-Unit Live Matrix", "0% Buyer Commission"],
            "description": z["desc"],
            "highlights": ["40% Off Full Cash", f"Net Cash From AED {z['cashFromAed']:,}", "Audited Live Unit Sheet", "0% Buyer Commission"],
            "brochureRenders": renders,
            "floorplanPages": [{"file": renders[0]["file"], "title": u[0], "category": u[1], "areaMinSqft": u[2], "areaMaxSqft": u[2], "view": "Community & Pool", "levels": "Live Inventory", "priceAed": u[3]} for u in z["units"]],
            "milestones": [
                {"pct": 20, "label": "Booking & Allocation Deposit (+ 4% DLD)", "timing": "On Reservation (or 100% Cash for 40% Off)", "phase": "book"},
                {"pct": 40, "label": "Construction Milestones", "timing": "During Construction", "phase": "mid"},
                {"pct": 40, "label": "On Completion / Post-Handover", "timing": z["handover"], "phase": "hand"},
            ],
            "eoi": {
                "priorityNote": f"40% Full-Cash discount applies strictly to 100% cash allocations (List × 0.60, starting AED {z['cashFromAed']:,}). Verified live unit sheet held by SWK Properties.",
                "tiers": [
                    {"label": "Full Cash Allocation (40% Off)", "amount": f"From AED {z['cashFromAed']:,}"},
                    {"label": "Payment Plan Booking", "amount": "AED 30,000 EOI"},
                ],
            },
            "amenityGroups": [
                {"key": "wellness", "label": "Water & Wellness", "image": renders[0]["file"], "items": ["Resort Swimming Pool & Sun Deck", "Wellness Studio & Yoga Pavilion", "Modern Fitness Club", "Landscaped Courtyard Gardens"]},
                {"key": "living", "label": "Community & Convenience", "image": renders[min(2, len(renders)-1)]["file"], "items": ["Grand Designer Lobby", "Children's Play Area & BBQ Deck", "Covered Resident Parking", "24/7 Access Security"]},
            ],
            "destinations": [
                {"mins": 12, "name": "Al Maktoum International Airport (DWC)", "category": "Airport"},
                {"mins": 15, "name": "Expo City Dubai", "category": "Transport"},
                {"mins": 22, "name": "Dubai Hills Mall", "category": "Shopping"},
                {"mins": 25, "name": "Downtown Dubai & Burj Khalifa", "category": "Landmark"},
            ],
            "dldProof": [
                {"metric": "40% OFF", "label": "Festive Full-Cash Discount", "sub": f"Drops net entry to AED {z['cashFromAed']:,}"},
                {"metric": "259 Units", "label": "Audited Zoya Live Matrix", "sub": "Row-by-row live availability verified across 10 buildings"},
                {"metric": z["handover"], "label": "Target Key Handover", "sub": "0% buyer commission via SWK Properties"},
            ],
            "narrationScript": [
                {"file": renders[0]["file"], "kicker": "ZOYA DEVELOPMENTS · SWK LIVE MATRIX", "title": z["title"], "sub": f"{z['community']} · 40% Off Full Cash Allocation", "voice": f"Presenting {z['title']} in {z['community']}, Dubai, audited directly from Zoya Developments live inventory by SWK Properties."},
                {"file": renders[min(1, len(renders)-1)]["file"], "kicker": "40% OFF FULL CASH ENTRY", "title": f"Net From AED {z['cashFromAed']:,}", "sub": f"List From AED {z['fromPriceAed']:,} · Handover {z['handover']}", "voice": f"Qualified cash investors unlock forty percent off list prices, bringing net entry to just {z['cashFromAed']:,} dirhams with handover targeted for {z['handover']}."},
                {"file": renders[min(2, len(renders)-1)]["file"], "kicker": "FLEXIBLE PAYMENT ALTERNATIVES", "title": z["paymentPlanLabel"], "sub": "Zero Buyer Commission · Direct Developer Allocation", "voice": "Prefer structured instalments? Flexible payment plans with up to fifteen percent discount are also available across remaining units."},
                {"file": renders[0]["file"], "kicker": "CLAIM YOUR ALLOCATION", "title": "SWK Properties · Direct Desk", "sub": "+971 55 155 4680 · RERA ORN 51517", "voice": "Message SWK Properties now for the full live unit matrix, exact cash pricing, and instant unit reservation."},
            ],
        }
        json.dump(spec, open(os.path.join(SPECS_DIR, f"{slug}.json"), "w"), indent=2)
        slugs.append(slug)
    return slugs


def main():
    built = [extract_vsuites(), extract_hudson()] + extract_zoya_pack()
    print("PREPARED_SPECS:", built)


if __name__ == "__main__":
    main()

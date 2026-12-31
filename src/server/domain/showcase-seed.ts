/**
 * Idempotent flagship showcase project seeder (`seedShowcaseLaunches`).
 *
 * Seeds verified flagship off-plan launches (KYOMI by ANAX, V-Suites by ANAX, The Hudson by Crystal,
 * Greenfield Dubai South, Zoya 10-building portfolio, Zeta by Acube, The Archive by Imtiaz,
 * Reef 995–1000, Tiger 12-tower portfolio, Wasl freehold launches) into `properties` without
 * modifying `UAE_OFFPLAN_PROJECTS` or `LAUNCH_PAGES` counts, and keeping `project_page_url = NULL`
 * so `/api/public/offplan` and `tests/launch-pages.ts` stay 100% invariant.
 */
import { q, tx } from '../db'
import { nowIso, toCents } from '../util'
import { satelliteViewUrl, type ProjectMediaItem } from '../../shared/media'
import { ALL_SHOWCASE_PROFILES, type FlagshipShowcaseProfile } from './showcase-profiles'

export const SHOWCASE_SEED_VERSION = 'v1_2026_12_30'

function buildProfileMedia(p: FlagshipShowcaseProfile, ts: string): ProjectMediaItem[] {
  const items: ProjectMediaItem[] = []
  p.photos.forEach((ph, idx) => {
    items.push({
      id: `sc-${p.slug}-img-${idx + 1}`,
      kind: 'photo',
      url: ph.url,
      order: items.length,
      is_cover: idx === 0,
      title: ph.title,
      category: ph.category || (idx === 0 ? 'Exterior' : '3D Render'),
      mime: ph.url.endsWith('.jpg') ? 'image/jpeg' : 'image/webp',
      created_at: ts,
    })
  })
  p.floorPlans.forEach((fp, idx) => {
    items.push({
      id: `sc-${p.slug}-fp-${idx + 1}`,
      kind: 'floorplan',
      url: fp.url,
      order: items.length,
      title: fp.title,
      category: fp.category || 'Floor Plan',
      mime: 'image/webp',
      created_at: ts,
    })
  })
  if (p.videoUrl) {
    items.push({
      id: `sc-${p.slug}-video`,
      kind: 'video',
      url: p.videoUrl,
      order: items.length,
      title: `${p.title} — Official Narrated Cinema Launch Film`,
      category: 'Project Launch Film',
      mime: 'video/mp4',
      created_at: ts,
    })
  }
  if (p.reelUrl) {
    items.push({
      id: `sc-${p.slug}-reel`,
      kind: 'video',
      url: p.reelUrl,
      order: items.length,
      title: `${p.title} — Vertical Social Reel (9:16)`,
      category: 'Project Launch Film',
      mime: 'video/mp4',
      created_at: ts,
    })
  }
  if (p.mapCoords) {
    items.push({
      id: `sc-${p.slug}-3d`,
      kind: 'tour3d',
      url: satelliteViewUrl(p.mapCoords[0], p.mapCoords[1]),
      order: items.length,
      title: `${p.title} — 3D Satellite Location`,
      category: 'Masterplan 3D',
      created_at: ts,
    })
  }
  if (p.brochureUrl) {
    items.push({
      id: `sc-${p.slug}-brochure`,
      kind: 'brochure',
      url: p.brochureUrl,
      order: items.length,
      title: `${p.title} — SWK Executive Brochure (PDF)`,
      category: 'Official Brochure',
      mime: 'application/pdf',
      created_at: ts,
    })
  }
  if (p.paymentPlanPdfUrl) {
    items.push({
      id: `sc-${p.slug}-payplan`,
      kind: 'payment_plan',
      url: p.paymentPlanPdfUrl,
      order: items.length,
      title: `${p.title} — Official Payment Plan Schedule (PDF)`,
      category: 'Payment Plan PDF',
      mime: 'application/pdf',
      created_at: ts,
    })
  }
  if (p.pptUrl) {
    items.push({
      id: `sc-${p.slug}-ppt`,
      kind: 'ppt',
      url: p.pptUrl,
      order: items.length,
      title: `${p.title} — Client Pitch Deck (PPTX)`,
      category: 'Sales Deck (PPT)',
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      created_at: ts,
    })
  }
  return items
}

export function seedShowcaseLaunches(): { added: number; skipped: number } {
  const ts = nowIso()
  let added = 0
  let skipped = 0

  const devMap = new Map(
    q.all<{ id: number; code: string }>(`SELECT id, code FROM developers WHERE deleted_at IS NULL`)
      .map(r => [String(r.code || '').toUpperCase(), Number(r.id)]),
  )
  const commMap = new Map(
    q.all<{ id: number; code: string; name: string }>(`SELECT id, code, name FROM communities WHERE deleted_at IS NULL`)
      .flatMap(r => [
        [String(r.code || '').toUpperCase(), Number(r.id)] as [string, number],
        [String(r.name || '').toLowerCase(), Number(r.id)] as [string, number],
      ]),
  )

  tx(() => {
    for (const p of ALL_SHOWCASE_PROFILES) {
      if (!p.seedInOs) {
        skipped++
        continue
      }
      const marker = `ShowcaseSlug: ${p.slug}.`
      const existing = q.get<{ id: number }>(
        `SELECT id FROM properties WHERE deleted_at IS NULL AND (lower(title) = ? OR notes LIKE ?) LIMIT 1`,
        p.title.toLowerCase(),
        `%${marker}%`,
      )
      if (existing) {
        skipped++
        continue
      }

      const devRef = devMap.get(p.developerCode.toUpperCase()) ?? null
      const commRef =
        (p.communityCode && commMap.get(p.communityCode.toUpperCase())) ||
        commMap.get(p.community.toLowerCase()) ||
        null

      const amenitiesFlat = p.amenityGroups.flatMap(g => g.items).join('\n')
      const mediaJson = JSON.stringify(buildProfileMedia(p, ts))
      const completionYear = Number(p.handoverDate.slice(0, 4)) || 2028
      const propNo = `SWK-SC-${p.slug.slice(0, 14).toUpperCase().replace(/[^A-Z0-9]/g, '')}`

      q.run(
        `INSERT INTO properties (
          property_no, title, project_name, property_type, status,
          is_off_plan, active, price, emirate, community_id, community_ref, sub_community,
          developer_id, developer_ref, handover_quarter, completion_year, available_date,
          payment_plan, payment_plan_summary, unit_mix, total_units, roi_percent,
          tenure, furnishing, launch_status, promo_badge, promo_headline,
          description, amenities, features, latitude, longitude,
          virtual_tour_url, video_url, brochure_url, payment_plan_pdf_url, ppt_url, floor_plan_url,
          media, notes, project_page_url, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, 'Available',
          1, 1, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, 'Launched', ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, NULL, ?, ?
        )`,
        propNo,
        p.title,
        p.shortName,
        p.propertyType || 'Apartment',
        toCents(p.fromPriceAed),
        p.emirate,
        p.community,
        commRef,
        p.community,
        p.developerName,
        devRef,
        p.handover,
        completionYear,
        p.handoverDate,
        p.paymentPlan,
        p.paymentPlanSummary,
        p.unitMix,
        p.totalUnits ?? null,
        p.roiPercent,
        p.tenure || 'Freehold',
        p.furnishing || 'Turnkey Modern Spec',
        p.statusBadge,
        p.promoHeadline,
        p.description,
        amenitiesFlat,
        p.highlights.join('\n'),
        p.mapCoords ? String(p.mapCoords[0]) : null,
        p.mapCoords ? String(p.mapCoords[1]) : null,
        p.tourUrl || (p.mapCoords ? satelliteViewUrl(p.mapCoords[0], p.mapCoords[1]) : null),
        p.videoUrl,
        p.brochureUrl,
        p.paymentPlanPdfUrl,
        p.pptUrl,
        p.floorPlans[0]?.url || null,
        mediaJson,
        `SWK Off-Plan Showcase Flagship (${SHOWCASE_SEED_VERSION}). ${marker}${p.dldProjectNo ? ` DLD Project #${p.dldProjectNo}.` : ''}`,
        ts,
        ts,
      )
      added++
    }
  })

  return { added, skipped }
}

/**
 * Idempotent flagship showcase project seeder (`seedShowcaseLaunches`).
 *
 * Seeds verified flagship off-plan launches (KYOMI by ANAX, V-Suites by ANAX, The Hudson by Crystal,
 * Greenfield Dubai South, Zoya 10-building portfolio, Zeta by Acube, The Archive by Imtiaz,
 * Reef 995–1000, Tiger 12-tower portfolio, Wasl freehold launches) into `properties` without
 * modifying `UAE_OFFPLAN_PROJECTS` or `LAUNCH_PAGES` counts, and keeping `project_page_url = NULL`
 * so `/api/public/offplan` and `tests/launch-pages.ts` stay 100% invariant.
 */
import { q, tx, qi } from '../db'
import { nowIso, toCents } from '../util'
import { normalizeMediaList, satelliteViewUrl, type ProjectMediaItem } from '../../shared/media'
import { ALL_SHOWCASE_PROFILES, type FlagshipShowcaseProfile } from './showcase-profiles'

export const SHOWCASE_SEED_VERSION = 'v1_2026_12_30'

function slugifyTitle(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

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

  const existingRows = q.all<Record<string, any>>(
    `SELECT * FROM properties WHERE deleted_at IS NULL AND is_off_plan = 1`,
  )
  const existingBySlug = new Map<string, Record<string, any>>()
  for (const row of existingRows) {
    const tSlug = slugifyTitle(String(row.title || ''))
    if (tSlug && !existingBySlug.has(tSlug)) existingBySlug.set(tSlug, row)
    const m = /ShowcaseSlug:\s*([a-z0-9-]+)\./i.exec(String(row.notes || ''))
    if (m?.[1]) existingBySlug.set(m[1].toLowerCase(), row)
  }

  tx(() => {
    for (const p of ALL_SHOWCASE_PROFILES) {
      if (!p.seedInOs) {
        skipped++
        continue
      }
      const marker = `ShowcaseSlug: ${p.slug}.`
      const candidateKeys = [p.slug, slugifyTitle(p.title), ...(p.aliases || [])].map(k => k.toLowerCase())
      let existing: Record<string, any> | undefined
      for (const k of candidateKeys) {
        if (existingBySlug.has(k)) {
          existing = existingBySlug.get(k)
          break
        }
      }
      if (!existing) {
        existing = q.get<Record<string, any>>(
          `SELECT * FROM properties WHERE deleted_at IS NULL AND (lower(title) = ? OR notes LIKE ?) LIMIT 1`,
          p.title.toLowerCase(),
          `%${marker}%`,
        )
      }

      const devRef = devMap.get(p.developerCode.toUpperCase()) ?? null
      const commRef =
        (p.communityCode && commMap.get(p.communityCode.toUpperCase())) ||
        commMap.get(p.community.toLowerCase()) ||
        null

      const amenitiesFlat = p.amenityGroups.flatMap(g => g.items).join('\n')
      const profileMedia = buildProfileMedia(p, ts)
      const completionYear = Number(p.handoverDate.slice(0, 4)) || 2028
      const tourUrl = p.tourUrl || (p.mapCoords ? satelliteViewUrl(p.mapCoords[0], p.mapCoords[1]) : null)

      if (existing) {
        // Non-destructively enrich existing live OS records (e.g. "KYOMI by ANAX" or "Izel by Zoya") once
        if (String(existing.notes || '').includes(marker)) {
          skipped++
          continue
        }
        const set: Record<string, any> = {}
        const currentMedia = normalizeMediaList(existing.media)
        const hasStaffPhotos = currentMedia.some(m => m.kind === 'photo')
        if (!hasStaffPhotos || (p.videoUrl && !currentMedia.some(m => m.kind === 'video'))) {
          const existingUrls = new Set(currentMedia.map(m => m.url))
          const merged = [
            ...currentMedia,
            ...profileMedia.filter(m => !existingUrls.has(m.url)).map(m => ({ ...m, is_cover: !hasStaffPhotos && Boolean(m.is_cover) })),
          ].map((m, order) => ({ ...m, order }))
          set.media = JSON.stringify(merged)
        }
        const fillEmpty = (col: string, val: unknown) => {
          const cur = existing![col]
          if (val != null && val !== '' && (cur == null || String(cur).trim() === '')) set[col] = val
        }
        fillEmpty('developer_ref', devRef)
        fillEmpty('community_ref', commRef)
        fillEmpty('handover_quarter', p.handover)
        fillEmpty('completion_year', completionYear)
        fillEmpty('available_date', p.handoverDate)
        fillEmpty('payment_plan', p.paymentPlan)
        fillEmpty('payment_plan_summary', p.paymentPlanSummary)
        fillEmpty('unit_mix', p.unitMix)
        fillEmpty('roi_percent', p.roiPercent)
        fillEmpty('amenities', amenitiesFlat)
        fillEmpty('features', p.highlights.join('\n'))
        fillEmpty('latitude', p.mapCoords ? String(p.mapCoords[0]) : null)
        fillEmpty('longitude', p.mapCoords ? String(p.mapCoords[1]) : null)
        fillEmpty('virtual_tour_url', tourUrl)
        fillEmpty('video_url', p.videoUrl)
        fillEmpty('brochure_url', p.brochureUrl)
        fillEmpty('payment_plan_pdf_url', p.paymentPlanPdfUrl)
        fillEmpty('ppt_url', p.pptUrl)
        fillEmpty('floor_plan_url', p.floorPlans[0]?.url || null)
        if (!existing.price || Number(existing.price) <= 0) set.price = toCents(p.fromPriceAed)
        set.notes = `${String(existing.notes || '').trim()}\nSWK Off-Plan Showcase Flagship (${SHOWCASE_SEED_VERSION}). ${marker}`.trim()
        const cols = Object.keys(set)
        q.run(
          `UPDATE properties SET ${cols.map(c => `${qi(c)} = ?`).join(', ')}, updated_at = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`,
          ...cols.map(c => set[c]),
          ts,
          existing.id,
        )
        skipped++
        continue
      }

      const mediaJson = JSON.stringify(profileMedia)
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

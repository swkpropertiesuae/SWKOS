import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, tx } from '../db'
import { can, createRecord, getDef, patchRecord } from '../engine'
import { getSetting } from '../settings'
import { canAccessFieldLiveMap, isFullAccessSwkUser, isManagerSwkUser, isOwnerSwkUser, isAdminSwkUser } from '../staff-access'
import { bad, forbidden, notFound, nowIso, safeJson } from '../util'
import { coverPhotoUrl } from '../../shared/media'
import { UAE_COMMUNITIES } from '../../shared/uae-catalog/communities'
import { deterministicJitter, parseCoordPair, resolveCommunityCoords, SWK_HQ_DEFAULT } from '../../shared/geo'
import { getFieldVerifiers } from './shabib-workspace'

const pinSchema = z.object({
  entity: z.enum(['properties', 'units', 'communities', 'viewings']),
  id: z.coerce.number().int().positive(),
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
  address: z.string().trim().max(300).optional(),
  makani: z.string().trim().max(40).optional(),
  reason: z.string().trim().max(300).optional(),
})

function requireStaff(req: FastifyRequest) {
  if (!req.user || req.user.party_id) {
    throw forbidden('Live map endpoints are restricted to company staff.')
  }
  return req.user
}

function isVerifierOrLeader(user: { id: number; email: string } & any): boolean {
  if (isOwnerSwkUser(user) || isAdminSwkUser(user) || isManagerSwkUser(user) || isFullAccessSwkUser(user)) return true
  return getFieldVerifiers().some(v => Number(v.user_id) === Number(user.id))
}

interface GeocodeHit {
  label: string
  sublabel: string
  lat: number
  lng: number
  source: 'property' | 'unit' | 'community' | 'uae_search'
  entity?: string
  record_id?: number
}

const geocodeCache = new Map<string, { at: number; items: GeocodeHit[] }>()
const GEOCODE_TTL_MS = 10 * 60_000

export default async function mapsRoutes(app: FastifyInstance) {
  /**
   * Unified Live Map Overview for Field Operations, Properties, Units, Viewings,
   * Property Visits, Handovers, Inspections, Maintenance, Forensic Visits & Communities.
   *
   * Strictly enforces RBAC and Control 3.10 PDPL privacy:
   * - Leadership (canAccessFieldLiveMap) may include live team agent pins (audited in location_access_logs).
   * - Regular staff see ONLY their own active live GPS pin plus permitted property/unit/field records.
   */
  app.get('/api/maps/overview', async (req) => {
    const user = requireStaff(req)
    const query = (req.query || {}) as Record<string, string | undefined>
    const wantTeam = query.include_team === '1' || query.include_team === 'true'
    const canSeeTeam = canAccessFieldLiveMap(user)
    const canViewProps = can(user, 'properties', 'view')
    const canViewMandates = can(user, 'mandates', 'view')
    const canViewLeases = can(user, 'leases', 'view')
    const canSeeAllReports = isVerifierOrLeader(user)

    // 1. Office HQ Geofence
    const dxbBranch = q.get<any>(`SELECT name, gps_lat, gps_lng, geofence_radius_m FROM branches WHERE code = 'DXB' AND deleted_at IS NULL LIMIT 1`)
    const officeLat = Number(getSetting('office_gps_lat') || dxbBranch?.gps_lat || SWK_HQ_DEFAULT.lat)
    const officeLng = Number(getSetting('office_gps_lng') || dxbBranch?.gps_lng || SWK_HQ_DEFAULT.lng)
    const officeRadiusM = Number(getSetting('office_gps_radius_m') || dxbBranch?.geofence_radius_m || 250)
    const office = {
      name: String(getSetting('office_gps_name') || dxbBranch?.name || SWK_HQ_DEFAULT.name),
      lat: Number.isFinite(officeLat) ? officeLat : SWK_HQ_DEFAULT.lat,
      lng: Number.isFinite(officeLng) ? officeLng : SWK_HQ_DEFAULT.lng,
      radius_m: Number.isFinite(officeRadiusM) && officeRadiusM > 0 ? officeRadiusM : 250,
    }

    // 2. Communities map (DB + UAE catalog fallback)
    const dbCommunities = q.all<any>(
      `SELECT id, code, name, emirate, area, segment, master_developer, avg_price_sqft, gross_yield_pct, latitude, longitude
       FROM communities WHERE deleted_at IS NULL AND COALESCE(active, 1) = 1
       ORDER BY name ASC LIMIT 500`,
    )
    const commById = new Map<number, any>()
    const commByName = new Map<string, any>()
    for (const c of dbCommunities) {
      const exact = parseCoordPair(c.latitude, c.longitude)
      const fallback = exact ?? resolveCommunityCoords(c.name, c.emirate)
      const item = {
        ...c,
        lat: fallback?.lat ?? null,
        lng: fallback?.lng ?? null,
        coord_source: exact ? 'exact' : 'catalog',
      }
      commById.set(Number(c.id), item)
      if (c.name) commByName.set(String(c.name).trim().toLowerCase(), item)
    }

    const resolveFromHints = (
      exactLat: unknown,
      exactLng: unknown,
      commRefId: unknown,
      hints: Array<string | null | undefined>,
      emirate?: string | null,
      jitterSeed?: number,
    ): { lat: number; lng: number; coord_source: 'exact' | 'property' | 'community'; matched_community?: string } | null => {
      const exact = parseCoordPair(exactLat, exactLng)
      if (exact) return { ...exact, coord_source: 'exact' }
      const cid = Number(commRefId)
      if (Number.isFinite(cid) && cid > 0 && commById.has(cid)) {
        const cm = commById.get(cid)
        if (cm.lat !== null && cm.lng !== null) {
          const pos = jitterSeed ? deterministicJitter(cm.lat, cm.lng, jitterSeed) : { lat: cm.lat, lng: cm.lng }
          return { ...pos, coord_source: 'community', matched_community: cm.name }
        }
      }
      for (const h of hints) {
        if (!h) continue
        const low = String(h).trim().toLowerCase()
        if (commByName.has(low)) {
          const cm = commByName.get(low)
          if (cm.lat !== null && cm.lng !== null) {
            const pos = jitterSeed ? deterministicJitter(cm.lat, cm.lng, jitterSeed) : { lat: cm.lat, lng: cm.lng }
            return { ...pos, coord_source: 'community', matched_community: cm.name }
          }
        }
        const hit = resolveCommunityCoords(h, emirate)
        if (hit) {
          const pos = jitterSeed ? deterministicJitter(hit.lat, hit.lng, jitterSeed) : { lat: hit.lat, lng: hit.lng }
          return { ...pos, coord_source: 'community', matched_community: hit.matched }
        }
      }
      return null
    }

    // 3. Properties / Projects
    const propById = new Map<number, any>()
    const properties: any[] = []
    const commPropCounts = new Map<string, { properties: number; units: number }>()
    const bumpComm = (name: string | null | undefined, kind: 'properties' | 'units') => {
      if (!name) return
      const key = name.trim().toLowerCase()
      const cur = commPropCounts.get(key) ?? { properties: 0, units: 0 }
      cur[kind]++
      commPropCounts.set(key, cur)
    }

    // Load properties if user can view properties OR mandates OR leases (needed to resolve coordinates for viewings/units/handovers)
    if (canViewProps || canViewMandates || canViewLeases) {
      const rawProps = q.all<any>(
        `SELECT p.id, p.property_no, p.title, p.project_name, p.emirate, p.department_division, p.property_type,
                p.status, p.launch_status, p.is_off_plan, p.is_exclusive, p.community_ref, p.community_id, p.sub_community,
                p.building_name, p.address, p.makani, p.latitude, p.longitude, p.bedrooms, p.bathrooms, p.area_sqft,
                p.price, p.rent_annual, p.total_units, p.available_units, p.rera_permit_no, p.media,
                d.name AS developer_name, c.name AS community_name
         FROM properties p
         LEFT JOIN developers d ON d.id = p.developer_ref
         LEFT JOIN communities c ON c.id = p.community_ref
         WHERE p.deleted_at IS NULL
         ORDER BY p.id DESC LIMIT 1500`,
      )

      const unitStats = new Map<number, { total: number; available: number }>()
      const uStatRows = q.all<{ property_id: number; total: number; available: number }>(
        `SELECT property_id, COUNT(*) AS total,
                SUM(CASE WHEN status = 'Available' THEN 1 ELSE 0 END) AS available
         FROM units WHERE deleted_at IS NULL GROUP BY property_id`,
      )
      for (const s of uStatRows) {
        unitStats.set(Number(s.property_id), { total: Number(s.total || 0), available: Number(s.available || 0) })
      }

      for (const p of rawProps) {
        const commLabel = p.community_name || (p.community_id && isNaN(Number(p.community_id)) ? p.community_id : null) || p.sub_community || null
        const resolved = resolveFromHints(
          p.latitude,
          p.longitude,
          p.community_ref,
          [commLabel, p.sub_community, p.building_name, p.address, p.title],
          p.emirate || 'Dubai',
          Number(p.id) * 7,
        )
        const stats = unitStats.get(Number(p.id))
        const entry = {
          id: Number(p.id),
          property_no: p.property_no,
          title: p.title || p.building_name || `Project #${p.id}`,
          project_name: p.project_name || p.title,
          emirate: p.emirate || 'Dubai',
          department: p.department_division || 'Secondary Projects',
          property_type: p.property_type || 'Apartment',
          status: p.status || 'Available',
          is_off_plan: Boolean(p.is_off_plan || p.status === 'Off-Plan'),
          is_exclusive: Boolean(p.is_exclusive),
          community: commLabel || resolved?.matched_community || p.emirate || 'Dubai',
          building_name: p.building_name || null,
          developer: p.developer_name || null,
          address: p.address || null,
          makani: p.makani || null,
          bedrooms: p.bedrooms !== null && p.bedrooms !== undefined ? Number(p.bedrooms) : null,
          bathrooms: p.bathrooms !== null && p.bathrooms !== undefined ? Number(p.bathrooms) : null,
          area_sqft: p.area_sqft !== null && p.area_sqft !== undefined ? Number(p.area_sqft) : null,
          price: Number(p.price || 0),
          rent_annual: Number(p.rent_annual || 0),
          total_units: stats?.total ?? Number(p.total_units || 0),
          available_units: stats?.available ?? Number(p.available_units || 0),
          rera_permit_no: p.rera_permit_no || null,
          cover_photo: coverPhotoUrl(p.media),
          lat: resolved?.lat ?? null,
          lng: resolved?.lng ?? null,
          coord_source: resolved?.coord_source ?? null,
        }
        propById.set(entry.id, entry)
        if (canViewProps && entry.lat !== null && entry.lng !== null) {
          properties.push(entry)
          bumpComm(entry.community, 'properties')
        }
      }
    }

    // 4. Units
    const unitById = new Map<number, any>()
    const units: any[] = []
    if (canViewProps || canViewMandates || canViewLeases) {
      const rawUnits = q.all<any>(
        `SELECT u.id, u.unit_no, u.property_id, u.property_title, u.unit_type, u.status,
                u.bedrooms, u.bathrooms, u.area_sqft, u.sale_price, u.rent_annual, u.floor_no,
                u.view, u.furnishing, u.parking_slots, u.makani, u.latitude, u.longitude, u.media,
                a.name AS agent_name
         FROM units u
         LEFT JOIN agents a ON a.id = u.agent_id
         WHERE u.deleted_at IS NULL
         ORDER BY u.id DESC LIMIT 1500`,
      )
      for (const u of rawUnits) {
        const prop = propById.get(Number(u.property_id))
        const ownExact = parseCoordPair(u.latitude, u.longitude)
        let lat: number | null = null
        let lng: number | null = null
        let coordSource: 'exact' | 'property' | 'community' | null = null
        if (ownExact) {
          lat = ownExact.lat
          lng = ownExact.lng
          coordSource = 'exact'
        } else if (prop && prop.lat !== null && prop.lng !== null) {
          // Slight deterministic offset around parent building so sibling units remain selectable on zoom
          const j = deterministicJitter(prop.lat, prop.lng, Number(u.id) * 13, 0.00025)
          lat = j.lat
          lng = j.lng
          coordSource = prop.coord_source === 'exact' ? 'property' : 'community'
        } else {
          const hit = resolveCommunityCoords(u.property_title, 'Dubai')
          if (hit) {
            const j = deterministicJitter(hit.lat, hit.lng, Number(u.id) * 13)
            lat = j.lat
            lng = j.lng
            coordSource = 'community'
          }
        }
        const entry = {
          id: Number(u.id),
          unit_no: u.unit_no,
          property_id: Number(u.property_id || 0) || null,
          property_title: prop?.title || u.property_title || 'Property',
          community: prop?.community || 'Dubai',
          emirate: prop?.emirate || 'Dubai',
          building_name: prop?.building_name || null,
          unit_type: u.unit_type || 'Residential',
          status: u.status || 'Available',
          bedrooms: u.bedrooms !== null && u.bedrooms !== undefined ? Number(u.bedrooms) : null,
          bathrooms: u.bathrooms !== null && u.bathrooms !== undefined ? Number(u.bathrooms) : null,
          area_sqft: u.area_sqft !== null && u.area_sqft !== undefined ? Number(u.area_sqft) : null,
          sale_price: Number(u.sale_price || 0),
          rent_annual: Number(u.rent_annual || 0),
          floor_no: u.floor_no !== null && u.floor_no !== undefined ? Number(u.floor_no) : null,
          view: u.view || null,
          furnishing: u.furnishing || null,
          makani: u.makani || prop?.makani || null,
          agent_name: u.agent_name || null,
          cover_photo: coverPhotoUrl(u.media) || prop?.cover_photo || null,
          lat,
          lng,
          coord_source: coordSource,
        }
        unitById.set(entry.id, entry)
        if (canViewProps && entry.lat !== null && entry.lng !== null) {
          units.push(entry)
          bumpComm(entry.community, 'units')
        }
      }
    }

    // 5. Viewings
    const viewings: any[] = []
    if (canViewMandates) {
      const rawViewings = q.all<any>(
        `SELECT v.id, v.viewing_no, v.property_id, v.property_title, v.unit_id, v.lead_id, v.agent_id,
                v.scheduled_at, v.duration_min, v.status, v.meeting_point, v.checkin_lat, v.checkin_lng,
                v.checked_in_at, v.checked_out_at, v.virtual,
                a.name AS agent_name, COALESCE(l.contact_name, l.company) AS lead_name
         FROM viewings v
         LEFT JOIN agents a ON a.id = v.agent_id
         LEFT JOIN leads l ON l.id = v.lead_id
         WHERE v.deleted_at IS NULL
         ORDER BY v.scheduled_at DESC LIMIT 400`,
      )
      for (const v of rawViewings) {
        const checkin = parseCoordPair(v.checkin_lat, v.checkin_lng)
        const unit = unitById.get(Number(v.unit_id))
        const prop = propById.get(Number(v.property_id))
        const fallback = !checkin && !unit && !prop ? resolveCommunityCoords(v.meeting_point || v.property_title, 'Dubai') : null
        const lat = checkin?.lat ?? unit?.lat ?? prop?.lat ?? fallback?.lat ?? null
        const lng = checkin?.lng ?? unit?.lng ?? prop?.lng ?? fallback?.lng ?? null
        if (lat === null || lng === null) continue
        viewings.push({
          id: Number(v.id),
          viewing_no: v.viewing_no,
          property_id: Number(v.property_id || 0) || null,
          unit_id: Number(v.unit_id || 0) || null,
          property_title: prop?.title || v.property_title || 'Viewing',
          unit_no: unit?.unit_no || null,
          community: unit?.community || prop?.community || fallback?.matched || 'Dubai',
          status: v.status || 'Scheduled',
          scheduled_at: v.scheduled_at,
          meeting_point: v.meeting_point || null,
          agent_name: v.agent_name || null,
          lead_name: v.lead_name || null,
          checked_in_at: v.checked_in_at || null,
          virtual: Boolean(v.virtual),
          lat,
          lng,
          coord_source: checkin ? 'exact' : unit?.coord_source || prop?.coord_source || 'community',
        })
      }
    }

    // 6. Property Visits, Handovers, Inspections, Maintenance (all field operations linked to units/properties)
    const property_visits: any[] = []
    const handovers: any[] = []
    if (canViewProps) {
      const rawPvt = q.all<any>(
        `SELECT pv.id, pv.visit_no, pv.property_id, pv.property_title, pv.unit_id, pv.visit_purpose,
                pv.scheduled_at, pv.status, pv.findings, e.name AS conducted_by_name
         FROM property_visits pv
         LEFT JOIN employees e ON e.id = pv.conducted_by_id
         WHERE pv.deleted_at IS NULL
         ORDER BY pv.scheduled_at DESC LIMIT 300`,
      )
      for (const pv of rawPvt) {
        const unit = unitById.get(Number(pv.unit_id))
        const prop = propById.get(Number(pv.property_id))
        const lat = unit?.lat ?? prop?.lat ?? null
        const lng = unit?.lng ?? prop?.lng ?? null
        if (lat === null || lng === null) continue
        property_visits.push({
          id: Number(pv.id),
          visit_no: pv.visit_no,
          property_id: Number(pv.property_id || 0) || null,
          unit_id: Number(pv.unit_id || 0) || null,
          title: prop?.title || pv.property_title || 'Property Visit',
          unit_no: unit?.unit_no || null,
          community: unit?.community || prop?.community || 'Dubai',
          purpose: pv.visit_purpose || 'Site Visit',
          status: pv.status || 'Scheduled',
          scheduled_at: pv.scheduled_at,
          conducted_by: pv.conducted_by_name || null,
          lat,
          lng,
        })
      }

      const snagCounts = new Map<number, number>()
      for (const s of q.all<{ handover_id: number; open_cnt: number }>(
        `SELECT handover_id, COUNT(*) AS open_cnt FROM snagging_items WHERE deleted_at IS NULL AND status NOT IN ('Completed', 'Verified', 'Rejected') GROUP BY handover_id`,
      )) {
        snagCounts.set(Number(s.handover_id), Number(s.open_cnt || 0))
      }

      const rawHdo = q.all<any>(
        `SELECT h.id, h.handover_no, h.unit_id, h.unit_title, h.handover_type, h.status, h.scheduled_at,
                e.name AS inspector_name
         FROM handovers h
         LEFT JOIN employees e ON e.id = h.inspector_id
         WHERE h.deleted_at IS NULL
         ORDER BY h.scheduled_at DESC LIMIT 300`,
      )
      for (const h of rawHdo) {
        const unit = unitById.get(Number(h.unit_id))
        const fallback = !unit ? resolveCommunityCoords(h.unit_title, 'Dubai') : null
        const lat = unit?.lat ?? fallback?.lat ?? null
        const lng = unit?.lng ?? fallback?.lng ?? null
        if (lat === null || lng === null) continue
        handovers.push({
          id: Number(h.id),
          handover_no: h.handover_no,
          unit_id: Number(h.unit_id || 0) || null,
          unit_title: unit ? `${unit.unit_no} / ${unit.property_title}` : h.unit_title || 'Unit Handover',
          community: unit?.community || fallback?.matched || 'Dubai',
          handover_type: h.handover_type,
          status: h.status || 'Scheduled',
          scheduled_at: h.scheduled_at,
          inspector_name: h.inspector_name || null,
          open_snags: snagCounts.get(Number(h.id)) ?? 0,
          lat,
          lng,
        })
      }
    }

    const inspections: any[] = []
    const maintenance: any[] = []
    if (canViewLeases) {
      const rawIns = q.all<any>(
        `SELECT i.id, i.inspection_no, i.unit_id, i.unit_title, i.inspection_type, i.status, i.scheduled_at,
                e.name AS inspector_name
         FROM inspections i
         LEFT JOIN employees e ON e.id = i.inspector_id
         WHERE i.deleted_at IS NULL
         ORDER BY i.scheduled_at DESC LIMIT 300`,
      )
      for (const ins of rawIns) {
        const unit = unitById.get(Number(ins.unit_id))
        const fallback = !unit ? resolveCommunityCoords(ins.unit_title, 'Dubai') : null
        const lat = unit?.lat ?? fallback?.lat ?? null
        const lng = unit?.lng ?? fallback?.lng ?? null
        if (lat === null || lng === null) continue
        inspections.push({
          id: Number(ins.id),
          inspection_no: ins.inspection_no,
          unit_id: Number(ins.unit_id || 0) || null,
          unit_title: unit ? `${unit.unit_no} / ${unit.property_title}` : ins.unit_title || 'Inspection',
          community: unit?.community || fallback?.matched || 'Dubai',
          inspection_type: ins.inspection_type,
          status: ins.status || 'Scheduled',
          scheduled_at: ins.scheduled_at,
          inspector_name: ins.inspector_name || null,
          lat,
          lng,
        })
      }

      const rawMnt = q.all<any>(
        `SELECT m.id, m.request_no, m.unit_id, m.unit_title, m.category, m.priority, m.status, m.reported_at, m.scheduled_at,
                m.description
         FROM maintenance m
         WHERE m.deleted_at IS NULL AND m.status NOT IN ('Closed', 'Cancelled')
         ORDER BY m.reported_at DESC LIMIT 300`,
      )
      for (const m of rawMnt) {
        const unit = unitById.get(Number(m.unit_id))
        const fallback = !unit ? resolveCommunityCoords(m.unit_title, 'Dubai') : null
        const lat = unit?.lat ?? fallback?.lat ?? null
        const lng = unit?.lng ?? fallback?.lng ?? null
        if (lat === null || lng === null) continue
        maintenance.push({
          id: Number(m.id),
          request_no: m.request_no,
          unit_id: Number(m.unit_id || 0) || null,
          unit_title: unit ? `${unit.unit_no} / ${unit.property_title}` : m.unit_title || 'Maintenance',
          community: unit?.community || fallback?.matched || 'Dubai',
          category: m.category,
          priority: m.priority || 'Medium',
          status: m.status || 'Reported',
          scheduled_at: m.scheduled_at || m.reported_at,
          description: String(m.description || '').slice(0, 140),
          lat,
          lng,
        })
      }
    }

    // 7. Forensic Field Reports (scoped to user unless leader/verifier)
    const rawReports = canSeeAllReports
      ? q.all<any>(
          `SELECT id, report_no, report_type, visit_date, community, building_or_project, unit_no,
                  gps_lat, gps_lng, gps_address_label, met_person_name, met_person_role,
                  asking_price_aed, final_price_aed, yearly_rent_aed, outcome, verification_status,
                  submitted_by_name, photos_json
           FROM forensic_field_reports
           ORDER BY id DESC LIMIT 300`,
        )
      : q.all<any>(
          `SELECT id, report_no, report_type, visit_date, community, building_or_project, unit_no,
                  gps_lat, gps_lng, gps_address_label, met_person_name, met_person_role,
                  asking_price_aed, final_price_aed, yearly_rent_aed, outcome, verification_status,
                  submitted_by_name, photos_json
           FROM forensic_field_reports
           WHERE submitted_by_user_id = ?
           ORDER BY id DESC LIMIT 200`,
          user.id,
        )
    const forensic_reports: any[] = []
    for (const r of rawReports) {
      const exact = parseCoordPair(r.gps_lat, r.gps_lng)
      const fallback = exact ? null : resolveCommunityCoords(`${r.building_or_project || ''} ${r.community || ''}`, 'Dubai')
      const pos = exact ?? (fallback ? deterministicJitter(fallback.lat, fallback.lng, Number(r.id) * 19) : null)
      if (!pos) continue
      const photos = safeJson<any[]>(r.photos_json, [])
      forensic_reports.push({
        id: Number(r.id),
        report_no: r.report_no,
        report_type: r.report_type,
        visit_date: r.visit_date,
        community: r.community || fallback?.matched || 'Dubai',
        building_or_project: r.building_or_project || null,
        unit_no: r.unit_no || null,
        gps_address_label: r.gps_address_label || null,
        met_person_name: r.met_person_name || null,
        met_person_role: r.met_person_role || null,
        asking_price_aed: Number(r.asking_price_aed || 0),
        final_price_aed: Number(r.final_price_aed || 0),
        yearly_rent_aed: Number(r.yearly_rent_aed || 0),
        outcome: r.outcome || 'Follow-Up Pending',
        verification_status: r.verification_status || 'Pending Verification',
        submitted_by_name: r.submitted_by_name || 'Staff',
        photos_count: Array.isArray(photos) ? photos.length : 0,
        lat: pos.lat,
        lng: pos.lng,
        coord_source: exact ? 'exact' : 'community',
      })
    }

    // 8. Live Field Agents (Leadership gets all active agents when include_team=1; others get only their own live pin)
    let agents: any[] = []
    if (canSeeTeam && wantTeam) {
      agents = q.all<any>(
        `SELECT sll.user_id, sll.employee_id, sll.field_session_id,
                sll.lat, sll.lng, sll.accuracy_m, sll.speed_mps, sll.heading, sll.battery_pct,
                sll.purpose, sll.community, sll.is_flagged, sll.flag_reason, sll.updated_at,
                u.name AS user_name, u.email AS user_email, u.designation,
                e.emp_no, e.phone,
                fs.session_no, fs.status AS session_status, fs.assigned_location,
                fs.started_at, fs.duty_date, fs.sos_triggered, fs.sos_reason,
                fs.property_id, fs.viewing_id
         FROM staff_live_locations sll
         JOIN users u ON u.id = sll.user_id
         LEFT JOIN employees e ON e.id = sll.employee_id
         LEFT JOIN field_sessions fs ON fs.id = sll.field_session_id
         WHERE u.deleted_at IS NULL AND u.active = 1
           AND (fs.id IS NULL OR (fs.deleted_at IS NULL AND fs.status IN ('Active (On Duty)', 'SOS Emergency Active')))
         ORDER BY sll.is_flagged DESC, sll.updated_at DESC`,
      )
      // Control 3.10 immutable audit log on team live GPS access
      const accessedAt = nowIso()
      tx(() => {
        if (agents.length > 0) {
          for (const a of agents) {
            createRecord(
              getDef('location_access_logs'),
              {
                field_session_id: a.field_session_id ?? null,
                employee_id: a.employee_id ?? null,
                accessed_by: user.id,
                accessed_at: accessedAt,
                is_within_work_hours: true,
                access_outcome: 'Granted – Active Duty',
                exception_reason: 'Unified Live Operations Map view',
                security_review_required: false,
              },
              { ...req.ctx, system: true },
            )
          }
        } else {
          createRecord(
            getDef('location_access_logs'),
            {
              field_session_id: null,
              employee_id: null,
              accessed_by: user.id,
              accessed_at: accessedAt,
              is_within_work_hours: true,
              access_outcome: 'Granted – Active Duty',
              exception_reason: 'Unified Live Operations Map view (0 active agents)',
              security_review_required: false,
            },
            { ...req.ctx, system: true },
          )
        }
      })
    } else {
      const own = q.get<any>(
        `SELECT sll.user_id, sll.employee_id, sll.field_session_id,
                sll.lat, sll.lng, sll.accuracy_m, sll.speed_mps, sll.heading, sll.battery_pct,
                sll.purpose, sll.community, sll.is_flagged, sll.flag_reason, sll.updated_at,
                u.name AS user_name, u.email AS user_email, u.designation,
                fs.session_no, fs.status AS session_status, fs.assigned_location,
                fs.started_at, fs.duty_date, fs.sos_triggered, fs.sos_reason,
                fs.property_id, fs.viewing_id
         FROM staff_live_locations sll
         JOIN users u ON u.id = sll.user_id
         LEFT JOIN field_sessions fs ON fs.id = sll.field_session_id
         WHERE sll.user_id = ?
           AND (fs.id IS NULL OR (fs.deleted_at IS NULL AND fs.status IN ('Active (On Duty)', 'SOS Emergency Active')))
         LIMIT 1`,
        user.id,
      )
      if (own) agents = [own]
    }

    // 9. Communities summary bubbles (DB communities merged with UAE catalog)
    const communities: any[] = []
    const seenComm = new Set<string>()
    for (const c of commById.values()) {
      if (c.lat === null || c.lng === null) continue
      const key = String(c.name || '').trim().toLowerCase()
      seenComm.add(key)
      const counts = commPropCounts.get(key) ?? { properties: 0, units: 0 }
      communities.push({
        id: Number(c.id),
        code: c.code,
        name: c.name,
        emirate: c.emirate || 'Dubai',
        segment: c.segment || 'Prime',
        avg_price_sqft: Number(c.avg_price_sqft || 0),
        gross_yield_pct: Number(c.gross_yield_pct || 0),
        properties_count: counts.properties,
        units_count: counts.units,
        lat: c.lat,
        lng: c.lng,
      })
    }
    for (const uc of UAE_COMMUNITIES) {
      const key = uc.name.trim().toLowerCase()
      if (seenComm.has(key)) continue
      const counts = commPropCounts.get(key) ?? { properties: 0, units: 0 }
      communities.push({
        id: null,
        code: uc.code,
        name: uc.name,
        emirate: uc.emirate,
        segment: uc.segment,
        avg_price_sqft: uc.ppsf,
        gross_yield_pct: uc.yieldPct,
        properties_count: counts.properties,
        units_count: counts.units,
        lat: uc.lat,
        lng: uc.lng,
      })
    }

    return {
      office,
      can_view_team_gps: canSeeTeam,
      can_view_properties: canViewProps,
      can_view_mandates: canViewMandates,
      can_view_leases: canViewLeases,
      agents,
      properties,
      units,
      viewings,
      property_visits,
      handovers,
      inspections,
      maintenance,
      forensic_reports,
      communities,
      server_time: nowIso(),
    }
  })

  /**
   * Save or update exact GPS coordinates on a Property, Unit, Community, or Viewing check-in.
   */
  app.post('/api/maps/pin', async (req) => {
    const user = requireStaff(req)
    const b = pinSchema.parse(req.body ?? {})
    const def = getDef(b.entity)
    if (!can(user, def.module, 'edit')) {
      throw forbidden(`You do not have permission to update locations on ${def.plural}.`)
    }
    const latStr = b.lat.toFixed(6)
    const lngStr = b.lng.toFixed(6)
    const patchData: Record<string, unknown> =
      b.entity === 'viewings'
        ? {
            checkin_lat: latStr,
            checkin_lng: lngStr,
            checked_in_at: nowIso().slice(0, 16),
          }
        : {
            latitude: latStr,
            longitude: lngStr,
            ...(b.address && b.entity === 'properties' ? { address: b.address } : {}),
            ...(b.makani && (b.entity === 'properties' || b.entity === 'units') ? { makani: b.makani } : {}),
          }

    const updated = patchRecord(def, b.id, patchData, {
      ...req.ctx,
      auditReason: b.reason || `Pinned exact GPS coordinates (${latStr}, ${lngStr}) via Live Map`,
    })
    if (!updated) throw notFound(`${def.label} not found`)
    return { ok: true, entity: b.entity, id: b.id, lat: Number(latStr), lng: Number(lngStr), record: updated }
  })

  /**
   * Fast UAE geocoder & local SWK inventory search for map pin pickers and quick-jump.
   * Returns matching SWK Properties, Units, and UAE Communities first, followed by live UAE address hits.
   */
  app.get('/api/maps/geocode', { config: { rateLimit: { max: 45, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireStaff(req)
    const qRaw = String((req.query as any)?.q || '').trim()
    if (qRaw.length < 2) return { results: [] }
    const low = qRaw.toLowerCase()
    const results: GeocodeHit[] = []

    // 1. Local Properties (if permitted)
    if (can(user, 'properties', 'view')) {
      const like = `%${low}%`
      const props = q.all<any>(
        `SELECT p.id, p.title, p.building_name, p.sub_community, p.address, p.emirate, p.latitude, p.longitude, c.name AS community_name
         FROM properties p
         LEFT JOIN communities c ON c.id = p.community_ref
         WHERE p.deleted_at IS NULL
           AND (lower(COALESCE(p.title,'')) LIKE ? OR lower(COALESCE(p.building_name,'')) LIKE ? OR lower(COALESCE(p.sub_community,'')) LIKE ? OR lower(COALESCE(p.address,'')) LIKE ?)
         ORDER BY p.id DESC LIMIT 6`,
        like,
        like,
        like,
        like,
      )
      for (const p of props) {
        const c = parseCoordPair(p.latitude, p.longitude) ?? resolveCommunityCoords(p.community_name || p.sub_community || p.title, p.emirate)
        if (!c) continue
        results.push({
          label: p.title || p.building_name || `Project #${p.id}`,
          sublabel: [p.community_name || p.sub_community, p.emirate || 'Dubai'].filter(Boolean).join(' · '),
          lat: c.lat,
          lng: c.lng,
          source: 'property',
          entity: 'properties',
          record_id: Number(p.id),
        })
      }

      const units = q.all<any>(
        `SELECT u.id, u.unit_no, u.property_title, u.latitude, u.longitude, p.latitude AS prop_lat, p.longitude AS prop_lng, p.sub_community, p.emirate
         FROM units u
         LEFT JOIN properties p ON p.id = u.property_id
         WHERE u.deleted_at IS NULL
           AND (lower(COALESCE(u.unit_no,'')) LIKE ? OR lower(COALESCE(u.property_title,'')) LIKE ?)
         ORDER BY u.id DESC LIMIT 5`,
        like,
        like,
      )
      for (const u of units) {
        const c = parseCoordPair(u.latitude, u.longitude) ?? parseCoordPair(u.prop_lat, u.prop_lng) ?? resolveCommunityCoords(u.sub_community || u.property_title, u.emirate)
        if (!c) continue
        results.push({
          label: `Unit ${u.unit_no} · ${u.property_title || 'Property'}`,
          sublabel: [u.sub_community, u.emirate || 'Dubai'].filter(Boolean).join(' · '),
          lat: c.lat,
          lng: c.lng,
          source: 'unit',
          entity: 'units',
          record_id: Number(u.id),
        })
      }
    }

    // 2. Built-in UAE Communities catalog (instant, offline-safe)
    for (const c of UAE_COMMUNITIES) {
      if (results.length >= 12) break
      if (c.name.toLowerCase().includes(low) || c.area.toLowerCase().includes(low) || c.emirate.toLowerCase().includes(low)) {
        results.push({
          label: c.name,
          sublabel: `${c.area} · ${c.emirate}, UAE`,
          lat: c.lat,
          lng: c.lng,
          source: 'community',
        })
      }
    }

    // 3. Live UAE Nominatim geocoder (cached 10 minutes, compliant User-Agent, 4s timeout)
    const cached = geocodeCache.get(low)
    if (cached && Date.now() - cached.at < GEOCODE_TTL_MS) {
      for (const h of cached.items) results.push(h)
    } else if (qRaw.length >= 3) {
      const ac = new AbortController()
      const timer = setTimeout(() => ac.abort(), 4000)
      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(qRaw)}&format=json&limit=5&countrycodes=ae&addressdetails=1`
        const res = await fetch(url, {
          signal: ac.signal,
          headers: {
            'User-Agent': 'SWK-Properties-OS/1.0 (https://os.swk.properties; ops@swkpropertiesuae.com)',
            'Accept-Language': 'en,ar',
          },
        })
        if (res.ok) {
          const arr = (await res.json()) as any[]
          const remote: GeocodeHit[] = []
          if (Array.isArray(arr)) {
            for (const row of arr) {
              const lat = Number(row?.lat)
              const lng = Number(row?.lon)
              if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
              const display = String(row?.display_name || '')
              const name = String(row?.name || display.split(',')[0] || qRaw).trim()
              remote.push({
                label: name,
                sublabel: display.slice(0, 110),
                lat,
                lng,
                source: 'uae_search',
              })
            }
          }
          if (geocodeCache.size > 200) {
            const oldest = geocodeCache.keys().next().value
            if (oldest) geocodeCache.delete(oldest)
          }
          geocodeCache.set(low, { at: Date.now(), items: remote })
          for (const h of remote) results.push(h)
        }
      } catch {
        /* ignore transient network/timeout errors — local UAE catalog & inventory hits still returned */
      } finally {
        clearTimeout(timer)
      }
    }

    return { results: results.slice(0, 15) }
  })
}

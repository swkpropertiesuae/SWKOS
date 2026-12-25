import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Isolated temp DATA_DIR before importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-maps-live-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.APP_SECRET = 'test-maps-live-secret-0123456789abcdef'

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.expo') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else if (/\.(ts|tsx|js|jsx|css|html)$/.test(entry.name)) out.push(full)
  }
  return out
}

async function run() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const authMod = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { createRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')

  let app: Awaited<ReturnType<typeof buildApp>> | null = null

  try {
    // -------------------------------------------------------------------------
    // 0. Static regression check: zero tile.openstreetmap.org anywhere in source
    // -------------------------------------------------------------------------
    const repoRoot = path.resolve(process.cwd())
    const files = [
      ...walkFiles(path.join(repoRoot, 'src')),
      ...walkFiles(path.join(repoRoot, 'mobile-native', 'src')),
    ]
    const offenders = files.filter((f) => fs.readFileSync(f, 'utf8').includes('tile.openstreetmap.org'))
    assert.deepEqual(offenders, [], `tile.openstreetmap.org must not appear in source files: ${offenders.join(', ')}`)

    syncSchema()
    await seedReference()

    const ownerUser = q.get<{ id: number; email: string }>(`SELECT id, email FROM users WHERE lower(email) = 'shabib@swk.properties' AND deleted_at IS NULL`)!
    const agentUser = q.get<{ id: number; email: string }>(`SELECT id, email FROM users WHERE lower(email) = 'talha@swk.properties' AND deleted_at IS NULL`)!
    assert.ok(ownerUser && agentUser, 'seeded owner and agent users must exist')

    const dxbBranchId = q.val<number>(`SELECT id FROM branches WHERE code = 'DXB'`)!
    const portalRoleId = q.val<number>(`SELECT id FROM roles WHERE name = 'Customer Portal'`)!
    const now = new Date().toISOString()
    const partyId = q.insert(
      `INSERT INTO parties(name, is_customer, status, created_at, updated_at) VALUES (?,?,?,?,?)`,
      'Portal Map Test Co', 1, 'Active', now, now,
    )
    const portalUserId = q.insert(
      `INSERT INTO users(name, email, password_hash, role_id, branch_id, party_id, active, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      'Portal Map User', 'portal-map@example.test', authMod.hashPassword('PortalMap-2026!'), portalRoleId, dxbBranchId, partyId, 1, 0, now, now,
    )

    const ownerTok = authMod.createSession(ownerUser.id).token
    const agentTok = authMod.createSession(agentUser.id).token
    const portalTok = authMod.createSession(portalUserId).token

    const ownerCookie = `swk_sid=${ownerTok}`
    const agentCookie = `swk_sid=${agentTok}`
    const portalCookie = `swk_sid=${portalTok}`

    app = await buildApp()

    // Seed a property, unit, and viewing for pin & overview checks
    const prop = createRecord(getDef('properties'), {
      title: 'Marina Gate Tower 1 Test',
      property_type: 'Apartment',
      status: 'Available',
      emirate: 'Dubai',
      sub_community: 'Dubai Marina',
      price: 2_850_000,
    }, SYSTEM_CTX)

    const unit = createRecord(getDef('units'), {
      property_id: prop.id,
      unit_no: 'MG1-2404',
      unit_type: 'Apartment',
      bedrooms: 2,
      status: 'Available',
      price: 2_850_000,
    }, SYSTEM_CTX)

    const existingAgentId = q.val<number>(`SELECT id FROM agents WHERE deleted_at IS NULL LIMIT 1`)
      ?? createRecord(getDef('agents'), { name: 'Map Test Agent', dld_broker_id: 'BRN-MAP-99001', status: 'Active' }, SYSTEM_CTX).id
    const landlordPartyId = createRecord(getDef('parties'), { name: 'Marina Gate Landlord', status: 'Active' }, SYSTEM_CTX).id
    const leadRec = createRecord(getDef('leads'), { company: 'Marina Gate Buyer', contact_name: 'Marina Gate Buyer', status: 'New' }, SYSTEM_CTX)
    const mandateRec = createRecord(getDef('mandates'), {
      property_id: prop.id,
      mandate_type: 'Exclusive Sale',
      status: 'Active',
      owner_id: landlordPartyId,
      agent_id: existingAgentId,
      start_date: now.slice(0, 10),
      end_date: '2027-12-31',
    }, SYSTEM_CTX)

    const viewing = createRecord(getDef('viewings'), {
      mandate_id: mandateRec.id,
      property_id: prop.id,
      unit_id: unit.id,
      lead_id: leadRec.id,
      agent_id: existingAgentId,
      scheduled_at: new Date(Date.now() + 3600_000).toISOString().slice(0, 16),
      status: 'Scheduled',
    }, SYSTEM_CTX)

    // -------------------------------------------------------------------------
    // 1. Auth & RBAC on /api/maps/*
    // -------------------------------------------------------------------------
    const unauthRes = await app.inject({ method: 'GET', url: '/api/maps/overview' })
    assert.equal(unauthRes.statusCode, 401)

    const portalOverview = await app.inject({
      method: 'GET',
      url: '/api/maps/overview',
      headers: { cookie: portalCookie },
    })
    assert.equal(portalOverview.statusCode, 403, 'Customer portal must be denied /api/maps/overview')

    const portalPin = await app.inject({
      method: 'POST',
      url: '/api/maps/pin',
      headers: { cookie: portalCookie, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { entity: 'properties', id: prop.id, lat: 25.0869, lng: 55.1471 },
    })
    assert.equal(portalPin.statusCode, 403, 'Customer portal must be denied /api/maps/pin')

    // -------------------------------------------------------------------------
    // 2. POST /api/maps/pin updates exact coordinates on property, unit, viewing
    // -------------------------------------------------------------------------
    const badCoordRes = await app.inject({
      method: 'POST',
      url: '/api/maps/pin',
      headers: { cookie: ownerCookie, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { entity: 'properties', id: prop.id, lat: 120, lng: 55.14 },
    })
    assert.equal(badCoordRes.statusCode, 400, 'Out-of-range coordinates must return 400')

    const pinPropRes = await app.inject({
      method: 'POST',
      url: '/api/maps/pin',
      headers: { cookie: ownerCookie, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { entity: 'properties', id: prop.id, lat: 25.08697, lng: 55.14709, address: 'Marina Gate 1, Dubai Marina' },
    })
    assert.equal(pinPropRes.statusCode, 200, pinPropRes.body)
    assert.equal(pinPropRes.json().ok, true)

    const pinUnitRes = await app.inject({
      method: 'POST',
      url: '/api/maps/pin',
      headers: { cookie: ownerCookie, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { entity: 'units', id: unit.id, lat: 25.08705, lng: 55.14715 },
    })
    assert.equal(pinUnitRes.statusCode, 200, pinUnitRes.body)

    const pinViewingRes = await app.inject({
      method: 'POST',
      url: '/api/maps/pin',
      headers: { cookie: ownerCookie, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { entity: 'viewings', id: viewing.id, lat: 25.08701, lng: 55.14711 },
    })
    assert.equal(pinViewingRes.statusCode, 200, pinViewingRes.body)

    // -------------------------------------------------------------------------
    // 3. Mobile POST /api/v1/field-gps syncs live to staff_live_locations,
    //    duty_location_batches, and GET /api/field-gps/live + /trail
    // -------------------------------------------------------------------------
    const mobileHeaders = {
      authorization: `Bearer ${agentTok}`,
      'x-swk-client': 'native',
      'content-type': 'application/json',
    }
    const startRes = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: mobileHeaders,
      payload: {
        purpose: 'Property Viewing',
        destinationLabel: 'Marina Gate 1 · Unit 2404',
        lat: 25.0869,
        lng: 55.1471,
        accuracyM: 12,
      },
    })
    assert.equal(startRes.statusCode, 200, startRes.body)
    const visitId = String(startRes.json().visit.id)
    assert.ok(Number(visitId) > 0, `expected positive visit id, got ${visitId}`)
    const sessNo = q.val<string>(`SELECT session_no FROM field_sessions WHERE id = ?`, Number(visitId))
    assert.ok(sessNo && sessNo.startsWith('GPS-'), `expected GPS-* session_no, got ${sessNo}`)

    const liveRowAfterStart = q.get<any>(`SELECT * FROM staff_live_locations WHERE user_id = ?`, agentUser.id)
    assert.ok(liveRowAfterStart, 'mobile field-gps start must upsert staff_live_locations')
    assert.ok(Math.abs(Number(liveRowAfterStart.lat) - 25.0869) < 0.0005)
    assert.equal(Number(liveRowAfterStart.is_flagged || 0), 0)

    // Waypoint from mobile updates live pin and appends breadcrumb batch
    const wpRes = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: mobileHeaders,
      payload: {
        action: 'waypoint',
        visitId,
        lat: 25.0882,
        lng: 55.1489,
        accuracyM: 9,
        note: 'Arrived at Marina Gate lobby',
      },
    })
    assert.equal(wpRes.statusCode, 200, wpRes.body)

    const liveRowAfterWp = q.get<any>(`SELECT * FROM staff_live_locations WHERE user_id = ?`, agentUser.id)
    assert.ok(Math.abs(Number(liveRowAfterWp.lat) - 25.0882) < 0.0005, 'waypoint must move live pin')

    const ownerLiveRes = await app.inject({
      method: 'GET',
      url: '/api/field-gps/live',
      headers: { cookie: ownerCookie },
    })
    assert.equal(ownerLiveRes.statusCode, 200, ownerLiveRes.body)
    const liveAgents = ownerLiveRes.json().agents as any[]
    const liveAgent = liveAgents.find((a) => Number(a.user_id) === agentUser.id)
    assert.ok(liveAgent, 'mobile-started visit must appear on Leadership GET /api/field-gps/live')
    assert.ok(Math.abs(Number(liveAgent.lat) - 25.0882) < 0.0005)

    // Trail inspection by Owner should return both start + waypoint points
    const trailRes = await app.inject({
      method: 'GET',
      url: `/api/field-gps/sessions/${visitId}/trail?reason=Automated+map+sync+verification`,
      headers: { cookie: ownerCookie },
    })
    assert.equal(trailRes.statusCode, 200, trailRes.body)
    const trailPts = trailRes.json().points as any[]
    assert.ok(trailPts.length >= 2, `expected >= 2 breadcrumb trail points from mobile visit, got ${trailPts.length}`)

    // -------------------------------------------------------------------------
    // 4. GET /api/maps/overview returns all layers + enforces leadership team scope + Control 3.10 audit
    // -------------------------------------------------------------------------
    const auditBefore = Number(q.val<number>(`SELECT COUNT(*) FROM location_access_logs WHERE accessed_by = ?`, ownerUser.id) ?? 0)
    const ownerOverviewRes = await app.inject({
      method: 'GET',
      url: '/api/maps/overview?include_team=1',
      headers: { cookie: ownerCookie },
    })
    assert.equal(ownerOverviewRes.statusCode, 200, ownerOverviewRes.body)
    const ov = ownerOverviewRes.json()
    assert.ok(ov.office && Number.isFinite(ov.office.lat), 'office coordinates must be returned')
    assert.equal(ov.can_view_team_gps, true)
    assert.ok(ov.agents.some((a: any) => Number(a.user_id) === agentUser.id), 'owner overview must include live mobile agent')
    const pinnedProp = ov.properties.find((p: any) => Number(p.id) === prop.id)
    assert.ok(pinnedProp && pinnedProp.coord_source === 'exact', 'pinned property must appear with coord_source=exact')
    const pinnedUnit = ov.units.find((u: any) => Number(u.id) === unit.id)
    assert.ok(pinnedUnit && pinnedUnit.coord_source === 'exact', 'pinned unit must appear with coord_source=exact')
    const pinnedViewing = ov.viewings.find((v: any) => Number(v.id) === viewing.id)
    assert.ok(pinnedViewing && pinnedViewing.coord_source === 'exact', 'checked-in viewing must appear with coord_source=exact')
    assert.equal(pinnedViewing.lead_name, 'Marina Gate Buyer', 'viewing lead_name must resolve cleanly')
    assert.ok(Array.isArray(ov.communities) && ov.communities.length > 0, 'communities layer must be populated')

    const auditAfter = Number(q.val<number>(`SELECT COUNT(*) FROM location_access_logs WHERE accessed_by = ?`, ownerUser.id) ?? 0)
    assert.ok(auditAfter > auditBefore, 'Leadership overview with include_team=1 must log Control 3.10 audit entry')

    // Regular staff member asking for include_team=1 only gets own pin (never teammates)
    const agentOverviewRes = await app.inject({
      method: 'GET',
      url: '/api/maps/overview?include_team=1',
      headers: { cookie: agentCookie },
    })
    assert.equal(agentOverviewRes.statusCode, 200, agentOverviewRes.body)
    const aov = agentOverviewRes.json()
    assert.equal(aov.can_view_team_gps, false)
    assert.ok(aov.agents.every((a: any) => Number(a.user_id) === agentUser.id), 'non-leadership must only see own live pin')

    // SOS + End from mobile cleanly updates and clears live location
    const sosRes = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: mobileHeaders,
      payload: { action: 'sos', visitId, lat: 25.0883, lng: 55.1490, reason: 'SOS sync test' },
    })
    assert.equal(sosRes.statusCode, 200, sosRes.body)
    assert.equal(Number(q.val<number>(`SELECT is_flagged FROM staff_live_locations WHERE user_id = ?`, agentUser.id)), 1)

    const endRes = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: mobileHeaders,
      payload: { action: 'end', visitId, outcomeNotes: 'Viewing done' },
    })
    assert.equal(endRes.statusCode, 200, endRes.body)
    const liveRowAfterEnd = q.get<any>(`SELECT * FROM staff_live_locations WHERE user_id = ?`, agentUser.id)
    assert.equal(liveRowAfterEnd, undefined, 'ending mobile visit must delete staff_live_locations row')

    // -------------------------------------------------------------------------
    // 5. GET /api/maps/geocode resolves local SWK properties & UAE communities
    // -------------------------------------------------------------------------
    // OpenStreetMap may be out of reach here, so only results of the OS itself are asserted.
    const geocode = async (search: string, cookie: string) => {
      const r = await app!.inject({ method: 'GET', url: `/api/maps/geocode?q=${encodeURIComponent(search)}`, headers: { cookie } })
      assert.equal(r.statusCode, 200, r.body)
      return r.json().results as any[]
    }
    const [first] = await geocode('Marina Gate', ownerCookie)
    assert.ok(first?.source === 'property' && first.record_id === prop.id, 'local property Marina Gate must match first')
    assert.ok((await geocode('Dubai Marina', agentCookie)).some((r) => r.source === 'community' && r.label === 'Dubai Marina'), 'agents find UAE communities')
    assert.ok(!(await geocode('Marina Gate', agentCookie)).some((r) => r.source === 'property'), 'without access to properties none are listed')

    console.log('✅ maps-live.ts: ALL assertions passed (Esri guard, RBAC, pin save, mobile->live sync, trail, Control 3.10 audit, geocode)')
  } finally {
    if (app) await app.close()
    mainDb.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

run().catch((err) => {
  console.error('❌ maps-live.ts FAILED:', err)
  process.exit(1)
})

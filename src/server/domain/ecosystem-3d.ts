/**
 * Pure TypeScript glTF 2.0 Binary (.glb) architectural 3D model generator.
 * Produces an interactive PBR 3D massing model tailored to the project's typology
 * (Dubai Luxury Tower, Contemporary Villa Compound, or Commercial Landmark)
 * so every project has an instant 3D model even before external AI 3D providers run.
 */

interface MatSpec {
  name: string
  color: [number, number, number, number]
  metallic: number
  roughness: number
  emissive?: [number, number, number]
}

interface MeshBuild {
  matIdx: number
  positions: number[]
  normals: number[]
  indices: number[]
}

const MATERIALS: MatSpec[] = [
  // 0: Warm Travertine / Stone base
  { name: 'Travertine', color: [0.89, 0.85, 0.78, 1], metallic: 0.05, roughness: 0.65 },
  // 1: Architectural Curtain Glass
  { name: 'CurtainGlass', color: [0.14, 0.28, 0.42, 1], metallic: 0.85, roughness: 0.14 },
  // 2: Champagne Gold Architectural Fins
  { name: 'ChampagneGold', color: [0.83, 0.68, 0.36, 1], metallic: 0.92, roughness: 0.24 },
  // 3: Obsidian Slate / Plinth
  { name: 'ObsidianPlinth', color: [0.09, 0.11, 0.16, 1], metallic: 0.2, roughness: 0.55 },
  // 4: Infinity Pool Water
  { name: 'InfinityPool', color: [0.08, 0.62, 0.74, 1], metallic: 0.15, roughness: 0.08, emissive: [0.02, 0.16, 0.22] },
  // 5: Landscaped Courtyard Greenery
  { name: 'Landscape', color: [0.18, 0.38, 0.24, 1], metallic: 0.0, roughness: 0.88 },
  // 6: Warm Interior Crown Glow
  { name: 'CrownGlow', color: [1.0, 0.9, 0.68, 1], metallic: 0.1, roughness: 0.2, emissive: [0.75, 0.58, 0.28] },
]

function addBox(mesh: MeshBuild, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2
  const faces: { n: [number, number, number]; v: [number, number, number][] }[] = [
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ]
  for (const f of faces) {
    const base = mesh.positions.length / 3
    for (const [vx, vy, vz] of f.v) {
      mesh.positions.push(cx + vx, cy + vy, cz + vz)
      mesh.normals.push(f.n[0], f.n[1], f.n[2])
    }
    mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
}

export function buildArchitecturalGlb(opts: {
  title: string
  propertyType?: string
  bedrooms?: number
  seed?: number
}): Buffer {
  const meshes: MeshBuild[] = MATERIALS.map((_, matIdx) => ({ matIdx, positions: [], normals: [], indices: [] }))
  const box = (mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => addBox(meshes[mat]!, x, y, z, sx, sy, sz)

  const pt = String(opts.propertyType || '').toLowerCase()
  const isVilla = /villa|mansion|townhouse|house|bungalow|chalet/.test(pt)
  const isCommercial = /office|commercial|retail|warehouse|plot/.test(pt)
  const beds = Math.max(1, Math.min(8, Number(opts.bedrooms || 3)))
  const variant = Math.abs(Number(opts.seed || opts.title.length)) % 3

  // Shared site plinth & landscaping
  box(3, 0, -0.25, 0, 14, 0.5, 14)
  box(5, 0, 0.04, 0, 12.8, 0.08, 12.8)
  box(0, 0, 0.1, 0, 11.4, 0.12, 11.4)

  if (isVilla) {
    // Contemporary Dubai Luxury Villa Compound
    // Ground floor stone volume
    box(0, -0.6, 1.1, -0.5, 7.2, 2.0, 5.4)
    // Double-height glazed living atrium
    box(1, 0.4, 1.15, 0.6, 5.6, 1.9, 3.6)
    // Cantilevered upper floor master suite
    box(0, 0.5, 3.1, -0.2, 8.2 + beds * 0.2, 1.8, 5.6)
    box(1, 0.6, 3.1, 0.2, 7.6 + beds * 0.2, 1.5, 5.1)
    // Champagne gold architectural slab edges & vertical louvers
    box(2, 0.5, 2.15, -0.2, 8.6 + beds * 0.2, 0.16, 6.0)
    box(2, 0.5, 4.08, -0.2, 8.6 + beds * 0.2, 0.18, 6.0)
    for (let i = -3; i <= 3; i++) {
      box(2, i * 1.1, 3.1, 2.75, 0.1, 1.75, 0.18)
    }
    // Rooftop terrace pergola & warm glow
    box(2, 0.4, 4.9, -0.6, 5.4, 0.12, 3.6)
    box(6, 0.4, 4.35, -0.6, 4.2, 0.35, 2.6)
    // Sunken infinity pool + sun deck
    box(0, 0.8, 0.22, 4.2, 8.2, 0.24, 3.0)
    box(4, 0.8, 0.3, 4.2, 6.8, 0.14, 2.1)
    // Garden boundary planters
    box(5, -4.8, 0.4, 2.0, 1.2, 0.6, 6.5)
    box(5, 4.8, 0.4, -2.0, 1.2, 0.6, 6.5)
  } else if (isCommercial) {
    // Sculpted Commercial Glass Headquarters
    box(3, 0, 0.8, 0, 9.2, 1.4, 8.2)
    box(1, 0, 5.8, 0, 6.4, 9.6, 5.4)
    box(2, 0, 10.75, 0, 6.8, 0.28, 5.8)
    box(6, 0, 10.95, 0, 5.8, 0.25, 4.8)
    for (let f = 1; f <= 8; f++) {
      box(2, 0, 1.2 + f * 1.15, 0, 6.65, 0.1, 5.65)
    }
    box(4, 0, 0.24, 4.9, 6.4, 0.12, 1.4)
  } else {
    // Sculpted Dubai Luxury Residential Tower (Off-Plan / Apartment / Penthouse)
    const floors = 10 + (beds % 4) * 2
    const podiumH = 1.6
    // Podium with landscaped amenity deck & infinity pool
    box(0, 0, podiumH / 2 + 0.12, 0, 9.6, podiumH, 8.4)
    box(2, 0, podiumH + 0.16, 0, 9.9, 0.14, 8.7)
    box(4, 0, podiumH + 0.24, 3.1, 6.2, 0.12, 1.7)
    box(5, -3.7, podiumH + 0.28, 3.1, 1.4, 0.22, 1.6)
    box(5, 3.7, podiumH + 0.28, 3.1, 1.4, 0.22, 1.6)

    // Main glass tower shaft
    const towerH = floors * 0.78
    const baseY = podiumH + 0.22
    const w = variant === 1 ? 5.6 : 4.8
    const d = variant === 2 ? 4.8 : 4.2
    box(1, 0, baseY + towerH / 2, -0.5, w, towerH, d)

    // Stepped luxury balcony slabs in champagne gold
    for (let i = 0; i <= floors; i++) {
      const y = baseY + i * 0.78
      const taper = i > floors - 3 ? 0.86 : 1.0
      const wave = Math.sin(i * 0.7) * 0.18
      box(2, wave, y, -0.5, (w + 0.65) * taper, 0.12, (d + 0.65) * taper)
    }

    // Twin vertical architectural stone fins
    box(0, -w / 2 - 0.15, baseY + towerH * 0.48, -0.5, 0.45, towerH * 0.96, d * 0.65)
    box(0, w / 2 + 0.15, baseY + towerH * 0.48, -0.5, 0.45, towerH * 0.96, d * 0.65)

    // Penthouse sky-crown & warm golden lantern
    const crownY = baseY + towerH
    box(1, 0, crownY + 0.7, -0.5, w * 0.76, 1.3, d * 0.76)
    box(6, 0, crownY + 1.45, -0.5, w * 0.68, 0.35, d * 0.68)
    box(2, 0, crownY + 1.72, -0.5, w * 0.84, 0.18, d * 0.84)
    // Secondary wing for twin-tower aesthetic on variant 0
    if (variant === 0) {
      const wingH = towerH * 0.66
      box(1, -3.5, baseY + wingH / 2, -1.2, 2.5, wingH, 2.8)
      for (let i = 0; i <= Math.floor(floors * 0.66); i++) {
        box(2, -3.5, baseY + i * 0.78, -1.2, 2.9, 0.1, 3.2)
      }
    }
  }

  // Pack geometry into glTF 2.0 binary buffers
  const active = meshes.filter(m => m.indices.length > 0)
  const binChunks: Buffer[] = []
  const bufferViews: any[] = []
  const accessors: any[] = []
  const primitives: any[] = []
  let byteOffset = 0

  const pushBuf = (buf: Buffer, target: number) => {
    const pad = (4 - (buf.length % 4)) % 4
    const padded = pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf
    const viewIdx = bufferViews.length
    bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, target })
    binChunks.push(padded)
    byteOffset += padded.length
    return viewIdx
  }

  for (const m of active) {
    const posArr = new Float32Array(m.positions)
    const normArr = new Float32Array(m.normals)
    const idxArr = new Uint32Array(m.indices)

    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    for (let i = 0; i < posArr.length; i += 3) {
      const x = posArr[i]!, y = posArr[i + 1]!, z = posArr[i + 2]!
      if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z
      if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z
    }

    const posView = pushBuf(Buffer.from(posArr.buffer), 34962)
    const normView = pushBuf(Buffer.from(normArr.buffer), 34962)
    const idxView = pushBuf(Buffer.from(idxArr.buffer), 34963)

    const posAcc = accessors.length
    accessors.push({ bufferView: posView, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] })
    const normAcc = accessors.length
    accessors.push({ bufferView: normView, componentType: 5126, count: normArr.length / 3, type: 'VEC3' })
    const idxAcc = accessors.length
    accessors.push({ bufferView: idxView, componentType: 5125, count: idxArr.length, type: 'SCALAR' })

    primitives.push({ attributes: { POSITION: posAcc, NORMAL: normAcc }, indices: idxAcc, material: m.matIdx })
  }

  const binBuf = Buffer.concat(binChunks)
  const gltf = {
    asset: { version: '2.0', generator: 'SWK OS Architectural 3D Engine' },
    scene: 0,
    scenes: [{ name: opts.title, nodes: [0] }],
    nodes: [{ name: opts.title, mesh: 0 }],
    meshes: [{ name: opts.title, primitives }],
    materials: MATERIALS.map(m => ({
      name: m.name,
      pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metallic, roughnessFactor: m.roughness },
      ...(m.emissive ? { emissiveFactor: m.emissive } : {}),
    })),
    buffers: [{ byteLength: binBuf.length }],
    bufferViews,
    accessors,
  }

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8')
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4
  const jsonBuf = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length
  const header = Buffer.alloc(12)
  header.write('glTF', 0, 'ascii')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(totalLen, 8)

  const jsonHdr = Buffer.alloc(8)
  jsonHdr.writeUInt32LE(jsonBuf.length, 0)
  jsonHdr.writeUInt32LE(0x4e4f534a, 4) // JSON

  const binHdr = Buffer.alloc(8)
  binHdr.writeUInt32LE(binBuf.length, 0)
  binHdr.writeUInt32LE(0x004e4942, 4) // BIN

  return Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf])
}

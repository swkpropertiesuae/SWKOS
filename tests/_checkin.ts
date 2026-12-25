import crypto from 'node:crypto'
import { createCanvas } from '@napi-rs/canvas'

/** A new picture every time, as a phone camera makes one: light, with detail. */
export function photo(fill?: string): string {
  const c = createCanvas(480, 640), g = c.getContext('2d')
  g.fillStyle = fill ?? '#dfe8f0'; g.fillRect(0, 0, 480, 640)
  if (!fill) for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${Math.random() * 360} 60% 45%)`; g.beginPath(); g.arc(Math.random() * 480, Math.random() * 640, 20 + Math.random() * 60, 0, 7); g.fill() }
  return c.toBuffer('image/jpeg', 80).toString('base64')
}
/** What a check-in needs besides the network and the phone. */
export async function proof(task: () => Promise<{ photo_token: string }>) {
  return { photo: photo(), photo_token: (await task()).photo_token, gps_lat: 25.2131, gps_lng: 55.2768, gps_accuracy_m: 20 }
}
/** A phone's own key, as the website keeps it in the browser. */
export function phoneKey() {
  const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), j = kp.publicKey.export({ format: 'jwk' }) as any
  return {
    pub: { kty: j.kty, crv: j.crv, x: j.x, y: j.y },
    sign: (challenge: string, payload: string) => crypto.sign('sha256', Buffer.from(`${challenge}.${payload}`), { key: kp.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url'),
  }
}

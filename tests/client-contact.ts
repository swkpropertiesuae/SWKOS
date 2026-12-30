// The one contact clients get: Shabib Siraj, 055 155 4680. Staff share under their own name with the same number.
import assert from 'node:assert/strict'
import { clientContact, clientSignOff, ourContactOnly } from '../src/shared/client-contact'

const OUR = '+971 55 155 4680'
assert.deepEqual(clientContact(), { name: 'Shabib Siraj', phone: OUR, email: 'info@swkpropertiesuae.com', whatsapp: 'https://wa.me/971551554680' })
assert.equal(clientContact(' Talha Shabbir ').name, 'Talha Shabbir')
for (const login of ['SWK Admin', 'Demo user', 'System', '', null]) assert.equal(clientContact(login).name, 'Shabib Siraj')
assert.ok(clientSignOff('Fareed').startsWith(`Fareed, ${OUR}\n`))

// every other number and e-mail becomes ours
for (const other of ['050 123 4567', '+971 50 123 4567', '+971-4-330-4899', '04 330 4899', '+44 7704 302019', '00971 50 123 4567', '971 50 123 4567', '+971 56 433 0448']) {
  assert.equal(ourContactOnly(`Call Fareed on ${other}.`), `Call Fareed on ${OUR}.`, other)
}
assert.equal(ourContactOnly('+971501234567'), '+971551554680')
assert.equal(ourContactOnly('0551554680'), '0551554680', 'ours in another spelling stays')
assert.equal(ourContactOnly('https://wa.me/447704302019?text=Hi'), 'https://wa.me/971551554680?text=Hi')
assert.equal(ourContactOnly('tel:+971501234567'), 'tel:+971551554680')
assert.equal(ourContactOnly('Write to fareed@swk.properties'), 'Write to info@swkpropertiesuae.com')
assert.deepEqual(ourContactOnly({ agent: { phone: '971501234567' }, list: ['050 123 4567'] }), { agent: { phone: '971551554680' }, list: [OUR] })

// what is not a contact stays exactly as it is
const kept = {
  permit: '71234567890', reference: '0123456789', price: 'AED 1,250,000', date: '30/12/2026', at: '2026-12-30T10:15:00.000Z', size: '1,250 sq ft', orn: 'RERA ORN 51517',
  photo: 'https://example.com/a/0501234567/1.jpg', file: '/media/launches/050-123-4567.webp', amount: 2500000, none: null, coords: '25.2048493, 55.2707828',
}
assert.deepEqual(ourContactOnly(kept), kept)
console.log('client-contact: all checks passed')

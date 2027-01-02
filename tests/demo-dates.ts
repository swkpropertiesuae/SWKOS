import assert from 'node:assert/strict'
import { demoSickLeaveDates } from '../src/server/seed/dates'
import { addDays } from '../src/server/util'
import { taxFilings } from '../src/server/domain/compliance'

for (const start of ['2026-10-05', '2027-01-01', '2028-03-01']) {
  for (let offset = 0; offset < 7; offset++) {
    const today = addDays(start, offset)
    const { from_date, to_date } = demoSickLeaveDates(today)
    assert.ok(from_date < to_date && to_date < today)
    let workingDays = 0
    for (let date = from_date; date <= to_date; date = addDays(date, 1)) {
      if (![0, 6].includes(new Date(date + 'T00:00:00Z').getUTCDay())) workingDays++
    }
    assert.equal(workingDays, 2, `two working days for demo seeded on ${today}`)
  }
}
assert.deepEqual(demoSickLeaveDates('2026-10-09'), { from_date: '2026-10-01', to_date: '2026-10-02' })
console.log('Demo dates passed: every weekday, year boundary and leap-year month boundary; exactly two past working days.')

// Tax calendar: on 1 January last year's returns are the ones due next.
const due = (today: string, fye = '12-31', licence = '') => taxFilings(today, fye, licence).map(t => `${t.type} ${t.period} ${t.due}`)
const jan = due('2027-01-01', '12-31', '2026-08-17')
assert.ok(jan.includes('Corporate tax return FY2026 2027-09-30') && jan.includes('VAT return 2026-Q4 2027-01-28'))
assert.equal(jan.length, 7, 'two open filings of last year and the five of this year')
assert.equal(due('2027-01-29').filter(t => t.includes('2026')).length, 1, 'the VAT return that has passed is not added again')
assert.equal(due('2027-10-01').length, 5, 'nothing of last year once its tax return has passed')
assert.equal(due('2027-01-01', '12-31', '2027-01-01').length, 5, 'nothing of last year for a company licensed this year')
assert.equal(due('2026-12-31', '12-31', '2026-08-17').length, 5, 'the list of 2026 stays as it was')
assert.ok(due('2027-01-01', '06-30').includes('Corporate tax return FY2026 2027-03-31'))
console.log('Tax calendar passed: last year\'s open returns stay on the list after 1 January.')
process.exit(0)

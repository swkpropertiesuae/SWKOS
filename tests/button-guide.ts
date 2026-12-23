/** Button guide: every page of the menu and every everyday button must get its own explanation, not the general one. */
import assert from 'node:assert/strict'
import { explainControl, explainPage } from '../src/shared/button-guide'
import { SWK_NAV, QUICK_CREATE } from '../src/shared/os-menu'

const general = explainControl({ label: 'Zzz', kind: 'button' }).what.replace('Zzz', '')
for (const sec of SWK_NAV) for (const i of sec.items) {
  const e = explainPage({ label: i.label, desc: i.desc, section: sec.key })
  assert.ok(i.desc && e.steps.length >= 2 && e.scenarios.length && e.after, `page ${i.label} is explained`)
}
const BUTTONS = ['Save', 'Cancel', 'Delete', 'Approve', 'Reject', 'Call', 'WhatsApp', 'New', 'Add a lead', 'Create a team', 'Report to Owner', 'Upload numbers', 'Export to Excel', 'Print', 'Share with client', 'Send reply', 'Close enquiry', 'Phone call',
  'Met in person', 'Assign', 'Share all equally', 'Check in', 'Start a site visit', 'SOS', 'Book a viewing', 'Offers', 'Form F', 'Log rent schedule', 'Add Cheque', 'Mortgage', 'Commission', 'Tax invoices', 'Refresh', 'Search', 'Clear filters', 'Next', 'Back', 'Board',
  'Calendar', 'Pin page', 'Dark mode', 'Sign out', 'Edit', 'Mark paid', 'Restore', 'Compare', 'Help me write', 'Issue a warning', 'Leave requests', 'Payslips', 'Publish', 'Brochure', ...QUICK_CREATE.map(q => q.label)]
for (const label of BUTTONS) {
  const e = explainControl({ label, kind: 'button', page: { label: 'Leads' } })
  assert.notEqual(e.what.replace(label, ''), general, `“${label}” has its own explanation`)
  assert.ok(e.steps.length && e.scenarios.length && e.after, `“${label}” is complete`)
}
// A word inside another word must not pick the wrong text.
assert.match(explainControl({ label: 'Delete call log', kind: 'button' }).what, /away/)
assert.match(explainControl({ label: 'Sign out', kind: 'button' }).what, /account/)
assert.match(explainControl({ label: 'Phone / WhatsApp *', kind: 'field' }).steps.join(' '), /required.*country code/)
assert.match(explainControl({ label: 'Leads', kind: 'link', target: { label: 'Leads', desc: 'Every lead', section: 'clients' } }).what, /Every lead|every lead/)
console.log(`PASS: button guide explains ${SWK_NAV.flatMap(s => s.items).length} pages and ${BUTTONS.length} buttons`)

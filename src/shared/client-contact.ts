/**
 * The one contact a client ever gets, as the Owner ordered on 30/12/2026: Shabib Siraj, 055 155 4680.
 * When a member of staff shares, their own name takes the place of his. The number and the e-mail stay the same.
 * There is no setting for it on purpose.
 */
import { SWK_COMPANY_EMAIL, SWK_COMPANY_NAME, SWK_COMPANY_PHONE, SWK_CONTACT_NAME, SWK_RERA_ORN, SWK_WHATSAPP_URL } from './corporate-footer'

export interface ClientContact { name: string; phone: string; email: string; whatsapp: string }

/** Shared logins such as "SWK Admin" are not a person, so clients see the Owner's name there. */
const NOT_A_PERSON = /\b(swk|admin|administrator|demo|system|office|website)\b/i

export function clientContact(staffName?: string | null): ClientContact {
  const name = String(staffName ?? '').trim()
  return { name: name && !NOT_A_PERSON.test(name) ? name : SWK_CONTACT_NAME, phone: SWK_COMPANY_PHONE, email: SWK_COMPANY_EMAIL, whatsapp: SWK_WHATSAPP_URL }
}

const OURS = SWK_COMPANY_PHONE.replace(/\D/g, '')
// shortcut: finds numbers with a country code and UAE mobile or landline numbers; short 800 numbers stay, add them when one shows up.
const PHONE = /(?<![\w/=&?#.+-])(?:\+\d[\d ()-]{6,16}\d|00\d[\d ()-]{7,16}\d|971[ -]?\d{1,2}[ -]?\d{3}[ -]?\d{4}|0\d{1,2}[ -]?\d{3}[ -]?\d{4})(?![\w-])/g
const LINK = /((?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|tel:)\+?)\d[\d-]{6,16}/gi
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const ours = (found: string) => {
  if (found.replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '971') === OURS) return found
  return /[ ()-]/.test(found) ? SWK_COMPANY_PHONE : `+${OURS}`
}

/** The same text or object with every other phone number and e-mail address changed to the company's. Links to files are left alone. */
export function ourContactOnly<T>(value: T, key = ''): T {
  if (typeof value === 'string') {
    const s = value.replace(LINK, `$1${OURS}`)
    if (/^(https?:\/\/|\/|data:|tel:)/i.test(s.trim())) return s as T
    if (/^\d+$/.test(s.trim())) return (/phone|mobile|whats?app/i.test(key) && s.trim().length > 6 ? (ours(s.trim()) === s.trim() ? s : OURS) : s) as T // otherwise a permit or reference number
    return s.replace(PHONE, ours).replace(EMAIL, SWK_COMPANY_EMAIL) as T
  }
  if (Array.isArray(value)) return value.map(v => ourContactOnly(v, key)) as T
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ourContactOnly(v, k)])) as T
  return value
}

/** The last lines of a message or e-mail to a client. */
export const clientSignOff = (staffName?: string | null): string => {
  const c = clientContact(staffName)
  return `${c.name}, ${c.phone}\n${SWK_COMPANY_NAME}, RERA ORN ${SWK_RERA_ORN}`
}

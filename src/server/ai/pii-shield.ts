export interface ScrubResult {
  text: string
  map: Map<string, string>
  redactedCount: number
}

export interface RestorePiiOptions {
  excludeTags?: ReadonlySet<string>
}

const VAULT_REF_RE = /\b(?:VAULT|EJ26|CL1920|CRM[-_]?VAULT)[-_][A-Z0-9][A-Z0-9_-]{1,40}\b/gi
const ENCRYPTED_SECRET_RE = /\benc:v1:[A-Za-z0-9+/=]{12,}/g
const API_KEY_SECRET_RE = /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|re_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{16,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g
const UAE_IBAN_RE = /\bAE\d{2}(?:[ -]?\d){19}\b/gi
const INTL_IBAN_RE = /\b(?:SA|GB|DE|FR|CH|QA|BH|KW|OM|EG|JO|LB|TR|ES|IT|NL|BE|AT|IE|LU|PT|GR|CY|MT|PL|SE|NO|DK|FI)\d{2}(?:[ -]?[A-Z0-9]){11,30}\b/g
const EMIRATES_ID_RE = /\b784[-./ ]?\d{4}[-./ ]?\d{7}[-./ ]?\d\b/g
const ARABIC_EID_RE = /(?<![0-9٠-٩۰-۹])[7٧۷][8٨۸][4٤۴][-./\s]?[0-9٠-٩۰-۹]{4}[-./\s]?[0-9٠-٩۰-۹]{7}[-./\s]?[0-9٠-٩۰-۹](?![0-9٠-٩۰-۹])/g
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi
const INTL_PHONE_RE = /(?<!\w)\(?(?:\+|00)\s?[1-9]\d{0,2}\)?(?:[\s().-]*\d){6,13}\b/g
const UAE_LOCAL_PHONE_RE = /\b(?:971[\s().-]?(?:5[024568]|2|3|4|6|7|9)|0?(?:5[024568])|0[234679])(?:[\s.-]?\d){7}\b/g
const ARABIC_UAE_PHONE_RE = /(?<![0-9٠-٩۰-۹])(?:(?:\+|00)?[9٩۹][7٧۷][1١۱]|[0٠۰])[\s.-]*[5٥۵][024568٠٢٤٥٦٨۰۲۴۵۶۸](?:[\s.-]*[0-9٠-٩۰-۹]){7}(?![0-9٠-٩۰-۹])/g
const CARD_CANDIDATE_RE = /(?<![\d-])[3456]\d{3}(?:[ -]?\d{4}){2,3}(?:[ -]?\d{1,3})?(?![\d-])/g
const LABELED_PASSPORT_RE = /(passport(?:\s*(?:no\.?|number|#))?\s*[:#-]\s*)([A-Z0-9]{6,12})\b/gi
const ALNUM_PASSPORT_RE = /(?<![A-Z0-9\-\[])\b[A-Z]{1,2}\d{6,8}\b(?![\-\]])/g

const PLACEHOLDER_TOKEN_RE = /\[(?:PHONE|EID|IBAN|EMAIL|PASSPORT|VAULT_REF|SECRET|CARD)_\d+\]/g
const ANY_PLACEHOLDER_LITERAL_RE = /\[[A-Z_]+_\d+\]/g

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function luhnValid(raw: string): boolean {
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0
  let alt = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48
    if (alt) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    alt = !alt
  }
  return sum % 10 === 0
}

function isLikelyIntlIban(raw: string): boolean {
  const compact = raw.replace(/[ -]/g, '')
  if (compact.length < 15 || compact.length > 34) return false
  const digits = compact.replace(/\D/g, '').length
  return digits >= 8
}

interface ScrubberState {
  map: Map<string, string>
  reverse: Map<string, string>
  counters: Record<string, number>
  reserved: Set<string>
  redactedCount: number
}

function createScrubberState(existingMap?: Map<string, string>, reserved?: Set<string>): ScrubberState {
  const map = existingMap ?? new Map<string, string>()
  const reverse = new Map<string, string>()
  const counters: Record<string, number> = {}
  const res = reserved ?? new Set<string>()
  for (const [tok, orig] of map.entries()) {
    reverse.set(orig, tok)
    res.add(tok)
    const m = /^\[([A-Z_]+)_(\d+)\]$/.exec(tok)
    if (m) {
      counters[m[1]] = Math.max(counters[m[1]] ?? 0, Number(m[2]))
    }
  }
  return { map, reverse, counters, reserved: res, redactedCount: 0 }
}

function collectReservedLiteralsFromString(s: string, out: Set<string>): void {
  if (!s || !s.includes('[')) return
  for (const m of s.matchAll(ANY_PLACEHOLDER_LITERAL_RE)) {
    out.add(m[0])
  }
}

function collectReservedLiteralsFromValue(value: unknown, out: Set<string>): void {
  if (typeof value === 'string') {
    collectReservedLiteralsFromString(value, out)
  } else if (Array.isArray(value)) {
    for (const item of value) collectReservedLiteralsFromValue(item, out)
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectReservedLiteralsFromValue(v, out)
    }
  }
}

function scrubUrlQueryPii(rawUrl: string, state: ScrubberState): string {
  if (!rawUrl || rawUrl.startsWith('data:')) return rawUrl
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return rawUrl
    let changed = false
    for (const [k, v] of [...u.searchParams.entries()]) {
      if (/(?:token|key|secret|sig|auth|password|email|phone|eid)/i.test(k) && v.length >= 6) {
        const scrubbed = scrubWithState(v, state)
        const nextVal = scrubbed !== v ? scrubbed : (() => {
          let idx = (state.counters.SECRET ?? 0) + 1
          let tok = `[SECRET_${idx}]`
          while (state.map.has(tok) || state.reserved.has(tok)) {
            idx++
            tok = `[SECRET_${idx}]`
          }
          state.counters.SECRET = idx
          state.map.set(tok, v)
          state.reverse.set(v, tok)
          state.reserved.add(tok)
          state.redactedCount++
          return tok
        })()
        u.searchParams.set(k, nextVal)
        changed = true
      } else {
        const scrubbed = scrubWithState(v, state)
        if (scrubbed !== v) {
          u.searchParams.set(k, scrubbed)
          changed = true
        }
      }
    }
    if (u.hash && u.hash.length > 1) {
      const scrubbedHash = scrubWithState(u.hash, state)
      if (scrubbedHash !== u.hash) {
        u.hash = scrubbedHash
        changed = true
      }
    }
    return changed ? u.toString() : rawUrl
  } catch {
    return scrubWithState(rawUrl, state)
  }
}

function scrubWithState(input: string, state: ScrubberState): string {
  if (!input) return input

  const tokenFor = (tag: string, raw: string): string => {
    const existing = state.reverse.get(raw)
    if (existing) return existing
    let idx = (state.counters[tag] ?? 0) + 1
    let tok = `[${tag}_${idx}]`
    while (state.map.has(tok) || state.reserved.has(tok) || input.includes(tok)) {
      idx++
      tok = `[${tag}_${idx}]`
    }
    state.counters[tag] = idx
    state.map.set(tok, raw)
    state.reverse.set(raw, tok)
    state.reserved.add(tok)
    state.redactedCount++
    return tok
  }

  let out = input
  out = out.replace(ENCRYPTED_SECRET_RE, m => tokenFor('SECRET', m))
  out = out.replace(API_KEY_SECRET_RE, m => tokenFor('SECRET', m))
  out = out.replace(VAULT_REF_RE, m => tokenFor('VAULT_REF', m))
  out = out.replace(UAE_IBAN_RE, m => tokenFor('IBAN', m))
  out = out.replace(INTL_IBAN_RE, m => (isLikelyIntlIban(m) ? tokenFor('IBAN', m) : m))
  out = out.replace(EMIRATES_ID_RE, m => tokenFor('EID', m))
  out = out.replace(ARABIC_EID_RE, m => tokenFor('EID', m))
  out = out.replace(EMAIL_RE, m => tokenFor('EMAIL', m))
  out = out.replace(INTL_PHONE_RE, m => tokenFor('PHONE', m))
  out = out.replace(UAE_LOCAL_PHONE_RE, m => tokenFor('PHONE', m))
  out = out.replace(ARABIC_UAE_PHONE_RE, m => tokenFor('PHONE', m))
  out = out.replace(CARD_CANDIDATE_RE, m => (luhnValid(m) ? tokenFor('CARD', m) : m))
  out = out.replace(LABELED_PASSPORT_RE, (_full, prefix: string, code: string) => {
    if (PLACEHOLDER_TOKEN_RE.test(code)) {
      PLACEHOLDER_TOKEN_RE.lastIndex = 0
      return _full
    }
    PLACEHOLDER_TOKEN_RE.lastIndex = 0
    return `${prefix}${tokenFor('PASSPORT', code)}`
  })
  out = out.replace(ALNUM_PASSPORT_RE, m => tokenFor('PASSPORT', m))
  return out
}

/**
 * Redacts UAE/E.164 phones, Emirates IDs (784-), passport numbers, UAE & international IBANs,
 * payment cards, email addresses, API keys/JWTs/encrypted secret tokens, and CRM Vault references
 * before sending prompts to routes with zero_retention = false.
 */
export function scrubSensitivePii(input: string): ScrubResult {
  const raw = String(input ?? '')
  const reserved = new Set<string>()
  collectReservedLiteralsFromString(raw, reserved)
  const state = createScrubberState(undefined, reserved)
  const text = scrubWithState(raw, state)
  return { text, map: state.map, redactedCount: state.redactedCount }
}

function tagOfToken(tok: string): string {
  const m = /^\[([A-Z_]+)_\d+\]$/.exec(tok)
  return m ? m[1]! : ''
}

/** Restores redacted PII placeholders back to their original values locally. */
export function restoreScrubbedPii(text: string, map: Map<string, string>, opts?: RestorePiiOptions): string {
  if (!text || !map.size) return text
  const exclude = opts?.excludeTags
  const keys = exclude?.size
    ? [...map.keys()].filter(k => !exclude.has(tagOfToken(k)))
    : [...map.keys()]
  if (!keys.length) return text
  const re = new RegExp(keys.map(escapeRegExp).join('|'), 'g')
  return text.replace(re, match => map.get(match) ?? match)
}

/** Recursively restores scrubbed PII placeholders inside parsed JSON tool arguments or objects. */
export function restoreValueWithPii<T>(value: T, map: Map<string, string>, opts?: RestorePiiOptions): T {
  if (!map.size || value === null || value === undefined) return value
  if (typeof value === 'string') return restoreScrubbedPii(value, map, opts) as unknown as T
  if (Array.isArray(value)) return value.map(item => restoreValueWithPii(item, map, opts)) as unknown as T
  if (typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      out[k] = restoreValueWithPii(v, map, opts)
    }
    return out as T
  }
  return value
}

function scrubValueWithState<T>(value: T, state: ScrubberState): T {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return scrubWithState(value, state) as unknown as T
  if (Array.isArray(value)) return value.map(item => scrubValueWithState(item, state)) as unknown as T
  if (typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      out[k] = scrubValueWithState(v, state)
    }
    return out as T
  }
  return value
}

/** Clones and scrubs all text content (including multimodal URLs and tool_calls arguments) across a ChatMsg[] array using a collision-free shared token map. */
export function scrubMessages<T extends { role: string; content: any; tool_calls?: any[] }>(
  messages: T[],
): { messages: T[]; map: Map<string, string>; redactedCount: number } {
  // Pre-scan all messages so attacker-supplied literals like "[PHONE_1]" in one message
  // can never collide with a victim value scrubbed in another message.
  const reserved = new Set<string>()
  for (const msg of messages) {
    collectReservedLiteralsFromValue(msg.content, reserved)
    if (Array.isArray(msg.tool_calls)) collectReservedLiteralsFromValue(msg.tool_calls, reserved)
  }

  const state = createScrubberState(undefined, reserved)
  const scrubbed = messages.map(msg => {
    const clone: any = { ...msg }
    if (typeof msg.content === 'string') {
      clone.content = scrubWithState(msg.content, state)
    } else if (Array.isArray(msg.content)) {
      clone.content = msg.content.map(part => {
        if (!part || typeof part !== 'object') return part
        if (part.type === 'text' && typeof part.text === 'string') {
          return { ...part, text: scrubWithState(part.text, state) }
        }
        if (part.type === 'image_url' && part.image_url && typeof part.image_url.url === 'string') {
          return { ...part, image_url: { ...part.image_url, url: scrubUrlQueryPii(part.image_url.url, state) } }
        }
        return part
      })
    }
    if (Array.isArray(msg.tool_calls)) {
      clone.tool_calls = msg.tool_calls.map(tc => {
        if (!tc || typeof tc !== 'object' || !tc.function) return tc
        const rawArgs = tc.function.arguments
        let nextArgs = rawArgs
        if (typeof rawArgs === 'string') {
          try {
            const parsed = JSON.parse(rawArgs)
            nextArgs = JSON.stringify(scrubValueWithState(parsed, state))
          } catch {
            nextArgs = scrubWithState(rawArgs, state)
          }
        } else if (rawArgs && typeof rawArgs === 'object') {
          nextArgs = scrubValueWithState(rawArgs, state)
        }
        return {
          ...tc,
          function: { ...tc.function, arguments: nextArgs },
        }
      })
    }
    return clone as T
  })
  return { messages: scrubbed, map: state.map, redactedCount: state.redactedCount }
}

/**
 * Detects whether a partial tail of streamed text could be the beginning of a
 * redacted placeholder like `[PHONE_1]` so streaming buffers can hold it back
 * until the closing `]` arrives.
 */
export function findPendingPlaceholderStart(buffer: string): number {
  const openIdx = buffer.lastIndexOf('[')
  if (openIdx === -1) return -1
  const tail = buffer.slice(openIdx)
  if (tail.includes(']')) return -1
  if (/^\[[A-Z0-9_]*$/.test(tail)) return openIdx
  return -1
}

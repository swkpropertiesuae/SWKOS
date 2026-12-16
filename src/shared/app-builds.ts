// Android build numbers (versionCode) of the apps this version of SWK OS ships with.
// Keep them equal to mobile-native/app.json, mobile-inside/app.json and APP_BUILD in the two Android workflows:
// tests/app-update-status.ts fails when they drift apart.
export const SWK_OS_ANDROID_BUILD = 51
export const SWK_INSIDE_ANDROID_BUILD = 6

/** Reads "build 49" from a release title; null when the title does not say. */
export function buildFromReleaseTitle(title: string | null | undefined): number | null {
  const m = /\bbuild (\d{1,6})\b/i.exec(String(title || ''))
  return m ? Number(m[1]) : null
}

/** Reads semantic version (e.g. "4.1.1" or "1.2.2") from a release title or asset filename. */
export function versionFromRelease(title: string | null | undefined, assetName?: string | null): string | null {
  const fromTitle = /\bv(\d+\.\d+\.\d+)\b/i.exec(String(title || ''))
  if (fromTitle) return fromTitle[1]!
  const fromAsset = /-v(\d+\.\d+\.\d+)\.(?:apk|aab)\b/i.exec(String(assetName || ''))
  return fromAsset ? fromAsset[1]! : null
}

/** Reads the workflow commit short SHA from release title/notes before falling back to target_commitish. */
export function shaFromRelease(
  title: string | null | undefined,
  notes: string | null | undefined,
  targetCommitish: string | null | undefined,
): string {
  const fromTitle = /[·•]\s*([0-9a-f]{7,40})\b/i.exec(String(title || ''))
  if (fromTitle) return fromTitle[1]!.slice(0, 7)
  const fromNotes = /\b(?:merge|from)\s*\(?([0-9a-f]{7,40})\)?\b/i.exec(String(notes || ''))
  if (fromNotes) return fromNotes[1]!.slice(0, 7)
  return String(targetCommitish || '').trim().slice(0, 7)
}

/** Picks the newest valid ISO timestamp between the release published_at and uploaded asset timestamps. */
export function latestReleaseTimestamp(...candidates: Array<string | null | undefined>): string {
  let bestIso = ''
  let bestMs = -Infinity
  for (const raw of candidates) {
    const iso = String(raw || '').trim()
    if (!iso) continue
    const ms = Date.parse(iso)
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms
      bestIso = iso
    }
  }
  return bestIso
}

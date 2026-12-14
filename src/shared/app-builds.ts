// Android build numbers (versionCode) of the apps this version of SWK OS ships with.
// Keep them equal to mobile-native/app.json, mobile-inside/app.json and APP_BUILD in the two Android workflows:
// tests/app-update-status.ts fails when they drift apart.
export const SWK_OS_ANDROID_BUILD = 49
export const SWK_INSIDE_ANDROID_BUILD = 3

/** Reads "build 49" from a release title; null when the title does not say. */
export function buildFromReleaseTitle(title: string | null | undefined): number | null {
  const m = /\bbuild (\d{1,6})\b/i.exec(String(title || ''))
  return m ? Number(m[1]) : null
}

import { momentOf } from './dates'

/** The first SWK OS app that sends the place in the background. Older ones send it only while their Site visits screen is open. */
const BACKGROUND_BUILD = 60
/** The first one that also sends while the person stands still. */
const STEADY_BUILD = 65
/** A phone sends about every 2 minutes; before build 65 nothing while the person stands still: a short silence is normal. */
const QUIET_AFTER_MIN = 15

/** How long a phone on the live map has sent nothing, and the likely reason. Null while it still sends. */
export function quietPhone(lastSent: string, build: number | null | undefined, now = Date.now()): { since: string; why: string } | null {
  const min = Math.floor((now - momentOf(lastSent).getTime()) / 60_000)
  if (!(min >= QUIET_AFTER_MIN)) return null
  return {
    since: [min >= 60 ? `${Math.floor(min / 60)} h` : '', min % 60 ? `${min % 60} min` : ''].filter(Boolean).join(' '),
    why: !build
      ? 'No app build seen. A browser or an iPhone sends the place only while the Site visit page is open.'
      : build < BACKGROUND_BUILD
        ? `The app on this phone is old (build ${build}). It sends the place only while its Site visits screen is open. Build ${BACKGROUND_BUILD} and later also send it in the background.`
        : `${build < STEADY_BUILD ? 'The phone stopped sharing, or the person has not moved.' : 'The phone stopped sharing.'} If it stays like this, check on the phone: internet on, location for SWK OS set to "Allow all the time", and battery for SWK OS set to "Unrestricted".`,
  }
}

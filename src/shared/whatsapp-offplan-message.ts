/** The symbol on the /p/ page of a project. The message for clients is written by offplan-message.ts. */
export function pickProjectMoodEmoji(contextText: string): string {
  const s = contextText.toLowerCase()
  if (/(business bay|downtown|sheikh zayed|difc|financial|trade centre|burj)/.test(s)) {
    return '🏙️'
  }
  if (/(waterfront|maritime|island|beach|lagoon|creek|sea|marina|harbour|harbor|coast|palm|ocean|canal|venice|shore)/.test(s)) {
    return '🌊'
  }
  if (/(villa|townhouse|estate|golf|garden|woods|park|forest|green|oasis|hills|meadow|valley|reserve)/.test(s)) {
    return '🌿'
  }
  if (/(tower|skyline|suites|central)/.test(s)) {
    return '🏙️'
  }
  return '✨'
}

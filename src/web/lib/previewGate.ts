/**
 * Every generated file (PDF, Word, Excel, image, video, CSV) goes through here before it is saved,
 * so staff see it first and can Download, Hide for later, or Delete it on the spot.
 * The <FilePreviewGate /> component registers the handler; without it files save directly.
 */
export type PendingFile = { id: number; blob: Blob; filename: string; hidden: boolean }

type Listener = (files: PendingFile[]) => void
let files: PendingFile[] = []
let seq = 0
let listener: Listener | null = null

const emit = () => listener?.(files)

export function saveBlobNow(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Show the file for review first when the gate is mounted; otherwise save it straight away. */
export function deliverBlob(blob: Blob, filename: string): void {
  if (!listener) return saveBlobNow(blob, filename)
  files = [...files, { id: ++seq, blob, filename, hidden: false }]
  emit()
}

export function subscribePreviewGate(l: Listener): () => void {
  listener = l
  l(files)
  return () => { if (listener === l) listener = null }
}

export function finalizeFile(id: number): void {
  const f = files.find(x => x.id === id)
  if (f) saveBlobNow(f.blob, f.filename)
  dropFile(id)
}
export function dropFile(id: number): void {
  files = files.filter(x => x.id !== id)
  emit()
}
export function setFileHidden(id: number, hidden: boolean): void {
  files = files.map(x => (x.id === id ? { ...x, hidden } : x))
  emit()
}

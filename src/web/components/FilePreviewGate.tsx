import { useEffect, useMemo, useState } from 'react'
import { Download, EyeOff, FileText, Trash2, X } from 'lucide-react'
import { dropFile, finalizeFile, setFileHidden, subscribePreviewGate, type PendingFile } from '../lib/previewGate'

type Kind = 'pdf' | 'image' | 'video' | 'text' | 'none'

const kindOf = (f: PendingFile): { kind: Kind; mime: string } => {
  const ext = f.filename.toLowerCase().split('.').pop() || ''
  const mime = (f.blob.type || '').split(';')[0]!.toLowerCase()
  // Never render HTML or SVG inline: shown as plain text instead.
  if (mime === 'application/pdf' || ext === 'pdf') return { kind: 'pdf', mime: 'application/pdf' }
  if (/^image\/(png|jpe?g|webp|gif)$/.test(mime) || /^(png|jpe?g|webp|gif)$/.test(ext)) return { kind: 'image', mime: mime.startsWith('image/') ? mime : `image/${ext === 'jpg' ? 'jpeg' : ext}` }
  if (mime.startsWith('video/') || /^(mp4|webm|mov)$/.test(ext)) return { kind: 'video', mime: mime.startsWith('video/') ? mime : 'video/mp4' }
  if (mime.startsWith('text/') || /^(csv|txt|json|md|svg|html?)$/.test(ext) || mime === 'application/json') return { kind: 'text', mime: 'text/plain' }
  return { kind: 'none', mime }
}

const size = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** Mounted once at the root: review every generated file before it is saved. */
export function FilePreviewGate() {
  const [files, setFiles] = useState<PendingFile[]>([])
  useEffect(() => subscribePreviewGate(setFiles), [])
  const open = files.find(f => !f.hidden)
  const hidden = files.filter(f => f.hidden)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFileHidden(open.id, true) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      {open && <PreviewModal key={open.id} file={open} />}
      {hidden.length > 0 && (
        <div className="fixed bottom-[calc(76px+var(--swk-sb,env(safe-area-inset-bottom,0px)))] md:bottom-4 left-3 md:left-4 z-[9998] flex max-w-[calc(100vw-24px)] md:max-w-[calc(100vw-320px)] flex-wrap gap-2" aria-label="Hidden files">
          {hidden.map(f => (
            <div key={f.id} className="flex items-center gap-1 rounded-[10px] border border-line bg-card py-1 pl-3 pr-1 text-[12.5px] shadow-lg">
              <button type="button" onClick={() => setFileHidden(f.id, false)} className="max-w-[200px] cursor-pointer truncate border-0 bg-transparent p-0 text-ink" title="Open preview">
                <FileText size={13} className="mr-1 inline" />{f.filename}
              </button>
              <button type="button" onClick={() => dropFile(f.id)} aria-label={`Delete ${f.filename}`} className="grid size-7 cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent text-muted hover:bg-soft hover:text-signal"><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function PreviewModal({ file }: { file: PendingFile }) {
  const { kind, mime } = kindOf(file)
  const url = useMemo(() => (kind === 'pdf' || kind === 'image' || kind === 'video' ? URL.createObjectURL(new Blob([file.blob], { type: mime })) : ''), [file, kind, mime])
  const [text, setText] = useState<string | null>(null)
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    if (kind === 'text') void file.blob.slice(0, 60_000).text().then(setText)
  }, [file, kind])

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`Preview ${file.filename}`}>
      <div className="flex max-h-full w-full max-w-[960px] flex-col overflow-hidden rounded-[16px] border border-line bg-card shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-champ">Check before saving</div>
            <div className="truncate text-[15px] font-semibold text-ink">{file.filename}</div>
          </div>
          <span className="shrink-0 text-[12px] text-muted">{size(file.blob.size)}</span>
        </header>

        <div className="min-h-[240px] flex-1 overflow-auto bg-soft">
          {kind === 'pdf' && <iframe title="PDF preview" src={url} className="h-[70vh] w-full border-0 bg-white" />}
          {kind === 'image' && <img src={url} alt={file.filename} className="mx-auto block max-h-[70vh] max-w-full object-contain p-4" />}
          {kind === 'video' && <video src={url} controls className="mx-auto block max-h-[70vh] max-w-full p-4" />}
          {kind === 'text' && <pre className="m-0 max-h-[70vh] overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-[12px] text-body">{text ?? 'Loading…'}</pre>}
          {kind === 'none' && (
            <div className="grid h-[240px] place-items-center p-6 text-center">
              <div>
                <FileText size={36} className="mx-auto text-muted" />
                <p className="m-0 mt-2 text-[14px] font-medium text-ink">{file.filename}</p>
                <p className="m-0 mt-1 text-[13px] text-muted">This file type (Word / Excel) opens after download. Delete it here if it is not needed.</p>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" className="btn outline sm text-signal" onClick={() => dropFile(file.id)}><Trash2 size={14} /> Delete</button>
          <button type="button" className="btn outline sm" onClick={() => setFileHidden(file.id, true)}><EyeOff size={14} /> Hide for now</button>
          <button type="button" className="btn sm" onClick={() => finalizeFile(file.id)} autoFocus><Download size={14} /> Download</button>
        </footer>
      </div>
    </div>
  )
}

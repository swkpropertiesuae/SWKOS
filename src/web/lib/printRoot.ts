/** Print only the element marked data-print-root (invoice, letter…), then restore the page. */
export function printRoot() {
  document.body.classList.add('swk-printing')
  const done = () => { document.body.classList.remove('swk-printing'); window.removeEventListener('afterprint', done) }
  window.addEventListener('afterprint', done)
  window.setTimeout(() => window.print(), 30)
  window.setTimeout(done, 60_000)
}

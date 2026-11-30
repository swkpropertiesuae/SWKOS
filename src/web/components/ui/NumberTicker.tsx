import { useEffect, useRef } from 'react'
import { useInView, useMotionValue, useReducedMotion, useSpring } from 'motion/react'

/**
 * Count-up number. Adapted from 21st.dev "Number Ticker" (Magic UI, dillionverma):
 * starts with the real value in the DOM (screen readers and tests see it), then rolls from 0
 * the first time it scrolls into view. Static when the user prefers reduced motion.
 */
export function NumberTicker({ value, className, delay = 0, decimals = 0 }: { value: number; className?: string; delay?: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const mv = useMotionValue(0)
  const spring = useSpring(mv, { damping: 40, stiffness: 140 })
  const inView = useInView(ref, { once: true })
  const fmt = (n: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(n.toFixed(decimals)))

  useEffect(() => {
    if (reduce || !inView) return
    if (ref.current) ref.current.textContent = fmt(0)
    const t = window.setTimeout(() => mv.set(value), delay * 1000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, value, reduce])

  useEffect(() => spring.on('change', v => { if (ref.current) ref.current.textContent = fmt(v) }), [spring, decimals])

  useEffect(() => {
    if (reduce && ref.current) ref.current.textContent = fmt(value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce, value])

  return <span ref={ref} className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>{fmt(value)}</span>
}

import React from 'react'
import { BRAND } from '../lib/brand'

/**
 * Official SWK Properties horizontal corporate logo lockup — exact 1:1 match with swkpropertiesuae.com
 * (BrandLockup: bold serif SWK + subtle-bold PROPERTIES, tagline-free, Emirates Towers + S emblem).
 */
export function SwkLogo({
  tone = 'light',
  variant: _variant = 'master',
  className = '',
  style,
  label = 'SWK Properties',
  priority = false,
}: {
  tone?: 'light' | 'dark'
  variant?: 'master' | 'nav'
  className?: string
  style?: React.CSSProperties
  label?: string
  priority?: boolean
}) {
  const src = tone === 'dark' ? BRAND.logoDark : BRAND.logoLight
  return (
    <img
      src={src}
      width={1396}
      height={640}
      alt={label}
      decoding={priority ? 'sync' : 'async'}
      draggable={false}
      className={className}
      style={{
        display: 'block',
        flexShrink: 0,
        objectFit: 'contain',
        userSelect: 'none',
        ...style,
      }}
    />
  )
}

/**
 * Official SWK Properties standalone Emirates Towers + S-Ribbon emblem — exact 1:1 match with swkpropertiesuae.com
 * (BrandIcon: transparent RGBA crisp architectural emblem for light & dark surfaces).
 */
export function SwkEmblem({
  tone = 'light',
  detail: _detail = 'nav',
  className = '',
  style,
  label = 'SWK Properties',
}: {
  tone?: 'light' | 'dark'
  detail?: 'master' | 'nav'
  className?: string
  style?: React.CSSProperties
  label?: string
}) {
  const src = tone === 'dark' ? BRAND.iconDark : BRAND.icon
  return (
    <img
      src={src}
      width={394}
      height={640}
      alt={label}
      aria-hidden={label ? undefined : true}
      decoding="async"
      draggable={false}
      className={/\bhidden\b/.test(className) ? className : `block ${className}`}
      style={{
        flexShrink: 0,
        objectFit: 'contain',
        userSelect: 'none',
        ...style,
      }}
    />
  )
}

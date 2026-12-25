import net from 'node:net'
import type { FastifyRequest } from 'fastify'
import { config } from '../config'
import { isPrivateIp } from './net-guard'

/** The one place that decides which internet address a request comes from. The office check-in trusts it, so a header counts only when the proxy in front of the server wrote it. */

const EXTRA_TRUSTED_PROXIES = new Set(String(process.env.TRUSTED_PROXY_IPS || '').split(',').map(s => plain(s)).filter(Boolean))

function plain(ip: unknown): string {
  return String(ip ?? '').trim().replace(/^::ffff:/i, '')
}
const isTrustedProxyPeer = (ip: string) => !!ip && (EXTRA_TRUSTED_PROXIES.has(ip) || isPrivateIp(ip))

function forwardedIp(headers: Record<string, any>): string | null {
  // Only Cloudflare overwrites CF-Connecting-IP; anywhere else the sender can write it.
  const cf = plain(headers['cf-connecting-ip'])
  if (cf && (!config.isProd || config.behindCloudflare) && net.isIP(cf)) return cf
  // CloudFront writes this one, so it counts only on the Amplify setup. Behind the Cloudflare tunnel it arrives exactly as the sender wrote it.
  const viewer = String(headers['cloudfront-viewer-address'] ?? '').trim()
  if (viewer && config.amplifyAppId && !config.behindCloudflare) {
    const host = plain(viewer.startsWith('[') ? viewer.slice(1).split(']')[0] : viewer.slice(0, viewer.lastIndexOf(':')))
    if (net.isIP(host)) return host
  }
  const hops = String(headers['x-forwarded-for'] ?? '').split(',').map(plain).filter(s => net.isIP(s))
  // Each proxy adds the address it saw at the end, so the last one that is not a proxy is the real one; the first can be made up.
  return hops.findLast(ip => !isTrustedProxyPeer(ip)) ?? hops[0] ?? null
}

export function clientIp(req: FastifyRequest): string {
  const peer = plain(req.raw?.socket?.remoteAddress || req.ip)
  const testHeader = !config.isProd && (peer === '127.0.0.1' || peer === '::1')
  return ((config.trustProxy && isTrustedProxyPeer(peer)) || testHeader ? forwardedIp(req.headers) : null) ?? (peer || '127.0.0.1')
}

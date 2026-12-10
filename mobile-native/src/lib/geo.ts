/** Great-circle distance in metres (same haversine the server uses for the office geofence lock). */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * Checks whether a device's Wi-Fi LAN IP matches the SWK Al Saqr HQ office router subnet.
 * Supports configured /24 CIDRs from the server (e.g. `192.168.0.0/24` or `10.255.254.0/24`).
 */
export function isOfficeWifiLanIp(ip: string | null | undefined, lanCidr?: string | null): boolean {
  const clean = String(ip || '').trim();
  const ipv4 = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const octets = ipv4.slice(1).map(Number);
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const host = octets[3]!;
  if (host < 1 || host > 254) return false;

  const prefix3 = `${octets[0]}.${octets[1]}.${octets[2]}`;
  if (lanCidr) {
    const cidrMatch = String(lanCidr)
      .trim()
      .match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}\/24$/);
    if (cidrMatch) return prefix3 === cidrMatch[1];
  }
  return prefix3 === '10.255.254' || prefix3 === '192.168.0' || prefix3 === '192.168.1';
}

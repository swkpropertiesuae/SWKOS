import QRCode from 'qrcode';

export interface QrSvgResult {
  uri: string;
  size: number;
}

/**
 * Pure-JS QR code generator returning a single-path SVG data URI.
 * Works identically on iOS, Android, Web, and Node with zero DOM canvas or nested-View overhead.
 */
export function buildQrSvgDataUri(
  text: string,
  opts: {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
    darkColor?: string;
    lightColor?: string;
    margin?: number;
  } = {},
): QrSvgResult | null {
  const clean = text.trim();
  if (!clean) return null;
  try {
    const qr = QRCode.create(clean, { errorCorrectionLevel: opts.errorCorrectionLevel ?? 'M' });
    const size = qr.modules.size;
    const data = qr.modules.data;
    const margin = opts.margin ?? 2;
    const total = size + margin * 2;
    const dark = opts.darkColor ?? '#061428';
    const light = opts.lightColor ?? '#ffffff';

    // Compress horizontal runs of dark cells per row into compact single-path SVG commands.
    const cmds: string[] = [];
    for (let y = 0; y < size; y++) {
      let x = 0;
      while (x < size) {
        if (!data[y * size + x]) {
          x++;
          continue;
        }
        const start = x;
        while (x < size && data[y * size + x]) x++;
        const len = x - start;
        cmds.push(`M${start + margin} ${y + margin}h${len}v1h-${len}z`);
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${light}"/><path fill="${dark}" d="${cmds.join('')}"/></svg>`;
    return {
      uri: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
      size,
    };
  } catch {
    return null;
  }
}

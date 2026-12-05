/** QR helpers: encode with qrcode-generator (MIT), decode with BarcodeDetector or jsQR (Apache-2.0). Both run locally. */
import qrcode from 'qrcode-generator';

export interface QRMatrix {
  size: number;
  dark: (r: number, c: number) => boolean;
}

export function qrMatrix(text: string, ecc: 'L' | 'M' | 'Q' | 'H' = 'M'): QRMatrix {
  const q = qrcode(0, ecc);
  q.addData(text, 'Byte');
  q.make();
  return { size: q.getModuleCount(), dark: (r, c) => q.isDark(r, c) };
}

/** SVG path data for the dark modules (one 1×1 square per module). */
export function qrPath(m: QRMatrix): string {
  let d = '';
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++) if (m.dark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return d;
}

/** Render the matrix into RGBA pixels (used by tests to prove codes decode). */
export function qrPixels(m: QRMatrix, scale = 4, margin = 4): { data: Uint8ClampedArray; width: number; height: number } {
  const n = (m.size + margin * 2) * scale;
  const data = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++) {
      if (!m.dark(r, c)) continue;
      for (let y = 0; y < scale; y++)
        for (let x = 0; x < scale; x++) {
          const i = (((r + margin) * scale + y) * n + (c + margin) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
    }
  return { data, width: n, height: n };
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Returns a frame decoder: native BarcodeDetector where available, otherwise jsQR (loaded on demand). */
export async function createDecoder(): Promise<(canvas: HTMLCanvasElement) => Promise<string | null>> {
  const BD = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  if (BD) {
    try {
      const formats = (await BD.getSupportedFormats?.()) ?? ['qr_code'];
      if (formats.includes('qr_code')) {
        const det = new BD({ formats: ['qr_code'] });
        return async (canvas) => (await det.detect(canvas))[0]?.rawValue ?? null;
      }
    } catch {
      /* fall back to jsQR */
    }
  }
  const { default: jsQR } = await import('jsqr');
  return async (canvas) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

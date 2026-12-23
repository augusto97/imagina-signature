import type qrcodeGenerator from 'qrcode-generator';

/**
 * The QR library, downloaded when the first QR code has to be drawn.
 */
type QrFactory = typeof qrcodeGenerator;

let factory: QrFactory | null = null;
let pending: Promise<QrFactory> | null = null;

/** The library, or null while it hasn't been downloaded. */
export function qrEncoder(): QrFactory | null {
  return factory;
}

export function loadQrEncoder(): Promise<QrFactory> {
  pending ??= import('qrcode-generator').then(
    (module) => {
      const qrcode = module.default;
      // The library's own encoder drops the high byte of every character:
      // "Peña" or "日本" would scan as something else.
      qrcode.stringToBytes = (text: string) => Array.from(new TextEncoder().encode(text));
      factory = qrcode;
      return qrcode;
    },
    (error: unknown) => {
      pending = null;
      throw error;
    },
  );
  return pending;
}

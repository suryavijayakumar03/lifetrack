/** Normalize text for search: Unicode NFKC, case-folded, diacritics removed (Latin only), kana unified. */
export function normalizeSearch(s: string): string {
  let out = s.normalize('NFKC').toLocaleLowerCase();
  // strip combining diacritics after NFD for Latin text, keep other scripts intact
  out = out.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
  // katakana -> hiragana so either kana form matches
  out = out.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  return out.replace(/\s+/g, ' ').trim();
}

/** Strip control characters and clamp length for untrusted text entering the app. */
export function cleanText(v: unknown, max = 500): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
}

const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
export function isRTLText(s: string): boolean {
  return RTL.test(s);
}

export function download(filename: string, content: string | Blob, type = 'text/plain;charset=utf-8'): void {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFilename(s: string): string {
  return s.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/-+/g, '-').slice(0, 60) || 'export';
}

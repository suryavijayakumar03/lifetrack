import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { t } from '../../i18n';
import { Button, IconButton } from '../../ui/kit';
import { createDecoder, qrMatrix, qrPath } from './qrcodes';

/** Shows a sequence of QR codes; auto-advances so the other phone can scan all parts in one go. */
export function QRSequence({ parts }: { parts: string[] }) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(parts.length > 1);
  useEffect(() => {
    if (!playing || parts.length < 2) return;
    const h = setInterval(() => setI((x) => (x + 1) % parts.length), 1600);
    return () => clearInterval(h);
  }, [playing, parts.length]);
  const m = useMemo(() => qrMatrix(parts[i] ?? ''), [parts, i]);
  const path = useMemo(() => qrPath(m), [m]);
  return (
    <div className="flex flex-col items-center gap-3">
      <svg role="img" aria-label={t('family.qrPart', { i: i + 1, n: parts.length })} viewBox={`-4 -4 ${m.size + 8} ${m.size + 8}`} className="w-full max-w-80 aspect-square rounded-xl bg-white" shapeRendering="crispEdges">
        <rect x={-4} y={-4} width={m.size + 8} height={m.size + 8} fill="#fff" />
        <path d={path} fill="#000" />
      </svg>
      <div className="flex items-center gap-2">
        <IconButton label={t('family.prevCode')} onClick={() => { setPlaying(false); setI((x) => (x - 1 + parts.length) % parts.length); }} disabled={parts.length < 2}><ChevronLeft size={18} /></IconButton>
        <span className="text-sm tabular-nums min-w-24 text-center" aria-live="polite">{t('family.qrPart', { i: i + 1, n: parts.length })}</span>
        <IconButton label={t('family.nextCode')} onClick={() => { setPlaying(false); setI((x) => (x + 1) % parts.length); }} disabled={parts.length < 2}><ChevronRight size={18} /></IconButton>
        {parts.length > 1 && <IconButton label={playing ? t('family.pause') : t('family.play')} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={18} /> : <Play size={18} />}</IconButton>}
      </div>
    </div>
  );
}

/** Camera scanner. Frames are decoded on this device; the camera stream never leaves it. */
export function QRScanner({ onCode, onClose }: { onCode: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const cb = useRef(onCode);
  cb.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let raf = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setError(t('family.noCamera'));
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch {
        return setError(t('family.cameraDenied'));
      }
      if (stop) return stream.getTracks().forEach((tr) => tr.stop());
      const v = video.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      const decode = await createDecoder();
      const canvas = document.createElement('canvas');
      let busy = false;
      const tick = async () => {
        if (stop) return;
        if (!busy && v.readyState >= 2 && v.videoWidth) {
          busy = true;
          const scale = Math.min(1, 800 / v.videoWidth);
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          canvas.getContext('2d', { willReadFrequently: true })?.drawImage(v, 0, 0, canvas.width, canvas.height);
          try {
            const text = await decode(canvas);
            if (text) cb.current(text);
          } catch {
            /* keep scanning */
          }
          busy = false;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);
  return (
    <div className="space-y-2">
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : <video ref={video} muted playsInline className="w-full rounded-xl bg-black aspect-square object-cover" aria-label={t('family.cameraPreview')} />}
      <Button size="sm" onClick={onClose}>{t('family.stopScanning')}</Button>
    </div>
  );
}

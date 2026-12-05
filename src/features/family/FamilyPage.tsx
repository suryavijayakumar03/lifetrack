import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Users, Send, Download, QrCode, Camera, Upload, Trash2, Flame, ShieldAlert } from 'lucide-react';
import { db } from '../../db/db';
import type { Partner, PartnerHabit } from '../../db/types';
import { useApp } from '../../app/context';
import { t } from '../../i18n';
import { Badge, Button, Card, ConfirmDialog, Field, IconButton, Input, PageHeader, Toggle, cx } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { passphraseProblem } from '../../core/crypto';
import { addDays } from '../../core/dates';
import { download } from '../../core/text';
import { applyPacket, buildPacket, decodePacket, encodePacket, familyErrorKey, getFamilySettings, QRCollector, saveFamilySettings, splitForQR, type ReceivedPacket } from './packet';
import { QRScanner, QRSequence } from './QRViews';

export function useFamilySettings() {
  return useLiveQuery(getFamilySettings, []);
}

/** Read-only view of a family member's shared habits. */
export function PartnerHabits({ partner }: { partner: Partner }) {
  const { today, date } = useApp();
  if (!partner.habits?.length) return <p className="text-sm muted">{t('family.noPartnerHabits', { name: partner.name })}</p>;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <ul className="divide-y divide-[var(--border)]">
      {partner.habits.map((h: PartnerHabit) => (
        <li key={h.name} className="py-2 flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: h.color }} />
          <span className="flex-1 min-w-0">
            <span className="block truncate">{h.emoji ? `${h.emoji} ` : ''}{h.name}</span>
            <span className="text-xs muted inline-flex items-center gap-1"><Flame size={12} /> {t('family.streak', { n: h.streak })} · {t('family.rate', { pct: Math.round(h.rate30 * 100) })}</span>
          </span>
          <span className="flex gap-1" aria-label={t('family.last7')}>
            {days.map((d) => {
              const v = h.recent[d];
              const met = v !== undefined && v >= (h.kind === 'check' ? 1 : h.target);
              return <span key={d} title={`${date(d, 'short')}: ${v ?? 0}`} className={cx('h-3 w-3 rounded-sm', !met && 'surface-2')} style={met ? { background: h.color } : undefined} />;
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SendCard() {
  const { today, prefs } = useApp();
  const toast = useToast();
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ text: string; parts: string[] } | null>(null);
  const [showQR, setShowQR] = useState(false);
  const problem = pass ? passphraseProblem(pass) : null;
  const mismatch = !!pass2 && pass !== pass2;
  return (
    <Card>
      <h2 className="font-semibold flex items-center gap-2"><Send size={18} /> {t('family.sendTitle')}</h2>
      <p className="muted text-sm mt-1">{t('family.sendBody')}</p>
      <form
        className="grid sm:grid-cols-2 gap-3 mt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!pass || problem || mismatch) return;
          setBusy(true);
          try {
            const text = await encodePacket(await buildPacket(today, prefs.weekStart), pass);
            setOut({ text, parts: splitForQR(text) });
            await saveFamilySettings({ lastSentAt: new Date().toISOString() });
          } catch (err) {
            toast(t(familyErrorKey(err)), { tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('family.passphrase')} hint={t('family.passHint')} error={problem ? t('backup.err.weak_passphrase') : undefined}>
          {(a) => <Input {...a} type="password" autoComplete="new-password" value={pass} onChange={(e) => { setPass(e.target.value); setOut(null); }} />}
        </Field>
        <Field label={t('backup.confirm')} error={mismatch ? t('backup.mismatch') : undefined}>
          {(a) => <Input {...a} type="password" autoComplete="new-password" value={pass2} onChange={(e) => { setPass2(e.target.value); setOut(null); }} />}
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" disabled={busy || !pass || !!problem || mismatch || pass !== pass2}>{busy ? t('backup.encrypting') : t('family.createPacket')}</Button>
        </div>
      </form>
      {out && (
        <div className="mt-4 space-y-3" aria-live="polite">
          <p className="text-sm">{t('family.packetReady', { n: out.parts.length })}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setShowQR((s) => !s)} aria-pressed={showQR}><QrCode size={16} /> {showQR ? t('family.hideQR') : t('family.showQR')}</Button>
            <Button onClick={() => { download(`lifetrack-family-${today}.ltfamily`, out.text, 'application/json'); toast(t('family.fileSaved')); }}><Download size={16} /> {t('family.downloadFile')}</Button>
          </div>
          {showQR && <QRSequence parts={out.parts} />}
          {showQR && out.parts.length > 6 && <p className="text-xs muted">{t('family.manyParts')}</p>}
        </div>
      )}
    </Card>
  );
}

function ReceiveCard() {
  const toast = useToast();
  const [text, setText] = useState<string | null>(null);
  const [source, setSource] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReceivedPacket | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<{ got: number; total: number } | null>(null);
  const collector = useRef(new QRCollector());
  const [fileKey, setFileKey] = useState(0);

  const reset = () => {
    setText(null);
    setPreview(null);
    setErr(null);
    setPass('');
    setProgress(null);
    collector.current = new QRCollector();
    setFileKey((k) => k + 1);
  };

  return (
    <Card>
      <h2 className="font-semibold flex items-center gap-2"><Upload size={18} /> {t('family.receiveTitle')}</h2>
      <p className="muted text-sm mt-1">{t('family.receiveBody')}</p>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        <Field label={t('family.packetFile')}>
          {(a) => (
            <Input
              {...a}
              key={fileKey}
              type="file"
              accept=".ltfamily,application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                setPreview(null);
                setErr(null);
                if (!f) return;
                if (f.size > 20 * 1024 * 1024) return setErr(t('backup.err.too_large'));
                setText(await f.text());
                setSource(f.name);
              }}
            />
          )}
        </Field>
        <div className="flex items-end">
          <Button onClick={() => { reset(); setScanning(true); }} disabled={scanning}><Camera size={16} /> {t('family.scanQR')}</Button>
        </div>
      </div>
      {scanning && (
        <div className="mt-3 max-w-sm">
          <QRScanner
            onClose={() => setScanning(false)}
            onCode={(raw) => {
              const r = collector.current.add(raw);
              if (!r.accepted) return;
              setProgress({ got: collector.current.parts.size, total: collector.current.total });
              if (r.done) {
                try {
                  setText(collector.current.text());
                  setSource(t('family.scanned'));
                } catch {
                  setErr(t('family.err.not_packet'));
                }
                setScanning(false);
              }
            }}
          />
          {progress && <p className="text-sm mt-2" aria-live="polite">{t('family.scanProgress', { got: progress.got, total: progress.total })}</p>}
        </div>
      )}
      {text && !preview && (
        <form
          className="grid sm:grid-cols-2 gap-3 mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              setPreview(await decodePacket(text, pass));
            } catch (ex) {
              setErr(t(familyErrorKey(ex)));
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="sm:col-span-2 text-sm">{t('family.loaded', { source })}</p>
          <Field label={t('family.receivePassphrase')}>{(a) => <Input {...a} type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} />}</Field>
          <div className="flex items-end"><Button type="submit" variant="primary" disabled={busy || !pass}>{busy ? t('backup.decrypting') : t('backup.preview')}</Button></div>
        </form>
      )}
      {err && <p role="alert" className="text-sm text-red-600 mt-3">{err}</p>}
      {preview && (
        <div className="mt-4 rounded-xl surface-2 p-3 text-sm space-y-2">
          <p className="font-medium">{t('family.from', { name: preview.packet.member.name })}</p>
          <ul className="list-disc ps-5">
            {Object.entries(preview.counts).map(([k, n]) => <li key={k}>{t(k === 'habits' ? 'family.habitsShared' : `table.${k}`)}: {n}</li>)}
            {!Object.keys(preview.counts).length && <li>{t('family.nothingShared')}</li>}
          </ul>
          {preview.rejected > 0 && <p className="text-amber-700 dark:text-amber-400">{t('backup.rejected', { n: preview.rejected })}</p>}
          <p className="muted">{t('family.mergeRule')}</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={async () => {
              try {
                const r = await applyPacket(preview);
                toast(t('family.applied', { n: r.written, name: preview.packet.member.name }));
                reset();
              } catch {
                toast(t('backup.err.restoreFailed'), { tone: 'error' });
              }
            }}>{t('family.apply')}</Button>
            <Button onClick={reset}>{t('common.cancel')}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function FamilyPage() {
  const s = useFamilySettings();
  const partners = useLiveQuery(() => db.partners.toArray(), []);
  const { date } = useApp();
  const toast = useToast();
  const [name, setName] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Partner | null>(null);
  if (!s || !partners) return null;
  return (
    <div className="fade-in space-y-5">
      <PageHeader title={t('family.title')} accent="#8b5cf6" subtitle={t('family.subtitle')} />
      <Card>
        <h2 className="font-semibold flex items-center gap-2"><Users size={18} /> {t('family.youTitle')}</h2>
        <form className="flex flex-wrap gap-2 items-end mt-3" onSubmit={async (e) => { e.preventDefault(); await saveFamilySettings({ name: (name ?? s.name).trim().slice(0, 60) }); toast(t('common.saved')); }}>
          <Field label={t('family.yourName')} hint={t('family.yourNameHint')} className="flex-1 min-w-48">{(a) => <Input {...a} value={name ?? s.name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Button type="submit">{t('common.save')}</Button>
        </form>
        <div className="mt-4 divide-y divide-[var(--border)]">
          <Toggle checked={s.shareGroceries} onChange={(v) => saveFamilySettings({ shareGroceries: v })} label={t('family.shareGroceries')} description={t('family.shareGroceriesHint')} />
          <Toggle checked={s.shareWedding} onChange={(v) => saveFamilySettings({ shareWedding: v })} label={t('family.shareWedding')} description={t('family.shareWeddingHint')} />
          <Toggle checked={s.shareHabits} onChange={(v) => saveFamilySettings({ shareHabits: v })} label={t('family.shareHabits')} description={t('family.shareHabitsHint')} />
          <Toggle checked={s.showPartnerHabits} onChange={(v) => saveFamilySettings({ showPartnerHabits: v })} label={t('family.showPartnerHabits')} description={t('family.showPartnerHabitsHint')} />
        </div>
      </Card>
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <SendCard />
        <ReceiveCard />
      </div>
      <Card>
        <h2 className="font-semibold mb-2">{t('family.members')}</h2>
        {partners.length === 0 ? <p className="text-sm muted">{t('family.noMembers')}</p> : (
          <ul className="space-y-4">
            {partners.map((p) => (
              <li key={p.id}>
                <div className="flex items-center gap-2">
                  <span className="font-medium flex-1">{p.name}</span>
                  <Badge>{t('family.syncedOn', { date: date(p.syncedAt.slice(0, 10)) })}</Badge>
                  <IconButton label={t('family.removeMember', { name: p.name })} onClick={() => setRemoving(p)}><Trash2 size={16} /></IconButton>
                </div>
                {s.showPartnerHabits ? <PartnerHabits partner={p} /> : <p className="text-sm muted">{t('family.partnerHabitsHidden')}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs muted flex items-start gap-1.5"><ShieldAlert size={14} className="shrink-0 mt-0.5" /> {t('family.privacyNote')}</p>
      <ConfirmDialog open={!!removing} title={t('family.removeTitle', { name: removing?.name ?? '' })} body={t('family.removeBody')} confirmLabel={t('common.delete')} onClose={() => setRemoving(null)} onConfirm={async () => { await db.partners.delete(removing!.id); setRemoving(null); }} />
    </div>
  );
}

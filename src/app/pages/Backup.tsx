import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, Upload, ShieldAlert } from 'lucide-react';
import { db } from '../../db/db';
import { createEncryptedBackup, readBackupFile, restorePayload, type ValidatedBackup } from '../../core/backup';
import { BackupError, passphraseProblem } from '../../core/crypto';
import { download } from '../../core/text';
import { t } from '../../i18n';
import { Button, Card, Field, Input, PageHeader, Segmented, Badge } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { useApp } from '../context';
import { StorageCard } from './Settings';

function errMessage(e: unknown): string {
  if (e instanceof BackupError) return t(`backup.err.${e.code}`);
  return t('backup.err.unknown');
}

export function BackupPage() {
  const toast = useToast();
  const { today, date } = useApp();
  const last = useLiveQuery(() => db.kv.get('lastBackup'), []);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [rpass, setRpass] = useState('');
  const [preview, setPreview] = useState<ValidatedBackup | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [rerr, setRerr] = useState<string | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const problem = pass ? passphraseProblem(pass) : null;
  const mismatch = pass2 && pass !== pass2;

  return (
    <div className="fade-in space-y-5">
      <PageHeader title={t('backup.title')} subtitle={t('backup.subtitle')} />
      <Card>
        <h2 className="font-semibold flex items-center gap-2">
          <Lock size={18} /> {t('backup.exportTitle')}
        </h2>
        <p className="muted text-sm mt-1">{t('backup.exportBody')}</p>
        {last?.value ? <p className="text-sm mt-2">{t('backup.last', { date: date(String(last.value)) })}</p> : <p className="text-sm mt-2 text-amber-700 dark:text-amber-400">{t('backup.never')}</p>}
        <form
          className="grid sm:grid-cols-2 gap-3 mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (problem || mismatch || !pass) return;
            setBusy(true);
            try {
              const { json } = await createEncryptedBackup(pass);
              download(`lifetrack-backup-${today}.ltbackup`, json, 'application/json');
              await db.kv.put({ key: 'lastBackup', value: today });
              setPass('');
              setPass2('');
              toast(t('backup.exported'));
            } catch (err) {
              toast(errMessage(err), { tone: 'error' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t('backup.passphrase')} error={problem ? t('backup.err.weak_passphrase') : undefined} hint={t('backup.passHint')}>
            {(a) => <Input {...a} type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />}
          </Field>
          <Field label={t('backup.confirm')} error={mismatch ? t('backup.mismatch') : undefined}>
            {(a) => <Input {...a} type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} />}
          </Field>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={busy || !pass || !!problem || !!mismatch || pass !== pass2}>
              {busy ? t('backup.encrypting') : t('backup.export')}
            </Button>
            <span className="text-xs muted flex items-center gap-1">
              <ShieldAlert size={14} /> {t('backup.lossWarning')}
            </span>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="font-semibold flex items-center gap-2">
          <Upload size={18} /> {t('backup.restoreTitle')}
        </h2>
        <p className="muted text-sm mt-1">{t('backup.restoreBody')}</p>
        <form
          className="grid sm:grid-cols-2 gap-3 mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file) return;
            setBusy(true);
            setRerr(null);
            setPreview(null);
            try {
              setPreview(await readBackupFile(file, rpass));
            } catch (err) {
              setRerr(errMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t('backup.file')}>{(a) => <Input {...a} key={fileKey} type="file" accept=".ltbackup,application/json" className="pt-2" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}</Field>
          <Field label={t('backup.restorePassphrase')} error={rerr ?? undefined}>
            {(a) => <Input {...a} type="password" autoComplete="off" value={rpass} onChange={(e) => setRpass(e.target.value)} />}
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={!file || !rpass || busy}>
              {busy ? t('backup.decrypting') : t('backup.preview')}
            </Button>
          </div>
        </form>
        {preview && (
          <div className="mt-5 rounded-xl surface-2 p-4 space-y-3" aria-live="polite">
            <h3 className="font-semibold">{t('backup.previewTitle')}</h3>
            <p className="text-sm muted">{t('backup.exportedAt', { date: preview.payload.exportedAt.slice(0, 10) })}</p>
            {preview.alreadyImported && <Badge tone="amber">{t('backup.alreadyImported')}</Badge>}
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-sm">
              {Object.entries(preview.counts)
                .filter(([k, n]) => n > 0 && k !== 'kv')
                .map(([k, n]) => (
                  <li key={k} className="flex justify-between">
                    <span className="muted">{t(`table.${k}`)}</span>
                    <span className="tabular-nums">{n}</span>
                  </li>
                ))}
            </ul>
            {Object.values(preview.rejected).some(Boolean) && <p className="text-sm text-amber-700 dark:text-amber-400">{t('backup.rejected', { n: Object.values(preview.rejected).reduce((a, b) => a + b, 0) })}</p>}
            <Segmented
              label={t('backup.mode')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'merge', label: t('backup.merge') },
                { value: 'replace', label: t('backup.replace') },
              ]}
            />
            <p className="text-sm muted">{mode === 'merge' ? t('backup.mergeHint') : t('backup.replaceHint')}</p>
            <div className="flex gap-2">
              <Button
                variant={mode === 'replace' ? 'danger' : 'primary'}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await restorePayload(preview, mode);
                    toast(t('backup.restored', { n: r.written }));
                    setPreview(null);
                    setFile(null);
                    setFileKey((k) => k + 1);
                    setRpass('');
                  } catch {
                    toast(t('backup.err.restoreFailed'), { tone: 'error' });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {mode === 'replace' ? t('backup.replaceConfirm') : t('backup.mergeConfirm')}
              </Button>
              <Button onClick={() => setPreview(null)}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}
      </Card>
      <StorageCard />
    </div>
  );
}

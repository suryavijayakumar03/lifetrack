import { useEffect, useState } from 'react';
import { Download, CheckCircle2, Circle } from 'lucide-react';
import { getPlatform, onInstallAvailabilityChange, promptInstall, type OS, type Browser } from '../../platform/platform';
import { useSW, useOnline } from '../../platform/sw';
import { t } from '../../i18n';
import { Button, Card, PageHeader, Badge } from '../../ui/kit';

/** Which instruction set applies to this OS/browser. */
export function installGuideKey(os: OS, browser: Browser): string {
  if (os === 'ios' || os === 'ipados') return browser === 'safari' ? 'ios.safari' : 'ios.other';
  if (os === 'android') return browser === 'firefox' ? 'android.firefox' : browser === 'samsung' ? 'android.samsung' : 'android.chrome';
  if (browser === 'safari' && os === 'macos') return 'mac.safari';
  if (browser === 'firefox') return 'desktop.firefox';
  return 'desktop.chromium';
}

const MATRIX: [string, string, string][] = [
  ['Android 10+ · Chrome / Edge / Samsung Internet', 'matrix.full', 'matrix.emulated'],
  ['iPhone / iPad · iOS 16.4+ Safari (Add to Home Screen)', 'matrix.full', 'matrix.webkit'],
  ['Windows / macOS / Linux / ChromeOS · Chrome or Edge', 'matrix.full', 'matrix.tested'],
  ['macOS Sonoma+ · Safari (Add to Dock)', 'matrix.full', 'matrix.webkit'],
  ['Desktop Firefox', 'matrix.browserOnly', 'matrix.firefox'],
];

export function InstallPage() {
  const [p, setP] = useState(getPlatform());
  const sw = useSW();
  const online = useOnline();
  useEffect(() => onInstallAvailabilityChange(() => setP(getPlatform())), []);
  const key = installGuideKey(p.os, p.browser);
  const steps = t(`install.${key}`).split('|');
  return (
    <div className="fade-in space-y-5">
      <PageHeader title={t('install.title')} subtitle={t('install.subtitle')} />
      <Card>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center gap-2">
            {sw.offlineReady ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Circle size={18} className="muted" />}
            {sw.offlineReady ? t('status.offlineReady') : t('status.offlinePreparing')}
          </li>
          <li className="flex items-center gap-2">
            {p.standalone ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Circle size={18} className="muted" />}
            {p.standalone ? t('install.installed') : t('install.notInstalled')}
          </li>
          <li className="flex items-center gap-2">
            <Circle size={18} className="muted" /> {t('install.detected', { os: p.os, browser: p.browser })} · {online ? t('status.online') : t('status.offline')}
          </li>
        </ul>
        {p.canPromptInstall && !p.standalone && (
          <Button variant="primary" className="mt-4" onClick={async () => setP({ ...getPlatform(), standalone: await promptInstall() })}>
            <Download size={18} /> {t('install.button')}
          </Button>
        )}
      </Card>
      {!p.standalone && (
        <Card>
          <h2 className="font-semibold mb-2">{t('install.howTo')}</h2>
          <ol className="list-decimal ps-5 space-y-1.5 text-sm">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </Card>
      )}
      <Card>
        <h2 className="font-semibold mb-3">{t('install.matrix')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start muted">
                <th className="text-start font-medium py-1.5 pe-3">{t('install.platform')}</th>
                <th className="text-start font-medium py-1.5 pe-3">{t('install.support')}</th>
                <th className="text-start font-medium py-1.5">{t('install.verification')}</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map(([plat, sup, ver]) => (
                <tr key={plat} className="border-t hairline">
                  <td className="py-2 pe-3">{plat}</td>
                  <td className="py-2 pe-3">
                    <Badge tone={sup === 'matrix.full' ? 'green' : 'amber'}>{t(sup)}</Badge>
                  </td>
                  <td className="py-2 muted">{t(ver)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs muted mt-3">{t('install.matrixNote')}</p>
      </Card>
    </div>
  );
}

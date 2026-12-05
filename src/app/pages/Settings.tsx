import { useEffect, useState } from 'react';
import { savePrefs, PACK_COUNTRIES } from '../store';
import { useApp } from '../context';
import { t, SHIPPED_LANGUAGES } from '../../i18n';
import { Button, Card, ConfirmDialog, Field, PageHeader, Segmented, Select } from '../../ui/kit';
import { CustomFieldsManager } from '../../ui/custom';
import { allCurrencies, formatMoney } from '../../core/money';
import { formatDate, weekdayNames } from '../../core/dates';
import { requestPersistence, storageStatus, requestNotifications, getPlatform, type StorageStatus } from '../../platform/platform';
import { eraseAll } from '../../core/backup';
import { useToast } from '../../ui/toast';
import { PACKS } from '../../modules/grocery/catalogue';
import type { Prefs } from '../../db/types';

const LOCALES = ['en-US', 'en-GB', 'en-IN', 'en-AE', 'en-AU', 'en-CA', 'de-DE', 'fr-FR', 'es-ES', 'it-IT', 'nl-NL', 'pt-BR', 'ja-JP', 'hi-IN', 'ar-AE', 'zh-CN', 'ko-KR'];
const COUNTRIES = ['IN', 'US', 'GB', 'JP', 'AE', 'AU', 'CA', 'DE', 'FR', 'ES', 'IT', 'NL', 'IE', 'SG', 'SA', 'KW', 'BH', 'OM', 'CH', 'NZ', 'ZA', 'MX', 'BR', 'KR', 'CN', 'NG', 'PK', 'BD', 'LK', 'NP', 'PH', 'MY', 'ID'];

function timeZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
}

export function bytes(n?: number): string {
  if (n === undefined) return '—';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function regionName(code: string, locale = 'en'): string {
  if (code === 'GENERIC') return t('settings.genericRegion');
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function StorageCard() {
  const [st, setSt] = useState<StorageStatus | null>(null);
  const toast = useToast();
  useEffect(() => {
    void storageStatus().then(setSt);
  }, []);
  return (
    <Card>
      <h2 className="font-semibold mb-1">{t('storage.title')}</h2>
      <p className="muted text-sm">{t('storage.body')}</p>
      <dl className="grid grid-cols-2 gap-2 text-sm mt-3">
        <dt className="muted">{t('storage.used')}</dt>
        <dd className="tabular-nums">
          {bytes(st?.usage)} / {bytes(st?.quota)}
        </dd>
        <dt className="muted">{t('storage.persistent')}</dt>
        <dd>{st?.persisted === null || st === null ? t('storage.unsupported') : st.persisted ? t('common.yes') : t('common.no')}</dd>
      </dl>
      {st && st.persisted === false && (
        <Button
          size="sm"
          className="mt-3"
          onClick={async () => {
            const ok = await requestPersistence();
            setSt(await storageStatus());
            toast(ok ? t('storage.granted') : t('storage.denied'));
          }}
        >
          {t('storage.request')}
        </Button>
      )}
      {st?.quota !== undefined && st.usage !== undefined && st.usage / st.quota > 0.8 && <p className="text-sm text-red-600 mt-2">{t('storage.low')}</p>}
    </Card>
  );
}

export function SettingsPage() {
  const { prefs, today } = useApp();
  const toast = useToast();
  const [erase, setErase] = useState(false);
  const [notif, setNotif] = useState(getPlatform().notifications);
  const set = (p: Partial<Prefs>) => savePrefs(p).then(() => toast(t('settings.saved')));
  const days = weekdayNames(prefs.numberLocale, 'long');

  return (
    <div className="fade-in space-y-5">
      <PageHeader title={t('nav.settings')} subtitle={t('settings.subtitle')} />
      <Card>
        <h2 className="font-semibold mb-3">{t('settings.regional')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.language')} hint={t('settings.languageHint')}>
            {(a) => (
              <Select {...a} value={prefs.language} onChange={(e) => set({ language: e.target.value })}>
                {SHIPPED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.format')} hint={`${formatMoney(123456789, prefs.currency, prefs.numberLocale)} · ${formatDate(today, prefs.numberLocale, prefs.dateFormat)}`}>
            {(a) => (
              <Select {...a} value={prefs.numberLocale} onChange={(e) => set({ numberLocale: e.target.value })}>
                {[...new Set([prefs.numberLocale, ...LOCALES])].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.country')}>
            {(a) => (
              <Select {...a} value={prefs.country} onChange={(e) => set({ country: e.target.value })}>
                {[...new Set([prefs.country, ...COUNTRIES])].map((c) => (
                  <option key={c} value={c}>
                    {regionName(c)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.currency')} hint={t('settings.currencyHint')}>
            {(a) => (
              <Select {...a} value={prefs.currency} onChange={(e) => set({ currency: e.target.value })}>
                {allCurrencies().map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.timezone')} hint={t('settings.timezoneHint')}>
            {(a) => (
              <Select {...a} value={prefs.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
                {[...new Set([prefs.timeZone, ...timeZones()])].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.dateFormat')}>
            {(a) => (
              <Select {...a} value={prefs.dateFormat} onChange={(e) => set({ dateFormat: e.target.value as Prefs['dateFormat'] })}>
                {(['locale', 'iso', 'dmy', 'mdy'] as const).map((f) => (
                  <option key={f} value={f}>
                    {t(`settings.df.${f}`)} — {formatDate(today, prefs.numberLocale, f)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.weekStart')}>
            {(a) => (
              <Select {...a} value={prefs.weekStart} onChange={(e) => set({ weekStart: Number(e.target.value) })}>
                {days.map((d, i) => (
                  <option key={i} value={i}>
                    {d}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('settings.groceryRegion')} hint={t('settings.groceryRegionHint')}>
            {(a) => (
              <Select {...a} value={prefs.groceryCountry} onChange={(e) => set({ groceryCountry: e.target.value })}>
                {['GENERIC', ...PACK_COUNTRIES, ...COUNTRIES.filter((c) => !PACK_COUNTRIES.includes(c))].map((c) => (
                  <option key={c} value={c}>
                    {regionName(c)} {PACKS[c] && c !== 'GENERIC' ? '★' : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </Card>
      <Card>
        <h2 className="font-semibold mb-3">{t('settings.appearance')}</h2>
        <Segmented
          label={t('settings.theme')}
          value={prefs.theme}
          onChange={(v) => set({ theme: v })}
          options={[
            { value: 'system', label: t('settings.theme.system') },
            { value: 'light', label: t('settings.theme.light') },
            { value: 'dark', label: t('settings.theme.dark') },
          ]}
        />
      </Card>
      <Card>
        <h2 className="font-semibold mb-3">{t('settings.customFields')}</h2>
        <CustomFieldsManager />
      </Card>
      <Card>
        <h2 className="font-semibold mb-1">{t('settings.notifications')}</h2>
        <p className="muted text-sm">{t('settings.notificationsBody')}</p>
        <p className="text-sm mt-2">
          {t('settings.permission')}: <strong>{t(`perm.${notif}`)}</strong>
        </p>
        {notif === 'default' && (
          <Button size="sm" className="mt-2" onClick={async () => setNotif((await requestNotifications()) as typeof notif)}>
            {t('settings.allowNotifications')}
          </Button>
        )}
      </Card>
      <StorageCard />
      <Card className="border-red-500/40">
        <h2 className="font-semibold mb-1 text-red-600 dark:text-red-400">{t('settings.danger')}</h2>
        <p className="muted text-sm">{t('settings.eraseBody')}</p>
        <Button variant="danger" className="mt-3" onClick={() => setErase(true)}>
          {t('settings.erase')}
        </Button>
      </Card>
      <ConfirmDialog
        open={erase}
        onClose={() => setErase(false)}
        title={t('settings.erase')}
        body={t('settings.eraseConfirm')}
        items={[t('module.habits.name'), t('module.finance.name'), t('module.wedding.name'), t('module.grocery.name'), t('nav.settings')]}
        requireText={t('library.deleteWord')}
        confirmLabel={t('settings.erase')}
        onConfirm={async () => {
          await eraseAll();
          sessionStorage.clear();
          setErase(false);
          location.hash = '#/';
        }}
      />
    </div>
  );
}

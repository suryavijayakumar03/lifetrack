import { t } from '../../i18n';
import { Card, PageHeader } from '../../ui/kit';
import { PACKS } from '../../modules/grocery/catalogue';
import { SHIPPED_LANGUAGES } from '../../i18n';

function Section({ prefix, count }: { prefix: string; count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i}>
          <h2 className="font-semibold mb-1.5">{t(`${prefix}.h${i + 1}`)}</h2>
          <p className="text-sm muted leading-relaxed whitespace-pre-line">{t(`${prefix}.p${i + 1}`)}</p>
        </Card>
      ))}
    </>
  );
}

export function PrivacyPage() {
  return (
    <div className="fade-in space-y-4">
      <PageHeader title={t('privacy.title')} subtitle={t('privacy.subtitle')} />
      <Section prefix="privacy" count={7} />
    </div>
  );
}

export function HelpPage() {
  const packs = Object.values(PACKS).filter((p) => p.packId !== 'GENERIC');
  return (
    <div className="fade-in space-y-4">
      <PageHeader title={t('help.title')} subtitle={t('help.subtitle')} />
      <Card>
        <h2 className="font-semibold mb-1.5">{t('help.shipsTitle')}</h2>
        <p className="text-sm muted">
          {t('help.languages')}: {SHIPPED_LANGUAGES.map((l) => l.name).join(', ')}
        </p>
        <p className="text-sm muted mt-1">
          {t('help.packs')}: {packs.map((p) => `${p.name} (v${p.version}${p.nativeScript ? `, ${p.nativeScript}` : ''})`).join(' · ')} · {t('help.genericFallback')}
        </p>
      </Card>
      <Section prefix="help" count={6} />
      <p className="text-xs muted text-center">LifeTrack v{__APP_VERSION__}</p>
    </div>
  );
}

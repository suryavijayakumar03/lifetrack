import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { deleteModuleData, moduleRecordCounts, moveModule, setModuleStatus, useModules } from '../store';
import { MODULES } from '../registry';
import { t } from '../../i18n';
import { Badge, Button, ConfirmDialog, IconButton, PageHeader } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { entitlements } from '../../platform/entitlements';
import { requestPersistence } from '../../platform/platform';
import type { ModuleId } from '../../db/types';

export function LibraryPage() {
  const mods = useModules();
  const toast = useToast();
  const [deleting, setDeleting] = useState<ModuleId | null>(null);
  const counts = useLiveQuery(async () => {
    const out: Partial<Record<ModuleId, Record<string, number>>> = {};
    for (const id of Object.keys(MODULES) as ModuleId[]) out[id] = await moduleRecordCounts(id);
    return out;
  }, []);
  if (!mods) return null;
  const visible = mods.filter((m) => m.status !== 'inactive');
  const total = (id: ModuleId) => Object.values(counts?.[id] ?? {}).reduce((a, b) => a + b, 0);

  return (
    <div className="fade-in">
      <PageHeader title={t('library.title')} subtitle={t('library.subtitle')} />
      <div className="grid gap-3">
        {mods.map((m) => {
          const M = MODULES[m.id];
          const idx = visible.findIndex((v) => v.id === m.id);
          return (
            <article key={m.id} className="card p-4 sm:p-5" aria-labelledby={`lib-${m.id}`}>
              <div className="flex gap-3 items-start">
                <span className="rounded-xl p-2.5 shrink-0" style={{ background: M.color + '1f', color: M.color }}>
                  <M.icon size={22} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id={`lib-${m.id}`} className="font-semibold text-lg">
                      {t(`module.${m.id}.name`)}
                    </h2>
                    <Badge tone={m.status === 'active' ? 'green' : m.status === 'hidden' ? 'amber' : 'neutral'}>{t(`library.status.${m.status}`)}</Badge>
                    <Badge tone="blue">{entitlements.edition === 'free' ? t('library.freeEdition') : ''}</Badge>
                  </div>
                  <p className="muted text-sm mt-1">{t(`module.${m.id}.desc`)}</p>
                  <p className="muted text-xs mt-2">{t('library.records', { n: total(m.id) })}</p>
                </div>
                {m.status !== 'inactive' && (
                  <div className="flex">
                    <IconButton label={t('common.moveUp')} disabled={idx <= 0} onClick={() => moveModule(m.id, -1)}>
                      <ArrowUp size={16} />
                    </IconButton>
                    <IconButton label={t('common.moveDown')} disabled={idx === visible.length - 1} onClick={() => moveModule(m.id, 1)}>
                      <ArrowDown size={16} />
                    </IconButton>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                {m.status === 'inactive' && (
                  <Button
                    variant="primary"
                    onClick={async () => {
                      await setModuleStatus(m.id, 'active');
                      void requestPersistence();
                      toast(t('library.activated', { name: t(`module.${m.id}.name`) }));
                    }}
                  >
                    {t('library.activate')}
                  </Button>
                )}
                {m.status === 'active' && (
                  <Button
                    onClick={async () => {
                      await setModuleStatus(m.id, 'hidden');
                      toast(t('library.hiddenToast'), { undo: () => setModuleStatus(m.id, 'active') });
                    }}
                  >
                    {t('library.hide')}
                  </Button>
                )}
                {m.status === 'hidden' && (
                  <Button variant="primary" onClick={() => setModuleStatus(m.id, 'active')}>
                    {t('library.reenable')}
                  </Button>
                )}
                {total(m.id) > 0 && (
                  <Button variant="ghost" className="text-red-600 dark:text-red-400" onClick={() => setDeleting(m.id)}>
                    <Trash2 size={16} /> {t('library.deleteData')}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <section className="card p-4 sm:p-5 mt-6 text-sm space-y-2">
        <h2 className="font-semibold">{t('library.accessTitle')}</h2>
        <p className="muted">{t('library.accessBody')}</p>
      </section>
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={deleting ? t('library.deleteTitle', { name: t(`module.${deleting}.name`) }) : ''}
        body={t('library.deleteBody')}
        items={deleting ? Object.entries(counts?.[deleting] ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `${t(`table.${k}`)}: ${n}`) : []}
        requireText={t('library.deleteWord')}
        confirmLabel={t('library.deleteConfirm')}
        onConfirm={async () => {
          await deleteModuleData(deleting!);
          setDeleting(null);
          toast(t('library.deleted'));
        }}
      />
    </div>
  );
}

import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { CustomFieldDef, CustomValues } from '../db/types';
import { Button, Field, Input, Select, Toggle, Badge } from './kit';
import { t } from '../i18n';
import { newId } from '../core/ids';
import { isValidISODate } from '../core/dates';
import { cleanText } from '../core/text';

export function useCustomFields(entity: CustomFieldDef['entity']): CustomFieldDef[] {
  return useLiveQuery(() => db.customFields.where('entity').equals(entity).sortBy('order'), [entity]) ?? [];
}

/** Validate typed custom values. Returns field id -> error key. */
export function validateCustom(defs: CustomFieldDef[], values: CustomValues): Record<string, string> {
  const errs: Record<string, string> = {};
  for (const d of defs) {
    const v = values[d.id];
    if (v === undefined || v === null || v === '') continue;
    if (d.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) errs[d.id] = 'number';
    if (d.type === 'date' && !isValidISODate(v)) errs[d.id] = 'date';
    if (d.type === 'select' && !d.options?.includes(String(v))) errs[d.id] = 'select';
    if (d.type === 'text' && String(v).length > 500) errs[d.id] = 'text';
  }
  return errs;
}

export function CustomFieldsEditor({ entity, values, onChange }: { entity: CustomFieldDef['entity']; values: CustomValues; onChange: (v: CustomValues) => void }) {
  // Archived definitions are hidden from editing but their saved values stay on the record.
  const defs = useCustomFields(entity).filter((d) => !d.archivedAt);
  const errs = validateCustom(defs, values);
  if (!defs.length) return null;
  const set = (id: string, v: CustomValues[string]) => onChange({ ...values, [id]: v });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {defs.map((d) =>
        d.type === 'boolean' ? (
          <Toggle key={d.id} label={d.label} checked={!!values[d.id]} onChange={(v) => set(d.id, v)} />
        ) : (
          <Field key={d.id} label={d.label} error={errs[d.id] ? t(`custom.err.${errs[d.id]}`) : undefined}>
            {(a) =>
              d.type === 'select' ? (
                <Select {...a} value={String(values[d.id] ?? '')} onChange={(e) => set(d.id, e.target.value || null)}>
                  <option value="">—</option>
                  {d.options?.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Select>
              ) : (
                <Input
                  {...a}
                  type={d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : 'text'}
                  inputMode={d.type === 'number' ? 'decimal' : undefined}
                  value={values[d.id] === undefined || values[d.id] === null ? '' : String(values[d.id])}
                  onChange={(e) => set(d.id, d.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : cleanText(e.target.value, 500))}
                />
              )
            }
          </Field>
        ),
      )}
    </div>
  );
}

export function CustomFieldsManager() {
  const all = useLiveQuery(() => db.customFields.toArray(), []) ?? [];
  const [entity, setEntity] = useState<CustomFieldDef['entity']>('transaction');
  const [label, setLabel] = useState('');
  const [type, setType] = useState<CustomFieldDef['type']>('text');
  const [options, setOptions] = useState('');
  const entities: CustomFieldDef['entity'][] = ['transaction', 'habit', 'guest', 'vendor', 'groceryItem'];
  return (
    <div className="space-y-4">
      <p className="muted text-sm">{t('custom.hint')}</p>
      <ul className="divide-y divide-[var(--border)]">
        {all.map((d) => (
          <li key={d.id} className="flex items-center gap-2 py-2 text-sm">
            <span className="flex-1">
              {d.label} <span className="muted">· {t(`custom.entity.${d.entity}`)} · {t(`custom.type.${d.type}`)}</span>
            </span>
            {d.archivedAt ? <Badge>{t('common.archived')}</Badge> : null}
            <Button size="sm" variant="ghost" onClick={() => db.customFields.update(d.id, { archivedAt: d.archivedAt ? undefined : new Date().toISOString() })}>
              {d.archivedAt ? t('common.restore') : t('common.archive')}
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 sm:grid-cols-4 items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          const l = cleanText(label, 60).trim();
          if (!l) return;
          const opts = type === 'select' ? options.split(',').map((s) => cleanText(s, 60).trim()).filter(Boolean) : undefined;
          if (type === 'select' && !opts?.length) return;
          await db.customFields.add({ id: newId(), entity, label: l, type, options: opts, order: all.length });
          setLabel('');
          setOptions('');
        }}
      >
        <Field label={t('custom.appliesTo')}>
          {(a) => (
            <Select {...a} value={entity} onChange={(e) => setEntity(e.target.value as CustomFieldDef['entity'])}>
              {entities.map((x) => (
                <option key={x} value={x}>
                  {t(`custom.entity.${x}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('custom.label')}>{(a) => <Input {...a} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />}</Field>
        <Field label={t('custom.typeLabel')}>
          {(a) => (
            <Select {...a} value={type} onChange={(e) => setType(e.target.value as CustomFieldDef['type'])}>
              {(['text', 'number', 'date', 'boolean', 'select'] as const).map((x) => (
                <option key={x} value={x}>
                  {t(`custom.type.${x}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {type === 'select' ? (
          <Field label={t('custom.options')}>{(a) => <Input {...a} value={options} onChange={(e) => setOptions(e.target.value)} placeholder="A, B, C" />}</Field>
        ) : (
          <Button type="submit" variant="primary">
            {t('common.add')}
          </Button>
        )}
        {type === 'select' && (
          <Button type="submit" variant="primary" className="sm:col-start-4">
            {t('common.add')}
          </Button>
        )}
      </form>
    </div>
  );
}

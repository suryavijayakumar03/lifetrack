import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { t } from '../i18n';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none select-none',
        size === 'sm' ? 'h-9 px-3 text-sm min-w-9' : 'h-11 px-4 text-[15px] min-w-11',
        variant === 'primary' && 'bg-[var(--text)] text-[var(--bg)] hover:opacity-90 shadow-sm',
        variant === 'secondary' && 'card hover:bg-[var(--surface-2)]',
        variant === 'ghost' && 'hover:bg-[var(--surface-2)]',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
        className,
      )}
    />
  );
}

export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] transition disabled:opacity-40', className)} />;
}

export function Card({ children, className, ...p }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...p} className={cx('card p-4', className)}>
      {children}
    </div>
  );
}

const inputCls = 'w-full h-11 rounded-xl border hairline bg-[var(--surface)] px-3 text-[15px] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] aria-[invalid=true]:border-red-500';

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; className?: string; children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const descId = error || hint ? `${id}-desc` : undefined;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': descId })}
      {(error || hint) && (
        <p id={descId} role={error ? 'alert' : undefined} className={cx('text-xs', error ? 'text-red-600 dark:text-red-400' : 'muted')}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function Input(p: InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  return <input dir="auto" {...p} className={cx(inputCls, p.className)} />;
}
export function Select(p: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, 'appearance-auto', p.className)} />;
}
export function Textarea(p: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea dir="auto" rows={3} {...p} className={cx(inputCls, 'h-auto py-2', p.className)} />;
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        {description && <p className="muted text-sm">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-[var(--accent)]' : 'bg-zinc-300 dark:bg-zinc-700')}
      >
        <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'start-[1.375rem]' : 'start-0.5')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl surface-2 p-1 gap-1 flex-wrap">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('h-9 px-3 rounded-lg text-sm font-medium transition', value === o.value ? 'bg-[var(--surface)] shadow-sm' : 'muted hover:text-[var(--text)]')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'red' | 'amber' | 'blue' | 'rose' }) {
  const tones = {
    neutral: 'surface-2 muted',
    green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    red: 'bg-red-500/12 text-red-700 dark:text-red-300',
    amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    rose: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  };
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center text-center px-6 py-10 gap-3 border-dashed">
      {icon && <div className="surface-2 rounded-2xl p-3">{icon}</div>}
      <h3 className="font-semibold text-lg">{title}</h3>
      {body && <p className="muted max-w-sm text-sm">{body}</p>}
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, accent, actions }: { title: string; subtitle?: ReactNode; accent?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight flex items-center gap-2.5">
          {accent && <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />}
          {title}
        </h1>
        {subtitle && <p className="muted mt-1 text-sm">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2 flex-wrap">{actions}</div>}
    </header>
  );
}

export function Progress({ value, color, label }: { value: number; color?: string; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full surface-2 overflow-hidden">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: value > 1 ? '#dc2626' : color ?? 'var(--accent)' }} />
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="card p-4 min-w-0">
      <div className="muted text-xs font-medium uppercase tracking-wide">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums truncate" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
      {hint && <div className="muted text-xs mt-1">{hint}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby={titleId}
      className={cx('m-auto w-[calc(100%-1.5rem)] rounded-2xl p-0 bg-[var(--surface)] text-[var(--text)] border hairline shadow-2xl max-h-[90dvh]', wide ? 'max-w-2xl' : 'max-w-lg')}
    >
      {open && (
        <div className="flex flex-col max-h-[90dvh]">
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            <IconButton label={t('common.close')} onClick={onClose}>
              <X size={18} />
            </IconButton>
          </div>
          <div className="px-5 pb-4 overflow-y-auto">{children}</div>
          {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t hairline">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Destructive confirmation that names exactly what will be removed. Optionally requires typing a word. */
export function ConfirmDialog({ open, title, body, items, confirmLabel, requireText, onConfirm, onClose }: { open: boolean; title: string; body: string; items?: string[]; confirmLabel: string; requireText?: string; onConfirm: () => void | Promise<void>; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) setTyped('');
  }, [open]);
  const ok = !requireText || typed.trim().toLocaleLowerCase() === requireText.toLocaleLowerCase();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            disabled={!ok || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm">{body}</p>
      {items && items.length > 0 && (
        <ul className="mt-3 text-sm list-disc ps-5 space-y-1">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
      {requireText && (
        <Field label={t('common.typeToConfirm', { word: requireText })} className="mt-4">
          {(a) => <Input {...a} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />}
        </Field>
      )}
    </Modal>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto -mx-1 px-1 mb-4 border-b hairline">
      {tabs.map((tb) => (
        <button
          key={tb.value}
          role="tab"
          type="button"
          aria-selected={value === tb.value}
          onClick={() => onChange(tb.value)}
          className={cx('shrink-0 h-11 px-3 text-sm font-medium border-b-2 -mb-px transition', value === tb.value ? 'border-[var(--text)]' : 'border-transparent muted hover:text-[var(--text)]')}
        >
          {tb.label}
          {tb.count !== undefined && <span className="ms-1.5 muted tabular-nums">{tb.count}</span>}
        </button>
      ))}
    </div>
  );
}

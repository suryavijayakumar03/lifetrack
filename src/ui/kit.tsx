import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode, type RefObject, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { t } from '../i18n';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

/* ───────────────────────────── Buttons ───────────────────────────── */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'tinted';
export function Button({ variant = 'secondary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'press inline-flex items-center justify-center gap-1.5 rounded-xl font-medium whitespace-nowrap select-none disabled:opacity-45 disabled:pointer-events-none',
        size === 'sm' ? 'h-9 px-3 text-sm min-w-9' : size === 'lg' ? 'h-12 px-5 text-base min-w-12 rounded-2xl' : 'h-11 px-4 text-[15px] min-w-11',
        variant === 'primary' && 'bg-[var(--inverse)] text-[var(--on-inverse)] shadow-e2 hover:opacity-90',
        variant === 'secondary' && 'bg-surface text-fg border border-line shadow-e1 hover:bg-surface-2 hover:border-line-strong',
        variant === 'ghost' && 'text-fg-2 hover:bg-surface-2 hover:text-fg',
        variant === 'tinted' && 'bg-accent-soft text-accent-fg hover:brightness-95',
        variant === 'danger' && 'bg-red-600 text-white shadow-e2 hover:bg-red-700',
        className,
      )}
    />
  );
}

export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-fg-2 hover:bg-surface-2 hover:text-fg disabled:opacity-35 disabled:pointer-events-none', className)} />;
}

/** Floating action button: bottom-right, above the mobile tab bar. */
export function Fab({ label, children, onClick, expanded, controls }: { label: string; children: ReactNode; onClick: () => void; expanded?: boolean; controls?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
      className="press fixed z-30 end-4 sm:end-8 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:bottom-8 h-14 w-14 rounded-2xl bg-[var(--inverse)] text-[var(--on-inverse)] shadow-e4 flex items-center justify-center hover:scale-105"
    >
      {children}
    </button>
  );
}

/* ───────────────────────────── Surfaces ───────────────────────────── */

export function Card({ children, className, interactive, ...p }: { children: ReactNode; className?: string; interactive?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...p} className={cx('card p-4 sm:p-5', interactive && 'card-hover', className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, id, className }: { children: ReactNode; action?: ReactNode; id?: string; className?: string }) {
  return (
    <div className={cx('flex items-center justify-between gap-3 mb-3', className)}>
      <h2 id={id} className="t-title3">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cx('skeleton', className)} style={style} />;
}

/** Placeholder shown while a page's local data loads. */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-56" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-2xl" style={{ opacity: 1 - i * 0.18 }} />
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────────── Form controls ───────────────────────────── */

const inputCls =
  'w-full h-11 rounded-xl border border-line bg-surface px-3.5 text-[15px] text-fg placeholder:text-faint shadow-e1 transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent-soft disabled:opacity-60 aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-red-500/15';

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; className?: string; children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const descId = error || hint ? `${id}-desc` : undefined;
  return (
    <div className={cx('flex flex-col gap-1.5 min-w-0', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-fg-2">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': descId })}
      {(error || hint) && (
        <p id={descId} role={error ? 'alert' : undefined} className={cx('text-xs leading-snug', error ? 'text-red-600 dark:text-red-400' : 'muted')}>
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
  return <select {...p} className={cx(inputCls, 'lt-select cursor-pointer', p.className)} />;
}
export function Textarea(p: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea dir="auto" rows={3} {...p} className={cx(inputCls, 'h-auto py-2.5 leading-relaxed', p.className)} />;
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        {description && <p className="muted text-sm leading-snug mt-0.5">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('press relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-[var(--success)]' : 'bg-surface-3')}
      >
        <span className={cx('absolute top-[3px] h-6 w-6 rounded-full bg-white shadow-e2 transition-[inset-inline-start] duration-300 ease-spring', checked ? 'start-[23px]' : 'start-[3px]')} />
      </button>
    </div>
  );
}

/** Measures the active child of a container so an indicator can slide to it. */
function useIndicator(container: RefObject<HTMLElement | null>, activeKey: string) {
  const [box, setBox] = useState<{ left: number; width: number; top: number; height: number } | null>(null);
  const measure = useCallback(() => {
    const el = container.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (!el) return setBox(null);
    setBox({ left: el.offsetLeft, width: el.offsetWidth, top: el.offsetTop, height: el.offsetHeight });
  }, [container]);
  useLayoutEffect(measure, [measure, activeKey]);
  useEffect(() => {
    const c = container.current;
    if (!c || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [container, measure]);
  return box;
}

export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useIndicator(ref, value);
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={cx('relative inline-flex max-w-full overflow-x-auto no-scrollbar rounded-xl bg-surface-2 p-1 gap-0.5', className)}>
      {box && <span aria-hidden className="absolute rounded-[9px] bg-surface shadow-e2 transition-all duration-300 ease-out-expo" style={{ left: box.left, width: box.width, top: box.top, height: box.height }} />}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          data-active={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('relative z-[1] h-9 px-3.5 rounded-[9px] text-sm font-medium whitespace-nowrap transition-colors duration-200', value === o.value ? 'text-fg' : 'muted hover:text-fg', !box && value === o.value && 'bg-surface shadow-e2')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useIndicator(ref, value);
  return (
    <div ref={ref} role="tablist" aria-label={label} className="relative flex gap-1 overflow-x-auto no-scrollbar -mx-1 px-1 mb-5 border-b border-line">
      {tabs.map((tb) => (
        <button
          key={tb.value}
          role="tab"
          type="button"
          aria-selected={value === tb.value}
          data-active={value === tb.value}
          onClick={() => onChange(tb.value)}
          className={cx('press shrink-0 h-11 px-3 text-sm font-medium transition-colors duration-200 flex items-center', value === tb.value ? 'text-fg' : 'muted hover:text-fg')}
        >
          {tb.label}
          {tb.count !== undefined && <span className={cx('ms-1.5 num text-xs rounded-full px-1.5 py-px', value === tb.value ? 'bg-surface-3 text-fg-2' : 'bg-surface-2')}>{tb.count}</span>}
        </button>
      ))}
      {box && <span aria-hidden className="absolute bottom-0 h-[2px] rounded-full bg-fg transition-all duration-300 ease-out-expo" style={{ left: box.left + 8, width: Math.max(0, box.width - 16) }} />}
    </div>
  );
}

/** Horizontal, scrollable single-select chip row (e.g. store filter). */
export function ChipRow<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number; color?: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx('press shrink-0 h-9 px-3.5 rounded-full text-sm font-medium border flex items-center gap-1.5', on ? 'bg-[var(--inverse)] text-[var(--on-inverse)] border-transparent shadow-e2' : 'bg-surface border-line text-fg-2 hover:border-line-strong')}
          >
            {o.color && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: o.color }} />}
            {o.label}
            {o.count !== undefined && <span className={cx('num text-xs', on ? 'opacity-70' : 'muted')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ───────────────────────────── Display ───────────────────────────── */

export type Tone = 'neutral' | 'green' | 'red' | 'amber' | 'blue' | 'rose' | 'violet';
const toneCls: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-2',
  green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  red: 'bg-red-500/12 text-red-700 dark:text-red-300',
  amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
  rose: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  violet: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
};
const dotCls: Record<Tone, string> = { neutral: 'bg-zinc-400', green: 'bg-emerald-500', red: 'bg-red-500', amber: 'bg-amber-500', blue: 'bg-blue-500', rose: 'bg-rose-500', violet: 'bg-violet-500' };

export function Badge({ children, tone = 'neutral', dot, className }: { children: ReactNode; tone?: Tone; dot?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap align-middle', toneCls[tone], className)}>
      {dot && <span aria-hidden className={cx('h-1.5 w-1.5 rounded-full', dotCls[tone])} />}
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, body, action, accent = 'var(--accent)' }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode; accent?: string }) {
  return (
    <div className="card relative overflow-hidden flex flex-col items-center text-center px-6 py-12 sm:py-16 gap-3 fade-in">
      <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-48 w-72 rounded-full blur-3xl opacity-25" style={{ background: accent }} />
      {icon && (
        <div className="relative mb-1">
          <div className="h-16 w-16 rounded-[22px] flex items-center justify-center shadow-e3 border border-line bg-surface" style={{ color: accent }}>
            {icon}
          </div>
        </div>
      )}
      <h3 className="t-title3 relative">{title}</h3>
      {body && <p className="muted max-w-sm text-sm leading-relaxed relative">{body}</p>}
      {action && <div className="mt-2 relative">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, accent, icon, actions }: { title: string; subtitle?: ReactNode; accent?: string; icon?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-6 sm:mb-8">
      <div className="min-w-0 flex items-center gap-3.5">
        {icon && accent ? (
          <span aria-hidden className="h-11 w-11 shrink-0 rounded-[14px] flex items-center justify-center text-white shadow-e2" style={{ background: `linear-gradient(145deg, ${accent}, color-mix(in oklab, ${accent} 70%, black))` }}>
            {icon}
          </span>
        ) : accent ? (
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: accent }} />
        ) : null}
        <div className="min-w-0">
          <h1 className="text-[26px] sm:text-3xl font-bold tracking-[-0.03em] truncate">{title}</h1>
          {subtitle && <div className="muted mt-0.5 text-sm">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex gap-2 flex-wrap items-center">{actions}</div>}
    </header>
  );
}

/** Budget-style colour shift: calm → amber near the limit → red over it. */
export function shiftColor(ratio: number): string {
  return ratio > 1 ? 'var(--danger)' : ratio >= 0.9 ? 'var(--danger)' : ratio >= 0.75 ? 'var(--warning)' : 'var(--success)';
}

export function Progress({ value, color, label, shift, size = 'md' }: { value: number; color?: string; label: string; shift?: boolean; size?: 'sm' | 'md' }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const fill = shift ? shiftColor(value) : value > 1 ? 'var(--danger)' : color ?? 'var(--accent)';
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className={cx('rounded-full bg-surface-2 overflow-hidden', size === 'sm' ? 'h-1.5' : 'h-2')}>
      <div className="bar-fill h-full rounded-full" style={{ width: `${pct}%`, background: fill }} />
    </div>
  );
}

/** Circular progress. Decorative unless `label` is given. */
export function ProgressRing({ value, size = 44, stroke = 4, color = 'var(--accent)', track = 'var(--surface-3)', label, children, className }: { value: number; size?: number; stroke?: number; color?: string; track?: string; label?: string; children?: ReactNode; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const a11y = label ? { role: 'progressbar', 'aria-label': label, 'aria-valuenow': Math.round(v * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 } : { 'aria-hidden': true };
  return (
    <div {...a11y} className={cx('relative inline-flex items-center justify-center shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 absolute inset-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle className="ring-progress" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} opacity={v === 0 ? 0 : 1} />
      </svg>
      {children !== undefined && <div className="relative flex items-center justify-center">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: string; icon?: ReactNode }) {
  return (
    <div className="card p-4 min-w-0">
      <div className="flex items-center gap-1.5 muted t-caps">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1.5 text-[22px] leading-tight font-semibold tracking-[-0.02em] num truncate" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
      {hint && <div className="muted text-xs mt-1 truncate">{hint}</div>}
    </div>
  );
}

/** Small CSS confetti burst for streak milestones. */
export function Confetti({ count = 18 }: { count?: number }) {
  const colors = ['#3b82f6', '#10b981', '#f43f5e', '#f59e0b', '#8b5cf6', '#06b6d4'];
  return (
    <span aria-hidden className="confetti">
      {Array.from({ length: count }, (_, i) => {
        const ang = (i / count) * Math.PI * 2;
        const dist = 38 + ((i * 37) % 30);
        return <i key={i} style={{ background: colors[i % colors.length], ['--dx' as string]: `${Math.cos(ang) * dist}px`, ['--dy' as string]: `${Math.sin(ang) * dist - 10}px`, ['--rot' as string]: `${(i * 67) % 360}deg`, animationDelay: `${(i % 4) * 20}ms` }} />;
      })}
    </span>
  );
}

/* ───────────────────────────── Overlays ───────────────────────────── */

/** Dialog: slides up as a bottom sheet on phones, scales in on larger screens. */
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
      onClick={(e) => {
        // Tap on the backdrop closes (the dialog element itself only receives clicks outside its content).
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby={titleId}
      className={cx('lt-dialog m-auto w-[calc(100%-2rem)] rounded-[24px] p-0 bg-surface text-fg border border-line shadow-e4 max-h-[88dvh] overflow-hidden', wide ? 'max-w-2xl' : 'max-w-lg')}
    >
      {open && (
        <div className="flex flex-col max-h-[inherit]">
          <div aria-hidden className="sm:hidden mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-surface-3" />
          <div className="flex items-center justify-between gap-3 ps-5 pe-3 pt-3 sm:pt-4 pb-2">
            <h2 id={titleId} className="t-title3 truncate">
              {title}
            </h2>
            <IconButton label={t('common.close')} onClick={onClose} className="h-9 w-9 rounded-full bg-surface-2">
              <X size={17} />
            </IconButton>
          </div>
          <div className="px-5 pb-5 pt-1 overflow-y-auto overscroll-contain">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 px-5 py-3.5 border-t border-line bg-surface-2/60">{footer}</div>}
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
      <p className="text-sm leading-relaxed">{body}</p>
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

/* ───────────────────────────── Helpers ───────────────────────────── */

/** Regional-indicator flag for a currency (USD → 🇺🇸, EUR → 🇪🇺). Empty for metals/funds. */
export function currencyFlag(code: string): string {
  if (!/^[A-Z]{3}$/.test(code) || code.startsWith('X')) return '';
  const cc = code === 'EUR' ? 'EU' : code.slice(0, 2);
  return String.fromCodePoint(...[...cc].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** One-shot "intent" handed from the quick-add button to a module page. */
export function setIntent(v: string) {
  try {
    sessionStorage.setItem('lt.intent', v);
  } catch {
    /* storage unavailable */
  }
}
export function takeIntent(v: string): boolean {
  try {
    if (sessionStorage.getItem('lt.intent') !== v) return false;
    sessionStorage.removeItem('lt.intent');
    return true;
  } catch {
    return false;
  }
}

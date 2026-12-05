import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

interface Toast {
  id: number;
  text: string;
  undo?: () => void | Promise<void>;
  tone?: 'info' | 'error' | 'success';
}
const Ctx = createContext<(text: string, opts?: { undo?: Toast['undo']; tone?: Toast['tone'] }) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = (id: number) => setToasts((ts) => ts.filter((x) => x.id !== id));
  const push = useCallback((text: string, opts?: { undo?: Toast['undo']; tone?: Toast['tone'] }) => {
    const id = ++seq.current;
    setToasts((ts) => [...ts.slice(-2), { id, text, ...opts }]);
    setTimeout(() => dismiss(id), opts?.undo ? 7000 : 4000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="fixed z-50 inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] sm:bottom-6 flex flex-col items-center gap-2 px-3 pointer-events-none">
        {toasts.map((x) => (
          <div key={x.id} className={`toast-in pointer-events-auto flex items-center gap-3 rounded-2xl ps-4 pe-3 py-3 shadow-e4 text-sm font-medium max-w-md w-full sm:w-auto sm:min-w-72 ${x.tone === 'error' ? 'bg-red-600 text-white' : 'bg-[var(--inverse)] text-[var(--on-inverse)]'}`}>
            <span className="flex-1">{x.text}</span>
            {x.undo && (
              <button
                type="button"
                className="press font-semibold rounded-lg px-2.5 min-h-8 bg-white/15 hover:bg-white/25 dark:bg-black/10"
                onClick={async () => {
                  dismiss(x.id);
                  await x.undo!();
                }}
              >
                {t('common.undo')}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}

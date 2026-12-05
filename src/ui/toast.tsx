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
      <div aria-live="polite" role="status" className="fixed z-50 inset-x-0 bottom-20 md:bottom-6 flex flex-col items-center gap-2 px-3 pointer-events-none">
        {toasts.map((x) => (
          <div key={x.id} className={`fade-in pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-3 shadow-lg text-sm max-w-md w-full sm:w-auto ${x.tone === 'error' ? 'bg-red-600 text-white' : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'}`}>
            <span className="flex-1">{x.text}</span>
            {x.undo && (
              <button
                type="button"
                className="font-semibold underline underline-offset-2 min-h-8"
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

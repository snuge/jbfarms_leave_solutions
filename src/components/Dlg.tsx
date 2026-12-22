import { useEffect, useRef, type ReactNode } from 'react';

export function Dlg({ open, onClose, wide, children }: { open: boolean; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      try {
        d.showModal();
      } catch {
        /* already open */
      }
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);

  return (
    <dialog ref={ref} onClose={onClose} className={wide ? 'w-[min(860px,94vw)]' : undefined}>
      {children}
    </dialog>
  );
}

export function DlgHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-gray-100 dark:border-zinc-800">
      <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100 m-0">{title}</h2>
      <button
        onClick={onClose}
        aria-label="Close"
        type="button"
        className="w-7 h-7 rounded-lg grid place-items-center text-gray-400 hover:text-gray-800 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-zinc-800 text-xl leading-none border-0 bg-transparent transition-colors"
      >
        ×
      </button>
    </div>
  );
}

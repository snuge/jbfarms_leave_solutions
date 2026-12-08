import { useEffect, useRef, type ReactNode } from 'react';

// Native <dialog> wrapper with the base dialog styling.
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
  }, [open ]);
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
    <dialog ref={ref} onClose={onClose}>
      <div className="pad" style={wide ? { padding: 22, minWidth: 'min(880px,94vw)' } : { padding: 22 }}>
        {children}
      </div>
    </dialog>
  );
}

export function DlgHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="row">
      <h2 style={{ fontSize: 16 }}>{title}</h2>
      <button className="x" onClick={onClose} aria-label="Close" type="button">
        ×
      </button>
    </div>
  );
}

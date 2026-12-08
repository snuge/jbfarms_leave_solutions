import { useEffect, useRef, type ReactNode } from 'react';

/** Native modal dialog: exact v13 dialog look, backdrop, X close, Esc. */
export function Dialog({
  id,
  title,
  open,
  onClose,
  children,
  wide,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}): JSX.Element | null {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      try {
        el.showModal();
      } catch {
        /* already open */
      }
    } else if (!open && el.open) {
      el.close();
    }
  }, [open ]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onCancel = (e: Event): void => {
      e.preventDefault();
      onClose();
    };
    el.addEventListener('cancel', onCancel);
    return () => el.removeEventListener('cancel', onCancel);
  }, [onClose]);

  if (!open) return null;
  return (
    <dialog ref={ref} id={id}>
      <div className="pad" style={wide ? { padding: 22, minWidth: 'min(880px,94vw)' } : { padding: 22 }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>{title}</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function EmptyState({ text }: { text: string }): JSX.Element {
  return <p className="empty">{text}</p>;
}

export function Toast({ message }: { message: string | null }): JSX.Element {
  return (
    <div id="toast" role="status" className={message ? 'show' : ''}>
      {message ?? ''}
    </div>
  );
}

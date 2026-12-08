import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/** Native <dialog> wrapper so the verbatim `dialog` CSS applies. */
export default function Modal({
  id,
  open,
  onClose,
  children,
  wide,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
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
    const onClick = (e: MouseEvent) => {
      if (e.target === d) onClose();
    };
    d.addEventListener('cancel', onCancel);
    d.addEventListener('click', onClick);
    return () => {
      d.removeEventListener('cancel', onCancel);
      d.removeEventListener('click', onClick);
    };
  }, [onClose]);

  return (
    <dialog id={id} ref={ref} style={wide ? { width: 'min(880px,94vw)' } : undefined} onClose={onClose}>
      {children}
    </dialog>
  );
}

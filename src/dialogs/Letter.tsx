import { createPortal } from 'react-dom';
import { letterFor } from '../lib/letter';
import { useDb } from '../lib/db';
import { Dlg, DlgHead } from '../components/Dlg';
import { Button } from '../components/ui';
import { useUI } from '../state/ui';

export function LetterDialog() {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  if (modal.name !== 'letter') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l || l.status !== 'Approved') return null;
  const u = db.users.find((x) => x.id === l.userId) ?? { name: '', dept: '', role: 'EMPLOYEE' as const };
  const { html } = letterFor(l, u);

  const printLetter = () => {
    document.body.classList.add('printing-letter');
    const cleanup = () => {
      document.body.classList.remove('printing-letter');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  return (
    <Dlg open onClose={closeModal} wide>
      <DlgHead title="Leave letter" onClose={closeModal} />
      <div id="letterBody" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-gray-100 dark:border-zinc-800">
        <Button
          variant="ghost"
          onClick={() => {
            const t = document.getElementById('letterBody')?.innerText ?? '';
            if (navigator.clipboard && window.isSecureContext) {
              void navigator.clipboard.writeText(t).then(() => toast('Letter copied.')).catch(() => toast('Copy unavailable here.'));
            } else toast('Copy unavailable here.');
          }}
        >
          Copy text
        </Button>
        <Button variant="primary" onClick={printLetter}>Print / Save PDF</Button>
      </div>
    </Dlg>
  );
}

export function LetterPrintRoot() {
  const db = useDb();
  const { modal } = useUI();
  if (typeof document === 'undefined') return null;
  const l = modal.name === 'letter' ? db.leaves.find((x) => x.id === modal.id) : undefined;
  const u = l && l.status === 'Approved'
    ? db.users.find((x) => x.id === l.userId) ?? { name: '', dept: '', role: 'EMPLOYEE' as const }
    : null;
  const content = l && u ? (
    <div id="letterPrint" className="hidden" aria-hidden="true" dangerouslySetInnerHTML={{ __html: letterFor(l, u).html }} />
  ) : (
    <div id="letterPrint" className="hidden" aria-hidden="true" />
  );
  return createPortal(content, document.body);
}

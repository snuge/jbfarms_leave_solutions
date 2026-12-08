import { letterFor } from '../lib/letter';
import { useDb } from '../lib/db';
import { Dlg, DlgHead } from '../components/Dlg';
import { useUI } from '../state/ui';

// Leave letter dialog plus the print root the print stylesheet uses.
export function LetterDialog() {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  if (modal.name !== 'letter') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l || l.status !== 'Approved') return null;
  const u = db.users.find((x) => x.id === l.userId) ?? { name: '', dept: '', role: 'EMPLOYEE' as const };
  const { html } = letterFor(l, u);
  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Leave letter" onClose={closeModal} />
      <div id="letterBody" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14, gap: 8 }}>
        <button
          className="btn ghost"
          onClick={() => {
            const t = document.getElementById('letterBody')?.innerText ?? '';
            if (navigator.clipboard && window.isSecureContext) {
              void navigator.clipboard.writeText(t).then(() => toast('Letter copied.')).catch(() => toast('Copy unavailable here.'));
            } else toast('Copy unavailable here.');
          }}
        >
          Copy text
        </button>
        <button className="btn primary" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
    </Dlg>
  );
}

export function LetterPrintRoot() {
  const db = useDb();
  const { modal } = useUI();
  if (modal.name !== 'letter') return <div id="printRoot" aria-hidden="true" />;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l || l.status !== 'Approved') return <div id="printRoot" aria-hidden="true" />;
  const u = db.users.find((x) => x.id === l.userId) ?? { name: '', dept: '', role: 'EMPLOYEE' as const };
  return <div id="printRoot" aria-hidden="true" dangerouslySetInnerHTML={{ __html: letterFor(l, u).html }} />;
}

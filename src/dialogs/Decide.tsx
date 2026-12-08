import { useState } from 'react';
import type { User } from '../types';
import { useDb } from '../lib/db';
import { decideLeave } from '../lib/workflow';
import { Dlg, DlgHead } from '../components/Dlg';
import { useUI } from '../state/ui';
import { canViewDoc } from './Info';

// Supporting-document viewer with the same access rules as the base.
export function DocDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal } = useUI();
  if (modal.name !== 'doc') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l || !canViewDoc(l, user)) return null;
  const isImg = /\.(png|jpe?g)$/i.test(l.doc || '');
  const isPdf = /\.pdf$/i.test(l.doc || '');
  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Supporting document" onClose={closeModal} />
      <div id="docBody" style={{ marginTop: 12 }}>
        {isImg && l.docData ? (
          <img src={l.docData} alt="Supporting document" style={{ maxWidth: '100%', borderRadius: 12 }} />
        ) : isPdf && l.docData ? (
          <iframe src={l.docData} title="Supporting document" style={{ width: '100%', height: '60vh', border: 0, borderRadius: 12 }} />
        ) : (
          <p className="muted">
            {l.doc} — preview is available after the file is re-attached with a stored copy.{' '}
            {l.docData ? <a href={l.docData} download={l.doc}>Download</a> : 'No stored copy for this file.'}
          </p>
        )}
      </div>
    </Dlg>
  );
}

// Approve / reject confirmation. Rejection requires a comment.
export function DecideDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  if (modal.name !== 'decide') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l) return null;
  const { action, override } = modal;
  return (
    <Dlg
      open
      onClose={() => {
        setComment('');
        setErr('');
        closeModal();
      }}
    >
      <DlgHead title={(override ? 'HR override: ' : '') + (action === 'Approved' ? 'Approve leave' : 'Reject leave')} onClose={closeModal} />
      <div>
        <label className="f" style={{ marginTop: 14 }}>
          Comment {action === 'Rejected' ? <span id="decideHint">(required for rejection)</span> : <span id="decideHint" className="muted">(optional for approval)</span>}
          <textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment" />
        </label>
        <p id="decideErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>{err}</p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn ghost" onClick={closeModal}>Cancel</button>
          <button
            className="btn primary"
            onClick={() => {
              if (action === 'Rejected' && !comment.trim()) {
                setErr('A comment is required to reject.');
                return;
              }
              const r = decideLeave(l.id, action, comment, user, override);
              if (!r.ok) {
                setErr(r.message);
                return;
              }
              toast(r.message);
              setComment('');
              setErr('');
              closeModal();
            }}
          >
            Confirm
          </button>
        </div>
      </div>
    </Dlg>
  );
}

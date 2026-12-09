import { useState } from 'react';
import type { User } from '../types';
import { useDb } from '../lib/db';
import { decideLeave } from '../lib/workflow';
import { Dlg, DlgHead } from '../components/Dlg';
import { Button, INPUT_CLS } from '../components/ui';
import { useUI } from '../state/ui';
import { canViewDoc } from './Info';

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
      <div id="docBody" className="mt-3">
        {isImg && l.docData ? (
          <img src={l.docData} alt="Supporting document" className="max-w-full rounded-xl" />
        ) : isPdf && l.docData ? (
          <iframe src={l.docData} title="Supporting document" className="w-full h-[60vh] border-0 rounded-xl" />
        ) : (
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            {l.doc} — preview is available after the file is re-attached with a stored copy.{' '}
            {l.docData ? <a className="text-[#046a38] underline" href={l.docData} download={l.doc}>Download</a> : 'No stored copy for this file.'}
          </p>
        )}
      </div>
    </Dlg>
  );
}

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
    <Dlg open onClose={() => { setComment(''); setErr(''); closeModal(); }}>
      <DlgHead title={(override ? 'HR override: ' : '') + (action === 'Approved' ? 'Approve leave' : 'Reject leave')} onClose={closeModal} />
      <div className="flex flex-col gap-4">
        <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
          <span>
            Comment{' '}
            <span className="font-normal text-gray-400">
              {action === 'Rejected' ? '(required for rejection)' : '(optional for approval)'}
            </span>
          </span>
          <textarea
            name="comment"
            rows={3}
            className={INPUT_CLS}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add a comment..."
          />
        </label>
        {err ? <p className="text-xs font-medium text-red-600 m-0">{err}</p> : null}
        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-zinc-800">
          <Button variant="ghost" onClick={closeModal}>Cancel</Button>
          <Button
            variant={action === 'Rejected' ? 'danger' : 'primary'}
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
          </Button>
        </div>
      </div>
    </Dlg>
  );
}

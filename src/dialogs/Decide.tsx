import { useEffect, useState } from 'react';
import type { User } from '../types';
import { useDb } from '../lib/db';
import { decideLeave, getLeaveDocumentUrl } from '../lib/workflow';
import { Dlg, DlgHead } from '../components/Dlg';
import { Button, INPUT_CLS } from '../components/ui';
import { useUI } from '../state/ui';
import { canViewDoc } from './Info';

export function DocDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal } = useUI();
  const l = modal.name === 'doc' ? db.leaves.find((x) => x.id === modal.id) : undefined;
  const allowed = Boolean(l && canViewDoc(l, user));
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!l || !allowed) {
      setUrl(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void getLeaveDocumentUrl(l).then((signed) => {
      if (active) {
        setUrl(signed);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [l, allowed]);

  if (modal.name !== 'doc' || !l || !allowed) return null;
  const isImg = /\.(png|jpe?g)$/i.test(l.doc || '');
  const isPdf = /\.pdf$/i.test(l.doc || '');

  return (
    <Dlg open onClose={closeModal} wide>
      <DlgHead title="Supporting document" onClose={closeModal} />
      <div id="docBody" className="mt-3">
        {loading ? (
          <p className="text-xs text-gray-500 dark:text-zinc-400">Loading document preview...</p>
        ) : isImg && url ? (
          <img src={url} alt={l.doc || 'Supporting document'} className="max-w-full rounded-xl" />
        ) : isPdf && url ? (
          <iframe src={url} title={l.doc || 'Supporting document'} className="w-full h-[60vh] border-0 rounded-xl" />
        ) : (
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            {l.doc}: preview is unavailable because no file is stored for this record.
          </p>
        )}
        {url ? (
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-zinc-800 flex justify-end">
            <a
              className="text-xs font-semibold text-[#046a38] dark:text-emerald-400 hover:underline"
              href={url}
              target="_blank"
              rel="noreferrer"
              download={l.doc}
            >
              Open / download {l.doc}
            </a>
          </div>
        ) : null}
      </div>
    </Dlg>
  );
}

export function DecideDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  if (modal.name !== 'decide') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l) return null;
  const { action, override } = modal;

  const closeAndReset = () => {
    setComment('');
    setErr('');
    setSaving(false);
    closeModal();
  };

  return (
    <Dlg open onClose={closeAndReset}>
      <DlgHead title={(override ? 'HR override: ' : '') + (action === 'Approved' ? 'Approve leave' : 'Reject leave')} onClose={closeAndReset} />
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
            disabled={saving}
            className={INPUT_CLS}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add a comment..."
          />
        </label>
        {err ? <p className="text-xs font-medium text-red-600 m-0">{err}</p> : null}
        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-zinc-800">
          <Button variant="ghost" disabled={saving} onClick={closeAndReset}>Cancel</Button>
          <Button
            variant={action === 'Rejected' ? 'danger' : 'primary'}
            disabled={saving}
            onClick={async () => {
              if (action === 'Rejected' && !comment.trim()) {
                setErr('A comment is required to reject.');
                return;
              }
              setSaving(true);
              setErr('');
              const r = await decideLeave(l.id, action, comment, user, override);
              setSaving(false);
              if (!r.ok) {
                setErr(r.message);
                return;
              }
              toast(r.message);
              closeAndReset();
            }}
          >
            {saving ? 'Saving...' : 'Confirm'}
          </Button>
        </div>
      </div>
    </Dlg>
  );
}

import type { User } from '../types';
import { fmt, period, statusLabel, stepLabel, todayISO } from '../lib/core';
import { currentStageIndex, stageApprover, useDb, userById, workingDays } from '../lib/db';
import { cancelLeave } from '../lib/workflow';
import { useHighlight } from '../components/highlight';
import { Button, Card, PageHeader, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function MyApps({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView, toast } = useUI();
  useHighlight('myapps');
  const rows = db.leaves
    .filter((l) => l.userId === user.id)
    .sort((a, b) => b.submit.localeCompare(a.submit) || b.id - a.id);

  return (
    <section id="view-myapps">
      <PageHeader
        title="Your Leave History"
        subtitle={`${rows.length} total application${rows.length === 1 ? '' : 's'}`}
        actions={<Button variant="primary" onClick={() => showView('apply')}>+ New application</Button>}
      />

      {!rows.length ? (
        <Card className="py-12 text-center" id="myEmpty">
          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">No applications yet</div>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 mb-4">Submit your first leave request to track its approval progress here.</p>
          <Button variant="primary" onClick={() => showView('apply')}>Apply for leave</Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" id="myTbody">
          {rows.map((l) => {
            const wd = workingDays(l.start, l.end, userById(l.userId)?.dept);
            const steps = ['Submitted', ...(l.chain || []).map(stepLabel)];
            const stIdx = currentStageIndex(l);
            const doneSteps = l.status === 'Approved' ? steps.length : l.status === 'Pending' ? Math.min(steps.length, stIdx + 1) : 1;
            const pct = Math.round((doneSteps / Math.max(1, steps.length)) * 100);
            const holder = l.status === 'Pending' ? stageApprover(l) : null;
            return (
              <Card key={l.id} data-detail={l.id} className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{l.type}</div>
                    <div className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">{period(l)} · {wd} working day{wd === 1 ? '' : 's'}</div>
                  </div>
                  <StatusPill status={l.status} label={statusLabel(l.status)} />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
                    <span className="text-gray-500 dark:text-zinc-400 truncate">
                      {l.status === 'Approved'
                        ? 'All approval stages complete'
                        : l.status === 'Pending' && holder
                          ? `Awaiting ${holder.name}`
                          : `Submitted ${fmt(l.submit)}`}
                    </span>
                    <span className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 dark:bg-zinc-800 overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: l.status === 'Rejected' ? '#dc2626' : '#16a34a' }} />
                  </div>
                </div>

                <p className="text-xs text-gray-600 dark:text-zinc-300 bg-gray-50 dark:bg-zinc-900/70 rounded-xl px-3 py-2.5 m-0">{l.reason || '—'}</p>
                {l.comment ? <p className="text-xs text-gray-500 m-0">Note: {l.comment}</p> : null}

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800 mt-auto">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'progress', id: l.id })}>Progress</Button>
                    <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                    {l.status === 'Pending' ? (
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'newLeave', editId: l.id })}>Edit</Button>
                    ) : null}
                    {l.status === 'Approved' ? (
                      <Button variant="primary" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Leave letter</Button>
                    ) : null}
                  </div>
                  {(l.status === 'Pending' || (l.status === 'Approved' && l.start > todayISO())) ? (
                    <Button
                      variant="link"
                      size="sm"
                      className="text-red-600! dark:text-red-400!"
                      onClick={async () => {
                        if (!confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
                        const r = await cancelLeave(l.id, user);
                        toast(r.message);
                      }}
                    >
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}

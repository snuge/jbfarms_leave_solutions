import type { User } from '../types';
import { fmt, period } from '../lib/core';
import { canDecide, useDb, userById, workingDays } from '../lib/db';
import { awaitingLabel } from '../lib/workflow';
import { Avatar } from '../components/Avatar';
import { useHighlight } from '../components/highlight';
import { Badge, Button, Card, PageHeader } from '../components/ui';
import { useUI } from '../state/ui';

export function Approvals({ user }: { user: User }) {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('approvals');
  const rows = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));

  return (
    <section id="view-approvals">
      <PageHeader
        title="Review Queue"
        subtitle={`${rows.length} request${rows.length === 1 ? '' : 's'} waiting for your decision`}
      />

      {!rows.length ? (
        <Card className="py-12 text-center">
          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">All caught up</div>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 mb-0">There are no pending leave requests waiting for your review.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" id="apprTbody">
          {rows.map((l) => {
            const u = userById(l.userId);
            const relief = l.reliefOfficerId ? userById(l.reliefOfficerId) : undefined;
            const wd = workingDays(l.start, l.end, u?.dept);
            return (
              <Card key={l.id} data-detail={l.id} className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={u?.name || '?'} photo={u?.photo} size={38} fontSize={12} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{u?.name || ''}</div>
                      <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">{u?.title || ''} · {u?.dept || ''}</div>
                    </div>
                  </div>
                  <Badge tone="amber">{awaitingLabel(l)}</Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50 dark:bg-zinc-900 p-3">
                  <div className="min-w-0">
                    <div className="text-[10.5px] text-gray-400">Leave type</div>
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 mt-0.5 truncate">{l.type}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10.5px] text-gray-400">Period ({wd} working day{wd === 1 ? '' : 's'})</div>
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 mt-0.5 tabular-nums">{period(l)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 -mt-1.5">
                  <span>Submitted {fmt(l.submit)}</span>
                  {relief ? <span className="truncate">Relief: <strong className="font-medium text-gray-600 dark:text-zinc-300">{relief.name}</strong></span> : null}
                </div>

                <p className="text-xs text-gray-600 dark:text-zinc-300 bg-gray-50 dark:bg-zinc-900/70 rounded-xl px-3 py-2.5 m-0 leading-relaxed">
                  {l.reason || 'No reason provided.'}
                </p>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800 mt-auto">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {l.doc ? (
                      <button
                        type="button"
                        onClick={() => setModal({ name: 'doc', id: l.id })}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-[11px] font-medium text-gray-700 dark:text-zinc-200 hover:border-[#046a38]"
                      >
                        📎 {l.doc}
                      </button>
                    ) : null}
                    <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>Details</Button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>Reject</Button>
                    <Button variant="primary" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}

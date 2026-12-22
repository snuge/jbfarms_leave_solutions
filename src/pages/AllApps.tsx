import { useState } from 'react';
import type { User } from '../types';
import { csvDownload, period, statusLabel } from '../lib/core';
import { canDecide, useDb, userById, workingDays } from '../lib/db';
import { awaitingLabel } from '../lib/workflow';
import { Avatar } from '../components/Avatar';
import { useHighlight } from '../components/highlight';
import { Button, Card, INPUT_CLS, PageHeader, SELECT_CLS, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function AllApps({ user }: { user: User }) {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('allapps');
  const [q, setQ] = useState('');
  const [deptF, setDeptF] = useState('');
  const [statusF, setStatusF] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const qq = q.toLowerCase().trim();
  const rows = db.leaves
    .filter((l) => {
      const u = userById(l.userId);
      if (deptF && u?.dept !== deptF) return false;
      if (statusF && l.status !== statusF) return false;
      if (from && l.end < from) return false;
      if (to && l.start > to) return false;
      if (qq && !`${u?.name || ''} ${u?.reg_number || ''} ${u?.dept || ''} ${l.type} ${l.reason}`.toLowerCase().includes(qq)) return false;
      return true;
    })
    .sort((a, b) => b.submit.localeCompare(a.submit) || b.id - a.id);

  const isHrOrGm = user.role === 'HR_MANAGER' || Boolean(user.isGM);

  return (
    <section id="view-allapps">
      <PageHeader
        title="Company Leave History"
        subtitle={`Showing ${rows.length} of ${db.leaves.length} organisation-wide leave records`}
        actions={
          <>
            <input
              type="search"
              placeholder="Search staff, reg no, type..."
              className={INPUT_CLS + ' w-44! py-1.5! text-xs!'}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select className={SELECT_CLS} value={deptF} onChange={(e) => setDeptF(e.target.value)} aria-label="Filter by department">
              <option value="">All departments</option>
              {db.departments.map((d) => <option key={d}>{d}</option>)}
            </select>
            <select className={SELECT_CLS} value={statusF} onChange={(e) => setStatusF(e.target.value)} aria-label="Filter by status">
              <option value="">All status</option>
              <option>Pending</option>
              <option>Approved</option>
              <option>Rejected</option>
              <option>Cancelled</option>
            </select>
            <input type="date" className={INPUT_CLS + ' w-34! py-1.5! text-xs!'} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <input type="date" className={INPUT_CLS + ' w-34! py-1.5! text-xs!'} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
            <Button
              variant="ghost"
              onClick={() => csvDownload(
                [['Employee', 'Reg No.', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'],
                  ...rows.map((l) => {
                    const u = userById(l.userId);
                    return [
                      u?.name ?? '', u?.reg_number ?? '', u?.email ?? '', u?.dept ?? '',
                      l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)),
                      statusLabel(l.status), l.reason, l.comment,
                    ];
                  })],
                'jbfarms-all-applications.csv',
              )}
            >
              Export CSV
            </Button>
          </>
        }
      />

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-gray-200 dark:border-zinc-800 text-left text-[11px] font-medium text-gray-500">
                <th className="py-2.5 px-2">Employee</th>
                <th className="py-2.5 px-2">Department</th>
                <th className="py-2.5 px-2">Type</th>
                <th className="py-2.5 px-2">Period</th>
                <th className="py-2.5 px-2">Days</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-2 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
              {rows.map((l) => {
                const u = userById(l.userId);
                const canOverride = isHrOrGm && l.status === 'Pending' && l.userId !== user.id && !canDecide(l, user, false);
                return (
                  <tr key={l.id} data-detail={l.id} className="hover:bg-gray-50/80 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u?.name || '?'} photo={u?.photo} size={28} fontSize={10} />
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">{u?.name || ''}</div>
                          <div className="text-[10.5px] text-gray-400 font-mono">{u?.reg_number || ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{u?.dept || ''}</td>
                    <td className="py-2.5 px-2 text-gray-700 dark:text-zinc-200">{l.type}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{period(l)}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{workingDays(l.start, l.end, u?.dept)}d</td>
                    <td className="py-2.5 px-2">
                      <div className="flex flex-col items-start gap-0.5">
                        <StatusPill status={l.status} label={statusLabel(l.status)} />
                        {l.status === 'Pending' ? <span className="text-[10px] text-gray-400">{awaitingLabel(l)}</span> : null}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                      {canOverride ? (
                        <Button variant="link" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: true })}>Override</Button>
                      ) : null}
                      {l.status === 'Approved' ? (
                        <Button variant="link" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {!rows.length ? <tr><td colSpan={7} className="py-8 text-center text-gray-500">No applications match your filter.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

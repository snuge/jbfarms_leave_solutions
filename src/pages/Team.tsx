import { useState } from 'react';
import type { User } from '../types';
import { period, statusLabel } from '../lib/core';
import { scopeFor, useDb, userById, workingDays } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { useHighlight } from '../components/highlight';
import { Button, Card, INPUT_CLS, PageHeader, SELECT_CLS, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function Team({ user }: { user: User }) {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('team');
  const teamIds = scopeFor(user);
  const [emp, setEmp] = useState('');
  const [sf, setSf] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  let rows = db.leaves
    .filter((l) => teamIds.includes(l.userId))
    .sort((a, b) => b.submit.localeCompare(a.submit) || b.id - a.id);
  if (emp) rows = rows.filter((l) => l.userId === +emp);
  if (sf) rows = rows.filter((l) => l.status === sf);
  if (from) rows = rows.filter((l) => l.end >= from);
  if (to) rows = rows.filter((l) => l.start <= to);

  return (
    <section id="view-team">
      <PageHeader
        title="Team leave history"
        subtitle={`${rows.length} record${rows.length === 1 ? '' : 's'} in your scope`}
        actions={
          <>
            <select className={SELECT_CLS} value={emp} onChange={(e) => setEmp(e.target.value)}>
              <option value="">All employees</option>
              {db.users.filter((u) => teamIds.includes(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select className={SELECT_CLS} value={sf} onChange={(e) => setSf(e.target.value)}>
              <option value="">All status</option><option>Approved</option><option>Pending</option><option>Rejected</option><option>Cancelled</option>
            </select>
            <input type="date" className={INPUT_CLS + ' w-36! py-1.5! text-xs!'} value={from} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" className={INPUT_CLS + ' w-36! py-1.5! text-xs!'} value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        }
      />

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-gray-200 dark:border-zinc-800 text-left text-[11px] font-medium text-gray-500">
                <th className="py-2.5 px-2">Employee</th>
                <th className="py-2.5 px-2">Type</th>
                <th className="py-2.5 px-2">Period</th>
                <th className="py-2.5 px-2">Days</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-2">Comment</th>
                <th className="py-2.5 px-2 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
              {rows.map((l) => {
                const u = userById(l.userId);
                return (
                  <tr key={l.id} data-detail={l.id} className="hover:bg-gray-50/80 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u?.name || '?'} photo={u?.photo} size={28} fontSize={10} />
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{u?.name || ''}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-gray-700 dark:text-zinc-200">{l.type}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{period(l)}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{workingDays(l.start, l.end, u?.dept)}d</td>
                    <td className="py-2.5 px-2"><StatusPill status={l.status} label={statusLabel(l.status)} /></td>
                    <td className="py-2.5 px-2 text-gray-500 max-w-[200px] truncate">{l.comment || '—'}</td>
                    <td className="py-2.5 px-2 text-right">
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                    </td>
                  </tr>
                );
              })}
              {!rows.length ? <tr><td colSpan={7} className="py-8 text-center text-gray-500">No team leave matches.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

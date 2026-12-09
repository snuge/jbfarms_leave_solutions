import { useState } from 'react';
import { typeKeyForName } from '../lib/config';
import { csvDownload, esc } from '../lib/core';
import { balance, useDb, userById, workingDays } from '../lib/db';
import { eligibleTypeKeys } from '../lib/policy';
import { Button, Card, INPUT_CLS, PageHeader } from '../components/ui';

export function Reports() {
  const db = useDb();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(today);
  const [applied, setApplied] = useState({ from: '', to: today });

  let rows = db.leaves.filter((l) => l.status === 'Approved');
  if (applied.from) rows = rows.filter((l) => l.end >= applied.from);
  if (applied.to) rows = rows.filter((l) => l.start <= applied.to);

  const by = (fn: (id: number, type: string, start: string) => string) => {
    const m: Record<string, number> = {};
    rows.forEach((l) => {
      const k = fn(l.userId, l.type, l.start);
      m[k] = (m[k] || 0) + workingDays(l.start, l.end, userById(l.userId)?.dept);
    });
    return m;
  };
  const byEmp = by((id) => userById(id)?.name || '');
  const byDept = by((id) => userById(id)?.dept || '');
  const byType = by((_id, type) => type);
  const byMonth = by((_id, _type, start) => start.slice(0, 7));

  const summaryCard = (title: string, m: Record<string, number>) => {
    const entries = Object.entries(m).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return (
      <Card>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0 mb-3">{title}</h3>
        {!entries.length ? (
          <p className="text-xs text-gray-400 m-0">No approved leave in range.</p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {entries.map(([k, v]) => (
              <div key={k} className="text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-gray-700 dark:text-zinc-200 font-medium truncate">{k}</span>
                  <strong className="text-gray-900 dark:text-gray-100 tabular-nums">{v}d</strong>
                </div>
                <div className="h-1.5 rounded-full bg-gray-100 dark:bg-zinc-800 overflow-hidden">
                  <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.round((v / max) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    );
  };

  return (
    <section id="view-reports" className="flex flex-col gap-5">
      <PageHeader
        title="Usage & Balances"
        subtitle="Approved leave analytics and organisation balance summary"
        actions={
          <>
            <input type="date" className={INPUT_CLS + ' w-36! py-1.5! text-xs!'} value={from} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" className={INPUT_CLS + ' w-36! py-1.5! text-xs!'} value={to} onChange={(e) => setTo(e.target.value)} />
            <Button variant="primary" onClick={() => setApplied({ from, to })}>Run</Button>
            <Button
              variant="ghost"
              onClick={() => csvDownload(
                [['Employee', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'],
                  ...rows.map((l) => {
                    const u = userById(l.userId);
                    return [u?.name ?? '', u?.email ?? '', u?.dept ?? '', l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)), l.status, l.reason, l.comment];
                  })],
                'jbfarms-report.csv',
              )}
            >
              Export CSV
            </Button>
            <Button variant="ghost" onClick={() => window.print()}>Print</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {summaryCard('By department', byDept)}
        {summaryCard('By leave type', byType)}
        {summaryCard('By employee', byEmp)}
        {summaryCard('By month', byMonth)}
      </div>

      <Card>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0 mb-4">Balance summary (all employees, {new Date().getFullYear()})</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-gray-200 dark:border-zinc-800 text-left text-[11px] font-medium text-gray-500">
                <th className="py-2.5 px-2">Employee</th>
                {db.types.filter((t) => t.active).map((t) => <th className="py-2.5 px-2" key={t.id}>{esc(t.name)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
              {db.users.filter((u) => u.active).map((u) => {
                const elig = eligibleTypeKeys(u);
                return (
                  <tr key={u.id} className="hover:bg-gray-50/80 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-2 font-semibold text-gray-900 dark:text-gray-100">{u.name}</td>
                    {db.types.filter((t) => t.active).map((t) => {
                      if (!elig.includes(typeKeyForName(t.name) as never)) return <td key={t.id} className="py-2.5 px-2 text-gray-400">—</td>;
                      const b = balance(u.id, t.name);
                      return <td key={t.id} className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{b.remaining}/{b.ent} <span className="text-gray-400">(pend {b.pend})</span></td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

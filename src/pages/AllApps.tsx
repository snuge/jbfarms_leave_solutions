import { csvDownload, period, statusLabel } from '../lib/core';
import { useDb, userById, workingDays } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { useHighlight } from '../components/highlight';
import { Button, Card, PageHeader, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function AllApps() {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('allapps');

  return (
    <section id="view-allapps">
      <PageHeader
        title="Company Leave History"
        subtitle={`${db.leaves.length} organisation-wide leave records`}
        actions={
          <Button
            variant="ghost"
            onClick={() => csvDownload(
              [['Employee', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'],
                ...db.leaves.map((l) => {
                  const u = userById(l.userId);
                  return [u?.name ?? '', u?.email ?? '', u?.dept ?? '', l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)), statusLabel(l.status), l.reason, l.comment];
                })],
              'jbfarms-all-applications.csv',
            )}
          >
            Export CSV
          </Button>
        }
      />

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-xs tabular-nums">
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
              {db.leaves.map((l) => {
                const u = userById(l.userId);
                return (
                  <tr key={l.id} className="hover:bg-gray-50/80 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u?.name || '?'} photo={u?.photo} size={28} fontSize={10} />
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{u?.name || ''}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{u?.dept || ''}</td>
                    <td className="py-2.5 px-2 text-gray-700 dark:text-zinc-200">{l.type}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{period(l)}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{workingDays(l.start, l.end, u?.dept)}d</td>
                    <td className="py-2.5 px-2"><StatusPill status={l.status} label={statusLabel(l.status)} /></td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                      {l.status === 'Approved' ? (
                        <Button variant="link" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                      ) : null}
                    </td>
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

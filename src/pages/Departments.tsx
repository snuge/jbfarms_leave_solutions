import { useState } from 'react';
import type { User } from '../types';
import { audit, getDb, onLeaveToday, saveDb, useDb, userById } from '../lib/db';
import { Badge, Button, Card, INPUT_CLS, PageHeader } from '../components/ui';
import { useUI } from '../state/ui';

export function Departments({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [name, setName] = useState('');
  const onToday = onLeaveToday();

  return (
    <section id="view-departments">
      <PageHeader
        title="Departments"
        subtitle={`${db.departments.length} active departments across JB Farms`}
        actions={
          <form
            id="deptForm"
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = name.trim();
              if (n && !getDb().departments.includes(n)) {
                const d = getDb();
                d.departments.push(n);
                audit(user, `Added department ${n}`);
                saveDb();
                setName('');
                toast('Department added');
              }
            }}
          >
            <input required name="name" placeholder="New department name..." className={INPUT_CLS + ' w-52! py-1.5! text-xs!'} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="primary">+ Add</Button>
          </form>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5" id="deptList">
        {db.departments.map((d) => {
          const staff = db.users.filter((u) => u.dept === d && u.active);
          const mgr = staff.find((u) => u.role === 'MANAGER' && !u.isGM) ?? staff.find((u) => u.role === 'HR_MANAGER');
          const offCount = onToday.filter((l) => userById(l.userId)?.dept === d).length;
          return (
            <Card key={d} className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm font-semibold text-gray-900 dark:text-gray-100">{d}</strong>
                <Badge tone="green">{staff.length} staff</Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[10.5px] text-gray-400">Department Lead</div>
                  <div className="font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5">{mgr ? mgr.name : 'Unassigned'}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-gray-400">On Leave Today</div>
                  <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 tabular-nums">{offCount}</div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-gray-100 dark:border-zinc-800 mt-auto">
                <span className="text-[11px] text-gray-400">{d === 'Security' ? 'Mon–Sat schedule' : 'Mon–Fri schedule'}</span>
                <Button
                  variant="link"
                  size="sm"
                  className={staff.length ? 'text-gray-400!' : 'text-red-600!'}
                  onClick={() => {
                    const dd = getDb();
                    if (dd.users.some((u) => u.dept === d)) {
                      toast('Department has staff. Reassign them first.');
                      return;
                    }
                    dd.departments = dd.departments.filter((x) => x !== d);
                    audit(user, `Removed department ${d}`);
                    saveDb();
                  }}
                >
                  Remove
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

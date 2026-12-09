import { useState } from 'react';
import type { User } from '../types';
import { audit, deptSchedule, getDb, onLeaveToday, saveDb, useDb, userById } from '../lib/db';
import { Badge, Button, Card, INPUT_CLS, PageHeader, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

export function Departments({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftLead, setDraftLead] = useState<string>('');
  const [draftSched, setDraftSched] = useState<'mon-fri' | 'mon-sat'>('mon-fri');
  const onToday = onLeaveToday();

  function startEdit(dept: string, currentLeadId: number | null) {
    setEditing(dept);
    setDraftName(dept);
    setDraftLead(currentLeadId ? String(currentLeadId) : '');
    setDraftSched(deptSchedule(dept));
  }

  function saveEdit(oldDept: string) {
    const nextName = draftName.trim();
    if (!nextName) {
      toast('Department name cannot be empty.');
      return;
    }
    const d = getDb();
    if (nextName !== oldDept && d.departments.includes(nextName)) {
      toast('A department with that name already exists.');
      return;
    }

    // Rename department & migrate staff records
    if (nextName !== oldDept) {
      d.departments = d.departments.map((x) => (x === oldDept ? nextName : x));
      d.users.forEach((u) => {
        if (u.dept === oldDept) u.dept = nextName;
      });
      if (d.deptSchedules && d.deptSchedules[oldDept]) {
        delete d.deptSchedules[oldDept];
      }
    }

    // Update work schedule
    d.deptSchedules = d.deptSchedules || {};
    d.deptSchedules[nextName] = draftSched;

    // Update department lead if changed
    const leadId = draftLead ? Number(draftLead) : null;
    if (leadId) {
      const prevManagers = d.users.filter((u) => u.dept === nextName && u.role === 'MANAGER' && !u.isGM && u.id !== leadId);
      prevManagers.forEach((pm) => {
        pm.role = 'SUPERVISOR';
      });
      const newLead = d.users.find((u) => u.id === leadId);
      if (newLead && newLead.role !== 'HR_MANAGER' && !newLead.isGM) {
        newLead.role = 'MANAGER';
      }
    }

    audit(user, `Updated department ${oldDept}${nextName !== oldDept ? ` -> ${nextName}` : ''} (${draftSched === 'mon-sat' ? 'Mon–Sat' : 'Mon–Fri'})`);
    saveDb();
    setEditing(null);
    toast(`Saved ${nextName}`);
  }

  return (
    <section id="view-departments">
      <PageHeader
        title="Organisation departments"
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
          const sched = deptSchedule(d);
          const isEditing = editing === d;

          if (isEditing) {
            return (
              <Card key={d} className="flex flex-col gap-3 ring-2 ring-[#046a38]/25 border-[#046a38]/50!">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#046a38] dark:text-emerald-400">Editing department</span>
                  <Badge tone="green">{staff.length} staff</Badge>
                </div>

                <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                  Name
                  <input
                    className={INPUT_CLS + ' py-1.5! text-xs!'}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    autoFocus
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                  Department Lead
                  <select
                    className={SELECT_CLS + ' w-full'}
                    value={draftLead}
                    onChange={(e) => setDraftLead(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {staff.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.title})</option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                  Work Schedule
                  <select
                    className={SELECT_CLS + ' w-full'}
                    value={draftSched}
                    onChange={(e) => setDraftSched(e.target.value as 'mon-fri' | 'mon-sat')}
                  >
                    <option value="mon-fri">Mon–Fri (5-day week)</option>
                    <option value="mon-sat">Mon–Sat (6-day week)</option>
                  </select>
                </label>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-gray-100 dark:border-zinc-800 mt-auto">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button variant="primary" size="sm" onClick={() => saveEdit(d)}>Save</Button>
                </div>
              </Card>
            );
          }

          return (
            <Card key={d} className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 truncate">{d}</strong>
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
                <span className="text-[11px] text-gray-400">{sched === 'mon-sat' ? 'Mon–Sat schedule' : 'Mon–Fri schedule'}</span>
                <div className="flex items-center gap-1">
                  <Button variant="link" size="sm" onClick={() => startEdit(d, mgr?.id ?? null)}>
                    Edit
                  </Button>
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
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

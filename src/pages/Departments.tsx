import { useState } from 'react';
import type { User } from '../types';
import { addDepartment, deptSchedule, onLeaveToday, removeDepartment, updateDepartment, useDb, userById } from '../lib/db';
import { Badge, Button, Card, INPUT_CLS, PageHeader, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

export function Departments({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftLead, setDraftLead] = useState<string>('');
  const [initialLead, setInitialLead] = useState<string>('');
  const [draftSched, setDraftSched] = useState<'mon-fri' | 'mon-sat'>('mon-fri');
  const [saving, setSaving] = useState(false);
  const onToday = onLeaveToday(user);

  function startEdit(dept: string, currentLeadId: number | null) {
    const leadStr = currentLeadId ? String(currentLeadId) : '';
    setEditing(dept);
    setDraftName(dept);
    setDraftLead(leadStr);
    setInitialLead(leadStr);
    setDraftSched(deptSchedule(dept));
  }

  async function saveEdit(oldDept: string) {
    const nextName = draftName.trim();
    if (!nextName) {
      toast('Department name cannot be empty.');
      return;
    }
    setSaving(true);
    const res = await updateDepartment(user, {
      oldName: oldDept,
      newName: nextName,
      schedule: draftSched,
      updateLead: draftLead !== initialLead,
      leadId: draftLead ? Number(draftLead) : null,
    });
    setSaving(false);
    toast(res.message);
    if (res.ok) setEditing(null);
  }

  return (
    <section id="view-departments">
      <PageHeader
        title="Units & Schedules"
        subtitle={`${db.departments.length} active departments across JB Farms`}
        actions={
          <form
            id="deptForm"
            className="flex items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              const res = await addDepartment(user, name);
              setSaving(false);
              toast(res.message);
              if (res.ok) setName('');
            }}
          >
            <input
              required
              name="name"
              disabled={saving}
              placeholder="New department name..."
              className={INPUT_CLS + ' w-52! py-1.5! text-xs!'}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" variant="primary" disabled={saving}>+ Add</Button>
          </form>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5" id="deptList">
        {db.departments.map((d) => {
          const allDeptStaff = db.users.filter((u) => u.dept === d);
          const activeStaff = allDeptStaff.filter((u) => u.active);
          const leadCandidates = activeStaff.filter((u) => !u.isGM && u.role !== 'HR_MANAGER' && u.role !== 'HR_OFFICER');
          const mgr = activeStaff.find((u) => u.role === 'MANAGER' && !u.isGM);
          const displayLead = mgr ?? activeStaff.find((u) => u.role === 'HR_MANAGER');
          const offCount = onToday.filter((l) => userById(l.userId)?.dept === d).length;
          const sched = deptSchedule(d);
          const isEditing = editing === d;

          if (isEditing) {
            return (
              <Card key={d} className="flex flex-col gap-3 ring-2 ring-[#046a38]/25 border-[#046a38]/50!">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#046a38] dark:text-emerald-400">Editing department</span>
                  <Badge tone="green">{activeStaff.length} staff</Badge>
                </div>

                <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                  Name
                  <input
                    className={INPUT_CLS + ' py-1.5! text-xs!'}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    disabled={saving}
                    autoFocus
                  />
                </label>

                <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                  Department Lead
                  <select
                    className={SELECT_CLS + ' w-full'}
                    value={draftLead}
                    onChange={(e) => setDraftLead(e.target.value)}
                    disabled={saving}
                  >
                    <option value="">Unassigned</option>
                    {leadCandidates.map((u) => (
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
                    disabled={saving}
                  >
                    <option value="mon-fri">Mon–Fri (5-day week)</option>
                    <option value="mon-sat">Mon–Sat (6-day week)</option>
                  </select>
                </label>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-gray-100 dark:border-zinc-800 mt-auto">
                  <Button variant="ghost" size="sm" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
                  <Button variant="primary" size="sm" disabled={saving} onClick={() => void saveEdit(d)}>
                    {saving ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </Card>
            );
          }

          return (
            <Card key={d} className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 truncate">{d}</strong>
                <Badge tone="green">{activeStaff.length} staff</Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[10.5px] text-gray-400">Department Lead</div>
                  <div className="font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5">{displayLead ? displayLead.name : 'Unassigned'}</div>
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
                    disabled={saving}
                    className={allDeptStaff.length ? 'text-gray-400!' : 'text-red-600!'}
                    onClick={async () => {
                      if (allDeptStaff.length) {
                        toast('Department has staff. Reassign them first.');
                        return;
                      }
                      if (!confirm(`Remove department ${d}?`)) return;
                      setSaving(true);
                      const res = await removeDepartment(user, d);
                      setSaving(false);
                      toast(res.message);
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

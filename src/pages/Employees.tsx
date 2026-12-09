import { useState } from 'react';
import type { User } from '../types';
import { audit, entitlementFor, getDb, saveDb, useDb, userById } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, PageHeader, SELECT_CLS, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function Employees({ user }: { user: User }) {
  const db = useDb();
  const { setModal, toast } = useUI();
  const [q, setQ] = useState('');
  const [deptF, setDeptF] = useState('');
  const [mode, setMode] = useState<'grid' | 'table'>('grid');

  function setTier(uid: number, days: number) {
    const d = getDb();
    const target = d.users.find((x) => x.id === uid);
    if (target) target.annualTier = days as 10 | 15 | 20;
    const y = new Date().getFullYear();
    const e = d.entitlements.find((x) => x.userId === uid && x.type === 'Annual Leave' && x.year === y);
    if (!e) d.entitlements.push({ userId: uid, type: 'Annual Leave', year: y, days });
    else e.days = days;
    audit(user, `Set annual tier for ${userById(uid)?.name} to ${days} days`);
    saveDb();
    toast(`Annual tier set to ${days} days for ${userById(uid)?.name}`);
  }

  function toggleActive(u: User) {
    if (!u.active || !db.leaves.some((l) => l.userId === u.id) || confirm('This employee has leave records, so they will be deactivated, not deleted. Continue?')) {
      const d = getDb();
      const t = d.users.find((x) => x.id === u.id);
      if (t) {
        t.active = !t.active;
        audit(user, `${t.active ? 'Activated' : 'Deactivated'} employee ${t.name}`);
        saveDb();
      }
    }
  }

  const qq = q.toLowerCase().trim();
  const list = db.users.filter((u) =>
    (!deptF || u.dept === deptF) &&
    (!qq || `${u.name} ${u.email} ${u.title} ${u.dept} ${u.reg_number || ''}`.toLowerCase().includes(qq)),
  );

  return (
    <section id="view-employees">
      <PageHeader
        title="Staff directory"
        subtitle={`${list.length} of ${db.users.length} staff shown`}
        actions={
          <>
            <label className="flex items-center gap-2 rounded-xl border border-emerald-950/12 dark:border-white/10 bg-white dark:bg-[#171c1a] px-3 py-1.5 text-gray-400">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input
                type="search"
                placeholder="Search staff..."
                className="bg-transparent border-0 outline-none text-xs text-gray-900 dark:text-gray-100 w-36"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <select className={SELECT_CLS} value={deptF} onChange={(e) => setDeptF(e.target.value)} aria-label="Filter by department">
              <option value="">All departments</option>
              {db.departments.map((d) => <option key={d}>{d}</option>)}
            </select>
            <div className="inline-flex rounded-xl border border-emerald-950/12 dark:border-white/10 bg-white/70 dark:bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => setMode('grid')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${mode === 'grid' ? 'bg-[#046a38] text-white shadow-xs' : 'text-gray-500 dark:text-zinc-400'}`}
              >
                Cards
              </button>
              <button
                type="button"
                onClick={() => setMode('table')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${mode === 'table' ? 'bg-[#046a38] text-white shadow-xs' : 'text-gray-500 dark:text-zinc-400'}`}
              >
                List
              </button>
            </div>
            <Button variant="ghost" onClick={() => setModal({ name: 'import' })}>Import</Button>
            <Button variant="primary" onClick={() => setModal({ name: 'emp', id: null })}>+ Add employee</Button>
          </>
        }
      />

      {mode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5" id="empTbody">
          {list.map((u) => {
            const tier = entitlementFor(u.id, 'Annual Leave');
            return (
              <Card
                key={u.id}
                className="flex flex-col gap-3.5 hover:border-[#046a38]/30 dark:hover:border-emerald-500/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer"
                    onClick={() => setModal({ name: 'staff', id: u.id })}
                  >
                    <Avatar name={u.name} photo={u.photo} size={34} fontSize={11} />
                    <div className="min-w-0">
                      <strong className="block text-[13px] font-semibold text-gray-900 dark:text-gray-100 truncate">
                        {u.name}
                      </strong>
                      <div className="text-[11px] text-emerald-950/55 dark:text-zinc-400 truncate">{u.title}</div>
                    </div>
                  </div>
                  <Badge tone={u.active ? 'green' : 'neutral'}>{u.active ? 'Active' : 'Inactive'}</Badge>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
                  <div>
                    <div className="text-[10.5px] text-emerald-950/45 dark:text-zinc-500">Department</div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5">{u.dept}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-emerald-950/45 dark:text-zinc-500">Reg No.</div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5 tabular-nums">
                      {u.reg_number || 'EMP-' + String(u.id).padStart(4, '0')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-emerald-950/45 dark:text-zinc-500">Role</div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5">
                      {u.role.replace('_', ' ')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-emerald-950/45 dark:text-zinc-500">Supervisor</div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5">
                      {userById(u.supervisorId)?.name || '—'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-emerald-950/[0.06] dark:border-white/[0.07] mt-auto">
                  <div
                    className="inline-flex rounded-lg border border-emerald-950/10 dark:border-white/10 bg-[#f4f8f5] dark:bg-white/[0.04] p-0.5"
                    title="Annual leave entitlement tier"
                  >
                    {[10, 15, 20].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setTier(u.id, d)}
                        className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold tabular-nums transition-colors ${
                          tier === d
                            ? 'bg-[#046a38] text-white dark:bg-emerald-600'
                            : 'text-emerald-950/60 dark:text-zinc-400 hover:text-[#046a38]'
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button variant="link" size="sm" onClick={() => setModal({ name: 'emp', id: u.id })}>
                      Edit
                    </Button>
                    <Button
                      variant="link"
                      size="sm"
                      className={u.active ? 'text-gray-400! hover:text-red-600!' : 'text-[#046a38]!'}
                      onClick={() => toggleActive(u)}
                    >
                      {u.active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-emerald-950/10 dark:border-white/10 text-left text-[11px] font-medium text-emerald-950/55 dark:text-zinc-400">
                  <th className="py-2.5 px-2">Employee</th>
                  <th className="py-2.5 px-2">Department</th>
                  <th className="py-2.5 px-2">Role</th>
                  <th className="py-2.5 px-2">Supervisor</th>
                  <th className="py-2.5 px-2">Annual tier</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 px-2 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
                {list.map((u) => (
                  <tr key={u.id} className="hover:bg-[#f4f8f5] dark:hover:bg-white/[0.03]">
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u.name} photo={u.photo} size={30} fontSize={10.5} />
                        <div>
                          <div className="font-semibold text-gray-900 dark:text-gray-100">{u.name}</div>
                          <div className="text-[11px] text-gray-400">{u.reg_number} · {u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-gray-700 dark:text-zinc-200">{u.dept}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{u.role}</td>
                    <td className="py-2.5 px-2 text-gray-600 dark:text-zinc-300">{userById(u.supervisorId)?.name || '—'}</td>
                    <td className="py-2.5 px-2">
                      <select className={SELECT_CLS + ' py-1!'} value={entitlementFor(u.id, 'Annual Leave')} onChange={(e) => setTier(u.id, +e.target.value)}>
                        {[10, 15, 20].map((d) => <option key={d} value={d}>{d} days</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 px-2"><StatusPill status={u.active ? 'Approved' : 'Cancelled'} label={u.active ? 'Active' : 'Inactive'} /></td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'emp', id: u.id })}>Edit</Button>
                      <Button variant="link" size="sm" onClick={() => toggleActive(u)}>{u.active ? 'Deactivate' : 'Activate'}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  );
}

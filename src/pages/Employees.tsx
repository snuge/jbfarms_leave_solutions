import { useEffect, useRef, useState } from 'react';
import type { User } from '../types';
import { DEFAULT_PASSWORD, FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN } from '../lib/config';
import { hashPassword } from '../lib/core';
import {
  audit, balance, entitlementFor, getDb, invokeManageStaff, saveDb,
  setEmployeeAnnualTier, stageApprover, useDb, userById,
} from '../lib/db';
import { eligibleLeaveTypes } from '../lib/policy';
import { isSupabaseConfigured } from '../lib/supabase';
import { roleLabel } from '../state/session';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, PageHeader, SELECT_CLS, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

const PAGE_SIZE = 10;

export function Employees({ user }: { user: User }) {
  const db = useDb();
  const { setModal, toast } = useUI();
  const [q, setQ] = useState('');
  const [deptF, setDeptF] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [busyId, setBusyId] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  async function setTier(uid: number, days: 10 | 15 | 20) {
    setBusyId(uid);
    const res = await setEmployeeAnnualTier(user, uid, days);
    setBusyId(null);
    toast(res.message);
  }

  async function toggleActive(u: User) {
    if (u.id === user.id && u.active) {
      toast('You cannot deactivate your own active account.');
      return;
    }
    if (u.active) {
      const pendingHeld = db.leaves.filter((l) => l.status === 'Pending' && stageApprover(l)?.id === u.id).length;
      const hasLeaves = db.leaves.some((l) => l.userId === u.id);
      const warning = pendingHeld > 0
        ? `${u.name} currently holds ${pendingHeld} pending approval(s) which will skip to the next stage. Deactivate this account?`
        : hasLeaves
          ? `${u.name} has leave records and will be deactivated rather than deleted. Continue?`
          : `Deactivate ${u.name}'s account?`;
      if (!confirm(warning)) return;
    }

    if (isSupabaseConfigured) {
      setBusyId(u.id);
      const res = await invokeManageStaff({ action: 'toggle_active', id: u.id });
      setBusyId(null);
      toast(res.message || (u.active ? 'Account deactivated.' : 'Account reactivated.'));
      return;
    }

    const d = getDb();
    const t = d.users.find((x) => x.id === u.id);
    if (t) {
      t.active = !t.active;
      audit(user, `${t.active ? 'Activated' : 'Deactivated'} employee ${t.name}`, `profile:${t.id}`, t.dept);
      saveDb();
      toast(`${t.name} ${t.active ? 'reactivated' : 'deactivated'}.`);
    }
  }

  async function resetPassword(u: User) {
    if (!confirm(`Reset password for ${u.name} (${u.reg_number}) to the default password and require rotation on next sign-in?`)) {
      return;
    }
    if (isSupabaseConfigured) {
      setBusyId(u.id);
      const res = await invokeManageStaff({ action: 'reset_password', id: u.id });
      setBusyId(null);
      toast(res.message || `Password reset for ${u.name}.`);
      return;
    }
    const d = getDb();
    const t = d.users.find((x) => x.id === u.id);
    if (t) {
      t.passwordHash = hashPassword(DEFAULT_PASSWORD);
      t.must_change_password = FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN;
      audit(user, `Reset password for ${t.name} (${t.reg_number})`, `profile:${t.id}`, t.dept);
      saveDb();
      toast(`Password reset for ${t.name}.`);
    }
  }

  const qq = q.toLowerCase().trim();
  const list = db.users.filter((u) =>
    (!deptF || u.dept === deptF) &&
    (!qq || `${u.name} ${u.email} ${u.title} ${u.dept} ${u.reg_number || ''}`.toLowerCase().includes(qq)),
  );

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [q, deptF]);

  const shown = list.slice(0, visibleCount);
  const hasMore = visibleCount < list.length;

  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    const scroller = el?.closest('main') ?? window;
    let locked = false;

    const unlockNext = () => {
      if (locked) return;
      locked = true;
      setVisibleCount((prev) => Math.min(list.length, prev + PAGE_SIZE));
      window.setTimeout(() => { locked = false; }, 220);
    };

    const onScroll = () => {
      if (scroller instanceof HTMLElement) {
        if (scroller.scrollTop > 20 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 60) {
          unlockNext();
        }
      }
    };

    const onWheel = (e: Event) => {
      const we = e as WheelEvent;
      if (we.deltaY > 15 && scroller instanceof HTMLElement) {
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 40;
        if (atBottom) unlockNext();
      }
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('wheel', onWheel);
    };
  }, [hasMore, list.length, visibleCount]);

  return (
    <section id="view-employees">
      <PageHeader
        title="Staff Roster"
        subtitle={`Showing ${shown.length} of ${list.length} employees · Click any row to inspect details`}
        actions={
          <>
            <label className="flex items-center gap-2 rounded-xl border border-emerald-950/12 dark:border-white/10 bg-white dark:bg-[#171c1a] px-3 py-1.5 text-gray-400">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input
                type="search"
                placeholder="Search name, reg no..."
                className="bg-transparent border-0 outline-none text-xs text-gray-900 dark:text-gray-100 w-40"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <select className={SELECT_CLS} value={deptF} onChange={(e) => setDeptF(e.target.value)} aria-label="Filter by department">
              <option value="">All departments</option>
              {db.departments.map((d) => <option key={d}>{d}</option>)}
            </select>
            <Button variant="ghost" onClick={() => setModal({ name: 'import' })}>Import</Button>
            <Button variant="primary" onClick={() => setModal({ name: 'emp', id: null })}>+ Add employee</Button>
          </>
        }
      />

      <Card className="p-0! overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[740px]">
            {/* Column headers */}
            <div className="grid grid-cols-[28px_minmax(190px,1.7fr)_110px_96px_115px_88px_72px] items-center gap-3 px-4 py-2.5 border-b border-emerald-950/[0.08] dark:border-white/[0.08] bg-[#f6faf7] dark:bg-white/[0.02] text-[10.5px] font-semibold uppercase tracking-wider text-emerald-950/50 dark:text-zinc-400">
              <span />
              <span>Employee</span>
              <span>Department</span>
              <span>Reg No.</span>
              <span>Annual Tier</span>
              <span>Status</span>
              <span className="text-right">Action</span>
            </div>

            <div id="empTbody" className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
              {shown.map((u) => {
                const isOpen = expandedId === u.id;
                const tier = entitlementFor(u.id, 'Annual Leave');
                const supName = userById(u.supervisorId)?.name || 'HR / GM';
                const balTypes = eligibleLeaveTypes(u, db.types);
                const isBusy = busyId === u.id;

                return (
                  <div key={u.id} className={isOpen ? 'bg-[#f4f9f5]/80 dark:bg-emerald-500/[0.05]' : ''}>
                    {/* Summary Row */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setExpandedId(isOpen ? null : u.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedId(isOpen ? null : u.id);
                        }
                      }}
                      className="grid grid-cols-[28px_minmax(190px,1.7fr)_110px_96px_115px_88px_72px] items-center gap-3 px-4 py-3 cursor-pointer hover:bg-[#f4f9f5] dark:hover:bg-white/[0.03] transition-colors text-xs"
                    >
                      <span className="w-6 h-6 rounded-lg grid place-items-center text-emerald-950/45 dark:text-zinc-400">
                        <svg
                          className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-90 text-[#1b6546] dark:text-emerald-400' : ''}`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M9 18l6-6-6-6" />
                        </svg>
                      </span>

                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={u.name} photo={u.photo} size={32} fontSize={11} />
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                          <div className="text-[11px] text-gray-400 truncate">{u.title}</div>
                        </div>
                      </div>

                      <div className="text-gray-700 dark:text-zinc-200 font-medium truncate">{u.dept}</div>

                      <div className="font-mono text-[11.5px] text-gray-600 dark:text-zinc-300 tabular-nums">
                        {u.reg_number || 'EMP-' + String(u.id).padStart(4, '0')}
                      </div>

                      <div onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex rounded-lg border border-emerald-950/10 dark:border-white/10 bg-white dark:bg-white/[0.04] p-0.5">
                          {([10, 15, 20] as const).map((d) => (
                            <button
                              key={d}
                              type="button"
                              disabled={isBusy}
                              onClick={() => void setTier(u.id, d)}
                              className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold tabular-nums transition-colors disabled:opacity-50 ${
                                tier === d
                                  ? 'bg-[#1b6546] text-white dark:bg-emerald-600'
                                  : 'text-gray-500 dark:text-zinc-400 hover:text-[#1b6546]'
                              }`}
                            >
                              {d}d
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <StatusPill status={u.active ? 'Approved' : 'Cancelled'} label={u.active ? 'Active' : 'Inactive'} />
                      </div>

                      <div className="text-right" onClick={(e) => e.stopPropagation()}>
                        <Button variant="link" size="sm" onClick={() => setModal({ name: 'emp', id: u.id })}>
                          Edit
                        </Button>
                      </div>
                    </div>

                    {/* Expanded Accordion Details Drawer */}
                    {isOpen ? (
                      <div className="px-4 pb-4 pt-1 pl-[56px] border-t border-emerald-950/[0.05] dark:border-white/[0.05]">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-xl bg-white dark:bg-[#131816] border border-emerald-950/[0.08] dark:border-white/[0.08] p-4">
                          {/* Profile & Org details */}
                          <div className="lg:col-span-5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                            <div>
                              <div className="text-[10.5px] text-gray-400">Role</div>
                              <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5">{roleLabel(u.role, u.isGM)}</div>
                            </div>
                            <div>
                              <div className="text-[10.5px] text-gray-400">Reports to</div>
                              <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 truncate">{supName}</div>
                            </div>
                            <div>
                              <div className="text-[10.5px] text-gray-400">Email</div>
                              <div className="font-medium text-gray-700 dark:text-zinc-300 mt-0.5 truncate">{u.email}</div>
                            </div>
                            <div>
                              <div className="text-[10.5px] text-gray-400">Employment</div>
                              <div className="font-medium text-gray-700 dark:text-zinc-300 mt-0.5">
                                {u.employmentStatus || 'Confirmed'} · {u.gender || 'Unspecified'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10.5px] text-gray-400">Date joined</div>
                              <div className="font-medium text-gray-700 dark:text-zinc-300 mt-0.5 tabular-nums">{u.dateJoined || '—'}</div>
                            </div>
                            <div>
                              <div className="text-[10.5px] text-gray-400">Staff ID</div>
                              <div className="font-medium text-gray-700 dark:text-zinc-300 mt-0.5 tabular-nums">{u.staffId || u.reg_number}</div>
                            </div>
                          </div>

                          {/* Live Leave Balances */}
                          <div className="lg:col-span-4 flex flex-col justify-center gap-2 lg:border-l lg:border-emerald-950/[0.07] dark:lg:border-white/[0.07] lg:pl-4">
                            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-gray-400">
                              {new Date().getFullYear()} Leave Balances
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {balTypes.slice(0, 6).map((t) => {
                                const b = balance(u.id, t.name);
                                const pct = b.ent ? Math.min(100, Math.round((b.remaining / b.ent) * 100)) : 0;
                                return (
                                  <div key={t.id} className="rounded-lg bg-[#f6faf7] dark:bg-white/[0.03] px-2.5 py-1.5">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="text-gray-600 dark:text-zinc-300 truncate">{t.name.replace(' Leave', '')}</span>
                                      <strong className="text-gray-900 dark:text-gray-100 tabular-nums">{b.remaining}/{b.ent}d</strong>
                                    </div>
                                    <div className="h-1 rounded-full bg-emerald-950/10 dark:bg-white/10 mt-1 overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: t.color }} />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="lg:col-span-3 flex flex-col justify-center gap-2 lg:border-l lg:border-emerald-950/[0.07] dark:lg:border-white/[0.07] lg:pl-4">
                            <Button variant="primary" size="sm" className="w-full" disabled={isBusy} onClick={() => setModal({ name: 'emp', id: u.id })}>
                              Edit Profile
                            </Button>
                            {u.active ? (
                              <Button variant="ghost" size="sm" className="w-full" disabled={isBusy} onClick={() => setModal({ name: 'newLeave', userId: u.id })}>
                                Apply on Behalf
                              </Button>
                            ) : null}
                            <Button variant="ghost" size="sm" className="w-full" disabled={isBusy} onClick={() => void resetPassword(u)}>
                              Reset Password
                            </Button>
                            <Button
                              variant="link"
                              size="sm"
                              disabled={isBusy}
                              className={u.active ? 'text-red-600! hover:bg-red-50! w-full' : 'w-full'}
                              onClick={() => void toggleActive(u)}
                            >
                              {u.active ? 'Deactivate Account' : 'Reactivate Account'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {!shown.length ? (
                <div className="py-10 text-center text-xs text-gray-500">No employees match your filter.</div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Simulated Infinite Scroll Footer + Sentinel */}
        <div
          ref={sentinelRef}
          className="px-4 py-3 border-t border-emerald-950/[0.06] dark:border-white/[0.06] bg-[#f6faf7]/70 dark:bg-white/[0.02] flex items-center justify-between text-xs text-gray-500"
        >
          <span>
            Showing <strong className="text-gray-900 dark:text-gray-100 tabular-nums">{shown.length}</strong> of{' '}
            <strong className="text-gray-900 dark:text-gray-100 tabular-nums">{list.length}</strong> employees
          </span>
          {hasMore ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setVisibleCount((prev) => Math.min(list.length, prev + PAGE_SIZE))}
            >
              Scroll or load next {Math.min(PAGE_SIZE, list.length - shown.length)} ↓
            </Button>
          ) : (
            <Badge tone="green">All {list.length} loaded</Badge>
          )}
        </div>
      </Card>
    </section>
  );
}

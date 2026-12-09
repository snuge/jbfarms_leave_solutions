import { useState } from 'react';
import type { User } from '../types';
import { DEFAULT_ANNUAL_TIER, DEFAULT_PASSWORD } from '../lib/config';
import { hashPassword, normalizeReg, regForId, todayISO } from '../lib/core';
import { audit, getDb, saveDb, useDb, userById } from '../lib/db';
import { Dlg, DlgHead } from '../components/Dlg';
import { Button, INPUT_CLS, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

export function EmpDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  const editing = modal.name === 'emp' && modal.id != null ? userById(modal.id) : undefined;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [dept, setDept] = useState('');
  const [role, setRole] = useState<User['role']>('EMPLOYEE');
  const [supervisorId, setSupervisorId] = useState('');
  const [gender, setGender] = useState('');
  const [status, setStatus] = useState('Confirmed');
  const [joined, setJoined] = useState('');
  const [tier, setTier] = useState('10');
  const [loadedFor, setLoadedFor] = useState<number | 'new' | null>(null);
  if (modal.name !== 'emp') return null;

  const key = modal.id ?? 'new';
  if (loadedFor !== key) {
    setLoadedFor(key);
    if (editing) {
      setName(editing.name);
      setEmail(editing.email);
      setTitle(editing.title);
      setDept(editing.dept);
      setRole(editing.role);
      setSupervisorId(editing.supervisorId != null ? String(editing.supervisorId) : '');
      setGender(editing.gender || '');
      setStatus(editing.employmentStatus || 'Confirmed');
      setJoined((editing.dateJoined || '').slice(0, 10));
      setTier(String(editing.annualTier || DEFAULT_ANNUAL_TIER));
    } else {
      setName('');
      setEmail('');
      setTitle('');
      setDept(db.departments[0] ?? '');
      setRole('EMPLOYEE');
      setSupervisorId('');
      setGender('');
      setStatus('Confirmed');
      setJoined('');
      setTier(String(DEFAULT_ANNUAL_TIER));
    }
  }

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title={editing ? 'Edit employee' : 'Add employee'} onClose={closeModal} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const d = getDb();
          const v = {
            name, email, title, dept, role,
            supervisorId: supervisorId ? +supervisorId : null,
            gender, employmentStatus: status,
            dateJoined: joined || todayISO(),
            annualTier: +tier as 10 | 15 | 20,
          };
          if (editing) {
            const u = userById(editing.id);
            if (u) {
              Object.assign(u, v);
              if (u.prefs === undefined) u.prefs = { sound: true };
              if (!u.staffId) u.staffId = 'EMP-' + String(u.id).padStart(4, '0');
              const yr = new Date().getFullYear();
              const ann = d.entitlements.find((x) => x.userId === u.id && x.type === 'Annual Leave' && x.year === yr);
              if (ann) ann.days = v.annualTier;
              else d.entitlements.push({ userId: u.id, type: 'Annual Leave', year: yr, days: v.annualTier });
              audit(user, `Edited employee ${u.name}`);
              toast('Employee updated');
            }
          } else {
            const id = Math.max(0, ...d.users.map((u) => u.id)) + 1;
            d.users.push({
              id, staffId: 'EMP-' + String(id).padStart(4, '0'),
              gender: v.gender as User['gender'], employmentStatus: v.employmentStatus,
              dateJoined: v.dateJoined, annualTier: v.annualTier,
              photo: null, prefs: { sound: true }, active: true,
              reg_number: normalizeReg(regForId(id)),
              passwordHash: hashPassword(DEFAULT_PASSWORD), must_change_password: true,
              name: v.name, email: v.email, title: v.title, dept: v.dept, role: v.role,
              supervisorId: v.supervisorId,
            });
            d.types.forEach((t) => d.entitlements.push({
              userId: id, type: t.name, year: new Date().getFullYear(),
              days: t.name === 'Annual Leave' ? v.annualTier : t.entitlement,
            }));
            audit(user, `Created employee ${v.name}`);
            toast('Employee created');
          }
          saveDb();
          setLoadedFor(null);
          closeModal();
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Full name<input required className={INPUT_CLS} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Email<input required type="email" className={INPUT_CLS} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Job title<input required className={INPUT_CLS} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Department
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={dept} onChange={(e) => setDept(e.target.value)}>
              {db.departments.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Role
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={role} onChange={(e) => setRole(e.target.value as User['role'])}>
              <option>EMPLOYEE</option><option>SUPERVISOR</option><option>MANAGER</option><option>HR_MANAGER</option><option>HR_OFFICER</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Supervisor
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)}>
              <option value="">— None (routes to HR) —</option>
              {db.users.filter((u) => u.active && u.id !== editing?.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Gender
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="">—</option><option>Female</option><option>Male</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Employment status
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option>Confirmed</option><option>Probation</option><option>Contract</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Date joined<input type="date" className={INPUT_CLS} value={joined} onChange={(e) => setJoined(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Annual tier (days)
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={tier} onChange={(e) => setTier(e.target.value)}>
              <option>10</option><option>15</option><option>20</option>
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2 mt-5 pt-3 border-t border-gray-100 dark:border-zinc-800">
          <Button variant="ghost" type="button" onClick={closeModal}>Cancel</Button>
          <Button variant="primary" type="submit">Save employee</Button>
        </div>
      </form>
    </Dlg>
  );
}

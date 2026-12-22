import { useState } from 'react';
import type { User } from '../types';
import { DEFAULT_ANNUAL_TIER, DEFAULT_PASSWORD, FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN } from '../lib/config';
import { hashPassword, nextAvailableRegNumber, todayISO } from '../lib/core';
import { audit, getDb, invokeManageStaff, saveDb, useDb, userById } from '../lib/db';
import { isSupabaseConfigured } from '../lib/supabase';
import { Dlg, DlgHead } from '../components/Dlg';
import { Button, INPUT_CLS, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

export function EmpDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  const editing = modal.name === 'emp' && modal.id != null ? userById(modal.id) : undefined;

  const [name, setName] = useState(editing?.name ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [dept, setDept] = useState(editing?.dept ?? db.departments[0] ?? '');
  const [role, setRole] = useState<User['role']>(editing?.role ?? 'EMPLOYEE');
  const [supervisorId, setSupervisorId] = useState(editing?.supervisorId != null ? String(editing.supervisorId) : '');
  const [gender, setGender] = useState(editing?.gender ?? '');
  const [status, setStatus] = useState(editing?.employmentStatus ?? 'Confirmed');
  const [joined, setJoined] = useState((editing?.dateJoined ?? '').slice(0, 10));
  const [tier, setTier] = useState(String(editing?.annualTier ?? DEFAULT_ANNUAL_TIER));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  if (modal.name !== 'emp') return null;

  const supervisors = db.users.filter(
    (u) => u.active && u.id !== editing?.id && u.role !== 'EMPLOYEE',
  );

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title={editing ? 'Edit employee' : 'Add employee'} onClose={closeModal} />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          const payload = {
            name: name.trim(),
            email: email.trim().toLowerCase(),
            title: title.trim(),
            dept,
            role,
            supervisorId: supervisorId ? Number(supervisorId) : null,
            gender: (gender || '') as User['gender'],
            employmentStatus: status,
            dateJoined: joined || todayISO(),
            annualTier: Number(tier) as 10 | 15 | 20,
          };

          if (isSupabaseConfigured) {
            setSaving(true);
            const res = await invokeManageStaff(
              editing
                ? { action: 'update', id: editing.id, payload }
                : { action: 'create', payload },
            );
            setSaving(false);
            if (!res.ok) {
              setErr(res.message || 'Could not save employee.');
              return;
            }
            toast(res.message || (editing ? 'Employee updated.' : 'Employee created.'));
            closeModal();
            return;
          }

          const d = getDb();
          if (editing) {
            const u = userById(editing.id);
            if (u) {
              Object.assign(u, payload);
              if (u.prefs === undefined) u.prefs = { sound: true };
              if (!u.staffId) u.staffId = 'EMP-' + String(u.id).padStart(4, '0');
              const yr = new Date().getFullYear();
              const ann = d.entitlements.find((x) => x.userId === u.id && x.type === 'Annual Leave' && x.year === yr);
              if (ann) ann.days = payload.annualTier;
              else d.entitlements.push({ userId: u.id, type: 'Annual Leave', year: yr, days: payload.annualTier });
              audit(user, `Edited employee ${u.name}`, `profile:${u.id}`, u.dept);
              toast('Employee updated');
            }
          } else {
            const id = Math.max(0, ...d.users.map((u) => u.id)) + 1;
            const reg = nextAvailableRegNumber(d.users.map((u) => u.reg_number));
            d.users.push({
              id,
              staffId: 'EMP-' + String(id).padStart(4, '0'),
              reg_number: reg,
              passwordHash: hashPassword(DEFAULT_PASSWORD),
              must_change_password: FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN,
              photo: null,
              prefs: { sound: true },
              active: true,
              ...payload,
            });
            const yr = new Date().getFullYear();
            d.types.forEach((t) => d.entitlements.push({
              userId: id,
              type: t.name,
              year: yr,
              days: t.name === 'Annual Leave' ? payload.annualTier : t.entitlement,
            }));
            audit(user, `Created employee ${payload.name} (${reg})`, `profile:${id}`, payload.dept);
            toast(`Employee created (${reg})`);
          }
          saveDb();
          closeModal();
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Full name
            <input required className={INPUT_CLS} value={name} onChange={(e) => setName(e.target.value)} disabled={saving} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Email
            <input required type="email" className={INPUT_CLS} value={email} onChange={(e) => setEmail(e.target.value)} disabled={saving} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Job title
            <input required className={INPUT_CLS} value={title} onChange={(e) => setTitle(e.target.value)} disabled={saving} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Department
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={dept} onChange={(e) => setDept(e.target.value)} disabled={saving}>
              {db.departments.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Role
            <select
              className={SELECT_CLS + ' w-full py-2.5!'}
              value={role}
              onChange={(e) => setRole(e.target.value as User['role'])}
              disabled={saving || editing?.id === user.id}
            >
              <option value="EMPLOYEE">Employee</option>
              <option value="SUPERVISOR">Supervisor</option>
              <option value="MANAGER">Manager</option>
              <option value="HR_OFFICER">HR Officer</option>
              {(user.role === 'HR_MANAGER' || user.isGM || editing?.role === 'HR_MANAGER') ? (
                <option value="HR_MANAGER">HR Manager</option>
              ) : null}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Supervisor
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)} disabled={saving}>
              <option value="">None (routes to Manager / HR)</option>
              {supervisors.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.dept} · {u.role.replace('_', ' ')})</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Gender
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={gender} onChange={(e) => setGender(e.target.value as User['gender'])} disabled={saving}>
              <option value="">Unspecified</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Employment status
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={status} onChange={(e) => setStatus(e.target.value)} disabled={saving}>
              <option>Confirmed</option>
              <option>Probation</option>
              <option>Contract</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Date joined
            <input type="date" className={INPUT_CLS} value={joined} onChange={(e) => setJoined(e.target.value)} disabled={saving} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Annual tier (days)
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={tier} onChange={(e) => setTier(e.target.value)} disabled={saving}>
              <option value="10">10</option>
              <option value="15">15</option>
              <option value="20">20</option>
            </select>
          </label>
        </div>
        {err ? <p className="text-xs font-medium text-red-600 mt-3 mb-0">{err}</p> : null}
        <div className="flex justify-end gap-2 mt-5 pt-3 border-t border-gray-100 dark:border-zinc-800">
          <Button variant="ghost" type="button" disabled={saving} onClick={closeModal}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save employee'}</Button>
        </div>
      </form>
    </Dlg>
  );
}

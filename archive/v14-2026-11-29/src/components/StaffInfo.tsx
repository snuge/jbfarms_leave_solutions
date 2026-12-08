import { balanceOf } from '../store/balance.ts';
import { buildChain, stepLabel } from '../policy/approvalChain.ts';
import { todayISO } from '../lib/dates.ts';
import { roleLabel } from '../lib/search.ts';
import type { Database, User } from '../store/types.ts';

export function StaffInfo({ db, user }: { db: Database; user: User }): JSX.Element {
  const sup = db.users.find((u) => u.id === user.supervisorId);
  const mgr = db.users.find((u) => u.active && u.role === 'MANAGER' && !u.isGM && u.dept === user.dept);
  const chain = buildChain(user, db.users, todayISO());
  const steps = chain.chain
    .map((s) => {
      const pick =
        s === 'SUPERVISOR'
          ? db.users.find((x) => x.id === user.supervisorId)
          : s === 'MANAGER'
            ? mgr
            : s === 'HR_MANAGER'
              ? db.users.find((x) => x.active && x.role === 'HR_MANAGER')
              : db.users.find((x) => x.active && x.isGM);
      return `${stepLabel(s)}: ${pick?.name ?? '(vacant)'}`;
    })
    .join(' → ');
  const joined = user.dateJoined ? new Date(user.dateJoined).toLocaleDateString('en-GB') : '—';

  return (
    <div style={{ display: 'grid', gap: 6, marginTop: 12 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div className="avatar" style={{ width: 52, height: 52, fontSize: 17 }}>
          {user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
        </div>
        <div>
          <strong>{user.name}</strong>
          <br />
          <span className="muted">
            {user.title} • {user.dept} • {user.staffId}
          </span>
        </div>
      </div>
      <span className="muted">{user.email}</span>
      <span>
        Role: <span className="chip">{roleLabel(user.role)}</span>{' '}
        <span className="muted">
          Supervisor: {sup?.name ?? '—'} • Head of department: {mgr?.name ?? '—'}
        </span>
      </span>
      <span className="muted">
        Status: {user.employmentStatus} • Joined: {joined} • Annual tier: {user.annualTier}
      </span>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
        {db.types
          .filter((t) => t.active)
          .map((t) => {
            const b = balanceOf(db, user.id, t.name);
            return (
              <span className="chip" key={t.id}>
                {t.name}: {b.remaining}/{b.entitlement}
              </span>
            );
          })}
      </div>
      <span className="muted">Leave is approved by: {steps}</span>
    </div>
  );
}

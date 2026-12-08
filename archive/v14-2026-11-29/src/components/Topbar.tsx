import { GlobalSearch } from './Search.tsx';
import { NotificationsBell } from './NotificationsBell.tsx';
import { VIEW_LABELS, type ViewKey } from './SideNav.tsx';
import type { Database, LeaveRecord, User } from '../store/types.ts';

/** Exact v13 top bar: title + crumb, search, bell, user. */
export function Topbar({
  db,
  user,
  view,
  onGo,
  onOpenLeave,
  onOpenPerson,
}: {
  db: Database;
  user: User;
  view: ViewKey;
  onGo: (v: ViewKey) => void;
  onOpenLeave: (l: LeaveRecord) => void;
  onOpenPerson: (id: number) => void;
}): JSX.Element {
  const label = VIEW_LABELS[view] ?? 'Leave Management';
  return (
    <div className="top">
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <div>
          <h1 id="pageTitle">{view === 'dashboard' ? 'Leave Management' : label}</h1>
          <div className="crumb">
            <b>Dashboard</b>{' '}
            <span>
              / <span id="crumbPage">{label}</span>
            </span>
          </div>
        </div>
      </div>
      <div className="topright">
        <GlobalSearch db={db} user={user} onGo={onGo} onOpenLeave={onOpenLeave} onOpenPerson={onOpenPerson} />
        <NotificationsBell
          userId={user.id}
          onOpen={(leaveId) => {
            const l = db.leaves.find((x) => x.id === leaveId);
            if (l) onOpenLeave(l);
          }}
        />
        <button
          type="button"
          className="user"
          style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}
          onClick={() => onOpenPerson(user.id)}
          title="View my profile"
        >
          <div className="avatar" id="topAvatar">
            {user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
          </div>
          <div>
            <strong id="topName">{user.name}</strong>
            <small id="topRole">
              {user.title} · {user.reg_number}
            </small>
          </div>
        </button>
      </div>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { SessionProvider, useSession, type ViewKey } from './state/session';
import { UIProvider, useUI } from './state/ui';
import { getDb } from './lib/db';
import { playChimeFor } from './lib/sound';
import { Login } from './components/Login';
import { Greeting, Sidebar, ToastHost, Topbar } from './components/chrome';
import { Dashboard } from './pages/Dashboard';
import { Apply } from './pages/Apply';
import { MyApps } from './pages/MyApps';
import { CalendarPage } from './pages/CalendarPage';
import { Approvals } from './pages/Approvals';
import { Team } from './pages/Team';
import { Employees } from './pages/Employees';
import { Departments } from './pages/Departments';
import { LeaveTypes } from './pages/LeaveTypes';
import { Holidays } from './pages/Holidays';
import { AllApps } from './pages/AllApps';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { DetailDialog, ProgressDialog, StaffDialog } from './dialogs/Info';
import { LetterDialog, LetterPrintRoot } from './dialogs/Letter';
import { DecideDialog, DocDialog } from './dialogs/Decide';
import { NewLeaveDialog } from './dialogs/NewLeave';
import { EmpDialog } from './dialogs/Emp';
import { ImportDialog } from './dialogs/Import';

function onEnter(userId: number, showView: (v: ViewKey) => void, toast: (m: string) => void) {
  const d = getDb();
  const u = d.users.find((x) => x.id === userId);
  if (!u) return;
  const unread = d.notifications.filter((n) => n.userId === u.id && !n.read).length;
  playChimeFor(unread, (u.prefs || {}).sound !== false);
  if (u.must_change_password) {
    showView('settings');
    toast('Please set a new password to continue.');
  }
}

function Root() {
  const { user } = useSession();
  const { view, showView, toast, modal } = useUI();
  const entered = useRef<number | null>(null);

  useEffect(() => {
    if (user && entered.current !== user.id) {
      entered.current = user.id;
      showView('dashboard');
      onEnter(user.id, showView, toast);
    }
    if (!user) entered.current = null;
  }, [user, showView, toast]);

  if (!user) return <Login />;

  return (
    <div id="appShell" className="app" style={{ display: 'flex' }}>
      <Sidebar user={user} />
      <main>
        <Topbar user={user} />
        <div id="saveWarn" className="warn" style={{ display: 'none' }}>Saving failed in this browser. Your latest change may not persist after reload.</div>
        <Greeting user={user} />
        {view === 'dashboard' ? <Dashboard user={user} /> : null}
        {view === 'apply' ? <Apply user={user} /> : null}
        {view === 'myapps' ? <MyApps user={user} /> : null}
        {view === 'calendar' ? <CalendarPage /> : null}
        {view === 'approvals' ? <Approvals user={user} /> : null}
        {view === 'team' ? <Team user={user} /> : null}
        {view === 'employees' ? <Employees user={user} /> : null}
        {view === 'departments' ? <Departments user={user} /> : null}
        {view === 'leavetypes' ? <LeaveTypes user={user} /> : null}
        {view === 'holidays' ? <Holidays user={user} /> : null}
        {view === 'allapps' ? <AllApps /> : null}
        {view === 'reports' ? <Reports /> : null}
        {view === 'settings' ? <Settings user={user} /> : null}
      </main>
      <DetailDialog user={user} />
      <ProgressDialog />
      <LetterDialog />
      <DocDialog user={user} />
      <DecideDialog user={user} />
      <NewLeaveDialog
        key={modal.name === 'newLeave' ? `nl-${modal.editId ?? 'new'}-${modal.userId ?? ''}-${modal.type ?? ''}` : 'nl-closed'}
        user={user}
      />
      <EmpDialog key={modal.name === 'emp' ? `emp-${modal.id ?? 'new'}` : 'emp-closed'} user={user} />
      <ImportDialog user={user} />
      <StaffDialog user={user} />
      <ToastHost />
      <LetterPrintRoot />
    </div>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <UIProvider>
        <Root />
      </UIProvider>
    </SessionProvider>
  );
}

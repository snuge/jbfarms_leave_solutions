import { useEffect, useRef, useState } from 'react';
import { SessionProvider, useSession } from './state/session';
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

function onEnter(userId: number) {
  const d = getDb();
  const u = d.users.find((x) => x.id === userId);
  if (!u) return;
  const unread = d.notifications.filter((n) => n.userId === u.id && !n.read).length;
  playChimeFor(unread, (u.prefs || {}).sound !== false);
}

function Root() {
  const { user } = useSession();
  const { view, showView, modal } = useUI();
  const entered = useRef<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem('jbfarms-sidebar-collapsed');
      if (saved !== null) return saved === '1';
      return false;
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('jbfarms-sidebar-collapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    if (user && entered.current !== user.id) {
      entered.current = user.id;
      showView('dashboard');
      onEnter(user.id);
    }
    if (!user) entered.current = null;
  }, [user, showView]);

  if (!user) return <Login />;

  return (
    <div id="appShell" className="flex w-full h-dvh overflow-hidden">
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs md:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}
      <Sidebar
        user={user}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileNavOpen}
        onNavigate={() => setMobileNavOpen(false)}
      />
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <Topbar
          user={user}
          collapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden px-5 lg:px-7 py-5 pb-12">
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
      </div>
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

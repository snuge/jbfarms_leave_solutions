import { useEffect, useRef, useState } from 'react';
import { canAccessView, SessionProvider, useSession } from './state/session';
import { parseHashView, UIProvider, useUI } from './state/ui';
import { getDb, useSyncWarning } from './lib/db';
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
  const { user, authLoading, mustChangePassword } = useSession();
  const { view, showView, modal } = useUI();
  const syncWarning = useSyncWarning();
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
      const hashView = parseHashView(window.location.hash);
      const initialView = mustChangePassword
        ? 'settings'
        : hashView && canAccessView(user, hashView)
          ? hashView
          : 'dashboard';
      showView(initialView);
      onEnter(user.id);
    }
    if (!user) entered.current = null;
  }, [user, mustChangePassword, showView]);

  const effectiveView = !user
    ? 'dashboard'
    : mustChangePassword
      ? 'settings'
      : canAccessView(user, view)
        ? view
        : 'dashboard';

  useEffect(() => {
    if (user && view !== effectiveView) {
      showView(effectiveView);
    }
  }, [user, view, effectiveView, showView]);

  if (authLoading) {
    return (
      <div
        className="min-h-dvh grid place-items-center p-6"
        style={{ background: 'linear-gradient(160deg, #cfe3d4, #e9f4cd 55%, #d9e6dd)' }}
      >
        <div className="rounded-2xl bg-white/85 backdrop-blur-md border border-emerald-950/10 px-7 py-6 shadow-xl flex flex-col items-center gap-3 text-center">
          <img src="/assets/logo/logo-full.svg" alt="JB Farms Limited" className="w-36 h-auto" />
          <div className="text-xs font-medium text-[#123c2b]">Connecting to JB Farms Leave Management...</div>
        </div>
      </div>
    );
  }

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
        onToggle={toggleSidebar}
        onNavigate={() => setMobileNavOpen(false)}
      />
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <Topbar
          user={user}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden px-5 lg:px-7 py-5 pb-12">
          {syncWarning ? (
            <div className="mb-4 rounded-xl border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/12 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 no-print">
              {syncWarning}
            </div>
          ) : null}
          {mustChangePassword ? (
            <div className="mb-4 rounded-xl border border-emerald-700/20 dark:border-emerald-400/25 bg-emerald-50/90 dark:bg-emerald-500/12 px-4 py-3 text-xs text-emerald-950 dark:text-emerald-100 no-print">
              <strong className="font-semibold">Password update required:</strong> Set a personal password below before accessing leave requests and approvals.
            </div>
          ) : null}
          <Greeting user={user} />
          {effectiveView === 'dashboard' ? <Dashboard user={user} /> : null}
          {effectiveView === 'apply' ? <Apply user={user} /> : null}
          {effectiveView === 'myapps' ? <MyApps user={user} /> : null}
          {effectiveView === 'calendar' ? <CalendarPage user={user} /> : null}
          {effectiveView === 'approvals' ? <Approvals user={user} /> : null}
          {effectiveView === 'team' ? <Team user={user} /> : null}
          {effectiveView === 'employees' ? <Employees user={user} /> : null}
          {effectiveView === 'departments' ? <Departments user={user} /> : null}
          {effectiveView === 'leavetypes' ? <LeaveTypes user={user} /> : null}
          {effectiveView === 'holidays' ? <Holidays user={user} /> : null}
          {effectiveView === 'allapps' ? <AllApps user={user} /> : null}
          {effectiveView === 'reports' ? <Reports user={user} /> : null}
          {effectiveView === 'settings' ? <Settings user={user} /> : null}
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

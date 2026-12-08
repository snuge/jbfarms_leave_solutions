import { useCallback, useEffect, useRef, useState } from 'react';
import { DbProvider, useDb } from './store/DbContext.tsx';
import { canDecide } from './policy/approvalChain.ts';
import { playChimeFor } from './lib/sound.ts';
import { LoginForm } from './components/LoginForm.tsx';
import { Dialog, Toast } from './components/Modal.tsx';
import { DetailBody } from './components/DetailDialog.tsx';
import { ProgressDialog } from './components/ProgressDialog.tsx';
import { SideNav, type ViewKey } from './components/SideNav.tsx';
import { StaffInfo } from './components/StaffInfo.tsx';
import { Topbar } from './components/Topbar.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { MyApplicationsPage } from './pages/MyApplicationsPage.tsx';
import { ApprovalsPage } from './pages/ApprovalsPage.tsx';
import { ApplyPage } from './pages/ApplyPage.tsx';
import { TeamPage } from './pages/TeamPage.tsx';
import { EmployeesPage } from './pages/EmployeesPage.tsx';
import { DepartmentsPage, HolidaysPage, LeaveTypesPage } from './pages/DirectoryPages.tsx';
import { AllApplicationsPage, CalendarPage, ReportsPage } from './pages/RecordsPages.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { LettersPage } from './pages/LettersPage.tsx';
import { APP_VERSION } from './data/seed.ts';
import type { LeaveRecord, User } from './store/types.ts';

function greetingFor(u: User): [string, string] {
  const h = new Date().getHours();
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const sub =
    u.isGM || u.role === 'HR_MANAGER'
      ? 'Here is the full JB Farms leave picture for today.'
      : u.role === 'SUPERVISOR' || u.role === 'MANAGER'
        ? 'Your team queue and who is off today are ready.'
        : u.role === 'HR_OFFICER'
          ? 'Imports, records and reports are ready for today.'
          : 'Your balances and applications are up to date.';
  return [`${g}, ${u.name.split(' ')[0]}`, sub];
}

function Shell(): JSX.Element {
  const { db } = useDb();
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<ViewKey>('dashboard');
  const [exiting, setExiting] = useState(false);
  const [splash, setSplash] = useState<'show' | 'hide' | 'gone'>('show');
  const [toast, setToast] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [progressId, setProgressId] = useState<number | null>(null);
  const [applyType, setApplyType] = useState<string | null>(null);
  const [greet, setGreet] = useState<[string, string] | null>(null);
  const viewTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const greetTimer = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const t1 = window.setTimeout(() => setSplash('hide'), 150);
    const t2 = window.setTimeout(() => setSplash('gone'), 600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  const showToast = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const go = useCallback(
    (v: ViewKey) => {
      if (v === view) {
        mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (viewTimer.current) window.clearTimeout(viewTimer.current);
      setExiting(true);
      viewTimer.current = window.setTimeout(() => {
        setView(v);
        setExiting(false);
        mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }, 280);
    },
    [view],
  );

  const login = useCallback(
    (u: User) => {
      setUser(u);
      setView('dashboard');
      setGreet(greetingFor(u));
      if (greetTimer.current) window.clearTimeout(greetTimer.current);
      greetTimer.current = window.setTimeout(() => setGreet(null), 3000);
      playChimeFor(u, db.notifications.filter((n) => n.userId === u.id && !n.read).length);
    },
    [db.notifications],
  );

  const live = user ? (db.users.find((u) => u.id === user.id) ?? user) : null;
  const pendingTeam = live ? db.leaves.filter((l) => l.status === 'Pending' && canDecide({ ...l }, live, db.users)).length : 0;

  const splashEl =
    splash === 'gone' ? null : (
      <div id="splash" aria-hidden="true" className={splash === 'hide' ? 'hide' : ''}>
        <img src="jb-mark.svg" alt="" width={72} height={72} />
      </div>
    );

  if (!live) {
    return (
      <>
        {splashEl}
        <div id="logoBg" aria-hidden="true">
          <img src="logo-mark.png" alt="" />
        </div>
        <LoginForm users={db.users} onLogin={login} />
        <Toast message={toast} />
      </>
    );
  }

  const detail = detailId != null ? (db.leaves.find((x) => x.id === detailId) ?? null) : null;
  const progress = progressId != null ? (db.leaves.find((x) => x.id === progressId) ?? null) : null;
  const staff = staffId != null ? (db.users.find((u) => u.id === staffId) ?? null) : null;

  const openLeave = (l: LeaveRecord): void => setDetailId(l.id);

  return (
    <div id="appShell" className="app">
      {splashEl}
      <div id="logoBg" aria-hidden="true">
        <img src="logo-mark.png" alt="" />
      </div>
      <SideNav role={live.role} view={view} pendingTeam={pendingTeam} version={APP_VERSION} onNav={go} />
      <main ref={mainRef}>
        <Topbar db={db} user={live} view={view} onGo={go} onOpenLeave={openLeave} onOpenPerson={(id) => setStaffId(id)} />
        <div id="saveWarn" className="warn">
          Saving failed in this browser. Your latest change may not persist after reload.
        </div>
        <div id="greeting" aria-live="polite" className={greet ? 'show' : ''}>
          <div className="greet-ic" id="greetIc">
            {live.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
          </div>
          <div>
            <strong id="greetTitle">{greet ? greet[0] : 'Welcome'}</strong>
            <p id="greetSub">{greet ? greet[1] : ''}</p>
          </div>
        </div>

        <section className={`view${view === 'dashboard' ? ` active${exiting ? ' view-exit' : ' seq'}` : ''}`} id="view-dashboard">
          <DashboardPage
            db={db}
            user={live}
            active={view === 'dashboard'}
            onToast={showToast}
            onDetail={setDetailId}
            onGo={(v) => go(v)}
            onApplyType={(t) => {
              setApplyType(t);
              go('apply');
            }}
          />
        </section>
        <section className={`view${view === 'apply' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-apply">
          <ApplyPage db={db} user={live} prefillType={applyType} onToast={showToast} onDone={() => go('myapps')} />
        </section>
        <section className={`view${view === 'myapps' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-myapps">
          <MyApplicationsPage db={db} user={live} onDetail={setDetailId} onProgress={setProgressId} onToast={showToast} />
        </section>
        <section className={`view${view === 'calendar' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-calendar">
          <CalendarPage db={db} user={live} active={view === 'calendar'} />
        </section>
        <section className={`view${view === 'approvals' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-approvals">
          <ApprovalsPage db={db} user={live} onDetail={setDetailId} onToast={showToast} />
        </section>
        <section className={`view${view === 'team' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-team">
          <TeamPage db={db} user={live} />
        </section>
        <section className={`view${view === 'employees' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-employees">
          <EmployeesPage db={db} onToast={showToast} />
        </section>
        <section className={`view${view === 'departments' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-departments">
          <DepartmentsPage db={db} onToast={showToast} />
        </section>
        <section className={`view${view === 'leavetypes' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-leavetypes">
          <LeaveTypesPage db={db} onToast={showToast} />
        </section>
        <section className={`view${view === 'holidays' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-holidays">
          <HolidaysPage db={db} onToast={showToast} />
        </section>
        <section className={`view${view === 'allapps' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-allapps">
          <AllApplicationsPage db={db} onDetail={setDetailId} onToast={showToast} />
        </section>
        <section className={`view${view === 'reports' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-reports">
          <ReportsPage db={db} />
        </section>
        <section className={`view${view === 'settings' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-settings">
          <SettingsPage
            user={live}
            onToast={showToast}
            onLogout={() => {
              setUser(null);
              setView('dashboard');
            }}
          />
        </section>
        <section className={`view${view === 'letters' ? ` active${exiting ? ' view-exit' : ''}` : ''}`} id="view-letters">
          <LettersPage db={db} user={live} onToast={showToast} />
        </section>
      </main>

      <Dialog
        id="detailDlg"
        title="Application detail"
        open={detail != null || staff != null}
        onClose={() => {
          setDetailId(null);
          setStaffId(null);
        }}
      >
        {detail ? (
          <DetailBody
            user={live}
            leaveId={detail.id}
            onProgress={(id) => {
              setDetailId(null);
              setProgressId(id);
            }}
            onToast={showToast}
          />
        ) : staff ? (
          <div id="detailBody">
            <StaffInfo db={db} user={staff} />
          </div>
        ) : null}
      </Dialog>
      <ProgressDialog leaveId={progress?.id ?? null} onClose={() => setProgressId(null)} />
      <div id="printRoot" aria-hidden="true" />
      <Toast message={toast} />
    </div>
  );
}

export default function App(): JSX.Element {
  return (
    <DbProvider>
      <Shell />
    </DbProvider>
  );
}

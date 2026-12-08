// App shell — mirrors the legacy body markup order with the same ids/classes.
import { useEffect, useState } from 'react';
import { useApp } from './store';
import Login from '../components/Login';
import Sidebar from '../components/Sidebar';
import Topbar from '../components/Topbar';
import Dashboard from '../components/Dashboard';
import CalendarView from '../components/CalendarView';
import MyApps from '../components/MyApps';
import Approvals from '../components/Approvals';
import Team from '../components/Team';
import Employees from '../components/Employees';
import Reports from '../components/Reports';
import Settings from '../components/Settings';
import Apply from '../components/Apply';
import ImportDialog from '../components/ImportDialog';
import { AllApps, Departments, Holidays, LeaveTypes } from '../components/Admin';
import { DecideDialog, DetailDialog, DocDialog, LeaveDialog, LetterDialog, ProgressDialog } from '../components/Dialogs';
import jbMark from '../assets/jb-mark.svg';
import logoMark from '../assets/logo-mark.png';

function Splash() {
  const [hide, setHide] = useState(false);
  useEffect(() => {
    const t1 = window.setTimeout(() => setHide(true), 150);
    const t2 = window.setTimeout(() => {
      document.getElementById('splash')?.remove();
    }, 450);
    const t3 = window.setTimeout(() => {
      document.getElementById('splash')?.remove();
    }, 4000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, []);
  return (
    <div id="splash" aria-hidden="true" className={hide ? 'hide' : ''}>
      <img src={jbMark} alt="" width={72} height={72} />
    </div>
  );
}

function BackdropParallax() {
  useEffect(() => {
    if (!window.matchMedia('(pointer:fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let pxt: number | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || pxt) return;
      const cx = e.clientX;
      const cy = e.clientY;
      pxt = requestAnimationFrame(() => {
        pxt = null;
        const bg = document.querySelector('#logoBg img') as HTMLElement | null;
        if (bg) bg.style.translate = ((cx / window.innerWidth - 0.5) * 16).toFixed(1) + 'px ' + ((cy / window.innerHeight - 0.5) * 16).toFixed(1) + 'px';
      });
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, []);
  return null;
}

export default function App() {
  const { currentUser, view, saveWarn, greeting, toastState } = useApp();

  return (
    <>
      <Splash />
      <BackdropParallax />
      <div id="logoBg" aria-hidden="true">
        <img src={logoMark} alt="" />
      </div>
      {!currentUser ? (
        <Login />
      ) : (
        <div id="appShell" className="app">
          <Sidebar />
          <main>
            <Topbar />
            <div id="saveWarn" className="warn" style={{ display: saveWarn ? 'block' : 'none' }}>
              Saving failed in this browser. Your latest change may not persist after reload.
            </div>
            <div id="greeting" aria-live="polite" className={greeting ? 'show' : ''}>
              <div className="greet-ic" id="greetIc">
                {greeting ? greeting.initials : '—'}
              </div>
              <div>
                <strong id="greetTitle">{greeting ? greeting.title : 'Welcome'}</strong>
                <p id="greetSub">{greeting ? greeting.sub : ''}</p>
              </div>
            </div>
            {view === 'dashboard' && (
              <section className="view active" id="view-dashboard">
                <Dashboard />
              </section>
            )}
            {view === 'apply' && <Apply />}
            {view === 'myapps' && (
              <section className="view active" id="view-myapps">
                <MyApps />
              </section>
            )}
            {view === 'calendar' && (
              <section className="view active" id="view-calendar">
                <CalendarView />
              </section>
            )}
            {view === 'approvals' && (
              <section className="view active" id="view-approvals">
                <Approvals />
              </section>
            )}
            {view === 'team' && (
              <section className="view active" id="view-team">
                <Team />
              </section>
            )}
            {view === 'employees' && (
              <section className="view active" id="view-employees">
                <Employees />
              </section>
            )}
            {view === 'departments' && (
              <section className="view active" id="view-departments">
                <Departments />
              </section>
            )}
            {view === 'leavetypes' && (
              <section className="view active" id="view-leavetypes">
                <LeaveTypes />
              </section>
            )}
            {view === 'holidays' && (
              <section className="view active" id="view-holidays">
                <Holidays />
              </section>
            )}
            {view === 'allapps' && (
              <section className="view active" id="view-allapps">
                <AllApps />
              </section>
            )}
            {view === 'reports' && (
              <section className="view active" id="view-reports">
                <Reports />
              </section>
            )}
            {view === 'settings' && (
              <section className="view active" id="view-settings">
                <Settings />
              </section>
            )}
          </main>
        </div>
      )}
      <DetailDialog />
      <ProgressDialog />
      <LetterDialog />
      <DocDialog />
      <DecideDialog />
      <LeaveDialog />
      <ImportDialog />
      <div id="printRoot" aria-hidden="true" />
      <div id="toast" role="status" className={toastState ? 'show' : ''} key={toastState?.key || 't'}>
        {toastState?.msg || ''}
      </div>
    </>
  );
}

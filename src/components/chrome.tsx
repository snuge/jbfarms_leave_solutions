import { useEffect, useRef, useState } from 'react';
import type { User } from '../types';
import { ICONS } from '../lib/icons';
import { esc, fmt } from '../lib/core';
import { canDecide, getDb, saveDb, useDb } from '../lib/db';
import { leaveTargetView, runSearch, type SearchItem } from '../lib/search';
import { navItemsFor, roleDisplay, useSession, type ViewKey } from '../state/session';
import { useUI } from '../state/ui';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Button } from './ui';

function mark(text: string, q: string): string {
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark class="bg-amber-200 dark:bg-amber-500/30 rounded px-0.5">' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}

export function Topbar({ user, onOpenMobileNav }: { user: User; onOpenMobileNav: () => void }) {
  const db = useDb();
  const { showView, setModal, view } = useUI();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem('jbfarms-theme') === 'dark';
      if (saved) document.documentElement.setAttribute('data-theme', 'dark');
      return saved;
    } catch {
      return false;
    }
  });
  const timer = useRef<number | null>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const nav = navItemsFor(user, ICONS);
  const items = runSearch(db, user, nav.map((n) => ({ key: n.key, label: n.label })), q);

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
      try {
        localStorage.setItem('jbfarms-theme', next ? 'dark' : 'light');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName as string) || '';
      if ((e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        document.getElementById('globalSearch')?.focus();
      } else if (e.key === 'Escape') {
        setBellOpen(false);
        setOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (bellRef.current && target && !bellRef.current.contains(target)) setBellOpen(false);
      if (searchRef.current && target && !searchRef.current.contains(target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, []);

  function openItem(it: SearchItem) {
    setOpen(false);
    setQ('');
    if (it.kind === 'page') {
      showView(it.id as ViewKey);
      return;
    }
    if (it.kind === 'person') {
      setModal({ name: 'staff', id: Number(it.id) });
      return;
    }
    const l = getDb().leaves.find((x) => x.id === it.id);
    if (!l) return;
    showView(leaveTargetView(l, user, canDecide(l, user)) as ViewKey, l.id);
  }

  const unread = db.notifications.filter((n) => n.userId === user.id && !n.read);
  const mine = db.notifications.filter((n) => n.userId === user.id).slice(-10).reverse();
  const activeLabel = view === 'dashboard' ? 'Overview' : (nav.find((n) => n.key === view)?.label ?? 'Overview');

  return (
    <header className="sticky top-0 z-30 -mx-5 lg:-mx-8 px-5 lg:px-8 py-4 mb-5 bg-[#f6f7f8]/95 dark:bg-[#111214]/95 backdrop-blur-sm flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          aria-label="Open menu"
          onClick={onOpenMobileNav}
          className="md:hidden w-9 h-9 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] grid place-items-center text-gray-700 dark:text-gray-200 shrink-0"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <h1 id="pageTitle" className="text-[18px] font-semibold tracking-tight text-gray-900 dark:text-gray-100 m-0 truncate">
          {activeLabel}
        </h1>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div ref={searchRef} className="relative hidden sm:block">
          <label className="flex items-center gap-2 w-56 lg:w-64 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] px-3 py-2 text-gray-400 focus-within:border-[#046a38] focus-within:ring-2 focus-within:ring-[#046a38]/15 transition">
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              id="globalSearch"
              type="search"
              placeholder="Search staff, requests..."
              role="combobox"
              aria-expanded={open}
              aria-controls="searchPop"
              autoComplete="off"
              className="w-full bg-transparent border-0 outline-none text-xs text-gray-900 dark:text-gray-100 placeholder:text-gray-400"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (timer.current) window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => {
                  setOpen(true);
                  setHi(0);
                }, 150);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (items.length) setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const it = items[hi] || items[0];
                  if (it) openItem(it);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
            />
            <kbd className="text-[10px] font-semibold text-gray-400 bg-gray-100 dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded px-1.5 py-0.5">/</kbd>
          </label>
          {open && q.trim() ? (
            <div id="searchPop" role="listbox" className="absolute right-0 top-[calc(100%+6px)] w-80 max-w-[90vw] max-h-96 overflow-y-auto rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] shadow-xl p-2 z-50">
              {!items.length ? (
                <div className="px-3 py-2 text-xs text-gray-500">No results for &quot;{q.slice(0, 60)}&quot;</div>
              ) : (
                (() => {
                  let last = '';
                  return items.map((it, i) => {
                    const grp = it.grp !== last
                      ? ((last = it.grp), (<div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-gray-400" key={'g' + it.grp}>{it.grp}</div>))
                      : null;
                    return (
                      <div key={it.kind + it.id}>
                        {grp}
                        <div
                          role="option"
                          onClick={() => openItem(it)}
                          className={`px-2.5 py-2 rounded-xl cursor-pointer text-xs ${i === hi ? 'bg-emerald-50 dark:bg-emerald-500/15' : 'hover:bg-gray-50 dark:hover:bg-zinc-800'}`}
                        >
                          <div className="font-semibold text-gray-900 dark:text-gray-100" dangerouslySetInnerHTML={{ __html: mark(it.title, q.toLowerCase().trim()) }} />
                          <div className="text-gray-500 dark:text-zinc-400 text-[11px]" dangerouslySetInnerHTML={{ __html: mark(it.sub, q.toLowerCase().trim()) }} />
                        </div>
                      </div>
                    );
                  });
                })()
              )}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={dark ? 'Light mode' : 'Dark mode'}
          className="w-9 h-9 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] text-gray-600 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800 grid place-items-center shrink-0 transition-colors"
        >
          {dark ? (
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
            </svg>
          )}
        </button>

        <div ref={bellRef} className="relative">
          <button
            id="bellBtn"
            aria-label="Notifications"
            onClick={(e) => {
              e.stopPropagation();
              setBellOpen((v) => !v);
            }}
            className="relative w-9 h-9 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] text-gray-600 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800 grid place-items-center shrink-0 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a2 2 0 003 0" />
            </svg>
            {unread.length ? (
              <span id="bellCount" className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold grid place-items-center border-2 border-[#f6f7f8] dark:border-[#111214]">
                {unread.length}
              </span>
            ) : null}
          </button>
          {bellOpen ? (
            <div id="notifPop" className="absolute right-0 top-11 w-80 max-w-[90vw] max-h-[70vh] overflow-y-auto rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] shadow-2xl p-3 z-50">
              <div className="flex items-center justify-between px-2 pb-2 mb-1 border-b border-gray-100 dark:border-zinc-800">
                <span className="text-xs font-semibold text-gray-900 dark:text-gray-100">Notifications</span>
                <button className="text-gray-400 hover:text-gray-700 text-lg leading-none px-1" aria-label="Close" onClick={() => setBellOpen(false)}>×</button>
              </div>
              <div className="flex flex-col gap-1.5">
                {mine.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.link) return;
                      const d = getDb();
                      const t = d.notifications.find((x) => x.id === n.id);
                      if (t) t.read = true;
                      saveDb();
                      setBellOpen(false);
                      const l = n.link?.leaveId != null ? d.leaves.find((x) => x.id === n.link?.leaveId) : undefined;
                      if (n.link?.view) showView(n.link.view as ViewKey, l ? l.id : undefined);
                    }}
                    className={`p-2.5 rounded-xl text-xs leading-relaxed ${n.link ? 'cursor-pointer' : ''} ${n.read ? 'hover:bg-gray-50 dark:hover:bg-zinc-800/70' : 'bg-emerald-50/70 dark:bg-emerald-500/10'}`}
                  >
                    <div className="font-semibold text-gray-900 dark:text-gray-100">{n.title}</div>
                    <div className="text-gray-600 dark:text-zinc-300 mt-0.5">{n.body}</div>
                    <div className="text-[11px] text-gray-400 mt-1">{fmt(n.at)}</div>
                  </div>
                ))}
                {!mine.length ? <div className="p-3 text-xs text-gray-500 text-center">No notifications.</div> : null}
              </div>
              <Button
                variant="ghost"
                className="w-full mt-2"
                onClick={() => {
                  const d = getDb();
                  d.notifications.forEach((n) => {
                    if (n.userId === user.id) n.read = true;
                  });
                  saveDb();
                  setBellOpen(false);
                }}
              >
                Mark all read
              </Button>
            </div>
          ) : null}
        </div>

        <Button variant="primary" onClick={() => setModal({ name: 'newLeave' })}>+ Apply</Button>
      </div>
    </header>
  );
}

export function Sidebar({
  user,
  collapsed,
  mobileOpen,
  onToggle,
  onNavigate,
}: {
  user: User;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const { showView, setModal, view } = useUI();
  const allNav = navItemsFor(user, ICONS);
  const mainNav = allNav.filter((n) => n.key !== 'settings');
  const settingsItem = allNav.find((n) => n.key === 'settings');

  return (
    <aside
      id="sidebar"
      className={`fixed md:relative inset-y-0 left-0 z-50 flex flex-col bg-white dark:bg-[#181a1d] border-r border-gray-200/80 dark:border-zinc-800 py-4 px-3 transition-all duration-200 ${
        collapsed ? 'w-[68px]' : 'w-[236px]'
      } ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
    >
      <div
        onClick={() => { showView('dashboard'); onNavigate(); }}
        className={`flex items-center pb-4 mb-2 cursor-pointer ${collapsed ? 'justify-center' : 'px-1.5'}`}
      >
        {collapsed ? (
          <img src="/assets/logo/logo-mark.svg" alt="JB Farms" className="w-8 h-8 object-contain" />
        ) : (
          <img src="/assets/logo/logo-full.svg" alt="JB Farms Limited" className="w-32 h-auto dark:brightness-125" />
        )}
      </div>

      <nav id="nav" aria-label="Main navigation" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5">
        {mainNav.map((n) => {
          const active = view === n.key;
          return (
            <button
              key={n.key}
              data-nav={n.key}
              title={collapsed ? n.label : undefined}
              aria-label={n.label}
              onClick={() => { showView(n.key); onNavigate(); }}
              className={`relative flex items-center gap-2.5 h-8.5 rounded-xl text-[12.5px] transition-colors ${
                collapsed ? 'justify-center px-0' : 'px-2.5'
              } ${
                active
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-[#046a38] dark:text-emerald-400 font-semibold'
                  : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 hover:text-gray-900 dark:hover:text-gray-100 font-medium'
              }`}
            >
              <span className="w-4 h-4 shrink-0 [&>svg]:w-4 [&>svg]:h-4"><Icon svg={n.icon} /></span>
              {!collapsed ? <span className="truncate">{n.label}</span> : null}
              {n.badge ? (
                <span className={`${collapsed ? 'absolute top-0.5 right-1 px-1 text-[9px]' : 'ml-auto px-1.5 text-[10px]'} py-0.5 rounded-full bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 font-bold leading-none`}>
                  {n.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="pt-3 mt-2 border-t border-gray-100 dark:border-zinc-800 flex flex-col gap-1">
        {settingsItem ? (
          <button
            data-nav="settings"
            title={collapsed ? 'Settings' : undefined}
            aria-label="Settings"
            onClick={() => { showView('settings'); onNavigate(); }}
            className={`flex items-center gap-2.5 h-8.5 rounded-xl text-[12.5px] transition-colors ${
              collapsed ? 'justify-center px-0' : 'px-2.5'
            } ${
              view === 'settings'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-[#046a38] dark:text-emerald-400 font-semibold'
                : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 hover:text-gray-900 dark:hover:text-gray-100 font-medium'
            }`}
          >
            <span className="w-4 h-4 shrink-0 [&>svg]:w-4 [&>svg]:h-4"><Icon svg={settingsItem.icon} /></span>
            {!collapsed ? <span>Settings</span> : null}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`hidden md:flex items-center gap-2.5 h-8.5 rounded-xl text-[12.5px] text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 hover:text-gray-900 dark:hover:text-gray-100 transition-colors ${
            collapsed ? 'justify-center px-0' : 'px-2.5'
          }`}
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {collapsed ? <path d="M9 6l6 6-6 6" /> : <path d="M15 6l-6 6 6 6" />}
          </svg>
          {!collapsed ? <span>Collapse</span> : null}
        </button>

        <button
          type="button"
          onClick={() => setModal({ name: 'staff', id: user.id })}
          title={collapsed ? `${user.name} (${roleDisplay(user)})` : undefined}
          className={`flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors text-left ${collapsed ? 'justify-center' : ''}`}
        >
          <Avatar name={user.name} photo={user.photo} size={32} fontSize={11} id="topAvatar" />
          {!collapsed ? (
            <div className="min-w-0 flex-1">
              <div id="topName" className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{user.name}</div>
              <div id="topRole" className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">{roleDisplay(user)}</div>
            </div>
          ) : null}
        </button>
      </div>
    </aside>
  );
}

export function ToastHost() {
  const { toastMsg, toastKey } = useUI();
  if (!toastMsg) return null;
  return (
    <div
      id="toast"
      role="status"
      key={toastKey}
      className="fixed bottom-5 right-5 z-50 rounded-xl bg-gray-900 dark:bg-zinc-100 text-white dark:text-gray-900 px-4 py-2.5 text-xs font-medium shadow-xl max-w-sm"
    >
      {toastMsg}
    </div>
  );
}

export function Greeting({ user }: { user: User }) {
  const { greetKey } = useSession();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (greetKey === 0) return;
    setShow(true);
    const t2 = window.setTimeout(() => setShow(false), 2800);
    return () => window.clearTimeout(t2);
  }, [greetKey]);
  if (!show) return null;
  const h = new Date().getHours();
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div
      id="greeting"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full bg-gray-900 dark:bg-zinc-800 text-white px-3.5 py-2 shadow-xl border border-white/10"
    >
      <Avatar name={user.name} photo={user.photo} size={26} fontSize={10} />
      <span className="text-xs font-semibold">{g}, {user.name.split(' ')[0]}</span>
    </div>
  );
}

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

function mark(text: string, q: string): string {
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}

export function Topbar({ user, onOpenMobileNav }: { user: User; onOpenMobileNav: () => void }) {
  const db = useDb();
  const { showView, setModal, view } = useUI();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const nav = navItemsFor(user, ICONS);
  const items = runSearch(db, user, nav.map((n) => ({ key: n.key, label: n.label })), q);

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
  const activeLabel = nav.find((n) => n.key === view)?.label ?? 'Dashboard';
  const todayLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <header className="top">
      <div className="top-left">
        <button type="button" className="mobile-menu-btn" aria-label="Open menu" onClick={onOpenMobileNav}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <div>
          <h1 id="pageTitle">{activeLabel}</h1>
          <div className="crumb">
            <span>{todayLabel}</span>
            <span className="crumb-sep">·</span>
            <b>{roleDisplay(user)}</b>
          </div>
        </div>
      </div>
      <div className="topright">
        <div className="searchwrap" ref={searchRef}>
          <label className="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input
              id="globalSearch" type="search" placeholder="Search staff, requests..." role="combobox"
              aria-expanded={open} aria-controls="searchPop" autoComplete="off" value={q}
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
            <kbd className="search-kbd">/</kbd>
          </label>
          {open && q.trim() ? (
            <div id="searchPop" className="searchpop open" role="listbox" aria-label="Search results">
              {!items.length ? (
                <div className="srow muted">No results for &quot;{q.slice(0, 60)}&quot;</div>
              ) : (
                (() => {
                  let last = '';
                  return items.map((it, i) => {
                    const grp = it.grp !== last ? ((last = it.grp), (<div className="sgrp" key={'g' + it.grp}>{it.grp}</div>)) : null;
                    return (
                      <div key={it.kind + it.id}>
                        {grp}
                        <div className={'srow' + (i === hi ? ' sel' : '')} role="option" onClick={() => openItem(it)}>
                          <div>
                            <b dangerouslySetInnerHTML={{ __html: mark(it.title, q.toLowerCase().trim()) }} /><br />
                            <span className="muted" dangerouslySetInnerHTML={{ __html: mark(it.sub, q.toLowerCase().trim()) }} />
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()
              )}
            </div>
          ) : null}
        </div>
        <div ref={bellRef} style={{ position: 'relative' }}>
          <button
            className="sq" id="bellBtn" aria-label="Notifications"
            onClick={(e) => {
              e.stopPropagation();
              setBellOpen((v) => !v);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a2 2 0 003 0" /></svg>
            <span className="dotn" id="bellCount" style={{ display: unread.length ? 'grid' : 'none' }}>{unread.length}</span>
          </button>
          {bellOpen ? (
            <div className="notifpop open" id="notifPop">
              <div className="row" style={{ padding: '6px 10px 8px' }}>
                <b>Notifications</b>
                <button className="x" aria-label="Close" onClick={() => setBellOpen(false)}>×</button>
              </div>
              {mine.map((n) => (
                <div
                  key={n.id} className={'n' + (n.read ? '' : ' unread')}
                  {...(n.link ? { 'data-nlink': n.id, style: { cursor: 'pointer' } } : {})}
                  onClick={() => {
                    if (!n.link) return;
                    const d = getDb();
                    const t = d.notifications.find((x) => x.id === n.id);
                    if (t) t.read = true;
                    saveDb();
                    setBellOpen(false);
                    const l = n.link?.leaveId != null ? d.leaves.find((x) => x.id === n.link?.leaveId) : undefined;
                    if (n.link?.view) {
                      showView(n.link.view as ViewKey, l ? l.id : undefined);
                    }
                  }}
                >
                  <b>{n.title}</b><br />{n.body}<br /><span className="muted">{fmt(n.at)}</span>
                </div>
              ))}
              {!mine.length ? <div className="n muted">No notifications.</div> : null}
              <button
                className="btn ghost" style={{ width: '100%', marginTop: 8 }}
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
              </button>
            </div>
          ) : null}
        </div>
        <button type="button" className="user" onClick={() => setModal({ name: 'staff', id: user.id })}>
          <Avatar name={user.name} photo={user.photo} id="topAvatar" />
          <div className="user-meta">
            <strong id="topName">{user.name}</strong>
            <small id="topRole">{roleDisplay(user)}</small>
          </div>
        </button>
      </div>
    </header>
  );
}

export function Sidebar({
  user,
  collapsed,
  onToggle,
  onNavigate,
}: {
  user: User;
  collapsed: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const { showView, view } = useUI();
  const nav = navItemsFor(user, ICONS);
  return (
    <aside id="sidebar" className={collapsed ? 'collapsed' : ''}>
      <div className="brand">
        <div className="brand-row">
          <div className="brand-logo" onClick={() => { showView('dashboard'); onNavigate(); }} style={{ cursor: 'pointer' }}>
            <img className="brand-full" src="/assets/logo/logo-full.svg" alt="JB Farms Limited" />
            <img className="brand-jb" src="/assets/logo/logo-mark.svg" alt="JB Farms" />
          </div>
          <button
            type="button"
            className="rail-toggle"
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {collapsed
                ? <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16M13 10l2 2-2 2" /></>
                : <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16M15 10l-2 2 2 2" /></>}
            </svg>
          </button>
        </div>
        <small>LEAVE MANAGEMENT</small>
      </div>
      <nav id="nav" aria-label="Main navigation">
        {nav.map((n) => (
          <button
            key={n.key}
            className={'nav' + (view === n.key ? ' on' : '')}
            data-nav={n.key}
            title={collapsed ? n.label : undefined}
            aria-label={n.label}
            onClick={() => {
              showView(n.key);
              onNavigate();
            }}
          >
            <Icon svg={n.icon} />
            <span className="nav-label">{n.label}</span>
            {n.badge ? <span className="badge">{n.badge}</span> : null}
          </button>
        ))}
      </nav>
    </aside>
  );
}

export function ToastHost() {
  const { toastMsg, toastKey } = useUI();
  return (
    <div id="toast" role="status" className={toastMsg ? 'show' : ''} key={toastKey}>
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
    const t2 = window.setTimeout(() => setShow(false), 3200);
    return () => window.clearTimeout(t2);
  }, [greetKey]);
  const h = new Date().getHours();
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const sub =
    user.isGM || user.role === 'HR_MANAGER'
      ? 'Here is the full JB Farms leave picture for today.'
      : user.role === 'SUPERVISOR' || user.role === 'MANAGER'
        ? 'Your team queue and who is off today are ready.'
        : user.role === 'HR_OFFICER'
          ? 'Imports, records and reports are ready for today.'
          : 'Your balances and applications are up to date.';
  return (
    <div id="greeting" aria-live="polite" className={show ? 'show' : ''}>
      <Avatar name={user.name} photo={user.photo} className="greet-ic" id="greetIc" />
      <div>
        <strong id="greetTitle">{g}, {user.name.split(' ')[0]}</strong>
        <p id="greetSub">{sub}</p>
      </div>
    </div>
  );
}

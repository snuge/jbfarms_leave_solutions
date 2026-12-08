import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/store';
import type { ViewKey } from '../app/store';
import { runGlobalSearch, viewForLeave } from '../lib/search';
import type { SearchItem } from '../lib/search';
import { canDecide as canDecideFn } from '../lib/workflow';
import { fmt } from '../lib/dates';
import { initials } from '../lib/avatar';
import { openStaffInfoContent } from './staffInfo';
import { ROLE_LABELS } from '../lib/config';

const VIEW_LABELS: Record<string, string> = {
  dashboard: 'Leave Management',
  apply: 'Apply for Leave',
  myapps: 'My Applications',
  calendar: 'Calendar',
  approvals: 'Approvals',
  team: 'Team',
  employees: 'Employees',
  departments: 'Departments',
  leavetypes: 'Leave Types',
  holidays: 'Holidays',
  allapps: 'All Applications',
  reports: 'Reports',
  settings: 'Settings',
};

export default function Topbar() {
  const { db, currentUser, view, showView, commit } = useApp();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<SearchItem[]>([]);
  const [hi, setHi] = useState(-1);
  const [open, setOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [staffId, setStaffId] = useState<number | null>(null);
  const timer = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentUser) return;
    if (timer.current) window.clearTimeout(timer.current);
    if (!q.trim()) {
      setItems([]);
      setHi(-1);
      setOpen(false);
      return;
    }
    timer.current = window.setTimeout(() => {
      const res = runGlobalSearch(
        db,
        currentUser,
        Object.entries(VIEW_LABELS).map(([key, label]) => ({ key, label })),
        (id) => canDecideFn(db, db.leaves.find((l) => l.id === id)!, currentUser),
        q,
      );
      setItems(res);
      setHi(res.length ? 0 : -1);
      setOpen(true);
    }, 150);
  }, [q, db, currentUser]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest || (!t.closest('.searchwrap') && !t.closest('#searchPop'))) setOpen(false);
      if (!t.closest || (!t.closest('#notifPop') && !t.closest('#bellBtn'))) setBellOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if ((e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        document.getElementById('globalSearch')?.focus();
      }
    };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!currentUser) return null;
  // Legacy sets the title to "Leave Management" on dashboard but the crumb to
  // the nav label ("Dashboard"); other views use their own label for both.
  const label = VIEW_LABELS[view] || 'Leave Management';
  const crumb = view === 'dashboard' ? 'Dashboard' : label;
  const mine = db.notifications.filter((n) => n.userId === currentUser.id).slice(-10).reverse();
  const unread = db.notifications.filter((n) => n.userId === currentUser.id && !n.read).length;

  const openItem = (it: SearchItem) => {
    setOpen(false);
    setQ('');
    if (it.kind === 'page') {
      showView(it.id as ViewKey);
      return;
    }
    if (it.kind === 'person') {
      setStaffId(it.id as number);
      return;
    }
    const v = viewForLeave(db, currentUser, (id) => canDecideFn(db, db.leaves.find((l) => l.id === id)!, currentUser), it.id as number);
    showView(v as ViewKey);
    window.setTimeout(() => {
      const el = document.querySelector('[data-detail="' + it.id + '"]');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        (el as HTMLElement).style.outline = '2px solid #1fb69e';
        (el as HTMLElement).style.borderRadius = '8px';
        window.setTimeout(() => {
          (el as HTMLElement).style.outline = '';
        }, 2600);
      }
    }, 350);
  };

  let lastGrp = '';
  return (
    <div className="top">
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <div>
          <h1 id="pageTitle">{view === 'dashboard' ? 'Leave Management' : label}</h1>
          <div className="crumb">
            <b>Dashboard</b> <span>/ <span id="crumbPage">{crumb}</span></span>
          </div>
        </div>
      </div>
      <div className="topright">
        <div className="searchwrap" style={{ position: 'relative' }} ref={wrapRef}>
          <label className="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              id="globalSearch"
              type="search"
              placeholder="Search anything ( / )"
              role="combobox"
              aria-expanded={open}
              aria-controls="searchPop"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (!items.length) return;
                  setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const it = items[hi] || items[0];
                  if (it) openItem(it);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
            />
          </label>
          <div id="searchPop" className={'searchpop' + (open ? ' open' : '')} role="listbox" aria-label="Search results">
            {open &&
              (items.length === 0 ? (
                <div className="srow muted">No results for &quot;{q.slice(0, 60)}&quot;</div>
              ) : (
                items.map((it, i) => {
                  const grp = it.grp !== lastGrp ? ((lastGrp = it.grp), <div className="sgrp">{it.grp}</div>) : null;
                  return (
                    <div key={it.grp + '-' + i}>
                      {grp}
                      <div className={'srow' + (i === hi ? ' sel' : '')} role="option" onClick={() => openItem(it)}>
                        <div>
                          <b dangerouslySetInnerHTML={{ __html: highlight(it.title, q) }} />
                          <br />
                          <span className="muted" dangerouslySetInnerHTML={{ __html: highlight(it.sub, q) }} />
                        </div>
                      </div>
                    </div>
                  );
                })
              ))}
          </div>
        </div>
        <div style={{ position: 'relative' }}>
          <button className="sq" id="bellBtn" aria-label="Notifications" onClick={(e) => { e.stopPropagation(); setBellOpen((o) => !o); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a2 2 0 003 0" />
            </svg>
            <span className="dotn" id="bellCount" style={{ display: unread ? 'grid' : 'none' }}>
              {unread}
            </span>
          </button>
          <div className={'notifpop' + (bellOpen ? ' open' : '')} id="notifPop" style={{ padding: 6 }}>
            <div className="row" style={{ padding: '6px 10px' }}>
              <b>Notifications</b>
              <button className="x" aria-label="Close" onClick={(e) => { e.stopPropagation(); setBellOpen(false); }}>
                ×
              </button>
            </div>
            {mine.map((n) => (
              <div
                key={String(n.id)}
                className={'n' + (n.read ? '' : ' unread')}
                style={n.link ? { cursor: 'pointer' } : undefined}
                onClick={() => {
                  if (!n.link) return;
                  commit((d) => {
                    const x = d.notifications.find((v) => v.id === n.id);
                    if (x) x.read = true;
                  });
                  setBellOpen(false);
                  showView(n.link.view as ViewKey);
                  if (n.link.leaveId != null) {
                    const lid = n.link.leaveId;
                    window.setTimeout(() => {
                      const el = document.querySelector('[data-detail="' + lid + '"]');
                      if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        (el as HTMLElement).style.outline = '2px solid #1fb69e';
                        (el as HTMLElement).style.borderRadius = '8px';
                        window.setTimeout(() => {
                          (el as HTMLElement).style.outline = '';
                        }, 2600);
                      }
                    }, 350);
                  }
                }}
              >
                <b>{n.title}</b>
                <br />
                {n.body}
                <br />
                <span className="muted">{fmt(n.at)}</span>
              </div>
            ))}
            {!mine.length && <div className="n muted">No notifications.</div>}
            <button
              className="btn ghost"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                commit((d) => {
                  d.notifications.forEach((x) => {
                    if (x.userId === currentUser.id) x.read = true;
                  });
                });
                setBellOpen(false);
              }}
            >
              Mark all read
            </button>
          </div>
        </div>
        <div className="user" onClick={() => setStaffId(currentUser.id)} style={{ cursor: 'pointer' }}>
          <div className="avatar" id="topAvatar">
            {initials(currentUser.name)}
          </div>
          <div>
            <strong id="topName">{currentUser.name}</strong>
            <small id="topRole">
              {(ROLE_LABELS[currentUser.role] || currentUser.role.replace('_', ' ')) + ' • ' + (currentUser.dept || '')}
            </small>
          </div>
        </div>
      </div>
      {staffId != null && (
        <div className="dlg-backdrop" onClick={() => setStaffId(null)}>
          <div className="pad" onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, maxWidth: 560, margin: '8vh auto', padding: 22 }}>
            <div className="row">
              <h2 style={{ fontSize: 16 }}>Staff info</h2>
              <button className="x" aria-label="Close" onClick={() => setStaffId(null)}>
                ×
              </button>
            </div>
            <div dangerouslySetInnerHTML={{ __html: openStaffInfoContent(db, staffId) }} />
          </div>
        </div>
      )}
    </div>
  );
}

function highlight(text: string, needle: string): string {
  const n = String(needle || '').toLowerCase();
  const t = String(text ?? '');
  const escTx = t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  if (!n) return escTx;
  const i = t.toLowerCase().indexOf(n);
  if (i < 0) return escTx;
  const e = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  return e(t.slice(0, i)) + '<mark>' + e(t.slice(i, i + n.length)) + '</mark>' + e(t.slice(i + n.length));
}

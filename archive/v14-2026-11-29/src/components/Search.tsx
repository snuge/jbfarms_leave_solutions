import { useEffect, useRef, useState } from 'react';
import { searchAll, type SearchItem } from '../lib/search.ts';
import { VIEW_LABELS, type ViewKey } from './SideNav.tsx';
import { SEARCH_ICON } from './icons.tsx';
import type { Database, LeaveRecord, User } from '../store/types.ts';

function highlight(text: string, q: string): (string | JSX.Element)[] {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (!q || i < 0) return [text];
  return [
    text.slice(0, i),
    <mark key="m">
      {text.slice(i, i + q.length)}
    </mark>,
    text.slice(i + q.length),
  ];
}

/** Exact v13 global search: label.search + #searchPop, arrows/Enter/Esc, / shortcut. */
export function GlobalSearch({
  db,
  user,
  onOpenLeave,
  onOpenPerson,
  onGo,
}: {
  db: Database;
  user: User;
  onOpenLeave: (l: LeaveRecord) => void;
  onOpenPerson: (id: number) => void;
  onGo: (v: ViewKey) => void;
}): JSX.Element {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const pages = (Object.keys(VIEW_LABELS) as ViewKey[])
    .filter((v) => !(v === 'activity' || v === 'letters'))
    .map((v) => ({ view: v, label: VIEW_LABELS[v] }));
  const trimmed = q.trim();
  const items: SearchItem[] = trimmed ? searchAll(trimmed, user, db.users, db.leaves, pages) : [];
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const tag = (document.activeElement?.tagName ?? '').toUpperCase();
      if ((e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        document.getElementById('globalSearch')?.focus();
      }
    };
    const onClick = (e: MouseEvent): void => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setQ('');
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, []);

  const open = trimmed.length > 0;
  const active = items.length ? items[Math.max(0, Math.min(hi, items.length - 1))] : null;

  const pick = (it: SearchItem): void => {
    setQ('');
    if (it.kind === 'page') onGo(it.id as ViewKey);
    else if (it.kind === 'person') onOpenPerson(Number(it.id));
    else {
      const l = db.leaves.find((x) => x.id === it.id);
      if (l) onOpenLeave(l);
    }
  };

  let lastGroup = '';
  return (
    <div className="searchwrap" style={{ position: 'relative' }} ref={boxRef}>
      <label className="search">
        {SEARCH_ICON}
        <input
          id="globalSearch"
          type="search"
          placeholder="Search anything ( / )"
          role="combobox"
          aria-expanded={open}
          aria-controls="searchPop"
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setHi(0);
          }}
          onKeyDown={(e) => {
            if (!items.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (active) pick(active);
            } else if (e.key === 'Escape') {
              setQ('');
            }
          }}
        />
      </label>
      <div id="searchPop" className={`searchpop${open ? ' open' : ''}`} role="listbox" aria-label="Search results">
        {open
          ? items.length === 0
            ? <div className="srow muted">No results for “{trimmed.slice(0, 60)}”</div>
            : items.map((it, i) => {
                const head = it.group !== lastGroup ? <div className="sgrp">{it.group}</div> : null;
                lastGroup = it.group;
                return (
                  <div key={`${it.group}-${it.kind}-${it.id}`}>
                    {head}
                    <div className={`srow${i === hi ? ' sel' : ''}`} role="option" aria-selected={i === hi} onClick={() => pick(it)}>
                      <div>
                        <b>{highlight(it.title, trimmed)}</b>
                        <br />
                        <span className="muted">{highlight(it.sub, trimmed)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
          : null}
      </div>
    </div>
  );
}

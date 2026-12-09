import { useState } from 'react';
import { iso, personColor } from '../lib/core';
import { approvedOn, isHoliday, useDb, userById } from '../lib/db';

export interface CalState {
  cursor: Date;
  setCursor: (d: Date) => void;
  selected: string;
  setSelected: (s: string) => void;
}

export function useCalState(): CalState {
  const now = new Date();
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selected, setSelected] = useState(() => iso(now));
  return { cursor, setCursor, selected, setSelected };
}

export function MonthCal({ cal, idp, detailId }: { cal: CalState; idp: string; detailId: boolean }) {
  const db = useDb();
  const { cursor, setCursor, selected, setSelected } = cal;
  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1).getDay();
  const num = new Date(y, m + 1, 0).getDate();
  const prevNum = new Date(y, m, 0).getDate();
  const cells: { key: string; label: number; dim?: boolean; date?: string }[] = [];
  for (let i = first - 1; i >= 0; i--) cells.push({ key: `p${i}`, label: prevNum - i, dim: true });
  for (let d = 1; d <= num; d++) {
    const s = iso(new Date(y, m, d));
    cells.push({ key: s, label: d, date: s });
  }
  const trail = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= trail; d++) cells.push({ key: `n${d}`, label: d, dim: true });
  const today = iso(new Date());

  const list = db.leaves.filter((l) => l.status !== 'Rejected' && l.status !== 'Cancelled' && l.start <= selected && l.end >= selected);
  const holName = db.holidays.find((h) => h.date === selected)?.name;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 id={idp + 'Title'} className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">
          {cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </h2>
        <div className="flex items-center gap-1">
          <button
            aria-label="Previous month"
            onClick={() => setCursor(new Date(y, m - 1, 1))}
            className="w-7 h-7 rounded-lg border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-gray-600 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800 grid place-items-center text-sm"
          >
            ‹
          </button>
          <button
            aria-label="Next month"
            onClick={() => setCursor(new Date(y, m + 1, 1))}
            className="w-7 h-7 rounded-lg border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-gray-600 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800 grid place-items-center text-sm"
          >
            ›
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-gray-400 dark:text-zinc-500 mb-2">
        <span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span>
      </div>

      <div className="grid grid-cols-7 gap-1 place-items-center" id={idp}>
        {cells.map((c) => {
          if (c.dim || !c.date) {
            return <button key={c.key} disabled className="w-9 h-9 rounded-full text-xs text-gray-300 dark:text-zinc-700">{c.label}</button>;
          }
          const s = c.date;
          const on = approvedOn(s);
          const hol = isHoliday(s);
          const ids: number[] = [];
          on.forEach((l) => {
            if (!ids.includes(l.userId)) ids.push(l.userId);
          });
          const names = ids.slice(0, 5).map((id) => userById(id)?.name || '').join(', ');
          const isSel = s === selected;
          const isToday = s === today;
          const cls = isSel
            ? 'bg-[#046a38] text-white font-semibold shadow-sm'
            : hol
              ? 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400 font-semibold'
              : on.length
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold'
                : 'text-gray-700 dark:text-zinc-200 hover:bg-gray-100 dark:hover:bg-zinc-800';
          return (
            <button
              key={c.key}
              data-day={s}
              title={names || undefined}
              onClick={() => setSelected(s)}
              className={`w-9 h-9 rounded-full text-xs flex flex-col items-center justify-center gap-0.5 transition-colors ${cls} ${isToday && !isSel ? 'ring-1 ring-[#046a38]' : ''}`}
            >
              <span>{c.label}</span>
              <span className="flex gap-0.5 min-h-[4px]">
                {ids.slice(0, 3).map((id) => (
                  <i key={id} className="w-1 h-1 rounded-full block" style={{ background: isSel ? '#fff' : personColor(id) }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-3 pt-3 border-t border-gray-100 dark:border-zinc-800 text-[11px] text-gray-500 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />Leave</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-red-500 inline-block" />Holiday</span>
        <button
          type="button"
          title="Jump to today"
          onClick={() => {
            const t = new Date();
            setCursor(new Date(t.getFullYear(), t.getMonth(), 1));
            setSelected(iso(t));
          }}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-semibold text-gray-700 dark:text-zinc-200 hover:bg-emerald-50 dark:hover:bg-zinc-800 hover:text-[#046a38] transition-colors"
        >
          <i className="w-2 h-2 rounded-full border border-[#046a38] inline-block" />Today
        </button>
      </div>

      {detailId ? (
        <div id={idp + 'Detail'} className="mt-3 text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">
          <div className="font-semibold text-gray-900 dark:text-gray-100">
            {new Date(selected + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
            {holName ? ` · ${holName}` : ''}
          </div>
          {list.length ? (
            <div className="mt-1 flex flex-col gap-1">
              {list.map((l) => (
                <div key={l.id} className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: personColor(l.userId) }} />
                  <span className="truncate">{userById(l.userId)?.name || ''} — {l.type} ({l.status})</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-0.5">No leave on this day.</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

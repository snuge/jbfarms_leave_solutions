// Shared month calendar grid + selected-day detail, ported from renderCalInto().
import { fmt, iso, todayISO } from '../lib/dates';
import { approvedOn } from '../lib/charts';
import { personColor } from '../lib/v13';
import { userById } from '../lib/utils';
import type { DB } from '../lib/types';

export function dayDetailHTML(db: DB, selected: string): string {
  const list = db.leaves.filter(
    (l) => l.status !== 'Rejected' && l.status !== 'Cancelled' && l.start <= selected && l.end >= selected,
  );
  const holName = db.holidays.find((h) => h.date === selected)?.name;
  return (
    `<strong style="color:#1c2a24">${fmt(selected)}</strong>${holName ? ' · ' + holName : ''}<br>` +
    (list.length
      ? list
          .map(
            (l) =>
              `<span class="ddot" style="background:${personColor(l.userId)};display:inline-block;vertical-align:-1px;margin-right:4px"></span>${userById(db, l.userId)?.name || ''} — ${l.type} (${l.status})`,
          )
          .join('<br>')
      : 'No leave on this day.')
  );
}

export default function CalendarGrid({
  db,
  cursor,
  selected,
  onCursor,
  onSelect,
  titleId,
  calId,
}: {
  db: DB;
  cursor: Date;
  selected: string;
  onCursor: (d: Date) => void;
  onSelect: (iso: string) => void;
  titleId: string;
  calId: string;
}) {
  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1).getDay();
  const num = new Date(y, m + 1, 0).getDate();
  const prevNum = new Date(y, m, 0).getDate();
  const cells: { key: string; label: number; cls: string; title?: string; day?: string }[] = [];
  for (let i = first - 1; i >= 0; i--) cells.push({ key: 'p' + i, label: prevNum - i, cls: 'day dim' });
  for (let d = 1; d <= num; d++) {
    const s = iso(new Date(y, m, d));
    const list = approvedOn(db, s);
    const hol = db.holidays.some((h) => h.date === s);
    const ids: number[] = [];
    list.forEach((l) => {
      if (!ids.includes(l.userId)) ids.push(l.userId);
    });
    const names = ids.slice(0, 5).map((id) => userById(db, id)?.name || '');
    cells.push({
      key: s,
      label: d,
      day: s,
      cls: 'day' + (hol ? ' hol' : list.length ? ' leave' : '') + (s === selected ? ' sel' : '') + (s === todayISO() ? ' today' : ''),
      title: names.length ? names.join(', ') : undefined,
    });
  }
  const trail = (7 - ((first + num) % 7)) % 7;
  for (let d = 1; d <= trail; d++) cells.push({ key: 'n' + d, label: d, cls: 'day dim' });

  const shift = (delta: number) => {
    const c = new Date(cursor);
    c.setMonth(c.getMonth() + delta);
    onCursor(new Date(c.getFullYear(), c.getMonth(), 1));
  };

  return (
    <>
      <div className="row">
        <h2
          id={titleId}
          dangerouslySetInnerHTML={{
            __html:
              cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) +
              ' <span style="color:#8a9a91;font-size:12px">▾</span>',
          }}
        />
        <div className="calnav">
          <button aria-label="Previous month" onClick={() => shift(-1)}>
            ‹
          </button>
          <button aria-label="Next month" onClick={() => shift(1)}>
            ›
          </button>
        </div>
      </div>
      <div className="cal-head">
        <span>S</span>
        <span>M</span>
        <span>T</span>
        <span>W</span>
        <span>T</span>
        <span>F</span>
        <span>S</span>
      </div>
      <div className="cal" id={calId}>
        {cells.map((c) =>
          c.day ? (
            <button key={c.key} className={c.cls} data-day={c.day} title={c.title} onClick={() => onSelect(c.day!)}>
              {c.label}
              <span className="ddots">
                {ids3(db, c.day).map((id) => (
                  <i key={id} className="ddot" style={{ background: personColor(id) }} />
                ))}
                {ids3(db, c.day).length > 3 ? <i className="ddot more" /> : null}
              </span>
            </button>
          ) : (
            <button key={c.key} className={c.cls} disabled>
              {c.label}
            </button>
          ),
        )}
      </div>
    </>
  );
}

function ids3(db: DB, s: string): number[] {
  const ids: number[] = [];
  approvedOn(db, s).forEach((l) => {
    if (!ids.includes(l.userId)) ids.push(l.userId);
  });
  return ids.slice(0, 3);
}

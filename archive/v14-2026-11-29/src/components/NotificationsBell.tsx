import { useEffect, useState } from 'react';
import { formatDate } from '../lib/dates.ts';
import { useDb } from '../store/DbContext.tsx';
import { BELL_ICON } from './icons.tsx';

/** Exact v13 bell: .sq + .dotn + .notifpop with .n rows, mark-all-read, X. */
export function NotificationsBell({
  userId,
  onOpen,
}: {
  userId: number;
  onOpen?: (leaveId: number) => void;
}): JSX.Element {
  const { db, markRead, update } = useDb();
  const [open, setOpen] = useState(false);
  const mine = db.notifications.filter((n) => n.userId === userId).slice(-10).reverse();
  const unread = db.notifications.filter((n) => n.userId === userId && !n.read).length;

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent): void => {
      const t = e.target as HTMLElement;
      if (!t.closest('#notifPop') && !t.closest('#bellBtn')) setOpen(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [open ]);

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        className="sq"
        id="bellBtn"
        aria-label="Notifications"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {BELL_ICON}
        <span className="dotn" id="bellCount" style={{ display: unread ? undefined : 'none' }}>
          {unread}
        </span>
      </button>
      <div className={`notifpop${open ? ' open' : ''}`} id="notifPop">
        {open ? (
          <>
            <div className="row" style={{ padding: '6px 10px' }}>
              <b>Notifications</b>
              <button
                type="button"
                className="x"
                id="notifX"
                aria-label="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                }}
              >
                ×
              </button>
            </div>
            {mine.map((n) => (
              <div
                key={n.id}
                className={`n${n.read ? '' : ' unread'}`}
                {...(n.link ? { 'data-nlink': String(n.id), style: { cursor: 'pointer' } } : {})}
                onClick={() => {
                  if (!n.link) return;
                  markRead(n.id);
                  setOpen(false);
                  if (n.link.leaveId != null) onOpen?.(n.link.leaveId);
                }}
              >
                <b>{n.title}</b>
                <br />
                {n.body}
                <br />
                <span className="muted">{formatDate(n.at)}</span>
              </div>
            ))}
            {mine.length === 0 ? <div className="n muted">No notifications.</div> : null}
            <button
              type="button"
              className="btn ghost"
              id="markRead"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                update((d) => {
                  d.notifications.forEach((x) => {
                    if (x.userId === userId) x.read = true;
                  });
                });
                setOpen(false);
              }}
            >
              Mark all read
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

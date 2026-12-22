import { useState } from 'react';
import type { User } from '../types';
import { todayISO } from '../lib/core';
import { addHoliday, removeHoliday, useDb } from '../lib/db';
import { Badge, Button, Card, INPUT_CLS, PageHeader } from '../components/ui';
import { useUI } from '../state/ui';

export function Holidays({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const rows = [...db.holidays].sort((a, b) => a.date.localeCompare(b.date));
  const today = todayISO();

  return (
    <section id="view-holidays">
      <PageHeader
        title="Non-Working Days"
        subtitle="Excluded automatically from working-day calculations"
        actions={
          <form
            id="holForm"
            className="flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              const res = await addHoliday(user, date, name);
              setSaving(false);
              toast(res.message);
              if (res.ok) {
                setDate('');
                setName('');
              }
            }}
          >
            <input required type="date" name="date" disabled={saving} className={INPUT_CLS + ' w-36! py-1.5! text-xs!'} value={date} onChange={(e) => setDate(e.target.value)} />
            <input required name="name" disabled={saving} placeholder="Holiday name..." className={INPUT_CLS + ' w-44! py-1.5! text-xs!'} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="primary" disabled={saving}>+ Add</Button>
          </form>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5" id="holList">
        {rows.map((h) => {
          const dt = new Date(h.date + 'T00:00');
          const mon = dt.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
          const day = String(dt.getDate()).padStart(2, '0');
          const weekday = dt.toLocaleDateString('en-GB', { weekday: 'long' });
          const isPast = h.date < today;
          return (
            <Card key={h.date} className="flex items-center gap-3.5 p-4!">
              <div className="w-13 h-14 rounded-xl shrink-0 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 text-[#046a38] dark:text-emerald-400 flex flex-col items-center justify-center">
                <span className="text-[10px] font-bold tracking-wider">{mon}</span>
                <strong className="text-xl leading-tight font-bold tabular-nums">{day}</strong>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{h.name}</div>
                <div className="text-[11px] text-gray-500 dark:text-zinc-400">{weekday} · {dt.getFullYear()}</div>
                <div className="mt-1.5">
                  <Badge tone={isPast ? 'neutral' : 'green'}>{isPast ? 'Observed' : 'Upcoming'}</Badge>
                </div>
              </div>
              <button
                title="Remove holiday"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  const res = await removeHoliday(user, h.date, h.name);
                  setSaving(false);
                  toast(res.message);
                }}
                className="w-7 h-7 rounded-lg grid place-items-center text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15 text-xs shrink-0 disabled:opacity-40"
              >
                ✕
              </button>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

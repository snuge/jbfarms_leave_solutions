import { useState } from 'react';
import type { User } from '../types';
import { audit, getDb, saveDb, useDb } from '../lib/db';
import { Badge, Button, Card, INPUT_CLS, PageHeader, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

export function LeaveTypes({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#046a38');
  const [entitlement, setEntitlement] = useState('20');
  const [docRequired, setDocRequired] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const d = getDb();
    const v = { name, color, entitlement: +entitlement, docRequired };
    if (id) {
      const t = d.types.find((x) => x.id === +id);
      if (!t) return;
      const old = t.name;
      Object.assign(t, v);
      d.entitlements.forEach((en) => {
        if (en.type === old) en.type = v.name;
      });
      d.leaves.forEach((l) => {
        if (l.type === old) l.type = v.name;
      });
      audit(user, `Updated leave type ${v.name}`);
      toast('Leave type updated');
    } else {
      d.types.push({ id: Math.max(0, ...d.types.map((t) => t.id)) + 1, ...v, active: true });
      d.users.forEach((u) => d.entitlements.push({ userId: u.id, type: v.name, year: new Date().getFullYear(), days: v.entitlement }));
      audit(user, `Added leave type ${v.name}`);
      toast('Leave type added');
    }
    saveDb();
    setId('');
    setName('');
  }

  return (
    <section id="view-leavetypes">
      <PageHeader title="Entitlements & Rules" subtitle="Configure leave categories, annual caps, and document checks" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4" id="typeList">
          {db.types.map((t) => (
            <Card key={t.id} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: t.color }} />
                  <strong className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{t.name}</strong>
                </div>
                <Badge tone={t.active ? 'green' : 'neutral'}>{t.active ? 'Active' : 'Disabled'}</Badge>
              </div>
              <div className="text-xs text-gray-500 dark:text-zinc-400">
                <strong className="text-gray-900 dark:text-gray-100">{t.entitlement}d/yr</strong>
                {t.docRequired ? ' · Supporting doc required' : ' · No doc required'}
              </div>
              <div className="flex items-center gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800 mt-auto">
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setId(String(t.id));
                    setName(t.name);
                    setColor(t.color);
                    setEntitlement(String(t.entitlement));
                    setDocRequired(t.docRequired);
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => {
                    const d = getDb();
                    const x = d.types.find((y) => y.id === t.id);
                    if (x) {
                      x.active = !x.active;
                      audit(user, `${x.active ? 'Enabled' : 'Disabled'} leave type ${x.name}`);
                      saveDb();
                    }
                  }}
                >
                  {t.active ? 'Disable' : 'Enable'}
                </Button>
              </div>
            </Card>
          ))}
        </div>

        <Card className="lg:col-span-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">{id ? 'Edit leave type' : 'Add leave type'}</h3>
          <form id="typeForm" className="grid gap-4 mt-4" onSubmit={save}>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Name
              <input required name="name" className={INPUT_CLS} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
                Colour
                <input type="color" name="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-full h-10 rounded-xl border border-gray-200 dark:border-zinc-700 p-1 bg-white dark:bg-zinc-900 cursor-pointer" />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
                Default entitlement
                <select className={SELECT_CLS + ' w-full py-2.5!'} name="entitlement" value={entitlement} onChange={(e) => setEntitlement(e.target.value)}>
                  <option value="5">5 days</option>
                  <option value="10">10 days</option>
                  <option value="15">15 days</option>
                  <option value="20">20 days</option>
                  <option value="60">60 days</option>
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-zinc-300 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#046a38]" checked={docRequired} onChange={(e) => setDocRequired(e.target.checked)} />
              Supporting document required
            </label>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" variant="primary">Save type</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  const d = getDb();
                  const t = d.types.find((x) => x.name === name);
                  if (!t) {
                    toast('Save or select a type first.');
                    return;
                  }
                  d.users.filter((u) => u.active).forEach((u) => {
                    const en = d.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === new Date().getFullYear());
                    if (en) en.days = t.entitlement;
                    else d.entitlements.push({ userId: u.id, type: t.name, year: new Date().getFullYear(), days: t.entitlement });
                  });
                  audit(user, `Applied default entitlement for ${t.name}`);
                  saveDb();
                  toast('Default entitlement applied to all for ' + t.name);
                }}
              >
                Apply default to all
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </section>
  );
}

import { useState, type FormEvent } from 'react';
import type { User } from '../types';
import { syncLeaveTypeEntitlements, toggleLeaveType, upsertLeaveType, useDb } from '../lib/db';
import { Badge, Button, Card, INPUT_CLS, PageHeader, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

type GenderRule = 'all' | 'female' | 'male';

function gendersForRule(rule: GenderRule): Array<'Female' | 'Male' | ''> {
  if (rule === 'female') return ['Female'];
  if (rule === 'male') return ['Male'];
  return ['Female', 'Male', ''];
}

function ruleForGenders(g?: Array<'Female' | 'Male' | ''>): GenderRule {
  if (!g || !g.length) return 'all';
  if (g.length === 1 && g[0] === 'Female') return 'female';
  if (g.length === 1 && g[0] === 'Male') return 'male';
  return 'all';
}

export function LeaveTypes({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#046a38');
  const [entitlement, setEntitlement] = useState('10');
  const [docRequired, setDocRequired] = useState(false);
  const [genderRule, setGenderRule] = useState<GenderRule>('all');
  const [saving, setSaving] = useState(false);

  function resetForm() {
    setId('');
    setName('');
    setColor('#046a38');
    setEntitlement('10');
    setDocRequired(false);
    setGenderRule('all');
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      toast('Leave type name is required.');
      return;
    }
    const dup = db.types.find((t) => t.name.toLowerCase() === clean.toLowerCase() && String(t.id) !== id);
    if (dup) {
      toast('A leave type with that name already exists.');
      return;
    }
    const days = Math.max(1, Math.min(180, Math.floor(Number(entitlement) || 10)));
    setSaving(true);
    const res = await upsertLeaveType(user, {
      id: id ? Number(id) : null,
      name: clean,
      color,
      entitlement: days,
      docRequired,
      eligibleGenders: gendersForRule(genderRule),
    });
    setSaving(false);
    toast(res.message);
    if (res.ok) resetForm();
  }

  return (
    <section id="view-leavetypes">
      <PageHeader title="Entitlements & Rules" subtitle="Configure leave categories, annual caps, gender eligibility, and document checks" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4" id="typeList">
          {db.types.map((t) => {
            const gRule = ruleForGenders(t.eligibleGenders);
            return (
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
                  {gRule !== 'all' ? ` · ${gRule === 'female' ? 'Female staff' : 'Male staff'}` : ''}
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
                      setGenderRule(gRule);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="link"
                    size="sm"
                    disabled={saving}
                    onClick={async () => {
                      setSaving(true);
                      const res = await toggleLeaveType(user, t.id);
                      setSaving(false);
                      toast(res.message);
                    }}
                  >
                    {t.active ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>

        <Card className="lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">{id ? 'Edit leave type' : 'Add leave type'}</h3>
            {id ? <Button variant="link" size="sm" onClick={resetForm}>Cancel edit</Button> : null}
          </div>
          <form id="typeForm" className="grid gap-4 mt-4" onSubmit={(e) => void save(e)}>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Name
              <input required name="name" className={INPUT_CLS} value={name} onChange={(e) => setName(e.target.value)} disabled={saving} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
                Colour
                <input type="color" name="color" value={color} onChange={(e) => setColor(e.target.value)} disabled={saving} className="w-full h-10 rounded-xl border border-gray-200 dark:border-zinc-700 p-1 bg-white dark:bg-zinc-900 cursor-pointer" />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
                Default days / year
                <input
                  required
                  type="number"
                  min={1}
                  max={180}
                  name="entitlement"
                  className={INPUT_CLS}
                  value={entitlement}
                  onChange={(e) => setEntitlement(e.target.value)}
                  disabled={saving}
                />
              </label>
            </div>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Eligibility
              <select
                className={SELECT_CLS + ' w-full py-2.5!'}
                value={genderRule}
                onChange={(e) => setGenderRule(e.target.value as GenderRule)}
                disabled={saving}
              >
                <option value="all">All staff</option>
                <option value="female">Female staff only</option>
                <option value="male">Male staff only</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-zinc-300 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#046a38]" checked={docRequired} onChange={(e) => setDocRequired(e.target.checked)} disabled={saving} />
              Supporting document required
            </label>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving...' : 'Save type'}</Button>
              <Button
                type="button"
                variant="ghost"
                disabled={saving || !name.trim()}
                onClick={async () => {
                  const targetName = name.trim();
                  if (!db.types.some((x) => x.name === targetName)) {
                    toast('Save or select a type first.');
                    return;
                  }
                  setSaving(true);
                  const res = await syncLeaveTypeEntitlements(user, targetName);
                  setSaving(false);
                  toast(res.message);
                }}
              >
                Sync entitlements
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </section>
  );
}

import { useState } from 'react';
import type { User } from '../types';
import { annualNotice, fmt, stepLabel } from '../lib/core';
import { typeKeyForName } from '../lib/config';
import { balance, buildChainFor, deptSchedule, leaveEnd, nextWorkday, useDb, usedDays, workingDays } from '../lib/db';
import { eligibleLeaveTypes, eligibility } from '../lib/policy';
import { submitLeave } from '../lib/workflow';
import { Badge, Button, Card, INPUT_CLS, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

const DAY_PRESETS = [1, 2, 3, 5, 10];

export function Apply({ user }: { user: User }) {
  const db = useDb();
  const { toast, showView } = useUI();
  const enforceElig = db.settings?.policy?.enforceEligibility ?? true;
  const applyTypes = eligibleLeaveTypes(user, db.types, enforceElig);
  const [type, setType] = useState(applyTypes[0]?.name ?? 'Annual Leave');
  const [start, setStart] = useState('');
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  const [reliefId, setReliefId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const reliefCandidates = db.users.filter((u) => u.active && u.id !== user.id && u.dept === user.dept);
  const effectiveType = applyTypes.some((t) => t.name === type) ? type : (applyTypes[0]?.name ?? 'Annual Leave');
  const daysN = Math.floor(+days || 0);
  const end = start && daysN > 0 ? leaveEnd(start, daysN, user.dept) : '';
  const wd = start && end ? workingDays(start, end, user.dept) : 0;
  const back = start && end ? nextWorkday(end, user.dept) : '';
  const year = start ? Number(start.slice(0, 4)) || new Date().getFullYear() : new Date().getFullYear();
  const b = balance(user.id, effectiveType, year);
  const afterBal = Math.max(0, b.remaining - wd);
  const typeObj = db.types.find((x) => x.name === effectiveType);
  const tk = typeObj?.key || typeKeyForName(effectiveType);
  const elig = eligibility(user, tk, usedDays(user.id, 'Annual Leave', 'Approved', year), typeObj, enforceElig);
  const note = annualNotice(start, tk, db.settings?.policy?.annualNoticeDays ?? 14);
  const chainPreview = buildChainFor(user).chain;

  return (
    <section id="view-apply" className="max-w-5xl mx-auto">
      <form
        id="applyForm"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!start || !(daysN > 0)) {
            setErr('Select a start date and number of working days.');
            return;
          }
          const endDate = leaveEnd(start, daysN, user.dept);
          setSaving(true);
          setErr('');
          const r = await submitLeave({
            userId: user.id,
            type: effectiveType,
            start,
            end: endDate,
            reason,
            reliefOfficerId: reliefId ? Number(reliefId) : null,
            file,
          });
          setSaving(false);
          if (!r.ok) {
            setErr(r.message);
            return;
          }
          setReason('');
          setReliefId('');
          setFile(null);
          toast(r.message);
          showView('myapps', r.id);
        }}
      >
        {/* Left: Guided Form */}
        <Card className="lg:col-span-8 flex flex-col gap-5">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-gray-100 m-0">New Leave Request</h2>
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">
              Choose a leave category, pick your dates, and submit for approval.
            </p>
          </div>

          {/* Step 1: Visual Leave Type Selector */}
          <div>
            <div className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-2">1. Select leave category</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {applyTypes.map((t) => {
                const tb = balance(user.id, t.name, year);
                const active = effectiveType === t.name;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={saving}
                    onClick={() => setType(t.name)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-[#1b6546] bg-[#edf7f1] dark:bg-emerald-500/15 ring-2 ring-[#1b6546]/15'
                        : 'border-emerald-950/10 dark:border-white/10 bg-white dark:bg-white/[0.02] hover:border-[#1b6546]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                        <i className="w-2 h-2 rounded-full shrink-0" style={{ background: t.color }} />
                        <span className="truncate">{t.name.replace(' Leave', '')}</span>
                      </span>
                      {t.docRequired ? <span className="text-[10px] text-amber-600 font-semibold">Doc</span> : null}
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-zinc-400 mt-1 tabular-nums">
                      <strong className="text-gray-900 dark:text-gray-100">{tb.remaining}d</strong> of {tb.ent}d left
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Start Date & Quick Duration Presets */}
          <div>
            <div className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-2">2. Dates &amp; duration</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                Start date
                <input required type="date" name="start" className={INPUT_CLS} value={start} onChange={(e) => setStart(e.target.value)} disabled={saving} />
              </label>
              <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                Working days
                <input required type="number" name="days" min={1} max={180} placeholder="e.g. 3" className={INPUT_CLS} value={days} onChange={(e) => setDays(e.target.value)} disabled={saving} />
              </label>
              <label className="grid gap-1 text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                End date (auto)
                <input type="date" name="end" readOnly tabIndex={-1} className={INPUT_CLS + ' bg-[#f4f8f5]! dark:bg-white/[0.04]! text-gray-500! cursor-not-allowed!'} value={end} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              <span className="text-[11px] text-gray-400 mr-1">Quick pick:</span>
              {DAY_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={saving}
                  onClick={() => setDays(String(d))}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    daysN === d
                      ? 'bg-[#1b6546] text-white border-[#1b6546]'
                      : 'bg-white dark:bg-white/[0.03] text-gray-600 dark:text-zinc-300 border-emerald-950/10 dark:border-white/10 hover:border-[#1b6546]'
                  }`}
                >
                  {d} {d === 1 ? 'day' : 'days'}
                </button>
              ))}
            </div>
          </div>

          {/* Step 3: Reason & Supporting Document Dropzone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              3. Reason
              <textarea
                required
                name="reason"
                rows={3}
                disabled={saving}
                placeholder="Brief note for your manager..."
                className={INPUT_CLS}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-zinc-300">
                <span>4. Supporting document</span>
                <Badge tone={typeObj?.docRequired ? 'amber' : 'neutral'}>
                  {typeObj?.docRequired ? 'Required' : 'Optional'}
                </Badge>
              </div>
              <label className="flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-emerald-950/20 dark:border-white/15 bg-[#f7fbf8] dark:bg-white/[0.02] hover:border-[#1b6546] p-4 cursor-pointer transition-colors min-h-[84px]">
                <input
                  type="file"
                  name="doc"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="hidden"
                  disabled={saving}
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
                {file ? (
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1b6546] dark:text-emerald-400">
                    <span>📎 {file.name}</span>
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); setFile(null); }}
                      className="text-red-500 hover:underline text-[11px]"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-xs font-semibold text-gray-700 dark:text-zinc-200">Click to attach file</span>
                    <span className="text-[11px] text-gray-400 mt-0.5">PDF, JPG, or PNG · Max 5 MB</span>
                  </>
                )}
              </label>
            </div>
          </div>

          {/* Step 5: Optional Handover / Relief Officer */}
          {reliefCandidates.length ? (
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              <span>5. Handover / relief officer <span className="font-normal text-gray-400">(optional)</span></span>
              <select
                name="reliefOfficerId"
                className={SELECT_CLS + ' w-full py-2!'}
                value={reliefId}
                onChange={(e) => setReliefId(e.target.value)}
                disabled={saving}
              >
                <option value="">None selected</option>
                {reliefCandidates.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.title})</option>
                ))}
              </select>
            </label>
          ) : null}

          {err ? <p id="applyErr" className="text-xs font-medium text-red-600 m-0">{err}</p> : null}
        </Card>

        {/* Right: Live Request Summary & Approval Chain Preview */}
        <Card className="lg:col-span-4 flex flex-col gap-4 sticky top-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Request Summary</h3>
            <Badge tone="green">{deptSchedule(user.dept) === 'mon-sat' ? 'Mon–Sat' : 'Mon–Fri'}</Badge>
          </div>

          {/* Balance Impact */}
          <div className="rounded-xl bg-[#f4f9f5] dark:bg-white/[0.03] border border-emerald-950/[0.07] dark:border-white/[0.07] p-3.5">
            <div className="text-[11px] text-gray-500 dark:text-zinc-400">{effectiveType} balance ({year})</div>
            <div className="flex items-baseline justify-between mt-1">
              <div className="text-xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
                {wd > 0 ? `${afterBal}d` : `${b.remaining}d`}
              </div>
              <span className="text-[11px] text-gray-500 tabular-nums">
                {wd > 0 ? `${b.remaining}d → ${afterBal}d left` : `of ${b.ent}d annual`}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-emerald-950/10 dark:bg-white/10 mt-2 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1b6546] dark:bg-emerald-500 transition-all"
                style={{ width: `${b.ent ? Math.min(100, Math.round(((wd > 0 ? afterBal : b.remaining) / b.ent) * 100)) : 0}%` }}
              />
            </div>
          </div>

          {/* Schedule Breakdown */}
          <div className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06] text-xs">
            <div className="py-2 flex justify-between"><span className="text-gray-400">Start date</span><strong className="tabular-nums">{start ? fmt(start) : '—'}</strong></div>
            <div className="py-2 flex justify-between"><span className="text-gray-400">Last day</span><strong className="tabular-nums">{end ? fmt(end) : '—'}</strong></div>
            <div className="py-2 flex justify-between"><span className="text-gray-400">Working days</span><strong className="tabular-nums">{wd ? `${wd} day(s)` : '—'}</strong></div>
            <div className="py-2 flex justify-between"><span className="text-gray-400">Back at work</span><strong className="text-[#1b6546] dark:text-emerald-400 tabular-nums">{back ? fmt(back) : '—'}</strong></div>
          </div>

          {!elig.ok && elig.reason ? (
            <div className="rounded-xl bg-red-50 dark:bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-300 font-medium">
              Not eligible: {elig.reason}
            </div>
          ) : elig.unpaid ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
              {elig.reason}
            </div>
          ) : null}
          {note ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
              {note}
            </div>
          ) : null}

          {/* Approval Chain */}
          <div className="pt-2 border-t border-emerald-950/[0.07] dark:border-white/[0.07]">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-gray-400 mb-2">Approval Path</div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {chainPreview.map((st, idx) => (
                <span key={st + idx} className="inline-flex items-center gap-1.5">
                  <Badge tone="neutral">{idx + 1}. {stepLabel(st)}</Badge>
                  {idx < chainPreview.length - 1 ? <span className="text-gray-300">→</span> : null}
                </span>
              ))}
            </div>
          </div>

          <Button type="submit" variant="primary" disabled={saving} className="w-full py-2.5!">
            {saving ? 'Submitting...' : 'Submit Leave Request'}
          </Button>
        </Card>
      </form>
    </section>
  );
}

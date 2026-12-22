#!/usr/bin/env node
/**
 * Clean production bootstrap for a fresh JB Farms Supabase project.
 * Seeds ONLY real reference data (11 departments, 5 leave types, current-year
 * Nigerian public holidays, app_settings) and creates the initial real HR Manager
 * (JB1001) and General Manager (JB1002) accounts — with zero demo staff or demo leaves.
 *
 * Required env vars (or .env.supabase.local):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   INIT_HR_NAME      (e.g. "Adaeze Okafor")
 *   INIT_HR_EMAIL     (e.g. "hr@jbfarms.ng")
 *   INIT_GM_NAME      (e.g. "Adebayo Falana")
 *   INIT_GM_EMAIL     (e.g. "gm@jbfarms.ng")
 *   INIT_TEMP_PASSWORD (strong initial temp password; must_change_password = true)
 *
 * Usage:
 *   node supabase/bootstrap-prod.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    const k = trimmed.slice(0, idx).trim();
    const v = trimmed.slice(idx + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvFile(path.resolve('.env.supabase.local'));

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const INIT_HR_NAME = (process.env.INIT_HR_NAME || '').trim();
const INIT_HR_EMAIL = (process.env.INIT_HR_EMAIL || '').trim().toLowerCase();
const INIT_GM_NAME = (process.env.INIT_GM_NAME || '').trim();
const INIT_GM_EMAIL = (process.env.INIT_GM_EMAIL || '').trim().toLowerCase();
const INIT_TEMP_PASSWORD = process.env.INIT_TEMP_PASSWORD || '';

const missing = [];
if (!SUPABASE_URL) missing.push('SUPABASE_URL');
if (!SERVICE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
if (!INIT_HR_NAME) missing.push('INIT_HR_NAME');
if (!INIT_HR_EMAIL) missing.push('INIT_HR_EMAIL');
if (!INIT_GM_NAME) missing.push('INIT_GM_NAME');
if (!INIT_GM_EMAIL) missing.push('INIT_GM_EMAIL');
if (!INIT_TEMP_PASSWORD || INIT_TEMP_PASSWORD.length < 10) {
  missing.push('INIT_TEMP_PASSWORD (min 10 chars)');
}
if (missing.length) {
  console.error('Missing required production bootstrap variables:', missing.join(', '));
  process.exit(1);
}

const HEADERS = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

async function rest(endpoint, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    method: opts.method || 'GET',
    headers: { ...HEADERS, ...(opts.headers || {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`REST ${opts.method || 'GET'} ${endpoint} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

async function authAdmin(endpoint, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/${endpoint}`, {
    method: opts.method || 'GET',
    headers: { ...HEADERS, ...(opts.headers || {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`AUTH ${opts.method || 'GET'} ${endpoint} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const CC_BY_DEPT = {
  Mill: 'Mill Manager',
  Crushing: 'Crushing Manager',
  Plantations: 'Plantation Manager',
  Admin: 'Admin Manager',
  Security: 'CSO',
  Account: 'CFO',
  'QC/QA': 'QC/QA Manager',
  Store: 'Store Manager',
  'Kernel Recovery': 'Kernel Recovery Manager',
  Facility: 'Facility Manager',
  Workshop: 'Workshop Manager',
};

const LEAVE_TYPES = [
  { id: 1, key: 'annual', name: 'Annual Leave', color: '#0b4d36', entitlement: 20, doc_required: false, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 2, key: 'sick', name: 'Sick Leave', color: '#d97706', entitlement: 15, doc_required: true, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 3, key: 'casual', name: 'Casual Leave', color: '#64748b', entitlement: 5, doc_required: false, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 4, key: 'exam', name: 'Exam Leave', color: '#0369a1', entitlement: 10, doc_required: true, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 5, key: 'maternity', name: 'Maternity Leave', color: '#be185d', entitlement: 60, doc_required: true, eligible_genders: ['Female'], active: true },
];

async function findOrCreateAuthUser(email, reg, name) {
  const res = await authAdmin('users?page=1&per_page=200');
  const existing = (res?.users || []).find((u) => (u.email || '').toLowerCase() === email);
  if (existing) return existing.id;
  const created = await authAdmin('users', {
    method: 'POST',
    body: {
      email,
      password: INIT_TEMP_PASSWORD,
      email_confirm: true,
      user_metadata: { reg_number: reg, name },
    },
  });
  return created.id;
}

async function main() {
  const year = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);

  console.log('1/5 Seeding 11 departments...');
  await rest('departments?on_conflict=name', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: Object.entries(CC_BY_DEPT).map(([name, cc_title]) => ({
      name,
      cc_title,
      schedule: name === 'Security' ? 'mon-sat' : 'mon-fri',
    })),
  });

  console.log('2/5 Seeding 5 handbook leave types...');
  await rest('leave_types?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: LEAVE_TYPES,
  });

  console.log('3/5 Seeding public holidays & production app_settings...');
  const holidays = [
    ['01-01', "New Year's Day"],
    ['05-01', "Workers' Day"],
    ['06-12', 'Democracy Day'],
    ['10-01', 'Independence Day'],
    ['12-25', 'Christmas Day'],
    ['12-26', 'Boxing Day'],
  ].map(([md, name]) => ({ date: `${year}-${md}`, name }));

  await rest('holidays?on_conflict=date', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: holidays,
  });

  await rest('app_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: [
      {
        key: 'letter_config',
        value: {
          office_addr: '8, Okuwa Avenue off Okun-Owa Road, Odogbolu',
          sign_name: INIT_HR_NAME,
          sign_title: 'HR Manager',
        },
      },
      {
        key: 'policy_config',
        value: {
          annual_notice_days: 14,
          force_password_change_on_first_login: true,
          enforce_eligibility: true,
        },
      },
    ],
  });

  console.log('4/5 Provisioning initial HR Manager (JB1001) and General Manager (JB1002)...');
  const hrAuthId = await findOrCreateAuthUser(INIT_HR_EMAIL, 'JB1001', INIT_HR_NAME);
  const gmAuthId = await findOrCreateAuthUser(INIT_GM_EMAIL, 'JB1002', INIT_GM_NAME);

  await rest('profiles?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: [
      {
        id: 1,
        auth_user_id: hrAuthId,
        auth_email: INIT_HR_EMAIL,
        reg_number: 'JB1001',
        staff_id: 'EMP-0001',
        name: INIT_HR_NAME,
        email: INIT_HR_EMAIL,
        title: 'HR Manager',
        dept: 'Admin',
        role: 'HR_MANAGER',
        supervisor_id: null,
        is_gm: false,
        active: true,
        gender: '',
        employment_status: 'Confirmed',
        date_joined: today,
        annual_tier: 20,
        must_change_password: true,
      },
      {
        id: 2,
        auth_user_id: gmAuthId,
        auth_email: INIT_GM_EMAIL,
        reg_number: 'JB1002',
        staff_id: 'EMP-0002',
        name: INIT_GM_NAME,
        email: INIT_GM_EMAIL,
        title: 'General Manager',
        dept: 'Admin',
        role: 'MANAGER',
        supervisor_id: null,
        is_gm: true,
        active: true,
        gender: '',
        employment_status: 'Confirmed',
        date_joined: today,
        annual_tier: 20,
        must_change_password: true,
      },
    ],
  });

  await rest('profiles?id=eq.1', {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: { supervisor_id: 2 },
  });

  const entitlements = [1, 2].flatMap((uid) =>
    LEAVE_TYPES.map((t) => ({
      user_id: uid,
      leave_type_name: t.name,
      year,
      days: t.entitlement,
    })),
  );
  await rest('entitlements?on_conflict=user_id,leave_type_name,year', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: entitlements,
  });

  console.log('5/5 Syncing identity sequences and writing genesis audit entry...');
  const existingAudit = await rest('audit_log?select=id&limit=1');
  if (!existingAudit?.length) {
    await rest('audit_log', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: [{ at: today, actor: 'System', action: 'Production workspace bootstrapped for JB Farms Limited', ref: 'bootstrap', dept: 'Admin' }],
    });
  }
  await rest('rpc/sync_identity_sequences', { method: 'POST', body: {} });

  console.log('Production bootstrap complete. Sign in as JB1001 or JB1002 to rotate passwords and import staff.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

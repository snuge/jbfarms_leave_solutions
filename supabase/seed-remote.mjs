#!/usr/bin/env node
/**
 * Idempotent Supabase remote seeder for JB Farms Leave Management.
 * Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.supabase.local
 * (or process.env) and seeds departments, leave types, holidays, app_settings,
 * 59 Supabase Auth accounts + profiles, yearly entitlements, initial leaves,
 * notifications, and audit entry.
 *
 * Usage: node supabase/seed-remote.mjs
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
const DEFAULT_PASSWORD = process.env.DEFAULT_STAFF_PASSWORD || 'password';

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (set env vars or .env.supabase.local).');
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
  if (!res.ok) {
    throw new Error(`REST ${opts.method || 'GET'} ${endpoint} -> ${res.status}: ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function authAdmin(endpoint, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/${endpoint}`, {
    method: opts.method || 'GET',
    headers: { ...HEADERS, ...(opts.headers || {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`AUTH ${opts.method || 'GET'} ${endpoint} -> ${res.status}: ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayISO() {
  return isoDate(new Date());
}
function offset(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDate(d);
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

const SEED_TYPES = [
  { id: 1, key: 'annual', name: 'Annual Leave', color: '#0b4d36', entitlement: 20, doc_required: false, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 2, key: 'sick', name: 'Sick Leave', color: '#2bbfa4', entitlement: 15, doc_required: true, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 3, key: 'casual', name: 'Casual Leave', color: '#c9d1cb', entitlement: 5, doc_required: false, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 4, key: 'exam', name: 'Exam Leave', color: '#0369a1', entitlement: 10, doc_required: true, eligible_genders: ['Female', 'Male', ''], active: true },
  { id: 5, key: 'maternity', name: 'Maternity Leave', color: '#be185d', entitlement: 60, doc_required: true, eligible_genders: ['Female'], active: true },
];

const SEED_USERS = [
  { id: 1, name: 'Adaeze Okafor', email: 'hr@jbfarms.ng', title: 'HR Manager', dept: 'Admin', role: 'HR_MANAGER', supervisorId: 59, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2019-03-10', annualTier: 20, staffId: 'EMP-0001' },
  { id: 2, name: 'Ibrahim Musa', email: 'admin.manager@jbfarms.ng', title: 'Admin Manager', dept: 'Admin', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-02-01', annualTier: 20, staffId: 'EMP-0002' },
  { id: 3, name: 'Ngozi Obi', email: 'ngozi@jbfarms.ng', title: 'Admin Supervisor', dept: 'Admin', role: 'SUPERVISOR', supervisorId: 2, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2026-06-01', annualTier: 10, staffId: 'EMP-0003' },
  { id: 4, name: 'Kemi Alabi', email: 'kemi@jbfarms.ng', title: 'Admin Assistant', dept: 'Admin', role: 'EMPLOYEE', supervisorId: 3, active: true, gender: 'Female', employmentStatus: 'Probation', dateJoined: '2026-09-01', annualTier: 10, staffId: 'EMP-0004' },
  { id: 5, name: 'Seun Ogunleye', email: 'seun@jbfarms.ng', title: 'Front Desk Officer', dept: 'Admin', role: 'EMPLOYEE', supervisorId: 3, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2023-04-01', annualTier: 10, staffId: 'EMP-0005' },
  { id: 6, name: 'Grace Nwosu', email: 'grace@jbfarms.ng', title: 'Records Officer', dept: 'Admin', role: 'EMPLOYEE', supervisorId: 3, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-08-01', annualTier: 15, staffId: 'EMP-0006' },
  { id: 7, name: 'Mia Torres', email: 'hr.officer1@jbfarms.ng', title: 'HR Officer', dept: 'Admin', role: 'HR_OFFICER', supervisorId: 1, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-05-01', annualTier: 15, staffId: 'EMP-0007' },
  { id: 8, name: 'Halima Sani', email: 'hr.officer2@jbfarms.ng', title: 'HR Officer', dept: 'Admin', role: 'HR_OFFICER', supervisorId: 1, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2023-04-01', annualTier: 10, staffId: 'EMP-0008' },
  { id: 9, name: 'Olumide Bakare', email: 'mill.manager@jbfarms.ng', title: 'Mill Manager', dept: 'Mill', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2019-06-01', annualTier: 20, staffId: 'EMP-0009' },
  { id: 10, name: 'Bola Adeyemi', email: 'supervisor.ops@jbfarms.ng', title: 'Mill Supervisor', dept: 'Mill', role: 'SUPERVISOR', supervisorId: 9, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-05-01', annualTier: 20, staffId: 'EMP-0010' },
  { id: 11, name: 'Tunde Alabi', email: 'tunde@jbfarms.ng', title: 'Field Officer', dept: 'Mill', role: 'EMPLOYEE', supervisorId: 10, active: true, gender: 'Male', employmentStatus: 'Probation', dateJoined: '2026-09-01', annualTier: 10, staffId: 'EMP-0011' },
  { id: 12, name: 'Daniel Cheung', email: 'daniel@jbfarms.ng', title: 'Compliance Specialist', dept: 'Mill', role: 'EMPLOYEE', supervisorId: 10, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-03-01', annualTier: 10, staffId: 'EMP-0012' },
  { id: 13, name: 'Funke Adeyemi', email: 'funke@jbfarms.ng', title: 'Mill Operator', dept: 'Mill', role: 'EMPLOYEE', supervisorId: 10, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2022-09-01', annualTier: 15, staffId: 'EMP-0013' },
  { id: 14, name: 'Tobi Falana', email: 'crushing.manager@jbfarms.ng', title: 'Crushing Manager', dept: 'Crushing', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-03-01', annualTier: 15, staffId: 'EMP-0014' },
  { id: 15, name: 'Jacob Yuen', email: 'crushing.supervisor@jbfarms.ng', title: 'Crushing Supervisor', dept: 'Crushing', role: 'SUPERVISOR', supervisorId: 14, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-04-01', annualTier: 10, staffId: 'EMP-0015' },
  { id: 16, name: 'Aisha Kano', email: 'aisha@jbfarms.ng', title: 'Crushing Operator', dept: 'Crushing', role: 'EMPLOYEE', supervisorId: 15, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-07-01', annualTier: 15, staffId: 'EMP-0016' },
  { id: 17, name: 'Yusuf Abdullahi', email: 'yusuf@jbfarms.ng', title: 'Machine Minder', dept: 'Crushing', role: 'EMPLOYEE', supervisorId: 15, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2023-02-01', annualTier: 10, staffId: 'EMP-0017' },
  { id: 18, name: 'Blessing Udeh', email: 'blessing@jbfarms.ng', title: 'Quality Checker', dept: 'Crushing', role: 'EMPLOYEE', supervisorId: 15, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2024-05-01', annualTier: 10, staffId: 'EMP-0018' },
  { id: 19, name: 'Chiamaka Obi', email: 'plantations.manager@jbfarms.ng', title: 'Plantation Manager', dept: 'Plantations', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2019-11-01', annualTier: 20, staffId: 'EMP-0019' },
  { id: 20, name: 'Chidi Nwosu', email: 'supervisor.agr@jbfarms.ng', title: 'Plantation Supervisor', dept: 'Plantations', role: 'SUPERVISOR', supervisorId: 19, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2021-02-15', annualTier: 15, staffId: 'EMP-0020' },
  { id: 21, name: 'Emeka Udeh', email: 'emeka@jbfarms.ng', title: 'Livestock Officer', dept: 'Plantations', role: 'EMPLOYEE', supervisorId: 20, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2021-11-01', annualTier: 15, staffId: 'EMP-0021' },
  { id: 22, name: 'Nnamdi Eze', email: 'nnamdi@jbfarms.ng', title: 'Field Assistant', dept: 'Plantations', role: 'EMPLOYEE', supervisorId: 20, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-02-01', annualTier: 10, staffId: 'EMP-0022' },
  { id: 23, name: 'Peter Ebere', email: 'peter@jbfarms.ng', title: 'Nursery Officer', dept: 'Plantations', role: 'EMPLOYEE', supervisorId: 20, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2023-08-01', annualTier: 10, staffId: 'EMP-0023' },
  { id: 24, name: 'Haruna Bello', email: 'security.manager@jbfarms.ng', title: 'CSO', dept: 'Security', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2019-04-01', annualTier: 20, staffId: 'EMP-0024' },
  { id: 25, name: 'Sani Musa', email: 'security.supervisor@jbfarms.ng', title: 'Security Supervisor', dept: 'Security', role: 'SUPERVISOR', supervisorId: 24, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-08-01', annualTier: 10, staffId: 'EMP-0025' },
  { id: 26, name: 'Musa Ibrahim', email: 'musa.ibrahim@jbfarms.ng', title: 'Security Officer', dept: 'Security', role: 'EMPLOYEE', supervisorId: 25, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2021-01-01', annualTier: 10, staffId: 'EMP-0026' },
  { id: 27, name: 'Dayo Oyekan', email: 'dayo@jbfarms.ng', title: 'Security Officer', dept: 'Security', role: 'EMPLOYEE', supervisorId: 25, active: true, gender: 'Male', employmentStatus: 'Probation', dateJoined: '2026-10-01', annualTier: 10, staffId: 'EMP-0027' },
  { id: 28, name: 'Esther Danjuma', email: 'esther@jbfarms.ng', title: 'Security Officer', dept: 'Security', role: 'EMPLOYEE', supervisorId: 25, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2022-06-01', annualTier: 15, staffId: 'EMP-0028' },
  { id: 29, name: 'Chuka Okonkwo', email: 'account.manager@jbfarms.ng', title: 'CFO', dept: 'Account', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2019-09-01', annualTier: 20, staffId: 'EMP-0029' },
  { id: 30, name: 'Fatima Bello', email: 'account.supervisor@jbfarms.ng', title: 'Accounts Supervisor', dept: 'Account', role: 'SUPERVISOR', supervisorId: 29, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2020-01-15', annualTier: 20, staffId: 'EMP-0030' },
  { id: 31, name: 'Farah Nabila', email: 'farah@jbfarms.ng', title: 'Experience Lead', dept: 'Account', role: 'EMPLOYEE', supervisorId: 30, active: true, gender: 'Female', employmentStatus: 'Contract', dateJoined: '2025-10-01', annualTier: 10, staffId: 'EMP-0031' },
  { id: 32, name: 'Nkechi Amaechi', email: 'nkechi@jbfarms.ng', title: 'Accounts Officer', dept: 'Account', role: 'EMPLOYEE', supervisorId: 30, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-12-01', annualTier: 15, staffId: 'EMP-0032' },
  { id: 33, name: 'Femi Ajayi', email: 'femi@jbfarms.ng', title: 'Cashier', dept: 'Account', role: 'EMPLOYEE', supervisorId: 30, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2023-03-01', annualTier: 10, staffId: 'EMP-0033' },
  { id: 34, name: 'Efua Mensah', email: 'qcqa.manager@jbfarms.ng', title: 'QC/QA Manager', dept: 'QC/QA', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2018-07-01', annualTier: 20, staffId: 'EMP-0034' },
  { id: 35, name: 'Kofi Asante', email: 'qcqa.supervisor@jbfarms.ng', title: 'QC Supervisor', dept: 'QC/QA', role: 'SUPERVISOR', supervisorId: 34, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-10-01', annualTier: 15, staffId: 'EMP-0035' },
  { id: 36, name: 'Amara Eze', email: 'amara@jbfarms.ng', title: 'Lab Analyst', dept: 'QC/QA', role: 'EMPLOYEE', supervisorId: 35, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-08-01', annualTier: 15, staffId: 'EMP-0036' },
  { id: 37, name: 'Sara Kim', email: 'sara@jbfarms.ng', title: 'Quality Officer', dept: 'QC/QA', role: 'EMPLOYEE', supervisorId: 35, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2022-07-01', annualTier: 15, staffId: 'EMP-0037' },
  { id: 38, name: 'Zainab Bello', email: 'zainab@jbfarms.ng', title: 'Lab Assistant', dept: 'QC/QA', role: 'EMPLOYEE', supervisorId: 35, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2026-06-01', annualTier: 10, staffId: 'EMP-0038' },
  { id: 39, name: 'Kelechi Iheanacho', email: 'store.manager@jbfarms.ng', title: 'Store Manager', dept: 'Store', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-01-01', annualTier: 15, staffId: 'EMP-0039' },
  { id: 40, name: 'Ruth Adebayo', email: 'store.supervisor@jbfarms.ng', title: 'Store Supervisor', dept: 'Store', role: 'SUPERVISOR', supervisorId: 39, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-03-01', annualTier: 10, staffId: 'EMP-0040' },
  { id: 41, name: 'Paul Osei', email: 'paul@jbfarms.ng', title: 'Storekeeper', dept: 'Store', role: 'EMPLOYEE', supervisorId: 40, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-11-01', annualTier: 10, staffId: 'EMP-0041' },
  { id: 42, name: 'Anna Eze', email: 'anna@jbfarms.ng', title: 'Store Assistant', dept: 'Store', role: 'EMPLOYEE', supervisorId: 40, active: true, gender: 'Female', employmentStatus: 'Probation', dateJoined: '2026-08-01', annualTier: 10, staffId: 'EMP-0042' },
  { id: 43, name: 'Mark Uche', email: 'mark@jbfarms.ng', title: 'Store Assistant', dept: 'Store', role: 'EMPLOYEE', supervisorId: 40, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2023-05-01', annualTier: 10, staffId: 'EMP-0043' },
  { id: 44, name: 'Sunday Akpan', email: 'kernel.manager@jbfarms.ng', title: 'Kernel Recovery Manager', dept: 'Kernel Recovery', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2019-12-01', annualTier: 20, staffId: 'EMP-0044' },
  { id: 45, name: 'Joy Okafor', email: 'kernel.supervisor@jbfarms.ng', title: 'Kernel Supervisor', dept: 'Kernel Recovery', role: 'SUPERVISOR', supervisorId: 44, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-06-01', annualTier: 15, staffId: 'EMP-0045' },
  { id: 46, name: 'Emmanuel Nwachukwu', email: 'emmanuel@jbfarms.ng', title: 'Recovery Operator', dept: 'Kernel Recovery', role: 'EMPLOYEE', supervisorId: 45, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-01-01', annualTier: 10, staffId: 'EMP-0046' },
  { id: 47, name: 'Patience Edo', email: 'patience@jbfarms.ng', title: 'Recovery Assistant', dept: 'Kernel Recovery', role: 'EMPLOYEE', supervisorId: 45, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2023-09-01', annualTier: 10, staffId: 'EMP-0047' },
  { id: 48, name: 'Victor Osagie', email: 'victor@jbfarms.ng', title: 'Recovery Assistant', dept: 'Kernel Recovery', role: 'EMPLOYEE', supervisorId: 45, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2024-01-01', annualTier: 10, staffId: 'EMP-0048' },
  { id: 49, name: 'Gabriel Osho', email: 'facility.manager@jbfarms.ng', title: 'Facility Manager', dept: 'Facility', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-07-01', annualTier: 15, staffId: 'EMP-0049' },
  { id: 50, name: 'Hope Williams', email: 'facility.supervisor@jbfarms.ng', title: 'Facility Supervisor', dept: 'Facility', role: 'SUPERVISOR', supervisorId: 49, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-09-01', annualTier: 10, staffId: 'EMP-0050' },
  { id: 51, name: 'Samuel Kalu', email: 'samuel@jbfarms.ng', title: 'Technician', dept: 'Facility', role: 'EMPLOYEE', supervisorId: 50, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-05-01', annualTier: 10, staffId: 'EMP-0051' },
  { id: 52, name: 'Maryam Lawal', email: 'maryam@jbfarms.ng', title: 'Cleaner', dept: 'Facility', role: 'EMPLOYEE', supervisorId: 50, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2022-05-01', annualTier: 15, staffId: 'EMP-0052' },
  { id: 53, name: 'John Adeyemi', email: 'john.adeyemi@jbfarms.ng', title: 'Driver', dept: 'Facility', role: 'EMPLOYEE', supervisorId: 50, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2023-01-01', annualTier: 10, staffId: 'EMP-0053' },
  { id: 54, name: 'Felix Obeng', email: 'workshop.manager@jbfarms.ng', title: 'Workshop Manager', dept: 'Workshop', role: 'MANAGER', supervisorId: 1, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2019-05-01', annualTier: 20, staffId: 'EMP-0054' },
  { id: 55, name: 'Diana Asuquo', email: 'workshop.supervisor@jbfarms.ng', title: 'Workshop Supervisor', dept: 'Workshop', role: 'SUPERVISOR', supervisorId: 54, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-04-01', annualTier: 15, staffId: 'EMP-0055' },
  { id: 56, name: 'Andrew Bassey', email: 'andrew@jbfarms.ng', title: 'Mechanic', dept: 'Workshop', role: 'EMPLOYEE', supervisorId: 55, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2022-08-01', annualTier: 10, staffId: 'EMP-0056' },
  { id: 57, name: 'Comfort Etim', email: 'comfort@jbfarms.ng', title: 'Welder', dept: 'Workshop', role: 'EMPLOYEE', supervisorId: 55, active: true, gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2023-07-01', annualTier: 10, staffId: 'EMP-0057' },
  { id: 58, name: 'David Udo', email: 'david@jbfarms.ng', title: 'Apprentice', dept: 'Workshop', role: 'EMPLOYEE', supervisorId: 55, active: true, gender: 'Male', employmentStatus: 'Probation', dateJoined: '2026-11-01', annualTier: 10, staffId: 'EMP-0058' },
  { id: 59, name: 'Adebayo Falana', email: 'gm@jbfarms.ng', title: 'General Manager', dept: 'Admin', role: 'MANAGER', supervisorId: null, isGM: true, active: true, gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2018-01-15', annualTier: 20, staffId: 'EMP-0059' },
];

async function main() {
  const year = new Date().getFullYear();

  console.log('1/7 Seeding departments...');
  await rest('departments?on_conflict=name', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: Object.entries(CC_BY_DEPT).map(([name, cc_title]) => ({
      name,
      cc_title,
      schedule: name === 'Security' ? 'mon-sat' : 'mon-fri',
    })),
  });

  console.log('2/7 Seeding leave types...');
  await rest('leave_types?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: SEED_TYPES,
  });

  console.log('3/7 Seeding public holidays & app_settings...');
  const holidays = [
    ['01-01', "New Year's Day"], ['04-03', 'Good Friday'], ['04-06', 'Easter Monday'],
    ['05-01', "Workers' Day"], ['05-27', 'Democracy Day (observed)'], ['06-12', 'Democracy Day'],
    ['10-01', 'Independence Day'], ['12-25', 'Christmas Day'], ['12-26', 'Boxing Day'],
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
          sign_name: 'Adaeze Okafor',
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

  console.log('4/7 Provisioning 59 Supabase Auth users & profiles...');
  const existingAuthUsers = new Map();
  let page = 1;
  while (true) {
    const res = await authAdmin(`users?page=${page}&per_page=200`);
    const batch = res?.users || [];
    for (const u of batch) {
      if (u.email) existingAuthUsers.set(u.email.toLowerCase(), u.id);
    }
    if (batch.length < 200) break;
    page++;
  }

  // First pass: upsert profiles without supervisor_id (avoids FK ordering cycle between id=1 and id=59)
  const profileRows = [];
  for (const u of SEED_USERS) {
    const reg = `JB${1000 + u.id}`;
    const authEmail = u.email.toLowerCase();
    let authUid = existingAuthUsers.get(authEmail);
    if (!authUid) {
      const created = await authAdmin('users', {
        method: 'POST',
        body: {
          email: authEmail,
          password: DEFAULT_PASSWORD,
          email_confirm: true,
          user_metadata: { reg_number: reg, name: u.name },
        },
      });
      authUid = created.id;
      existingAuthUsers.set(authEmail, authUid);
    }
    profileRows.push({
      id: u.id,
      auth_user_id: authUid,
      auth_email: authEmail,
      reg_number: reg,
      staff_id: u.staffId,
      name: u.name,
      email: authEmail,
      title: u.title,
      dept: u.dept,
      role: u.role,
      supervisor_id: null,
      is_gm: Boolean(u.isGM),
      active: u.active,
      gender: u.gender,
      employment_status: u.employmentStatus,
      date_joined: u.dateJoined,
      annual_tier: u.annualTier,
      prefs: { sound: true },
      must_change_password: true,
    });
  }

  await rest('profiles?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: profileRows,
  });

  // Second pass: set supervisor_id links now that all 59 rows exist
  for (const u of SEED_USERS) {
    if (u.supervisorId != null) {
      await rest(`profiles?id=eq.${u.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: { supervisor_id: u.supervisorId },
      });
    }
  }

  console.log('5/7 Seeding yearly entitlements (295 rows)...');
  const entRows = SEED_USERS.flatMap((u) =>
    SEED_TYPES.map((t) => ({
      user_id: u.id,
      leave_type_name: t.name,
      year,
      days: t.key === 'annual' ? u.annualTier : t.entitlement,
    })),
  );
  await rest('entitlements?on_conflict=user_id,leave_type_name,year', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: entRows,
  });

  console.log('6/7 Seeding initial leave requests and notifications (if empty)...');
  const existingLeaves = await rest('leaves?select=id&limit=1');
  if (!existingLeaves?.length) {
    const STD = ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'];
    const tr = (step, userId, name, title, action, at, comment = '') => ({ step, userId, name, title, action, at, comment });
    const mk = (id, userId, type, start, end, status, extra = {}) => ({
      id,
      user_id: userId,
      type,
      start_date: start,
      end_date: end,
      reason: extra.reason || '—',
      submit_date: extra.submit || offset(-6),
      status,
      comment: extra.comment || '',
      decided_by: extra.decidedBy ?? null,
      decided_at: extra.decidedAt ?? null,
      doc_name: extra.doc || '',
      doc_path: '',
      chain: extra.chain || STD,
      stage: extra.stage ?? 0,
      trail: extra.trail || [],
    });

    const leaves = [
      mk(1, 11, 'Annual Leave', offset(2), offset(4), 'Pending', { reason: 'Family trip', submit: offset(-1), chain: STD, stage: 0 }),
      mk(2, 13, 'Sick Leave', offset(1), offset(1), 'Pending', { reason: 'Feeling unwell', doc: 'medical-note.pdf', chain: STD, stage: 1, trail: [tr('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offset(-1))] }),
      mk(3, 16, 'Annual Leave', offset(5), offset(9), 'Pending', { reason: 'Family event', chain: STD, stage: 2, trail: [tr('SUPERVISOR', 15, 'Jacob Yuen', 'Crushing Supervisor', 'Approved', offset(-2)), tr('MANAGER', 14, 'Tobi Falana', 'Crushing Manager', 'Approved', offset(-1))] }),
      mk(4, 36, 'Sick Leave', offset(0), offset(1), 'Approved', { reason: "Doctor's note attached", doc: 'medical-note.pdf', decidedBy: 1, decidedAt: offset(-1), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 35, 'Kofi Asante', 'QC Supervisor', 'Approved', offset(-4)), tr('MANAGER', 34, 'Efua Mensah', 'QC/QA Manager', 'Approved', offset(-3)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-1))] }),
      mk(5, 12, 'Annual Leave', offset(-2), offset(0), 'Approved', { reason: 'Personal retreat', decidedBy: 1, decidedAt: offset(-1), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offset(-4)), tr('MANAGER', 9, 'Olumide Bakare', 'Mill Manager', 'Approved', offset(-3)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-1))] }),
      mk(6, 11, 'Casual Leave', offset(-9), offset(-9), 'Approved', { reason: 'Errand', decidedBy: 1, decidedAt: offset(-8), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offset(-10)), tr('MANAGER', 9, 'Olumide Bakare', 'Mill Manager', 'Approved', offset(-9)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-8))] }),
      mk(7, 10, 'Annual Leave', offset(7), offset(9), 'Pending', { reason: 'Rest break', submit: offset(-1), chain: ['MANAGER', 'HR_MANAGER'], stage: 0 }),
      mk(8, 9, 'Annual Leave', offset(10), offset(12), 'Pending', { reason: 'Family ceremony', submit: offset(-1), chain: ['HR_MANAGER'], stage: 0 }),
      mk(9, 7, 'Annual Leave', offset(5), offset(6), 'Pending', { reason: 'Short break', submit: offset(-1), chain: ['HR_MANAGER'], stage: 0 }),
      mk(10, 1, 'Annual Leave', offset(14), offset(16), 'Pending', { reason: 'Annual vacation', submit: offset(-1), chain: ['GM'], stage: 0 }),
      mk(11, 31, 'Exam Leave', offset(-5), offset(-5), 'Rejected', { reason: 'Study leave', comment: 'Please attach your exam timetable and reapply.', decidedBy: 30, decidedAt: offset(-4), doc: 'timetable.pdf', chain: STD, stage: 0, trail: [tr('SUPERVISOR', 30, 'Fatima Bello', 'Accounts Supervisor', 'Rejected', offset(-4), 'Please attach your exam timetable and reapply.')] }),
      mk(12, 32, 'Casual Leave', offset(-6), offset(-6), 'Approved', { reason: 'Personal errand', decidedBy: 1, decidedAt: offset(-5), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 30, 'Fatima Bello', 'Accounts Supervisor', 'Approved', offset(-7)), tr('MANAGER', 29, 'Chuka Okonkwo', 'CFO', 'Approved', offset(-6)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-5))] }),
      mk(13, 25, 'Annual Leave', offset(-4), offset(-2), 'Cancelled', { reason: 'Travel plans changed', chain: ['MANAGER', 'HR_MANAGER'], stage: 0, trail: [] }),
    ];

    await rest('leaves', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: leaves,
    });

    const notifications = [
      { user_id: 1, title: 'Final approval needed', body: 'Olumide Bakare (Mill Manager) applied for Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 9, name: 'Olumide Bakare', title: 'Mill Manager' }, link: { view: 'approvals', leaveId: 8 } },
      { user_id: 1, title: 'Final approval needed', body: 'Aisha Kano (Crushing Operator) applied for Annual Leave. Jacob Yuen (Supervisor) and Tobi Falana (Manager) approved. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 16, name: 'Aisha Kano', title: 'Crushing Operator' }, link: { view: 'approvals', leaveId: 3 } },
      { user_id: 10, title: 'New team leave request', body: 'Tunde Alabi submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 11, name: 'Tunde Alabi', title: 'Field Officer' }, link: { view: 'approvals', leaveId: 1 } },
      { user_id: 9, title: 'Approval needed', body: 'Funke Adeyemi (Mill Operator) applied for Sick Leave. Bola Adeyemi (Mill Supervisor) approved. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 13, name: 'Funke Adeyemi', title: 'Mill Operator' }, link: { view: 'approvals', leaveId: 2 } },
      { user_id: 9, title: 'Approval needed', body: 'Bola Adeyemi (Mill Supervisor) submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 10, name: 'Bola Adeyemi', title: 'Mill Supervisor' }, link: { view: 'approvals', leaveId: 7 } },
      { user_id: 11, title: 'Fully approved', body: 'Adaeze Okafor (HR Manager) gave final approval. Approved by: Bola Adeyemi (Supervisor), Olumide Bakare (Manager), Adaeze Okafor (HR Manager).', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'myapps', leaveId: 6 } },
      { user_id: 36, title: 'Fully approved', body: 'Adaeze Okafor (HR Manager) gave final approval for your Sick Leave.', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'myapps', leaveId: 4 } },
      { user_id: 7, title: 'Ready to record/file', body: 'Daniel Cheung Annual Leave fully approved. Ready to record and file.', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'allapps', leaveId: 5 } },
      { user_id: 59, title: 'Approval needed', body: 'Adaeze Okafor (HR Manager) submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'approvals', leaveId: 10 } },
      { user_id: 16, title: 'Approved by manager', body: 'Tobi Falana (Crushing Manager) approved your Annual Leave. Next: HR Manager.', at: todayISO(), read: false, actor: { id: 14, name: 'Tobi Falana', title: 'Crushing Manager' }, link: { view: 'myapps', leaveId: 3 } },
    ];
    await rest('notifications', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: notifications,
    });
  }

  console.log('7/7 Recording initial audit entry & syncing identity sequences...');
  const existingAudit = await rest('audit_log?select=id&limit=1');
  if (!existingAudit?.length) {
    await rest('audit_log', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: {
        actor: 'System',
        action: 'Leave system initialized for JB Farms Limited (59 staff accounts)',
        ref: 'seed',
        dept: 'Admin',
      },
    });
  }

  await rest('rpc/sync_identity_sequences', {
    method: 'POST',
    body: {},
  });

  console.log('Seed completed cleanly: 11 departments, 5 leave types, 9 holidays, 59 staff auth+profiles, 295 entitlements, sequences synced.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

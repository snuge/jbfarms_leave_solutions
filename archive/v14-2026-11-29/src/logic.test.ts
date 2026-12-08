import { describe, expect, it } from 'vitest';
import { normalizeReg, isValidReg, regForId } from './lib/reg.ts';
import { computeBalance } from './lib/balance.ts';
import { ledgerHash, shaHex, hashPassword } from './lib/hash.ts';
import { personColor, personHue } from './lib/colors.ts';
import { countWorkingDays, leaveEnd, monthsOfService } from './lib/dates.ts';
import { checkEligibility, eligibleTypeKeys, entitlementFor } from './policy/leavePolicy.ts';
import { buildChain, canDecide, chainForRole, stageApprover } from './policy/approvalChain.ts';
import { mapRows, parseCsv, roleKey, validateRows } from './lib/csvImport.ts';
import { canViewDoc, docError } from './lib/docs.ts';
import { scopeLeaves, teamIdsFor } from './lib/search.ts';
import { buildSeedDatabase } from './data/seed.ts';
import { letterFor } from './pages/LettersPage.tsx';
import type { LeaveRecord, User } from './store/types.ts';

const emp = (over: Partial<User> = {}): User => ({
  id: 11,
  name: 'Tunde Alabi',
  email: 'tunde@jbfarms.ng',
  title: 'Field Officer',
  dept: 'Mill',
  role: 'EMPLOYEE',
  supervisorId: 10,
  active: true,
  gender: 'Male',
  employmentStatus: 'Probation',
  dateJoined: '2026-09-01',
  annualTier: 10,
  staffId: 'EMP-0011',
  photo: null,
  prefs: { sound: true },
  reg_number: 'JB1011',
  passwordHash: hashPassword('password'),
  must_change_password: true,
  ...over,
});

describe('reg numbers', () => {
  it('normalizes and validates', () => {
    expect(normalizeReg(' jb1847 ')).toBe('JB1847');
    expect(isValidReg('JB1847')).toBe(true);
    expect(isValidReg('hr@jbfarms.ng')).toBe(false);
    expect(regForId(1)).toBe('JB1001');
  });
});

describe('balance single source', () => {
  it('deducts pending and never goes negative', () => {
    expect(computeBalance(15, 20, 0).remaining).toBe(0);
    expect(computeBalance(15, 10, 3).remaining).toBe(2);
    expect(computeBalance(20, 0, 0).remaining).toBe(20);
  });

  it('fixes the 20-on-15 class: display uses pending-aware figure', () => {
    const b = computeBalance(15, 10, 5);
    expect(b.remaining).toBe(0);
  });
});

describe('ledger chain', () => {
  it('links entries deterministically', () => {
    const h1 = ledgerHash('GENESIS', 'a');
    const h2 = ledgerHash(h1, 'b');
    expect(h1).not.toBe(h2);
    expect(shaHex('x')).toBe(shaHex('x'));
  });
});

describe('person colors', () => {
  it('is deterministic and distinct', () => {
    expect(personColor(3)).toBe(personColor(3));
    expect(personHue(1)).not.toBe(personHue(2));
    expect(personColor(7)).toMatch(/^hsl\(\d+, 55%, 42%\)$/);
  });
});

describe('working days', () => {
  it('skips Sundays and holidays', () => {
    const holidays = new Set(['2026-12-25']);
    expect(countWorkingDays('2026-12-25', '2026-12-25', 'Mill', holidays)).toBe(0);
    expect(countWorkingDays('2026-12-26', '2026-12-26', 'Mill', holidays)).toBe(0);
  });

  it('computes leave end from the central rule', () => {
    const end = leaveEnd('2026-11-30', 3, 'Mill', new Set());
    expect(end > '2026-11-30').toBe(true);
  });
});

describe('policy', () => {
  it('tiers annual entitlement with default 10', () => {
    expect(entitlementFor(emp({ annualTier: 20 }), 'annual')).toBe(20);
    expect(entitlementFor(emp({ annualTier: 99 }), 'annual')).toBe(10);
  });

  it('hides maternity from male accounts but keeps it for female', () => {
    expect(eligibleTypeKeys(emp({ gender: 'Male' }))).not.toContain('maternity');
    expect(eligibleTypeKeys(emp({ gender: 'Female' }))).toContain('maternity');
  });

  it('rejects maternity for men and marks unpaid under 12 months', () => {
    expect(checkEligibility(emp({ gender: 'Male' }), 'maternity', 0, 24).ok).toBe(false);
    const junior = checkEligibility(emp({ gender: 'Female', employmentStatus: 'Confirmed' }), 'maternity', 0, 3);
    expect(junior.ok).toBe(true);
    expect(junior.unpaid).toBe(true);
  });

  it('blocks casual while annual days remain for confirmed staff', () => {
    const r = checkEligibility(emp({ gender: 'Male', employmentStatus: 'Confirmed' }), 'casual', 2, 24);
    expect(r.ok).toBe(false);
  });

  it('counts months of service', () => {
    expect(monthsOfService('2020-01-01', new Date('2021-01-01'))).toBe(12);
  });
});

describe('approval chain', () => {
  const users: User[] = [
    emp(),
    emp({ id: 10, name: 'Bola Adeyemi', title: 'Mill Supervisor', role: 'SUPERVISOR', supervisorId: 9, gender: 'Male', employmentStatus: 'Confirmed', annualTier: 20, reg_number: 'JB1010' }),
    emp({ id: 9, name: 'Olumide Bakare', title: 'Mill Manager', role: 'MANAGER', supervisorId: 1, gender: 'Male', employmentStatus: 'Confirmed', annualTier: 20, reg_number: 'JB1009' }),
    emp({ id: 1, name: 'Adaeze Okafor', title: 'HR Manager', role: 'HR_MANAGER', supervisorId: 59, gender: 'Female', employmentStatus: 'Confirmed', annualTier: 20, reg_number: 'JB1001' }),
  ];

  it('builds the employee chain', () => {
    expect(chainForRole('EMPLOYEE')).toEqual(['SUPERVISOR', 'MANAGER', 'HR_MANAGER']);
    const built = buildChain(users[0], users, '2026-11-29');
    expect(built.chain).toEqual(['SUPERVISOR', 'MANAGER', 'HR_MANAGER']);
    expect(built.stage).toBe(0);
  });

  it('waits on the supervisor first and blocks self-approval', () => {
    const leave: LeaveRecord = {
      id: 1, userId: 11, type: 'Annual Leave', start: '2026-12-01', end: '2026-12-03',
      reason: '—', submit: '2026-11-29', status: 'Pending', comment: '', decidedBy: null,
      decidedAt: null, doc: '', createdAt: '2026-11-29', chain: ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'],
      stage: 0, trail: [],
    };
    expect(stageApprover(leave, users)?.id).toBe(10);
    expect(canDecide(leave, users[0], users)).toBe(false);
    expect(canDecide(leave, users[1], users)).toBe(true);
  });
});

describe('csv import', () => {
  it('parses quoted csv and maps header synonyms', () => {
    const rows = parseCsv('Full Name,Reg Number,Job Title,Department,Role\n"Obi, Adaeze",JB1001,Field Assistant,Plantations,Employee\n');
    expect(rows.length).toBe(2);
    const mapped = mapRows(rows);
    expect(mapped.length).toBe(1);
    expect(mapped[0].name).toBe('Obi, Adaeze');
    expect(mapped[0].reg).toBe('JB1001');
  });

  it('validates rows: duplicates, bad reg, unknown role', () => {
    const db = buildSeedDatabase();
    const dir = db.users.map((u) => ({ id: u.id, name: u.name, email: u.email, reg_number: u.reg_number, active: u.active, role: u.role, dept: u.dept }));
    const rows = validateRows(
      mapRows(parseCsv('Full Name,Reg Number,Email,Job Title,Department,Role\nNew Person,JB9001,new@x.ng,Driver,Mill,Employee\nBad Guy,XX1,bad@x.ng,Driver,Mill,Boss\n')),
      dir,
      db.departments,
      { update: false, createDept: false },
    );
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].action).toBe('create');
    expect(rows[1].errors.length).toBeGreaterThan(0);
  });

  it('maps role keys', () => {
    expect(roleKey('HR Officer')).toBe('HR_OFFICER');
    expect(roleKey('Boss')).toBe(null);
  });
});

describe('documents', () => {
  it('rejects wrong type and oversize files', () => {
    const exe = new File(['x'], 'run.exe', { type: 'application/exe' });
    expect(docError(exe)).toMatch(/PDF/);
    const big = new File([new ArrayBuffer(3 * 1024 * 1024)], 'a.pdf', { type: 'application/pdf' });
    expect(docError(big)).toMatch(/2 MB/);
  });

  it('limits viewing to applicant, chain above, HR, GM', () => {
    const db = buildSeedDatabase();
    const leave = db.leaves.find((l) => l.userId === 11) ?? db.leaves[0];
    const applicant = db.users.find((u) => u.id === leave.userId) as User;
    const supervisor = db.users.find((u) => u.id === applicant.supervisorId) as User;
    const stranger = db.users.find((u) => u.id !== leave.userId && u.id !== applicant.supervisorId && u.role === 'EMPLOYEE') as User;
    const hr = db.users.find((u) => u.role === 'HR_MANAGER') as User;
    expect(canViewDoc(leave, applicant, db.users)).toBe(true);
    expect(canViewDoc(leave, supervisor, db.users)).toBe(true);
    expect(canViewDoc(leave, hr, db.users)).toBe(true);
    expect(canViewDoc(leave, stranger, db.users)).toBe(false);
  });
});

describe('search scoping', () => {
  it('restricts employees to their own leaves and team ids to dept', () => {
    const db = buildSeedDatabase();
    const tunde = db.users.find((u) => u.id === 11) as User;
    expect(scopeLeaves(tunde, db.users, db.leaves).every((l) => l.userId === 11)).toBe(true);
    expect(teamIdsFor(tunde, db.users).every((id) => db.users.find((u) => u.id === id)?.dept === 'Mill')).toBe(true);
  });
});

describe('letters', () => {
  it('builds a ref and back-to-office letter for approved leave', () => {
    const db = buildSeedDatabase();
    const approved = db.leaves.find((l) => l.status === 'Approved') as LeaveRecord;
    const { html, ref } = letterFor(db, approved);
    expect(ref).toMatch(/^JB\/HHR\//);
    expect(html).toContain('Michael Ojogun');
    expect(html).toContain('back in the office');
  });
});

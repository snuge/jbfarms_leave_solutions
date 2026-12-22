import assert from 'node:assert/strict';
import test from 'node:test';
import {
  annualNotice, computeBalance, esc, initials, isValidReg, ledgerHash,
  nextAvailableRegNumber, normalizeReg, offset, ordPart, period, regForId,
} from '../src/lib/core.ts';
import {
  eligibility, eligibleLeaveTypes, entitlementForPolicy,
  isTypeEligibleForUser, policyBalance,
} from '../src/lib/policy.ts';

test('registration number normalization, validation, and nextAvailableRegNumber', () => {
  assert.equal(normalizeReg('  jb 1001 '), 'JB1001');
  assert.equal(isValidReg('jb1001'), true);
  assert.equal(isValidReg('JB999999'), true);
  assert.equal(isValidReg('EMP-1001'), false);
  assert.equal(isValidReg('JB1'), false);
  assert.equal(regForId(59), 'JB1059');
  assert.equal(nextAvailableRegNumber(['JB1001', 'JB1059', 'JB1012', null, '']), 'JB1060');
  assert.equal(nextAvailableRegNumber([]), 'JB1001');
});

test('computeBalance clamps negative values to zero', () => {
  assert.deepEqual(computeBalance(20, 6, 4), {
    entitlement: 20,
    approvedUsed: 6,
    pending: 4,
    remaining: 10,
  });
  assert.deepEqual(computeBalance(10, 8, 5), {
    entitlement: 10,
    approvedUsed: 8,
    pending: 5,
    remaining: 0,
  });
});

test('annualNotice enforces configurable advance notice days', () => {
  assert.equal(annualNotice(offset(5), 'annual', 14), "Handbook asks for 14 days' notice for Annual Leave (non-blocking).");
  assert.equal(annualNotice(offset(14), 'annual', 14), '');
  assert.equal(annualNotice(offset(5), 'annual', 3), '');
  assert.equal(annualNotice(offset(0), 'annual', 0), '');
  assert.equal(annualNotice(offset(2), 'sick', 14), '');
});

test('date, HTML escaping, initials, and ledger hash helpers work deterministically', () => {
  assert.equal(period({ start: '2026-05-01', end: '2026-05-01' }), '01 May 2026');
  assert.equal(period({ start: '2026-05-01', end: '2026-05-05' }), '01–05 May 2026');
  assert.equal(ordPart('2026-05-01'), '1st May 2026');
  assert.equal(ordPart('2026-05-11'), '11th May 2026');
  assert.equal(ordPart('2026-05-22'), '22nd May 2026');
  assert.equal(ordPart('2026-05-23'), '23rd May 2026');
  assert.equal(esc('<script>"&\'</script>'), '&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;');
  assert.equal(initials('Adaeze Okafor'), 'AO');
  assert.equal(ledgerHash('GENESIS', 'payload'), ledgerHash('GENESIS', 'payload'));
  assert.notEqual(ledgerHash('GENESIS', 'payload-a'), ledgerHash('GENESIS', 'payload-b'));
});

test('policy entitlements and balances respect employee annual tier', () => {
  assert.equal(entitlementForPolicy({ annualTier: 20 }, 'annual'), 20);
  assert.equal(entitlementForPolicy({ annualTier: 15 }, 'annual'), 15);
  assert.equal(entitlementForPolicy(null, 'annual'), 10);
  assert.equal(entitlementForPolicy({ annualTier: 10 }, 'sick'), 15);
  assert.equal(policyBalance({ annualTier: 15 }, 'annual', 6), 9);
});

test('gender eligibility filters Maternity Leave and allows custom HR leave types', () => {
  const types = [
    { id: 1, key: 'annual', name: 'Annual Leave', color: '#046a38', entitlement: 20, docRequired: false, eligibleGenders: ['Female', 'Male', ''] as Array<'Female' | 'Male' | ''>, active: true },
    { id: 2, key: 'maternity', name: 'Maternity Leave', color: '#be185d', entitlement: 60, docRequired: true, eligibleGenders: ['Female'] as Array<'Female' | 'Male' | ''>, active: true },
    { id: 3, name: 'Study Leave', color: '#1d4ed8', entitlement: 10, docRequired: true, eligibleGenders: [] as Array<'Female' | 'Male' | ''>, active: true },
    { id: 4, name: 'Inactive Type', color: '#6b7280', entitlement: 5, docRequired: false, eligibleGenders: ['Female', 'Male', ''] as Array<'Female' | 'Male' | ''>, active: false },
  ];

  assert.equal(isTypeEligibleForUser({ gender: 'Male' }, types[1]), false);
  assert.equal(isTypeEligibleForUser({ gender: 'Female' }, types[1]), true);
  assert.equal(isTypeEligibleForUser({ gender: 'Male' }, types[2]), true);

  const maleTypes = eligibleLeaveTypes({ gender: 'Male' }, types).map((t) => t.name);
  assert.deepEqual(maleTypes, ['Annual Leave', 'Study Leave']);

  const femaleTypes = eligibleLeaveTypes({ gender: 'Female' }, types).map((t) => t.name);
  assert.deepEqual(femaleTypes, ['Annual Leave', 'Maternity Leave', 'Study Leave']);
});

test('casual and maternity eligibility rules follow the JB Farms handbook', () => {
  const confirmedFemale = {
    gender: 'Female' as const,
    employmentStatus: 'Confirmed' as const,
    annualTier: 15 as const,
    dateJoined: '2020-01-10',
  };
  const probationMale = {
    gender: 'Male' as const,
    employmentStatus: 'Probation' as const,
    annualTier: 10 as const,
    dateJoined: '2026-10-10',
  };

  // Confirmed staff with remaining annual leave cannot take Casual Leave
  const casualBlocked = eligibility(confirmedFemale, 'casual', 5);
  assert.equal(casualBlocked.ok, false);

  // Confirmed staff with exhausted annual leave CAN take Casual Leave
  const casualAllowed = eligibility(confirmedFemale, 'casual', 15);
  assert.equal(casualAllowed.ok, true);

  // Probation staff CAN take Casual Leave even with annual balance
  const probationCasual = eligibility(probationMale, 'casual', 0);
  assert.equal(probationCasual.ok, true);

  // Confirmed female with >= 12 months service gets paid Maternity Leave
  const matPaid = eligibility(confirmedFemale, 'maternity', 0);
  assert.equal(matPaid.ok, true);
  assert.equal(matPaid.unpaid, false);

  // Probation female gets unpaid Maternity Leave
  const probationFemale = {
    gender: 'Female' as const,
    employmentStatus: 'Probation' as const,
    annualTier: 10 as const,
    dateJoined: '2020-01-10',
  };
  const matUnpaid = eligibility(probationFemale, 'maternity', 0);
  assert.equal(matUnpaid.ok, true);
  assert.equal(matUnpaid.unpaid, true);

  // Male staff are blocked from Maternity Leave when enforced
  const matMale = eligibility(probationMale, 'maternity', 0);
  assert.equal(matMale.ok, false);

  // When org policy disables eligibility enforcement, casual and gender checks bypass cleanly
  assert.equal(eligibility(confirmedFemale, 'casual', 5, undefined, false).ok, true);
  assert.equal(eligibility(probationMale, 'maternity', 0, undefined, false).ok, true);
});

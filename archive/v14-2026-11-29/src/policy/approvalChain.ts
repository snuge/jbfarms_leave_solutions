/** Approval-chain engine: chain per role, stage resolution, decisions. */
import type { LeaveRecord, Role, User } from '../store/types.ts';

export const APPROVAL_CHAIN: Record<string, string[]> = {
  EMPLOYEE: ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'],
  SUPERVISOR: ['MANAGER', 'HR_MANAGER'],
  MANAGER: ['HR_MANAGER'],
  HR_OFFICER: ['HR_MANAGER'],
  HR_MANAGER: ['GM'],
};

export const ROLE_LABELS: Record<Role, string> = {
  EMPLOYEE: 'Employee',
  SUPERVISOR: 'Supervisor',
  MANAGER: 'Manager',
  HR_MANAGER: 'HR Manager',
  HR_OFFICER: 'HR Officer',
};

export const STEP_LABELS: Record<string, string> = {
  SUPERVISOR: 'Supervisor',
  MANAGER: 'Manager',
  HR_MANAGER: 'HR Manager',
  GM: 'General Manager',
};

export function stepLabel(step: string): string {
  return STEP_LABELS[step] ?? step;
}

export function chainForRole(role: string): string[] {
  return [...(APPROVAL_CHAIN[role] ?? ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'])];
}

export function resolveStep(
  applicant: User,
  step: string,
  users: User[],
): User | null {
  if (step === 'SUPERVISOR') {
    const s = users.find((u) => u.id === applicant.supervisorId);
    return s && s.id !== applicant.id ? s : null;
  }
  if (step === 'MANAGER') {
    return (
      users.find(
        (u) => u.active && u.role === 'MANAGER' && !u.isGM && u.dept === applicant.dept && u.id !== applicant.id,
      ) ?? null
    );
  }
  if (step === 'HR_MANAGER') {
    return users.find((u) => u.active && u.role === 'HR_MANAGER') ?? null;
  }
  if (step === 'GM') {
    return users.find((u) => u.active && u.isGM) ?? null;
  }
  return null;
}

export interface ChainBuild {
  chain: string[];
  stage: number;
  trail: LeaveRecord['trail'];
}

/** Build a chain, skipping steps with no valid approver (trailed as Skipped). */
export function buildChain(applicant: User, users: User[], today: string): ChainBuild {
  const chain = chainForRole(applicant.role);
  const trail: LeaveRecord['trail'] = [];
  let stage = 0;
  while (stage < chain.length) {
    const u = resolveStep(applicant, chain[stage], users);
    if (u && u.id !== applicant.id) break;
    trail.push({
      step: chain[stage],
      userId: u ? u.id : null,
      name: u ? u.name : '(vacant)',
      title: u ? u.title : '',
      action: 'Skipped',
      at: today,
      comment: 'No valid approver; skipped',
    });
    stage++;
  }
  return { chain, stage: Math.min(stage, chain.length), trail };
}

export function ensureChain(leave: LeaveRecord, users: User[], today: string): LeaveRecord {
  const applicant = users.find((u) => u.id === leave.userId);
  if (!leave.chain || leave.chain.length === 0) {
    const built = buildChain(
      applicant ?? { id: leave.userId, role: 'EMPLOYEE' } as User,
      users,
      today,
    );
    leave.chain = built.chain;
    leave.stage = built.stage;
    leave.trail = [...(leave.trail ?? []), ...built.trail];
  }
  if (leave.stage == null || leave.stage < 0) leave.stage = 0;
  if (!leave.trail) leave.trail = [];
  return leave;
}

/** The approver the leave currently waits on (null when not pending). */
export function stageApprover(leave: LeaveRecord, users: User[]): User | null {
  if (leave.status !== 'Pending') return null;
  for (let i = leave.stage; i < leave.chain.length; i++) {
    const applicant = users.find((u) => u.id === leave.userId);
    if (!applicant) return null;
    const u = resolveStep(applicant, leave.chain[i], users);
    if (u && u.id !== leave.userId) return u;
  }
  return null;
}

export function awaitingLabel(leave: LeaveRecord): string {
  if (leave.status !== 'Pending') return leave.status;
  const step = leave.chain[Math.min(leave.stage, leave.chain.length - 1)];
  return `Awaiting ${stepLabel(step)}`;
}

/** Nobody decides their own leave; HR officers never decide; HR manager/GM may override. */
export function canDecide(leave: LeaveRecord, actor: User, users: User[], isOverride = false): boolean {
  const emp = users.find((u) => u.id === leave.userId);
  if (!emp || !actor || !leave) return false;
  if (leave.status !== 'Pending') return false;
  if (emp.id === actor.id && !isOverride) return false;
  if (actor.role === 'HR_OFFICER') return false;
  if (actor.role === 'HR_MANAGER' || actor.isGM) return true;
  const approver = stageApprover({ ...leave }, users);
  return Boolean(approver && approver.id === actor.id);
}

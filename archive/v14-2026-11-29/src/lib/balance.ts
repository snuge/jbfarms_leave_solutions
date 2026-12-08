/** Single balance source: remaining = entitlement - approved - pending. */

export interface Balance {
  entitlement: number;
  approvedUsed: number;
  pending: number;
  remaining: number;
}

export function computeBalance(
  entitlement: number,
  approvedUsed: number,
  pending: number,
): Balance {
  const ent = Math.max(0, Number(entitlement) || 0);
  const ap = Math.max(0, Number(approvedUsed) || 0);
  const pe = Math.max(0, Number(pending) || 0);
  return { entitlement: ent, approvedUsed: ap, pending: pe, remaining: Math.max(0, ent - ap - pe) };
}

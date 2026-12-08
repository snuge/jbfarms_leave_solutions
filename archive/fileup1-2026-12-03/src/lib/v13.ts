// Port of js/v13.js — shared pure logic. Typed exports, no globals.
export function normalizeReg(s: unknown): string {
  return String(s ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function isValidReg(s: unknown): boolean {
  return /^JB\d{2,6}$/.test(normalizeReg(s));
}

export function regForId(id: number | string): string {
  return 'JB' + String(1000 + (+id || 0));
}

export interface BalanceParts {
  entitlement: number;
  approvedUsed: number;
  pending: number;
  remaining: number;
}

export function computeBalance(
  entitlement: number,
  approvedUsed: number,
  pending: number,
): BalanceParts {
  const ent = Math.max(0, +entitlement || 0);
  const ap = Math.max(0, +approvedUsed || 0);
  const pe = Math.max(0, +pending || 0);
  return { entitlement: ent, approvedUsed: ap, pending: pe, remaining: Math.max(0, ent - ap - pe) };
}

export function shaHex(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + s.charCodeAt(i), 31) >>> 0;
  }
  return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8);
}

export function ledgerHash(prev: string, payload: string): string {
  return shaHex(String(prev || 'GENESIS') + '|' + payload);
}

export function personHue(id: number): number {
  const n = Math.abs(+id || 0);
  return Math.round((n * 137.508) % 360);
}

export function personColor(id: number): string {
  return 'hsl(' + personHue(id) + ', 55%, 42%)';
}

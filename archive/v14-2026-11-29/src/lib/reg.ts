/** Registration-number helpers. Format: `JB` prefix plus 2-6 digits. */

export function normalizeReg(input: unknown): string {
  return String(input ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidReg(input: unknown): boolean {
  return /^JB\d{2,6}$/.test(normalizeReg(input));
}

/** Deterministic reg number for a numeric user id (seed + migration). */
export function regForId(id: number): string {
  return `JB${1000 + (Number(id) || 0)}`;
}

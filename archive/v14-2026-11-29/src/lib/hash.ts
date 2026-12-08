/** Small deterministic hashes (demo-grade, not cryptographic). */

export function shaHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(input);
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + s.charCodeAt(i), 31) >>> 0;
  }
  return `0000000${h1.toString(16)}`.slice(-8) + `0000000${h2.toString(16)}`.slice(-8);
}

/** Hash-chain link for the append-only activity record. */
export function ledgerHash(prev: string, payload: string): string {
  return shaHex(`${prev || 'GENESIS'}|${payload}`);
}

/** Demo-grade password hash. Real backends must use argon2id/bcrypt. */
export function hashPassword(password: string): string {
  return shaHex(`v13$${String(password)}`);
}

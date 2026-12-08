// Port of js/avatar.js — staff initials.
export function initials(name: string): string {
  return name
    .split(' ')
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

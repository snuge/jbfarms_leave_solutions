/** Status labels shared by tables, pills, detail. */

const STATUS_LABEL: Record<string, string> = {
  Pending: 'Pending',
  Approved: 'Approved',
  Rejected: 'Rejected',
  Cancelled: 'Cancelled',
};

export function statusLabel(s: string): string {
  return STATUS_LABEL[s] ?? s;
}

export const OPEN_STATUSES = ['Pending'];

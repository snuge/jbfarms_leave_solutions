/** Supporting-document rules: PDF/JPG/PNG, 2 MB cap, 1.5 MB inline. */

export const DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png';
const DOC_RE = /\.(pdf|jpg|jpeg|png)$/i;
export const DOC_MAX = 2 * 1024 * 1024;
export const DOC_INLINE_MAX = 1536 * 1024;

export function docError(file: File): string | null {
  if (!DOC_RE.test(file.name)) return 'Document must be PDF/JPG/PNG.';
  if (file.size > DOC_MAX) return 'Document must be under 2 MB.';
  return null;
}

export function readDocInline(file: File): Promise<string> {
  return new Promise((resolve) => {
    if (file.size > DOC_INLINE_MAX) {
      resolve('');
      return;
    }
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ''));
    r.onerror = () => resolve('');
    r.readAsDataURL(file);
  });
}

/** Who may open a supporting document: applicant, chain above, HR, GM. */
export function canViewDoc(
  leave: { userId: number },
  viewer: { id: number; role: string; isGM?: boolean },
  users: Array<{ id: number; role: string; dept: string; supervisorId: number | null; active: boolean; isGM?: boolean }>,
): boolean {
  if (viewer.id === leave.userId) return true;
  if (viewer.role === 'HR_MANAGER' || viewer.role === 'HR_OFFICER' || viewer.isGM) return true;
  const applicant = users.find((u) => u.id === leave.userId);
  if (!applicant) return false;
  if (applicant.supervisorId === viewer.id) return true;
  const mgr = users.find(
    (u) => u.active && u.role === 'MANAGER' && !u.isGM && u.dept === applicant.dept && u.id !== applicant.id,
  );
  if (mgr?.id === viewer.id) return true;
  return false;
}

import { ItemReportRecord } from '../types/domain.js';

/**
 * Strips confidential fields (`private_details`, `storage_notes`, `private_questions`)
 * before returning a report to anyone other than its owner or an administrator.
 */
export function sanitizePublicReport<T extends Partial<ItemReportRecord>>(
  report: T,
  viewerUserId?: string,
  viewerRole?: 'user' | 'admin'
): Omit<T, 'private_details' | 'storage_notes' | 'private_questions'> & {
  private_details?: string | null;
  storage_notes?: string | null;
  private_questions?: ItemReportRecord['private_questions'];
} {
  const isPrivileged =
    viewerRole === 'admin' || (viewerUserId && report.user_id && report.user_id === viewerUserId);

  if (isPrivileged) {
    return report;
  }

  const copy = { ...report };
  delete copy.private_details;
  delete copy.storage_notes;
  delete copy.private_questions;
  return copy;
}

/**
 * Strips server-only verification grading rubric (`expected_criteria`)
 * from verification sessions sent to clients.
 */
export function sanitizeVerificationSession<T extends Record<string, unknown>>(session: T): Omit<T, 'expected_criteria'> {
  const copy = { ...session };
  delete copy.expected_criteria;
  return copy;
}

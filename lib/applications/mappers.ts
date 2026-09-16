import type { Application, ApplicationCommunication, ApplicationStatus, CommunicationDirection, Job } from '@/lib/types';

export function mapApplication(row: Record<string, unknown>, job?: Job): Application {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    jobId: (row.job_id as string | null) ?? null,
    job,
    appliedAt: (row.applied_at as string | null) ?? null,
    status: row.status as ApplicationStatus,
    notes: (row.notes as string | null) ?? null,
    externalApplyUrl: (row.external_apply_url as string | null) ?? null,
    aiResumeTailoring: (row.ai_resume_tailoring as string | null) ?? null,
    aiCoverLetterDraft: (row.ai_cover_letter_draft as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}
export function mapCommunication(row: Record<string, unknown>): ApplicationCommunication {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    applicationId: row.application_id as string,
    direction: row.direction as CommunicationDirection,
    subject: (row.subject as string | null) ?? null,
    contentSnippet: (row.content_snippet as string | null) ?? null,
    communicationDate: (row.communication_date as string | null) ?? null,
    createdAt: row.created_at as string,
  };
}

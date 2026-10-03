/** Serializable contracts shared by future server actions and client UI. */
export type CoverLetterNotice =
  | 'limited_profile'
  | 'resume_evidence_unavailable'
  | 'limited_job_context';

export type CoverLetterErrorCode =
  | 'unauthenticated'
  | 'not_found'
  | 'job_required'
  | 'context_unavailable'
  | 'unavailable'
  | 'provider_policy_blocked'
  | 'rate_limited'
  | 'timeout'
  | 'generation_failed'
  | 'invalid_response';

/** The only browser-controlled field accepted by the future generation action. */
export interface GenerateCoverLetterInput {
  applicationId: string;
}

export type CoverLetterResult =
  | {
      status: 'success';
      draft: string;
      notices: CoverLetterNotice[];
    }
  | {
      status: 'error';
      code: CoverLetterErrorCode;
      message: string;
    };

/** Minimized, provenance-separated server context passed to the prompt builder. */
export interface CoverLetterPromptSources {
  profileAssertions: {
    fullName?: string;
    headline?: string;
  };
  profilePreferences: string[];
  resumeKeywordEvidence: {
    tokens: string[];
  };
  jobSource: {
    title: string;
    company: string;
    description?: string;
    location?: string;
    workMode?: string;
    experienceLevel?: string;
  };
}

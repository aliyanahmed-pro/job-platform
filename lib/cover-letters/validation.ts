import type {
  CoverLetterErrorCode,
  CoverLetterNotice,
  CoverLetterPromptSources,
  CoverLetterResult,
  GenerateCoverLetterInput,
} from './types';

export const COVER_LETTER_LIMITS = Object.freeze({
  title: 200,
  company: 200,
  headline: 300,
  fullName: 100,
  preferenceEntries: 20,
  preferenceEntry: 100,
  resumeTokens: 40,
  resumeToken: 100,
  jobDescription: 20000,
  outputCharacters: 4000,
});

const ERROR_MESSAGES: Record<CoverLetterErrorCode, string> = {
  unauthenticated: 'Sign in to draft a cover letter.',
  not_found: 'Application not found or not accessible.',
  job_required: 'Link a job to this application before drafting a cover letter.',
  context_unavailable: 'Application details are temporarily unavailable. Please try again.',
  unavailable: 'Cover-letter drafting is unavailable. Please try again later.',
  provider_policy_blocked: 'Cover-letter drafting is unavailable until provider privacy review is complete.',
  rate_limited: 'Please wait before requesting another cover letter.',
  timeout: 'Cover-letter drafting timed out. Please try again.',
  generation_failed: 'Cover-letter drafting failed. Please try again.',
  invalid_response: 'The generated cover letter could not be used. Please try again.',
};

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const MARKUP_OR_FORMATTING = /(?:```|~~~|`|<\/?[a-z][^>]*>|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\)|^\s{0,3}(?:#{1,6}\s|>\s|[-*+]\s|\d+[.)]\s)|\*\*|__|~~)/imu;
const JSON_OR_COMMENTARY = /^(?:\s*[\[{]|\s*(?:here(?:\s+is|(?:'|’)s)|below is|cover letter:|draft:|note:|as an ai\b))/iu;

// These are intentionally conservative rejection patterns, not a factuality proof.
const PROHIBITED_CLAIMS = [
  /\b\d+\+?\s+years?\s+(?:of\s+)?(?:professional\s+)?experience\b/iu,
  /\b(?:expert|proficient|highly skilled|extensive experience|deep expertise)\s+(?:in|with)\b/iu,
  /\b(?:i am|i'm|i have|i've|my background includes|my)\b[^.!?]{0,120}\b(?:experience|expertise|proficiency|experienced|expert|proficient|skilled|certified|certification|degree|bachelor|master|ph\.?d|doctorate|licensed|achievement|accomplishment|years? of experience)\b/iu,
  /\b(?:expert(?:ise)?|proficiency|proficient|certified|certification|degree|bachelor(?:'s)?|master(?:'s)?|mba|ph\.?d|doctorate|licensed|license)\s+(?:in|with|from|at)\b/iu,
  /\b(?:i|my)\b[^.!?]{0,80}\b(?:built|led|managed|delivered|increased|improved|reduced|generated|saved)\b/iu,
  /\b(?:i worked|i was employed|my previous (?:employer|role|position)|at [\p{L}\p{N}&.' -]{2,60} as)\b/iu,
  /\b(?:increased|improved|reduced|generated|saved|managed|led)\b[^.!?]{0,80}\b\d+(?:\.\d+)?\s*(?:%|percent|users?|customers?|employees?|people|projects?|million|thousand|\$|usd)\b/iu,
  /\b\d+(?:\.\d+)?\s*(?:%|percent|\$|usd)(?![\p{L}\p{N}])/iu,
  /\b(?:19|20)\d{2}\b/u,
];

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string };

export function validateGenerateCoverLetterInput(value: unknown): ValidationResult<GenerateCoverLetterInput> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, code: 'invalid_input' };
  const input = value as Record<string, unknown>;
  if (Object.keys(input).length !== 1 || Object.keys(input)[0] !== 'applicationId'
    || typeof input.applicationId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(input.applicationId)) {
    return { ok: false, code: 'invalid_input' };
  }
  return { ok: true, value: { applicationId: input.applicationId } };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function safeOptionalText(value: unknown, limit: number): string | undefined | null {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > limit || CONTROL_CHARACTERS.test(value)) return null;
  const trimmed = value.trim();
  return trimmed || undefined;
}

/** Validate and minimize server-loaded sources. Optional oversized sources are omitted whole. */
export function prepareCoverLetterPromptSources(value: unknown): ValidationResult<{
  sources: CoverLetterPromptSources;
  notices: CoverLetterNotice[];
}> {
  if (!record(value) || !record(value.jobSource)) return { ok: false, code: 'invalid_context' };
  const rawJob = value.jobSource;
  const title = safeOptionalText(rawJob.title, COVER_LETTER_LIMITS.title);
  const company = safeOptionalText(rawJob.company, COVER_LETTER_LIMITS.company);
  if (!title || !company || title === null || company === null) return { ok: false, code: 'invalid_job' };

  const notices = new Set<CoverLetterNotice>();
  const profileAssertions: CoverLetterPromptSources['profileAssertions'] = {};
  if (!record(value.profileAssertions)) {
    notices.add('limited_profile');
  } else {
    const fullName = safeOptionalText(value.profileAssertions.fullName, COVER_LETTER_LIMITS.fullName);
    const headline = safeOptionalText(value.profileAssertions.headline, COVER_LETTER_LIMITS.headline);
    if (fullName === null || headline === null) notices.add('limited_profile');
    if (fullName) profileAssertions.fullName = fullName;
    if (headline) profileAssertions.headline = headline;
  }

  let profilePreferences: string[] = [];
  if (value.profilePreferences !== undefined && value.profilePreferences !== null) {
    const preferences = value.profilePreferences;
    if (!Array.isArray(preferences) || preferences.length > COVER_LETTER_LIMITS.preferenceEntries) {
      notices.add('limited_profile');
    } else {
      const accepted = preferences.map(item => safeOptionalText(item, COVER_LETTER_LIMITS.preferenceEntry));
      if (accepted.some(item => item === null)) notices.add('limited_profile');
      else profilePreferences = accepted.filter((item): item is string => typeof item === 'string');
    }
  }
  if (!profileAssertions.fullName && !profileAssertions.headline && profilePreferences.length === 0) {
    notices.add('limited_profile');
  }

  let resumeTokens: string[] = [];
  if (value.resumeKeywordEvidence !== undefined && value.resumeKeywordEvidence !== null) {
    const evidence = value.resumeKeywordEvidence;
    if (!record(evidence) || !Array.isArray(evidence.tokens)
      || evidence.tokens.length > COVER_LETTER_LIMITS.resumeTokens
      || evidence.tokens.some(token => typeof token !== 'string'
        || token.length > COVER_LETTER_LIMITS.resumeToken || !token.trim() || CONTROL_CHARACTERS.test(token)
        || token.normalize('NFKC').toLowerCase() !== token
        || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:\.[\p{L}\p{N}][\p{L}\p{N}]*)*(?:\+\+|#)?$/u.test(token))) {
      notices.add('resume_evidence_unavailable');
    } else {
      resumeTokens = [...new Set(evidence.tokens.map(token => token.trim()).filter(Boolean))];
    }
  } else {
    notices.add('resume_evidence_unavailable');
  }

  const rawDescription = rawJob.description;
  const description = safeOptionalText(rawDescription, COVER_LETTER_LIMITS.jobDescription);
  if (description === null || !description) notices.add('limited_job_context');
  const optionalJob: Partial<CoverLetterPromptSources['jobSource']> = {};
  for (const key of ['location', 'workMode', 'experienceLevel'] as const) {
    const field = safeOptionalText(rawJob[key], 100);
    if (field === null) notices.add('limited_job_context');
    else if (field) optionalJob[key] = field;
  }

  return {
    ok: true,
    value: {
      sources: {
        profileAssertions,
        profilePreferences,
        resumeKeywordEvidence: { tokens: resumeTokens },
        jobSource: { title, company, ...(description ? { description } : {}), ...optionalJob },
      },
      notices: [...notices],
    },
  };
}

export type CoverLetterDraftValidation = ValidationResult<string>;

/** Returns trimmed original text only; invalid drafts are never repaired by truncation. */
export function validateCoverLetterDraft(value: unknown): CoverLetterDraftValidation {
  if (typeof value !== 'string') return { ok: false, code: 'invalid_type' };
  if (CONTROL_CHARACTERS.test(value)) return { ok: false, code: 'control_characters' };
  const draft = value.trim();
  if (!draft) return { ok: false, code: 'empty' };
  if (draft.length > COVER_LETTER_LIMITS.outputCharacters) return { ok: false, code: 'too_long' };
  if (CONTROL_CHARACTERS.test(draft)) return { ok: false, code: 'control_characters' };
  if (MARKUP_OR_FORMATTING.test(draft) || JSON_OR_COMMENTARY.test(draft)) return { ok: false, code: 'unexpected_format' };
  if (PROHIBITED_CLAIMS.some(pattern => pattern.test(draft))) return { ok: false, code: 'unsupported_claim' };
  return { ok: true, value: draft };
}

/** Canonical failure arm reused by the cover-letter loader and generation action. */
export type CoverLetterErrorResult = Extract<CoverLetterResult, { status: 'error' }>;

export function createCoverLetterError(code: CoverLetterErrorCode): CoverLetterErrorResult {
  return { status: 'error', code, message: ERROR_MESSAGES[code] };
}

export function createCoverLetterSuccess(draft: unknown, notices: readonly CoverLetterNotice[]): CoverLetterResult {
  const valid = validateCoverLetterDraft(draft);
  if (!valid.ok) return createCoverLetterError('invalid_response');
  const allowed = new Set<CoverLetterNotice>([
    'limited_profile', 'resume_evidence_unavailable', 'limited_job_context',
  ]);
  return { status: 'success', draft: valid.value, notices: [...new Set(notices.filter(notice => allowed.has(notice)))] };
}

export function isCoverLetterResult(value: unknown): value is CoverLetterResult {
  if (!record(value)) return false;
  if (value.status === 'success') {
    return Object.keys(value).sort().join(',') === 'draft,notices,status'
      && validateCoverLetterDraft(value.draft).ok
      && Array.isArray(value.notices)
      && value.notices.every(notice => ['limited_profile', 'resume_evidence_unavailable', 'limited_job_context'].includes(String(notice)));
  }
  if (value.status !== 'error' || Object.keys(value).sort().join(',') !== 'code,message,status') return false;
  return Object.hasOwn(ERROR_MESSAGES, value.code as string) && value.message === ERROR_MESSAGES[value.code as CoverLetterErrorCode];
}

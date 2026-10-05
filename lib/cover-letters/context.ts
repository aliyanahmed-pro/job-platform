import 'server-only';

import { getClaims } from '@/lib/auth/claims';
import { createClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/applications/validation';
import { currentResumeEvidence } from '@/lib/resume/evidence/current';
import {
  COVER_LETTER_LIMITS,
  createCoverLetterError,
  prepareCoverLetterPromptSources,
  type CoverLetterErrorResult,
} from './validation';
import type { CoverLetterNotice, CoverLetterPromptSources } from './types';

/** Purpose-specific, minimized context for the protected cover-letter request path. */
export interface CoverLetterLoaderContext extends CoverLetterPromptSources {
  applicationId: string;
  userId: string;
  notices: CoverLetterNotice[];
}

export type CoverLetterLoaderResult =
  | { status: 'success'; context: CoverLetterLoaderContext }
  | CoverLetterErrorResult;

/**
 * Loads the authenticated owner's resume keyword evidence through the Phase 3E
 * abstraction. Evidence is optional, so absence degrades to no tokens rather than
 * failing the request; the canonical validator later reports `resume_evidence_unavailable`.
 */
async function loadResumeKeywordEvidence(): Promise<string[] | null> {
  try {
    const result = await currentResumeEvidence();
    if (result.status !== 'success') return null;
    const tokens = result.evidence.tokens;
    if (!Array.isArray(tokens) || tokens.length === 0) return null;
    return tokens.slice(0, COVER_LETTER_LIMITS.resumeTokens);
  } catch {
    return null;
  }
}

/**
 * Server-only loader for a future cover-letter generation action. Accepts only an
 * application id, derives the owner from verified claims, and returns minimized,
 * provenance-separated sources or a canonical cover-letter error.
 */
export async function loadCoverLetterContext(applicationId: string): Promise<CoverLetterLoaderResult> {
  // A malformed id can never match an application; reuse the existing not_found code
  // instead of introducing a parallel error-code system.
  if (!isUuid(applicationId)) return createCoverLetterError('not_found');

  try {
    const claims = await getClaims();
    const userId = claims?.sub;
    if (typeof userId !== 'string' || !isUuid(userId)) return createCoverLetterError('unauthenticated');

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('applications')
      .select('*, job:jobs(*)')
      .eq('id', applicationId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) return createCoverLetterError('context_unavailable');
    if (!data) return createCoverLetterError('not_found');

    const row = data as Record<string, unknown>;
    const embeddedJob = row.job;
    const jobRow = embeddedJob && typeof embeddedJob === 'object' && !Array.isArray(embeddedJob)
      ? (embeddedJob as Record<string, unknown>)
      : null;
    if (!jobRow) return createCoverLetterError('job_required');

    // Bounded profile fields only; the boundary intentionally excludes storage paths.
    const profileResult = await supabase
      .from('profiles')
      .select('full_name, headline, preferred_job_types')
      .eq('id', userId)
      .maybeSingle();
    if (profileResult.error) return createCoverLetterError('context_unavailable');

    const profileRow = profileResult.data as Record<string, unknown> | null;
    const resumeTokens = await loadResumeKeywordEvidence();

    const prepared = prepareCoverLetterPromptSources({
      profileAssertions: profileRow
        ? { fullName: profileRow.full_name, headline: profileRow.headline }
        : {},
      profilePreferences: profileRow?.preferred_job_types,
      ...(resumeTokens ? { resumeKeywordEvidence: { tokens: resumeTokens } } : {}),
      jobSource: {
        title: jobRow.title,
        company: jobRow.company,
        description: jobRow.description,
        location: jobRow.location,
        workMode: jobRow.work_mode,
        experienceLevel: jobRow.experience_level,
      },
    });

    if (!prepared.ok) {
      return createCoverLetterError(prepared.code === 'invalid_job' ? 'job_required' : 'context_unavailable');
    }

    return {
      status: 'success',
      context: {
        applicationId,
        userId,
        ...prepared.value.sources,
        notices: prepared.value.notices,
      },
    };
  } catch {
    return createCoverLetterError('context_unavailable');
  }
}

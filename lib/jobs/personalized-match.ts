import 'server-only';

import { getClaims } from '@/lib/auth/claims';
import { createClient } from '@/lib/supabase/server';
import { currentResumeEvidence } from '@/lib/resume/evidence/current';
import { scoreKeywordMatches, type MatchJobInput, type PersonalizedJobScore, type ResumeKeywordEvidence } from './keyword-match';

export type PersonalizedMatchResult =
  | { status: 'success'; scores: PersonalizedJobScore[] }
  | { status: 'unauthenticated' | 'unavailable'; scores: [] };

const MAX_BATCH_JOBS = 100;

/**
 * Internal foundation, not a Server Action or endpoint.
 * Caller must pass trusted jobs from an authenticated, RLS-filtered loader and
 * invoke once for the whole request batch, never once per card. At most 100 jobs;
 * larger views need pagination before integration. Private generation-bound evidence reuse.
 * Only IDs and scores leave this boundary: no keywords, resume text or metadata.
 */
export async function scoreCurrentUserJobs(jobs: readonly MatchJobInput[]): Promise<PersonalizedMatchResult> {
  let userId: string;
  try {
    const claims = await getClaims();
    if (!claims || typeof claims.sub !== 'string' || !claims.sub) {
      return { status: 'unauthenticated', scores: [] };
    }
    userId = claims.sub;
  } catch {
    return { status: 'unavailable', scores: [] };
  }
  if (jobs.length > MAX_BATCH_JOBS) return { status: 'unavailable', scores: [] };
  if (!jobs.length) return { status: 'success', scores: [] };

  let profileKeywords: string[] = [];
  let experienceLevel: string | undefined;
  try {
    const client = await createClient();
    const { data, error } = await client.from('profiles')
      .select('job_preferences_keywords, experience_level').eq('id', userId).maybeSingle();
    if (!error && Array.isArray(data?.job_preferences_keywords)) {
      profileKeywords = data.job_preferences_keywords;
    }
    if (!error && typeof data?.experience_level === 'string') {
      experienceLevel = data.experience_level;
    }
  } catch {
    // Optional evidence failure must not break browsing or reveal backend errors.
  }

  let resumeEvidence: ResumeKeywordEvidence | undefined;
  try {
    const resume = await currentResumeEvidence();
    if (resume.status === 'unauthenticated') return { status: 'unauthenticated', scores: [] };
    if (resume.status === 'authentication_unavailable') return { status: 'unavailable', scores: [] };
    if (resume.status === 'success') resumeEvidence = resume.evidence;
  } catch {
    // Treat unexpected extraction failure as missing resume evidence; never log it.
  }

  return { status: 'success', scores: scoreKeywordMatches(jobs, { profileKeywords, resumeEvidence, experienceLevel }) };
}
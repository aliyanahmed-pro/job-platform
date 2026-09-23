import 'server-only';

import type { Job, PersonalizedMatch } from '@/lib/types';
import { scoreCurrentUserJobs } from '@/lib/jobs/personalized-match';

/** Call once after filtering/pagination. Never spreads private scoring result data. */
export async function withPersonalizedMatch<T extends Job>(
  jobs: readonly T[],
): Promise<(Omit<T, 'matchScore'> & PersonalizedMatch)[]> {
  const clean = jobs.map(job => {
    const copy = { ...job, personalizedMatchScore: undefined as number | undefined };
    delete copy.matchScore;
    return copy;
  });
  if (!jobs.length) return clean;
  try {
    const result = await scoreCurrentUserJobs(jobs);
    if (result.status !== 'success') return clean;
    const scores = new Map(result.scores.map(item => [item.jobId, item.personalizedMatchScore]));
    return clean.map(job => {
      const value = scores.get(job.id);
      return { ...job, personalizedMatchScore:
        typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : undefined };
    });
  } catch {
    // Scoring is optional. Keep browsing usable; do not log private failures.
    return clean;
  }
}

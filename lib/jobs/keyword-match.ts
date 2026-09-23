/**
 * Keyword fallback v1: evidence overlap, not a probability or a qualification claim.
 * Fixed weights: profile <= 70, resume <= 30. Missing channels are not reweighted.
 * No I/O, mutable global state, inferred skills, stemming, synonyms, or configuration.
 */
export interface MatchJobInput {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export interface KeywordMatchEvidence {
  readonly profileKeywords?: readonly string[] | null;
  readonly resumeText?: string | null;
}

export interface PersonalizedJobScore {
  jobId: string;
  personalizedMatchScore: number;
}

// UTF-16 character limits. Oversized fields are ignored in full, never cut into
// partial words. Keyword work is limited to the first 100 entries before deduplication.
export const KEYWORD_MATCH_LIMITS = Object.freeze({
  title: 1000,
  description: 50000,
  resume: 30000,
  keyword: 100,
  keywords: 100,
});

// A small, fixed English stop list reduces boilerplate overlap in resume evidence.
// Explicit profile phrases retain every token, including connecting words.
const STOP_WORDS = new Set((
  'a an and are as at be been being by can could did do does for from had has have ' +
  'he her here him his how i if in into is it its may me more most my no not of on ' +
  'or our ours she should so than that the their them there these they this those ' +
  'to up us was we were what when where which who will with would you your ' +
  'job jobs role roles candidate candidates company team work working experience ' +
  'required requirements skills ability looking seeking'
).split(' '));

function tokens(value: string | null | undefined, limit: number): string[] {
  if (typeof value !== 'string' || value.length > limit) return [];
  const normalized = value.normalize('NFKC').toLowerCase();
  if (normalized.length > limit) return [];
  // Unicode letters/marks/numbers, internal dots and C++/C# suffixes. Other
  // punctuation (including hyphens/slashes) separates tokens; whitespace collapses.
  // Preserve short words here so phrase boundaries cannot bridge removed tokens.
  return normalized.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:\.[\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*(?:\+\+|#)?/gu) ?? [];
}

function useful(token: string): boolean {
  return token.length >= 2 && /\p{L}/u.test(token) && !STOP_WORDS.has(token);
}

function prepareEvidence(evidence: KeywordMatchEvidence) {
  const keywords = new Set<string>();
  if (Array.isArray(evidence.profileKeywords)) {
    for (const value of evidence.profileKeywords.slice(0, KEYWORD_MATCH_LIMITS.keywords)) {
      const parts = tokens(value, KEYWORD_MATCH_LIMITS.keyword);
      if (parts.some(useful)) keywords.add(parts.join(' '));
    }
  }
  return {
    keywords: [...keywords],
    resume: new Set(tokens(evidence.resumeText, KEYWORD_MATCH_LIMITS.resume).filter(useful)),
  };
}

function score(job: MatchJobInput, evidence: ReturnType<typeof prepareEvidence>): number {
  const titleTokens = tokens(job.title, KEYWORD_MATCH_LIMITS.title);
  const descriptionTokens = tokens(job.description, KEYWORD_MATCH_LIMITS.description);
  const title = ' ' + titleTokens.join(' ') + ' ';
  const description = ' ' + descriptionTokens.join(' ') + ' ';

  // Each distinct explicit phrase earns 1 for title, otherwise 0.5 for description.
  // A phrase in both fields earns only title credit; repetitions never add points.
  let profileCredit = 0;
  for (const keyword of evidence.keywords) {
    const phrase = ' ' + keyword + ' ';
    profileCredit += title.includes(phrase) ? 1 : description.includes(phrase) ? 0.5 : 0;
  }
  const profilePoints = evidence.keywords.length ? 70 * profileCredit / evidence.keywords.length : 0;

  // Resume support measures coverage of distinct useful job tokens. A title token
  // weighs 2; a description-only token weighs 1. Each token is counted only once.
  const titleTerms = new Set(titleTokens.filter(useful));
  const descriptionTerms = new Set(descriptionTokens.filter(token => useful(token) && !titleTerms.has(token)));
  let matchedWeight = 0;
  for (const token of titleTerms) if (evidence.resume.has(token)) matchedWeight += 2;
  for (const token of descriptionTerms) if (evidence.resume.has(token)) matchedWeight += 1;
  const totalWeight = 2 * titleTerms.size + descriptionTerms.size;
  const resumePoints = totalWeight ? 30 * matchedWeight / totalWeight : 0;

  return Math.max(0, Math.min(100, Math.round(profilePoints + resumePoints)));
}

export function scoreKeywordMatch(job: MatchJobInput, evidence: KeywordMatchEvidence = {}): number {
  return score(job, prepareEvidence(evidence));
}

/** Normalize private evidence once for a batch; return only IDs and derived scores. */
export function scoreKeywordMatches(
  jobs: readonly MatchJobInput[],
  evidence: KeywordMatchEvidence = {},
): PersonalizedJobScore[] {
  const prepared = prepareEvidence(evidence);
  return jobs.map(job => ({ jobId: job.id, personalizedMatchScore: score(job, prepared) }));
}
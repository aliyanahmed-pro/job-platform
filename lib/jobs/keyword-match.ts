/**
 * Keyword overlap v2: lexical evidence, not probability or qualification certainty.
 * Fixed weights: profile <= 70, resume <= 30. Missing channels are not reweighted.
 * Fixed app-owned aliases, generic-skill discounts and explicit seniority adjustment.
 * No I/O, inferred skills, stemming, per-user global state or user-controlled rules.
 */
export interface MatchJobInput {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly experienceLevel?: string | null;
}

export interface KeywordMatchEvidence {
  readonly profileKeywords?: readonly string[] | null;
  readonly resumeText?: string | null;
  readonly resumeEvidence?: ResumeKeywordEvidence | null;
  readonly experienceLevel?: string | null;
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

export const KEYWORD_MATCH_VERSION = 'keyword-overlap-v2' as const;

// Exact app-owned equivalences only. No general stemming or technology similarity.
const ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  ai: Object.freeze(['artificial', 'intelligence']),
  ml: Object.freeze(['machine', 'learning']),
  crm: Object.freeze(['customer', 'relationship', 'management']),
  js: Object.freeze(['javascript']),
  ts: Object.freeze(['typescript']),
});
const GENERIC_PHRASES = new Set([
  'communication', 'teamwork', 'leadership', 'problem solving', 'project management',
]);
const GENERIC_TERMS = new Set([...GENERIC_PHRASES].flatMap(phrase => phrase.split(' ')));

function tokens(value: string | null | undefined, limit: number): string[] {
  if (typeof value !== 'string' || value.length > limit) return [];
  const normalized = value.normalize('NFKC').toLowerCase();
  if (normalized.length > limit) return [];
  // Unicode letters/marks/numbers, internal dots and C++/C# suffixes. Other
  // punctuation (including hyphens/slashes) separates tokens; whitespace collapses.
  // Preserve short words here so phrase boundaries cannot bridge removed tokens.
  const raw = normalized.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:\.[\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*(?:\+\+|#)?/gu) ?? [];
  const canonical: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const token = raw[i];
    // Millilitre quantities and TS clearance/SCI are not technical aliases.
    const protectedContext = (token === 'ml' && /^\d+(?:\.\d+)?$/.test(raw[i - 1] ?? ''))
      || (token === 'ts' && ['clearance', 'sci'].includes(raw[i + 1]));
    if (token === 'software' && raw[i + 1] === 'developer') {
      canonical.push('software', 'engineer'); i++;
    } else canonical.push(...(!protectedContext && Object.hasOwn(ALIASES, token) ? ALIASES[token] : [token]));
  }
  // Alias expansion cannot bypass the existing field work bounds.
  return canonical.join(' ').length <= limit ? canonical : [];
}

function useful(token: string): boolean {
  return token.length >= 2 && /\p{L}/u.test(token) && !STOP_WORDS.has(token);
}


export type Level = { rank: number; track: 'general' | 'individual' | 'management' };
function structuredLevel(value: unknown): Level | undefined {
  const rank = ['entry', 'mid', 'senior', 'lead'].indexOf(typeof value === 'string' ? value : '');
  return rank < 0 ? undefined : { rank: rank + 1, track: 'general' };
}
const LEVELS: Readonly<Record<string, number>> = Object.freeze({
  intern: 0, junior: 1, mid: 2, senior: 3, staff: 4, principal: 4, lead: 4, manager: 3, director: 4,
});
const ROLE_WORDS = new Set([
  'engineer', 'developer', 'designer', 'analyst', 'scientist', 'specialist',
  'consultant', 'architect', 'administrator', 'technician', 'manager', 'director',
]);
function titleLevel(title: string): Level | undefined {
  const parts = tokens(title, KEYWORD_MATCH_LIMITS.title);
  const level = parts.slice(0, 4).find(part => Object.hasOwn(LEVELS, part));
  if (!level) return undefined;
  return { rank: LEVELS[level], track: parts.some(part => part === 'manager' || part === 'director') ? 'management' : 'individual' };
}
function resumeLevel(value: unknown): Level | undefined {
  if (typeof value !== 'string' || value.length > KEYWORD_MATCH_LIMITS.resume) return undefined;
  const normalized = value.normalize('NFKC').toLowerCase();
  if (normalized.length > KEYWORD_MATCH_LIMITS.resume) return undefined;
  const levels = new Map<string, Level>();
  for (const line of normalized.split(/[\r\n]+/)) {
    // Only leading self-role statements; "mentored junior engineers" is not one's level.
    const role = line.trim().replace(/^(?:(?:i am|currently|current role|role|title)\s*[:\-]?\s+(?:a\s+)?)/, '');
    const parts = tokens(role, KEYWORD_MATCH_LIMITS.title);
    if (!Object.hasOwn(LEVELS, parts[0]) || !parts.slice(0, 8).some(part => ROLE_WORDS.has(part))) continue;
    const level = titleLevel(role);
    if (level) levels.set(level.rank + ':' + level.track, level);
  }
  // Conflicting historical statements are ambiguous; never choose a low one to penalize.
  return levels.size === 1 ? [...levels.values()][0] : undefined;
}

export interface ResumeKeywordEvidence { tokens: string[]; level: Level | null }
/** Sorted distinct tokens erase prose/order. No text or arbitrary parser fields. */
export function deriveResumeKeywordEvidence(text: string): ResumeKeywordEvidence | null {
  return validateResumeKeywordEvidence({
    tokens: [...new Set(tokens(text, KEYWORD_MATCH_LIMITS.resume).filter(useful))].sort(),
    level: resumeLevel(text) ?? null,
  });
}
export function validateResumeKeywordEvidence(value: unknown): ResumeKeywordEvidence | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  if (Object.keys(p).sort().join(',') !== 'level,tokens' || !Array.isArray(p.tokens) || p.tokens.length > 10000) return null;
  let size = 0, previous: string | undefined;
  for (const t of p.tokens) {
    if (typeof t !== 'string' || t.length < 2 || t.length > 100 || !useful(t)
      || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:\.[\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*(?:\+\+|#)?$/u.test(t)
      || t.normalize('NFKC').toLowerCase() !== t || (previous !== undefined && previous >= t)) return null;
    previous = t; size += t.length;
  }
  if (size > 30000) return null;
  let level: Level | null = null;
  if (p.level !== null) {
    if (!p.level || typeof p.level !== 'object' || Array.isArray(p.level)) return null;
    const l = p.level as Record<string, unknown>;
    if (Object.keys(l).sort().join(',') !== 'rank,track' || !Number.isInteger(l.rank)
      || (l.rank as number) < 0 || (l.rank as number) > 4 || !['individual','management'].includes(l.track as string)) return null;
    level = { rank: l.rank as number, track: l.track as Level['track'] };
  }
  return { tokens: [...p.tokens] as string[], level };
}
function seniorityFactor(job: MatchJobInput, candidate: Level | undefined): number {
  const required = structuredLevel(job.experienceLevel) ?? titleLevel(job.title);
  if (!candidate || !required) return 1;
  if (candidate.rank > 1 && candidate.track !== required.track
    && candidate.track !== 'general' && required.track !== 'general') return 1;
  const gap = Math.max(0, required.rank - candidate.rank);
  return 1 / (1 + gap);
}

function prepareEvidence(evidence: KeywordMatchEvidence) {
  const keywords = new Set<string>();
  if (Array.isArray(evidence.profileKeywords)) {
    for (const value of evidence.profileKeywords.slice(0, KEYWORD_MATCH_LIMITS.keywords)) {
      const parts = tokens(value, KEYWORD_MATCH_LIMITS.keyword);
      if (parts.some(useful)) keywords.add(parts.join(' '));
    }
  }
  const cached = validateResumeKeywordEvidence(evidence.resumeEvidence);
  return {
    keywords: [...keywords],
    level: structuredLevel(evidence.experienceLevel) ?? cached?.level ?? resumeLevel(evidence.resumeText),
    resume: new Set(cached?.tokens ?? tokens(evidence.resumeText, KEYWORD_MATCH_LIMITS.resume).filter(useful)),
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
    const inTitle = title.includes(phrase);
    const credit = inTitle ? 1 : description.includes(phrase) ? 0.5 : 0;
    // Generic preferences retain some credit, strongest when explicit in the title.
    const discount = GENERIC_PHRASES.has(keyword) ? (inTitle ? 0.5 : 0.25) : 1;
    profileCredit += credit * discount;
  }
  const profilePoints = evidence.keywords.length ? 70 * profileCredit / evidence.keywords.length : 0;

  // Resume support measures coverage of distinct useful job tokens. A title token
  // weighs 2; a description-only token weighs 1. Each token is counted only once.
  const titleTerms = new Set(titleTokens.filter(useful));
  const descriptionTerms = new Set(descriptionTokens.filter(token => useful(token) && !titleTerms.has(token)));
  let matchedWeight = 0;
  for (const token of titleTerms) if (evidence.resume.has(token)) matchedWeight += GENERIC_TERMS.has(token) ? 0.5 : 2;
  for (const token of descriptionTerms) if (evidence.resume.has(token)) matchedWeight += GENERIC_TERMS.has(token) ? 0.25 : 1;
  const totalWeight = 2 * titleTerms.size + descriptionTerms.size;
  const resumePoints = totalWeight ? 30 * matchedWeight / totalWeight : 0;

  return Math.max(0, Math.min(100, Math.round((profilePoints + resumePoints) * seniorityFactor(job, evidence.level))));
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

import type { JobType, WorkMode, ExperienceLevel } from '@/lib/types';

export const PAGE_SIZE = 20;
export type SearchParams = Record<string, string | string[] | undefined>;
export interface SearchState {
  q: string;
  location: string;
  company: string;
  jobType: JobType[];
  workMode: WorkMode[];
  experience: ExperienceLevel[];
  salaryMin?: number;
  salaryMax?: number;
  postedWithin: '' | '24h' | '7d' | '30d';
  page: number;
}
export const jobTypes: JobType[] = ['full_time', 'part_time', 'contract', 'internship'];
export const workModes: WorkMode[] = ['remote', 'hybrid', 'onsite'];
export const experiences: ExperienceLevel[] = ['entry', 'mid', 'senior', 'lead'];

export function parseSearchParams(params: SearchParams): SearchState {
  const one = (key: string) => typeof params[key] === 'string' ? params[key] as string : '';
  const text = (key: string) => one(key).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
  const enums = <T extends string>(key: string, allowed: T[]): T[] => {
    const raw = params[key];
    const values = (Array.isArray(raw) ? raw : [raw ?? '']).flatMap(value => value.split(','));
    return allowed.filter(value => values.includes(value));
  };
  const integer = (key: string, maximum: number) => {
    const raw = one(key);
    if (!/^\d+$/.test(raw)) return undefined;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value <= maximum ? value : undefined;
  };
  const posted = one('postedWithin');
  return {
    q: text('q'), location: text('location'), company: text('company'),
    jobType: enums('jobType', jobTypes), workMode: enums('workMode', workModes),
    experience: enums('experience', experiences),
    salaryMin: integer('salaryMin', 2147483647), salaryMax: integer('salaryMax', 2147483647),
    postedWithin: posted === '24h' || posted === '7d' || posted === '30d' ? posted : '',
    // Bound offsets to signed DB integer range as well.
    page: integer('page', Math.floor(2147483647 / PAGE_SIZE)) || 1,
  };
}

export function serializeSearchState(state: SearchState): string {
  const params = new URLSearchParams();
  for (const key of ['q', 'location', 'company', 'postedWithin'] as const) {
    if (state[key]) params.set(key, state[key]);
  }
  for (const key of ['workMode', 'jobType', 'experience'] as const) {
    if (state[key].length) params.set(key, state[key].join(','));
  }
  for (const key of ['salaryMin', 'salaryMax'] as const) {
    if (state[key] !== undefined) params.set(key, String(state[key]));
  }
  if (state.page > 1) params.set('page', String(state.page));
  return params.toString();
}

export function searchHref(state: SearchState): string {
  const query = serializeSearchState(state);
  return query ? '/search?' + query : '/search';
}

export function changeSearchFilters(state: SearchState, changes: Partial<Omit<SearchState, 'page'>>): SearchState {
  return parseSearchParams(Object.fromEntries(new URLSearchParams(
    serializeSearchState({ ...state, ...changes, page: 1 }),
  )));
}

export function pagination(page: number, count: number) {
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const from = (currentPage - 1) * PAGE_SIZE;
  return { page: currentPage, totalPages, from, to: from + PAGE_SIZE - 1 };
}

// imatch avoids LIKE's special %/_ and PostgREST's * alias.
// Escape every regex metacharacter: users supply literal text only.
export function literalPattern(value: string): string {
  return value.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&');
}

// Escape PostgREST quoted values independently of regex escaping.
// Supabase handles URL percent encoding.
export function textSearchExpression(value: string): string {
  const quoted = '"' + literalPattern(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  return ['title', 'company', 'location', 'description']
    .map(column => column + '.imatch.' + quoted).join(',');
}

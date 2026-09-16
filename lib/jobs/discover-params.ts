import { parseSearchParams, serializeSearchState, type SearchParams, type SearchState } from './search-params';

export type DiscoverFilters = Pick<SearchState, 'location' | 'workMode' | 'jobType' | 'experience' | 'salaryMin' | 'salaryMax' | 'postedWithin'>;

export function parseDiscoverParams(params: SearchParams): DiscoverFilters {
  const { location, workMode, jobType, experience, salaryMin, salaryMax, postedWithin } = parseSearchParams(params);
  return { location, workMode, jobType, experience, salaryMin, salaryMax, postedWithin };
}

export function serializeDiscoverFilters(filters: DiscoverFilters): string {
  return serializeSearchState({ ...parseSearchParams({}), ...filters });
}

export function discoverHref(filters: DiscoverFilters): string {
  const query = serializeDiscoverFilters(filters);
  return '/discover' + (query ? '?' + query : '');
}

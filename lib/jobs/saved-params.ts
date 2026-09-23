import { parseSearchParams, type SearchParams } from './search-params';

export interface SavedState {
  page: number;
  sort: 'dateSaved' | 'company' | 'title';
  direction: 'asc' | 'desc';
}

export function parseSavedParams(params: SearchParams): SavedState {
  return {
    page: parseSearchParams({ page: params.page }).page,
    sort: params.sort === 'company' || params.sort === 'title' ? params.sort : 'dateSaved',
    direction: params.direction === 'asc' ? 'asc' : 'desc',
  };
}

export function savedHref(state: SavedState): string {
  const query = new URLSearchParams();
  if (state.page > 1) query.set('page', String(state.page));
  if (state.sort !== 'dateSaved') query.set('sort', state.sort);
  if (state.direction !== 'desc') query.set('direction', state.direction);
  return '/saved' + (query.size ? '?' + query : '');
}

'use client';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { changeSearchFilters, parseSearchParams, searchHref, serializeSearchState, type SearchState } from '@/lib/jobs/search-params';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import { JobCard } from '@/components/ui/job-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { PersonalizedJob, JobType, WorkMode, ExperienceLevel } from '@/lib/types';

const JOB_TYPE_OPTIONS: { value: JobType; label: string }[] = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
];
const WORK_MODE_OPTIONS: { value: WorkMode; label: string }[] = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
];
const EXPERIENCE_OPTIONS: { value: ExperienceLevel; label: string }[] = [
  { value: 'entry', label: 'Entry' },
  { value: 'mid', label: 'Mid' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead' },
];

export default function SearchClient({
  filters, jobs: results, error, count, totalPages,
}: {
  filters: SearchState;
  jobs: PersonalizedJob[];
  error: string | null;
  count: number;
  totalPages: number;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [showFilters, setShowFilters] = useState(false);
  const { q: query, location: locationQuery, jobType: jobTypes, workMode: workModes,
    experience: experienceLevels, salaryMin, salaryMax } = filters;
  const stateKey = serializeSearchState(filters);
  const navigate = (state: SearchState) => startTransition(() => router.push(searchHref(state), { scroll: false }));
  const update = (changes: Partial<Omit<SearchState, 'page'>>) => navigate(changeSearchFilters(filters, changes));
  const toggleArray = <T,>(arr: T[], val: T): T[] =>
    arr.includes(val) ? arr.filter((v) => v !== val) : [...arr, val];
  const activeFilterCount = jobTypes.length + workModes.length + experienceLevels.length
    + Number(Boolean(locationQuery)) + Number(Boolean(filters.company)) + Number(Boolean(filters.postedWithin))
    + Number(salaryMin !== undefined) + Number(salaryMax !== undefined);
  const clearAll = () => {
    formRef.current?.reset();
    navigate(parseSearchParams({}));
  };
  const readDraft = () => {
    const data = new FormData(formRef.current ?? undefined);
    const params = Object.fromEntries(new URLSearchParams(stateKey));
    for (const key of ['q', 'location', 'company', 'salaryMin', 'salaryMax']) {
      if (data.has(key)) params[key] = String(data.get(key));
    }
    return parseSearchParams({ ...params, page: '1' });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigate(readDraft());
  };

  return (
    <form ref={formRef} onSubmit={submit} aria-busy={pending}>
    <fieldset disabled={pending} className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Search</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {count} job{count !== 1 ? 's' : ''} found
            {activeFilterCount > 0 && (
              <span className="ml-1 text-amber-600 font-semibold">
                ({activeFilterCount} filter{activeFilterCount !== 1 ? 's' : ''} active)
              </span>
            )}
          </p>
        </div>
        <Button type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          className="sm:w-fit"
        >
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Filters
          {activeFilterCount > 0 && (
            <span className="ml-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
              {activeFilterCount}
            </span>
          )}
        </Button>
      </div>

      <div className="relative">
        <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
        <Input
          id="search"
          placeholder="Search by title, company, or keywords…"
          name="q"
          aria-label="Search jobs"
          key={"q-" + filters.q}
          maxLength={200}
          defaultValue={query}
          className="pl-11 text-sm"
        />
        {query && (
          <button
            type="button"
            onClick={() => update({ q: '' })}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Clear search"
          >
            <X className="h-4 w-4 text-zinc-400" />
          </button>
        )}
      </div>

      <Button type="submit" size="sm" className="self-start">{pending ? 'Searching...' : 'Apply search & filters'}</Button>
      <p className="text-xs text-zinc-500" role="status">{pending ? 'Updating results...' : 'Text and salary fields apply on submission.'}</p>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <strong>Error:</strong> {error}
        </div>
      )}

      {showFilters && (
        <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold">Filters</h2>
            {activeFilterCount > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
                Clear all
              </Button>
            )}
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-2">
              <label htmlFor="company-filter" className="text-xs font-semibold">Company</label>
              <Input id="company-filter" name="company" key={"company-" + filters.company}
                maxLength={200} defaultValue={filters.company} placeholder="Company name" />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="posted-filter" className="text-xs font-semibold">Posted within</label>
              <select id="posted-filter" value={filters.postedWithin}
                onChange={event => update({ postedWithin: event.target.value as SearchState['postedWithin'] })}
                className="rounded-xl border border-zinc-200 bg-transparent p-2 text-sm dark:border-zinc-700">
                <option value="">Any time</option>
                <option value="24h">Past 24 hours</option>
                <option value="7d">Past 7 days</option>
                <option value="30d">Past 30 days</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="location-filter" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Location
              </label>
              <Input
                id="location-filter"
                placeholder="City or region"
                name="location"
                key={"location-" + filters.location}
                maxLength={200}
                defaultValue={locationQuery}
                className="text-sm"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Salary range</label>
              <p className="text-xs text-zinc-500">Requires a disclosed value for each selected bound. Min above max returns no matches.</p>
              <div className="flex gap-2">
                <Input
                  placeholder="Min"
                  type="number"
                  name="salaryMin"
                  aria-label="Minimum salary"
                  min={0} max={2147483647} step={1}
                  key={"salaryMin-" + filters.salaryMin}
                  defaultValue={salaryMin ?? ''}
                  className="text-sm"
                />
                <Input
                  placeholder="Max"
                  type="number"
                  name="salaryMax"
                  aria-label="Maximum salary"
                  min={0} max={2147483647} step={1}
                  key={"salaryMax-" + filters.salaryMax}
                  defaultValue={salaryMax ?? ''}
                  className="text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Job Type</span>
              <div className="flex flex-wrap gap-1.5">
                {JOB_TYPE_OPTIONS.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    aria-pressed={jobTypes.includes(opt.value)}
                    onClick={() => update({ jobType: toggleArray(jobTypes, opt.value) })}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      jobTypes.includes(opt.value)
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Work Mode</span>
              <div className="flex flex-wrap gap-1.5">
                {WORK_MODE_OPTIONS.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    aria-pressed={workModes.includes(opt.value)}
                    onClick={() => update({ workMode: toggleArray(workModes, opt.value) })}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      workModes.includes(opt.value)
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Experience Level</span>
              <div className="flex flex-wrap gap-1.5">
                {EXPERIENCE_OPTIONS.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    aria-pressed={experienceLevels.includes(opt.value)}
                    onClick={() => update({ experience: toggleArray(experienceLevels, opt.value) })}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      experienceLevels.includes(opt.value)
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {!error && (results.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-100 dark:bg-zinc-800">
            <Search className="h-8 w-8 text-zinc-400" />
          </div>
          <h2 className="mt-4 text-xl font-bold">No jobs found</h2>
          <p className="mt-2 max-w-xs text-sm text-zinc-500">
            Try adjusting your search or filters to find what you&apos;re looking for.
          </p>
          <div className="mt-5 flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={clearAll}>
              Clear all filters
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => router.push('/discover')}>
              Back to Discover
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((job) => (
            <JobCard key={job.id} {...job} />
          ))}
        </div>
      ))}
      {!error && (
        <nav aria-label="Search pagination" className="flex items-center justify-between gap-3">
          <Button type="button" variant="outline" size="sm" disabled={filters.page <= 1}
            onClick={() => navigate({ ...filters, page: filters.page - 1 })}>Previous</Button>
          <span className="text-sm text-zinc-500">Page {filters.page} of {totalPages} / {count} results</span>
          <Button type="button" variant="outline" size="sm" disabled={filters.page >= totalPages}
            onClick={() => navigate({ ...filters, page: filters.page + 1 })}>Next</Button>
        </nav>
      )}
    </fieldset>
    </form>
  );
}

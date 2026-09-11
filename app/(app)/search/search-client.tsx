'use client';
import { useState, useMemo } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import { JobCard } from '@/components/ui/job-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Job, JobType, WorkMode, ExperienceLevel } from '@/lib/types';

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
  initialJobs,
  initialError,
}: {
  initialJobs: Job[];
  initialError: string | null;
}) {
  const [jobs] = useState<Job[]>(initialJobs);
  const [error] = useState<string | null>(initialError);
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [jobTypes, setJobTypes] = useState<JobType[]>([]);
  const [workModes, setWorkModes] = useState<WorkMode[]>([]);
  const [experienceLevels, setExperienceLevels] = useState<ExperienceLevel[]>([]);
  const [locationQuery, setLocationQuery] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');

  const results = useMemo(() => {
    return jobs.filter((job) => {
      const q = query.trim().toLowerCase();
      const matchesQuery =
        q === '' ||
        job.title.toLowerCase().includes(q) ||
        job.company.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        job.description.toLowerCase().includes(q);
      const matchesLocation =
        locationQuery === '' ||
        job.location.toLowerCase().includes(locationQuery.toLowerCase());
      const matchesJobType = jobTypes.length === 0 || jobTypes.includes(job.jobType);
      const matchesWorkMode = workModes.length === 0 || workModes.includes(job.workMode);
      const matchesExperience =
        experienceLevels.length === 0 || experienceLevels.includes(job.experienceLevel);
      const matchesSalaryMin =
        !salaryMin || (job.salaryMin ?? 0) >= Number(salaryMin);
      const matchesSalaryMax =
        !salaryMax || (job.salaryMax ?? Infinity) <= Number(salaryMax);
      return (
        matchesQuery &&
        matchesLocation &&
        matchesJobType &&
        matchesWorkMode &&
        matchesExperience &&
        matchesSalaryMin &&
        matchesSalaryMax
      );
    });
  }, [jobs, query, locationQuery, jobTypes, workModes, experienceLevels, salaryMin, salaryMax]);

  const toggleArray = <T,>(arr: T[], val: T): T[] =>
    arr.includes(val) ? arr.filter((v) => v !== val) : [...arr, val];

  const activeFilterCount =
    jobTypes.length + workModes.length + experienceLevels.length + (locationQuery ? 1 : 0) + (salaryMin ? 1 : 0) + (salaryMax ? 1 : 0);

  const clearAll = () => {
    setJobTypes([]);
    setWorkModes([]);
    setExperienceLevels([]);
    setLocationQuery('');
    setSalaryMin('');
    setSalaryMax('');
    setQuery('');
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Search</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {results.length} job{results.length !== 1 ? 's' : ''} found
            {activeFilterCount > 0 && (
              <span className="ml-1 text-amber-600 font-semibold">
                ({activeFilterCount} filter{activeFilterCount !== 1 ? 's' : ''} active)
              </span>
            )}
          </p>
        </div>
        <Button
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
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-11 text-sm"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Clear search"
          >
            <X className="h-4 w-4 text-zinc-400" />
          </button>
        )}
      </div>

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
              <Button variant="ghost" size="sm" onClick={() => { setQuery(''); clearAll(); }}>
                Clear all
              </Button>
            )}
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-2">
              <label htmlFor="location-filter" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Location
              </label>
              <Input
                id="location-filter"
                placeholder="City or region"
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                className="text-sm"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Salary range</label>
              <div className="flex gap-2">
                <Input
                  placeholder="Min"
                  type="number"
                  value={salaryMin}
                  onChange={(e) => setSalaryMin(e.target.value)}
                  className="text-sm"
                />
                <Input
                  placeholder="Max"
                  type="number"
                  value={salaryMax}
                  onChange={(e) => setSalaryMax(e.target.value)}
                  className="text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Job Type</span>
              <div className="flex flex-wrap gap-1.5">
                {JOB_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setJobTypes((prev) => toggleArray(prev, opt.value))}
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
                    key={opt.value}
                    onClick={() => setWorkModes((prev) => toggleArray(prev, opt.value))}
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
                    key={opt.value}
                    onClick={() => setExperienceLevels((prev) => toggleArray(prev, opt.value))}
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

      {results.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-100 dark:bg-zinc-800">
            <Search className="h-8 w-8 text-zinc-400" />
          </div>
          <h2 className="mt-4 text-xl font-bold">No jobs found</h2>
          <p className="mt-2 max-w-xs text-sm text-zinc-500">
            Try adjusting your search or filters to find what you&apos;re looking for.
          </p>
          <div className="mt-5 flex gap-2">
            <Button variant="outline" size="sm" onClick={clearAll}>
              Clear all filters
            </Button>
            <Button variant="outline" size="sm" onClick={() => (window.location.href = '/discover')}>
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
      )}
    </div>
  );
}

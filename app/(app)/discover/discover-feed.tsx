'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import DiscoverClient from './discover-client';
import { discoverHref, parseDiscoverParams, serializeDiscoverFilters, type DiscoverFilters } from '@/lib/jobs/discover-params';
import { jobTypes, workModes, experiences } from '@/lib/jobs/search-params';
import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<typeof DiscoverClient>, 'filtersPending'> & { filters: DiscoverFilters };

export default function DiscoverFeed({ filters, ...feed }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const stateKey = serializeDiscoverFilters(filters);
  const navigate = (next: DiscoverFilters) => startTransition(() => router.push(discoverHref(next), { scroll: false }));
  const inputClass = 'mt-1 w-full rounded-lg border border-zinc-200 bg-transparent px-3 py-2 dark:border-zinc-700';
  return <>
    <details className="mb-5 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <summary className="cursor-pointer text-sm font-semibold">Feed filters{stateKey ? ' (active)' : ''}</summary>
      <form key={stateKey} className="mt-4" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        navigate(parseDiscoverParams({
          location: String(data.get('location') ?? ''),
          salaryMin: String(data.get('salaryMin') ?? ''),
          salaryMax: String(data.get('salaryMax') ?? ''),
          postedWithin: String(data.get('postedWithin') ?? ''),
          workMode: data.getAll('workMode').map(String),
          jobType: data.getAll('jobType').map(String),
          experience: data.getAll('experience').map(String),
        }));
      }}>
        <fieldset disabled={pending} className="grid gap-4 text-sm sm:grid-cols-3">
          {([{ key: 'workMode', label: 'Work mode', values: workModes }, { key: 'jobType', label: 'Job type', values: jobTypes }, { key: 'experience', label: 'Experience', values: experiences }] as const).map(group =>
            <fieldset key={group.key}>
              <legend className="mb-2 font-medium">{group.label}</legend>
              <div className="flex flex-wrap gap-3">{group.values.map(value =>
                <label key={value} className="flex items-center gap-1 capitalize"><input type="checkbox" name={group.key} value={value} defaultChecked={(filters[group.key] as string[]).includes(value)} />{value.replaceAll('_', ' ')}</label>
              )}</div>
            </fieldset>
          )}
          <label>Location<input name="location" maxLength={200} defaultValue={filters.location} className={inputClass} /></label>
          <label>Minimum salary<input name="salaryMin" type="number" min="0" max="2147483647" step="1" defaultValue={filters.salaryMin ?? ''} className={inputClass} /></label>
          <label>Maximum salary<input name="salaryMax" type="number" min="0" max="2147483647" step="1" defaultValue={filters.salaryMax ?? ''} className={inputClass} /></label>
          <label>Posted within<select name="postedWithin" defaultValue={filters.postedWithin} className={inputClass}><option value="">Any time</option><option value="24h">Past 24 hours</option><option value="7d">Past 7 days</option><option value="30d">Past 30 days</option></select></label>
          <p className="text-xs text-zinc-500 sm:col-span-2">Salary filters require disclosed bounds: minimum at least your minimum, maximum at most your maximum.</p>
          <div className="flex items-center gap-4 sm:col-span-3">
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white">{pending ? 'Applying...' : 'Apply filters'}</button>
            <button type="button" onClick={() => navigate(parseDiscoverParams({}))}>Reset filters</button>
            <Link href={'/search' + (stateKey ? '?' + stateKey : '')}>Open Search</Link>
          </div>
        </fieldset>
      </form>
    </details>
    <div aria-busy={pending}>
      <DiscoverClient key={stateKey} {...feed} filtersPending={pending} />
    </div>
  </>;
}

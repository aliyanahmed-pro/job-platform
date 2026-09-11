import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { mapDbToJob } from './discover';
import type { Job, JobType, WorkMode, ExperienceLevel } from '@/lib/types';

export interface SearchFilters {
  query?: string;
  locationQuery?: string;
  jobTypes?: JobType[];
  workModes?: WorkMode[];
  experienceLevels?: ExperienceLevel[];
  salaryMin?: string;
  salaryMax?: string;
}

export async function getSearchJobs(filters: SearchFilters = {}) {
  try {
    const claims = await getClaims();
    const userId = claims?.sub ?? null;

    if (!userId) {
      return { jobs: [], error: 'You must be signed in to search jobs.' };
    }

    const supabase = await createClient();

    let query = supabase
      .from('jobs')
      .select('*, created_by_user_id')
      .order('created_at', { ascending: false })
      .limit(100);

    // Note: RLS on public.jobs already ensures the user sees only:
    // curated jobs (created_by_user_id IS NULL) + their own imports.
    // We never inject user_id from the browser; auth.uid() is enforced by RLS.

    // Server-side text filtering where sensible (title, company, location, description)
    const q = (filters.query ?? '').trim().toLowerCase();
    if (q) {
      // Supabase .or() with ilike on key fields for search query
      query = query.or(
        `title.ilike.%${q}%,company.ilike.%${q}%,location.ilike.%${q}%,description.ilike.%${q}%`
      );
    }

    if (filters.locationQuery && filters.locationQuery.trim()) {
      const loc = filters.locationQuery.trim();
      query = query.ilike('location', `%${loc}%`);
    }

    if (filters.jobTypes && filters.jobTypes.length > 0) {
      query = query.in('job_type', filters.jobTypes);
    }

    if (filters.workModes && filters.workModes.length > 0) {
      query = query.in('work_mode', filters.workModes);
    }

    if (filters.experienceLevels && filters.experienceLevels.length > 0) {
      query = query.in('experience_level', filters.experienceLevels);
    }

    if (filters.salaryMin && filters.salaryMin.trim() !== '') {
      const min = Number(filters.salaryMin);
      if (!isNaN(min)) {
        query = query.gte('salary_min', min);
      }
    }

    if (filters.salaryMax && filters.salaryMax.trim() !== '') {
      const max = Number(filters.salaryMax);
      if (!isNaN(max)) {
        query = query.lte('salary_max', max);
      }
    }

    const { data, error: dbError } = await query;

    if (dbError) {
      console.error('Search query error:', dbError.message);
      return { jobs: [], error: 'Failed to load jobs. Please try again.' };
    }

    if (!data || data.length === 0) {
      return { jobs: [], error: null };
    }

    // Apply remaining client-side text filter for description if needed (already covered by or above)
    // Apply salary filter client-side as extra guard since salary fields can be null
    const jobs = (data as Record<string, unknown>[])
      .map((row) => mapDbToJob(row))
      .filter((job: Job) => {
        // Text query fallback if DB or didn't fully cover (e.g. multi-word)
        if (q) {
          const searchable = `${job.title} ${job.company} ${job.description} ${job.location}`.toLowerCase();
          if (!searchable.includes(q)) return false;
        }
        // Salary guard: if salaryMin filter set, require salaryMin >= filter or salaryMin null (treat as match? keep lenient)
        // The DB query already handles this; extra guard just to be safe.
        if (filters.salaryMin && filters.salaryMin.trim() !== '') {
          const min = Number(filters.salaryMin);
          if (!isNaN(min) && (job.salaryMin === undefined || job.salaryMin < min)) {
            // If job has no salaryMin disclosed, allow it through (lenient search)
            // Only filter out if salary is explicitly lower
            if (job.salaryMin !== undefined && job.salaryMin < min) return false;
          }
        }
        if (filters.salaryMax && filters.salaryMax.trim() !== '') {
          const max = Number(filters.salaryMax);
          if (!isNaN(max) && (job.salaryMax === undefined || job.salaryMax > max)) {
            if (job.salaryMax !== undefined && job.salaryMax > max) return false;
          }
        }
        return true;
      });

    return { jobs, error: null };
  } catch {
    return { jobs: [], error: 'Unexpected error loading jobs.' };
  }
}

'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { JobType, WorkMode, ExperienceLevel, JobSource } from '@/lib/types';

const JOB_TYPE_OPTIONS: JobType[] = ['full_time', 'part_time', 'contract', 'internship'];
const WORK_MODE_OPTIONS: WorkMode[] = ['remote', 'hybrid', 'onsite'];
const EXPERIENCE_OPTIONS: ExperienceLevel[] = ['entry', 'mid', 'senior', 'lead'];

export interface CreateJobFormData {
  title: string;
  company: string;
  location?: string;
  jobType?: string;
  experienceLevel?: string;
  workMode?: string;
  salaryMin?: string;
  salaryMax?: string;
  sourceUrl?: string;
  description?: string;
}

export async function createJobAction(form: CreateJobFormData) {
  try {
    const claims = await getClaims();
    if (!claims || !claims.sub) {
      return { error: 'You must be signed in to add a job.' };
    }
    const userId = claims.sub;

    // Validate required text fields
    const title = (form.title ?? '').trim();
    const company = (form.company ?? '').trim();
    if (!title) return { error: 'Job title is required.' };
    if (title.length > 200) return { error: 'Title is too long (max 200 characters).' };
    if (!company) return { error: 'Company is required.' };
    if (company.length > 200) return { error: 'Company is too long (max 200 characters).' };

    // Sanitize/trim optional text
    const location = (form.location ?? '').trim() || null;
    const description = (form.description ?? '').trim() || null;

    // Validate enums
    const jobTypeRaw = (form.jobType ?? '').trim();
    let jobType: JobType = 'full_time';
    if (jobTypeRaw) {
      if (!JOB_TYPE_OPTIONS.includes(jobTypeRaw as JobType)) {
        return { error: 'Invalid job type selected.' };
      }
      jobType = jobTypeRaw as JobType;
    }

    const experienceLevelRaw = (form.experienceLevel ?? '').trim();
    let experienceLevel: ExperienceLevel = 'mid';
    if (experienceLevelRaw) {
      if (!EXPERIENCE_OPTIONS.includes(experienceLevelRaw as ExperienceLevel)) {
        return { error: 'Invalid experience level selected.' };
      }
      experienceLevel = experienceLevelRaw as ExperienceLevel;
    }

    const workModeRaw = (form.workMode ?? '').trim();
    let workMode: WorkMode = 'remote';
    if (workModeRaw) {
      if (!WORK_MODE_OPTIONS.includes(workModeRaw as WorkMode)) {
        return { error: 'Invalid work mode selected.' };
      }
      workMode = workModeRaw as WorkMode;
    }

    // Validate salary values
    let salaryMin: number | null = null;
    let salaryMax: number | null = null;

    const minStr = (form.salaryMin ?? '').trim();
    const maxStr = (form.salaryMax ?? '').trim();

    if (minStr) {
      const minNum = Number(minStr);
      if (!Number.isInteger(minNum) || minNum < 0) {
        return { error: 'Salary minimum must be a non-negative integer.' };
      }
      salaryMin = minNum;
    }

    if (maxStr) {
      const maxNum = Number(maxStr);
      if (!Number.isInteger(maxNum) || maxNum < 0) {
        return { error: 'Salary maximum must be a non-negative integer.' };
      }
      salaryMax = maxNum;
    }

    if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) {
      return { error: 'Salary maximum must be greater than or equal to salary minimum.' };
    }

    // Validate source URL if provided
    const sourceUrlRaw = (form.sourceUrl ?? '').trim();
    let sourceUrl: string | null = null;
    if (sourceUrlRaw) {
      try {
        const url = new URL(sourceUrlRaw);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          return { error: 'Source URL must use http or https.' };
        }
        sourceUrl = url.toString();
      } catch {
        return { error: 'Source URL is invalid.' };
      }
    }

    const supabase = await createClient();

    // Force source and owner server-side — never trust browser
    const sourceValue: JobSource = 'user_pasted';

    const { data, error: insertError } = await supabase
      .from('jobs')
      .insert({
        title,
        company,
        location,
        job_type: jobType,
        experience_level: experienceLevel,
        work_mode: workMode,
        salary_min: salaryMin,
        salary_max: salaryMax,
        source_url: sourceUrl,
        description,
        source: sourceValue,
        created_by_user_id: userId,
        match_score: null,
      })
      .select('id')
      .single();

    if (insertError) {
      console.error('Insert job error:', insertError.message);
      return { error: 'Failed to save the job. Please try again.' };
    }

    if (!data || !data.id) {
      return { error: 'Failed to create job. No ID returned.' };
    }

    return { success: true, jobId: data.id as string };
  } catch {
    return { error: 'Unexpected error creating job.' };
  }
}

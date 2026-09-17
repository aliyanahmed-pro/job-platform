'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { revalidatePath } from 'next/cache';
import type { JobType, ExperienceLevel } from '@/lib/types';
import { jobTypes, experiences } from '@/lib/jobs/search-params';

function calculateCompleteness(
  fullName: string,
  headline: string,
  location: string,
  bio: string,
  experienceLevel: ExperienceLevel | '' | undefined | null,
  preferredJobTypes: JobType[],
  preferredLocations: string[],
): number {
  const fields = [
    fullName.trim().length > 0,
    headline.trim().length > 0,
    location.trim().length > 0,
    bio.trim().length > 0,
    !!(experienceLevel && experienceLevel.length > 0),
    preferredJobTypes.length > 0,
    preferredLocations.length > 0,
  ];
  return Math.round(fields.filter(Boolean).length / 7 * 100);
}

export async function saveProfile(formData: FormData) {
  try {
    const claims = await getClaims();
    if (!claims || !claims.sub) {
      return { error: 'You must be signed in to save your profile.' };
    }

    const userId = claims.sub;

    const fullName = String(formData.get('fullName') ?? '').trim();
    const headline = String(formData.get('headline') ?? '').trim();
    const location = String(formData.get('location') ?? '').trim();
    const bio = String(formData.get('bio') ?? '').trim();
    const experienceLevel = (formData.get('experienceLevel') ?? '') as ExperienceLevel | '';
    const experienceLevelForDb = experienceLevel || null;
    const preferredJobTypes = JSON.parse(
      String(formData.get('preferredJobTypes') ?? '[]'),
    ) as JobType[];
    const preferredLocations = JSON.parse(
      String(formData.get('preferredLocations') ?? '[]'),
    ) as string[];
    const desiredSalaryMin = formData.get('desiredSalaryMin')
      ? Number(String(formData.get('desiredSalaryMin')))
      : undefined;
    const desiredSalaryMax = formData.get('desiredSalaryMax')
      ? Number(String(formData.get('desiredSalaryMax')))
      : undefined;
    const jobPreferencesKeywords = JSON.parse(
      String(formData.get('jobPreferencesKeywords') ?? '[]'),
    ) as string[];

    if (!fullName) return { error: 'Full name is required.' };
    const stringArray = (value: unknown): value is string[] =>
      Array.isArray(value) && value.every(item => typeof item === 'string');
    if (!stringArray(preferredJobTypes) || !preferredJobTypes.every(value => jobTypes.includes(value as JobType))
      || !stringArray(preferredLocations) || !stringArray(jobPreferencesKeywords)
      || (experienceLevel && !experiences.includes(experienceLevel))) {
      return { error: 'Choose valid profile preferences.' };
    }
    if ([desiredSalaryMin, desiredSalaryMax].some(value => value !== undefined &&
      (!Number.isInteger(value) || value < 0 || value > 2147483647))
      || (desiredSalaryMin !== undefined && desiredSalaryMax !== undefined && desiredSalaryMin > desiredSalaryMax)) {
      return { error: 'Enter a valid whole-number salary range.' };
    }

    const profileData = {
      id: userId,
      full_name: fullName,
      headline,
      location,
      bio,
      preferred_job_types: preferredJobTypes,
      preferred_locations: preferredLocations,
      experience_level: experienceLevelForDb,
      desired_salary_min: desiredSalaryMin ?? null,
      desired_salary_max: desiredSalaryMax ?? null,
      job_preferences_keywords: jobPreferencesKeywords,
      profile_completeness: calculateCompleteness(
        fullName,
        headline,
        location,
        bio,
        experienceLevel,
        preferredJobTypes,
        preferredLocations,
      ),
      updated_at: new Date().toISOString(),
    };

    const supabase = await createClient();

    const { data, error } = await supabase
      .from('profiles')
      .upsert(profileData, {
        onConflict: 'id',
      })
      .select()
      .single();

    if (error) {
      return { error: 'Failed to save profile. Check your inputs and try again.' };
    }

    revalidatePath('/profile');

    return { success: true, data };
  } catch {
    return { error: 'Unable to save profile. Check your inputs and try again.' };
  }
}

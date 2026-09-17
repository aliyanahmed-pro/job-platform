import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import type { UserProfile } from '@/lib/types';

function emptyProfile(userId: string | null): UserProfile {
  return {
    id: userId ?? '',
    fullName: '',
    headline: '',
    location: '',
    bio: '',
    resumeStoragePath: null,
    resumeOriginalFilename: null,
    preferredJobTypes: [],
    preferredLocations: [],
    experienceLevel: '',
    desiredSalaryMin: undefined,
    desiredSalaryMax: undefined,
    jobPreferencesKeywords: [],
    profileCompleteness: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function mapDbToProfile(row: Record<string, unknown> | null, userId: string): UserProfile {
  if (!row) return emptyProfile(userId);
  return {
    id: row.id as string,
    fullName: (row.full_name as string) ?? '',
    headline: (row.headline as string) ?? '',
    location: (row.location as string) ?? '',
    bio: (row.bio as string) ?? '',
    resumeStoragePath: (row.resume_storage_path as string) ?? null,
    resumeOriginalFilename: (row.resume_original_filename as string) ?? null,
    preferredJobTypes: ((row.preferred_job_types as string[]) ?? []) as UserProfile['preferredJobTypes'],
    preferredLocations: ((row.preferred_locations as string[]) ?? []) as UserProfile['preferredLocations'],
    experienceLevel: ((row.experience_level as string) ?? '') as UserProfile['experienceLevel'],
    desiredSalaryMin: (row.desired_salary_min as number) ?? undefined,
    desiredSalaryMax: (row.desired_salary_max as number) ?? undefined,
    jobPreferencesKeywords: ((row.job_preferences_keywords as string[]) ?? []) as UserProfile['jobPreferencesKeywords'],
    profileCompleteness: (row.profile_completeness as number) ?? 0,
    createdAt: (row.created_at as string) ?? new Date().toISOString(),
    updatedAt: (row.updated_at as string) ?? new Date().toISOString(),
  };
}

export async function getCurrentUserProfile(): Promise<{ profile: UserProfile; userId: string | null; email: string | null }> {
  const claims = await getClaims();
  const userId = claims?.sub ?? null;
  const email = (claims?.email as string) ?? null;

  if (!userId) {
    return { profile: emptyProfile(null), userId: null, email: null };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error && error.code !== 'PGRST116') {
    return { profile: emptyProfile(userId), userId, email };
  }

  return { profile: mapDbToProfile(data, userId), userId, email };
}

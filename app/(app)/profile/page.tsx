import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { getUserStats } from '@/lib/supabase/user-stats';
import { ProfileForm } from './ProfileForm';
import type { UserProfile } from '@/lib/types';

function emptyProfile(userId: string): UserProfile {
  return {
    id: userId,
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

export default async function ProfilePage() {
  const [claims, stats] = await Promise.all([getClaims(), getUserStats()]);
  const userId = claims?.sub ?? null;

  let profile: UserProfile;
  let error: string | null = null;

  if (!userId) {
    profile = emptyProfile('');
    error = 'You must be signed in to view your profile.';
  } else {
    const supabase = await createClient();
    const { data, error: dbError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (dbError && dbError.code !== 'PGRST116') {
      error = 'Failed to load your profile.';
      profile = emptyProfile(userId);
    } else {
      profile = mapDbToProfile(data, userId);
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 dark:border-rose-800 dark:bg-rose-950/30">
          <p className="text-sm font-medium text-rose-700 dark:text-rose-400">{error}</p>
        </div>
      )}

      <ProfileForm key={profile.id || 'empty'} profile={profile} applicationCount={stats.applicationCount} />
    </div>
  );
}

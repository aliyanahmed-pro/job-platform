import 'server-only';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';

export interface UserStats {
  savedCount: number | null;
  applicationCount: number | null;
}

// Deduplicate layout/page reads within a server render, never across users/requests.
export const getUserStats = cache(async (): Promise<UserStats> => {
  const unavailable: UserStats = { savedCount: null, applicationCount: null };
  try {
    const claims = await getClaims();
    if (!claims?.sub) return unavailable;

    const supabase = await createClient();
    const [saved, applications] = await Promise.allSettled([
      supabase.from('job_actions')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', claims.sub)
        .eq('action', 'saved'),
      supabase.from('applications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', claims.sub),
    ]);

    return {
      savedCount: saved.status === 'fulfilled' && !saved.value.error
        ? saved.value.count : null,
      applicationCount: applications.status === 'fulfilled' && !applications.value.error
        ? applications.value.count : null,
    };
  } catch {
    return unavailable;
  }
});

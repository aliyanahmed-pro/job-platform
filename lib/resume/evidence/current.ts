import 'server-only';
import { getClaims } from '@/lib/auth/claims';
import { createClient } from '@/lib/supabase/server';
import { resolveOwnedResumePath } from '../storage';
import { extractResumeBytes } from '../extract';
import { evidenceStore } from './backend';
import { acquireSnapshot, currentBinding } from './snapshot';
import { reuseResumeEvidence } from './core';
import { PROCESSING } from './types';

/** No Server Action/exported endpoint; only the shared server-side matcher calls this. */
export async function currentResumeEvidence() {
  try {
    let claims;
    try { claims = await getClaims(); } catch { return { status: 'authentication_unavailable' } as const; }
    if (!claims || typeof claims.sub !== 'string') return { status: 'unauthenticated' } as const;
    if (process.env.RESUME_EVIDENCE_ENABLED !== 'true') return { status: 'unavailable' } as const;
    const owner = claims.sub;
    const client = await createClient();
    const { data, error } = await client.from('profiles').select('resume_storage_path').eq('id', owner).maybeSingle();
    if (error || !data || typeof data.resume_storage_path !== 'string') return { status: 'unavailable' } as const;
    const path = resolveOwnedResumePath(data.resume_storage_path, owner);
    if (!path) return { status: 'unavailable' } as const;
    const binding = await currentBinding(client, path);
    if (!binding) return { status: 'unavailable' } as const;
    const evidence = await reuseResumeEvidence({
      owner, expected: { ...binding, ...PROCESSING, profile_path: data.resume_storage_path },
      store: evidenceStore(owner),
      current: () => currentBinding(client, path),
      acquire: () => acquireSnapshot(client, binding),
      parse: extractResumeBytes,
    });
    return evidence ? { status: 'success', evidence } as const : { status: 'unavailable' } as const;
  } catch { return { status: 'unavailable' } as const; }
}

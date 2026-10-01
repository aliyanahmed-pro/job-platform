import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { downloadResumeBytes } from '../storage';
import { hashResumeBytes } from '../identity';
import { DOWNLOAD_TIMEOUT_MS, MAX_RESUME_BYTES } from '../limits';
import { sameBinding, type Binding } from './types';

type Client = Awaited<ReturnType<typeof createClient>>;
/** Info is an authenticated authoritative API read, never user-supplied metadata. */
export async function currentBinding(client: Client, path: string): Promise<Binding | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      client.storage.from('resumes').info(path),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), DOWNLOAD_TIMEOUT_MS); }),
    ]);
    if (!result || result.error || !result.data) return null;
    const m = result.data;
    const identity = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 256
      && !/[\u0000-\u001f\u007f]/.test(v);
    if (!identity(m.id) || !identity(m.version) || m.name !== path || m.bucketId !== 'resumes'
      || m.isDeleteMarker === true || m.archivedAt != null
      || !Number.isSafeInteger(m.size) || m.size! <= 0 || m.size! > MAX_RESUME_BYTES
      || (m.etag != null && !identity(m.etag))) return null;
    return { bucket: 'resumes', storage_path: path, storage_object_id: m.id,
      storage_version_id: m.version, storage_etag: m.etag ?? null, content_size: m.size! };
  } catch { return null; }
  finally { clearTimeout(timer); }
}
export async function acquireSnapshot(client: Client, expected: Binding) {
  const downloaded = await downloadResumeBytes(client, expected.storage_path, expected.storage_version_id);
  if (downloaded.status !== 'success' || downloaded.bytes.length !== expected.content_size) return null;
  const hash = hashResumeBytes(downloaded.bytes);
  const after = await currentBinding(client, expected.storage_path);
  if (!after || !sameBinding(expected, after)) return null;
  return { bytes: downloaded.bytes, hash };
}

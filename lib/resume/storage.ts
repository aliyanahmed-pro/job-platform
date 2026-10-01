import 'server-only';

import type { createClient } from '@/lib/supabase/server';
import type { ResumeExtractionFailure } from '@/lib/types/resume-extraction';
import { DOWNLOAD_TIMEOUT_MS, MAX_RESUME_BYTES, MAX_STORAGE_PATH_CHARACTERS } from './limits';

type ResumeClient = Awaited<ReturnType<typeof createClient>>;
type DownloadResult = { status: 'success'; bytes: Uint8Array } | ResumeExtractionFailure;

// Conservative single filename convention. No decoding, trimming, URL resolution,
// or path normalization: rejected input must never be reinterpreted as owned.
export function resolveOwnedResumePath(storedPath: unknown, userId: string): string | null {
  if (userId.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
    || typeof storedPath !== 'string' || !storedPath
    || storedPath.length > MAX_STORAGE_PATH_CHARACTERS) return null;
  const segments = storedPath.split('/');
  if (segments.length !== 1 && segments.length !== 2) return null;
  if (segments.length === 2 && segments[0] !== userId) return null;
  const filename = segments[segments.length - 1];
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,254}$/.test(filename)
    || /[^a-zA-Z0-9._ -]/.test(filename) || /[. ]$/.test(filename)) return null;
  const path = userId + '/' + filename;
  return path.length <= MAX_STORAGE_PATH_CHARACTERS ? path : null;
}

export async function downloadResumeBytes(client: ResumeClient, ownedPath: string, versionId?: string): Promise<DownloadResult> {
  const controller = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let complete = false;
  let deadlineExpired = false;
  const cancel = () => {
    controller.abort();
    if (reader) void reader.cancel().catch(() => {});
  };
  const timeout = Symbol('download_timeout');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      deadlineExpired = true;
      cancel();
      reject(timeout);
    }, DOWNLOAD_TIMEOUT_MS);
  });

  const download = async (): Promise<DownloadResult> => {
    const { data, error } = await client.storage.from('resumes')
      .download(ownedPath, versionId ? { versionId } : {}, { signal: controller.signal, cache: 'no-store' })
      .asStream();
    // Also handle a transport that resolves after our deadline.
    if (controller.signal.aborted) {
      if (data) void data.cancel().catch(() => {});
      throw timeout;
    }
    if (error || !data) {
      return { status: 'extraction_failed', reason: 'download_unavailable' };
    }
    reader = data.getReader();
    // Fixed allocation also bounds overhead from arbitrarily many tiny chunks.
    const buffer = new Uint8Array(MAX_RESUME_BYTES);
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (controller.signal.aborted) throw timeout;
        if (chunk.done) break;
        if (!(chunk.value instanceof Uint8Array)) throw new Error('Invalid stream chunk');
        if (chunk.value.byteLength > MAX_RESUME_BYTES - size) {
          cancel();
          return { status: 'too_large', reason: 'bytes' };
        }
        // Own the snapshot even if a transport reuses its chunk buffers.
        buffer.set(chunk.value, size);
        size += chunk.value.byteLength;
      }
      const bytes = buffer.slice(0, size);
      complete = true;
      return { status: 'success', bytes };
    } finally {
      if (!complete) cancel();
      reader.releaseLock();
    }
  };

  try {
    return await Promise.race([download(), deadline]);
  } catch {
    return { status: 'extraction_failed', reason: deadlineExpired ? 'timeout' : 'download_unavailable' };
  } finally {
    clearTimeout(timer);
    if (!complete) cancel();
  }
}
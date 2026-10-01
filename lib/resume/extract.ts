import 'server-only';

import { getClaims } from '@/lib/auth/claims';
import { createClient } from '@/lib/supabase/server';
import type { ResumeExtractionResult } from '@/lib/types/resume-extraction';
import { resolveOwnedResumePath } from './storage';
import { acquireSnapshot, currentBinding } from './evidence/snapshot';
import { classifyResumeBytes, parsePDF } from './parser';
import { hashResumeBytes } from './identity';
import { normalizeResumeText } from './normalize';
import { EXTRACTOR_VERSION, MAX_NORMALIZED_CHARACTERS, MAX_PDF_PAGES, MAX_RAW_TEXT_CHARACTERS } from './limits';

// Internal helper only. No Server Action, provider call, persistence, or client endpoint.
export async function extractCurrentUserResume(): Promise<ResumeExtractionResult> {
  let userId: string;
  try {
    const claims = await getClaims();
    if (!claims || typeof claims.sub !== 'string' || !claims.sub) return { status: 'unauthenticated' };
    userId = claims.sub;
  } catch {
    return { status: 'extraction_failed', reason: 'authentication_unavailable' };
  }

  let client: Awaited<ReturnType<typeof createClient>>;
  let storedPath: unknown;
  try {
    client = await createClient();
    const { data, error } = await client.from('profiles')
      .select('resume_storage_path').eq('id', userId).maybeSingle();
    if (error) return { status: 'extraction_failed', reason: 'profile_unavailable' };
    if (!data) return { status: 'profile_missing' };
    storedPath = data.resume_storage_path;
    if (storedPath === null) return { status: 'no_resume' };
  } catch {
    return { status: 'extraction_failed', reason: 'profile_unavailable' };
  }

  const path = resolveOwnedResumePath(storedPath, userId);
  if (!path) return { status: 'invalid_file', reason: 'invalid_path' };

  try {
    const binding = await currentBinding(client, path);
    const snapshot = binding ? await acquireSnapshot(client, binding) : null;
    if (!snapshot) return { status: 'extraction_failed', reason: 'download_unavailable' };
    return await extractResumeBytes(snapshot.bytes);
  } catch { return { status: 'extraction_failed', reason: 'download_unavailable' }; }
}

/** Internal bounded parser for an already acquired exact-generation snapshot. */
export async function extractResumeBytes(bytes: Uint8Array): Promise<ResumeExtractionResult> {
  try {
    if (!bytes.length) return { status: 'invalid_file', reason: 'empty_file' };
    const kind = classifyResumeBytes(bytes);
    if (kind === 'unsupported') return { status: 'unsupported_format' };
    if (kind !== 'pdf_candidate') return { status: 'invalid_file', reason: 'malformed' };

    // Hash before parsing so identity always describes the exact downloaded snapshot.
    const contentHash = hashResumeBytes(bytes);
    const parsed = await parsePDF(bytes);
    switch (parsed.status) {
      case 'not_implemented':
        return { status: 'extraction_failed', reason: 'parser_not_implemented' };
      case 'invalid_file':
        return { status: 'invalid_file', reason: 'malformed' };
      case 'too_large':
        return parsed.reason === 'pages' || parsed.reason === 'raw_text'
          ? { status: 'too_large', reason: parsed.reason }
          : { status: 'extraction_failed', reason: 'parser_failed' };
      case 'failure':
        return ['password_protected', 'timeout', 'resource_limit', 'parser_failed'].includes(parsed.reason)
          ? { status: 'extraction_failed', reason: parsed.reason }
          : { status: 'extraction_failed', reason: 'parser_failed' };
      case 'success':
        break;
      default:
        return { status: 'extraction_failed', reason: 'parser_failed' };
    }
    // Defense in depth for the future parser boundary; never trust IPC shape alone.
    if (typeof parsed.text !== 'string' || !Number.isInteger(parsed.pageCount) || parsed.pageCount < 1) {
      return { status: 'extraction_failed', reason: 'parser_failed' };
    }
    if (parsed.pageCount > MAX_PDF_PAGES) return { status: 'too_large', reason: 'pages' };
    if (parsed.text.length > MAX_RAW_TEXT_CHARACTERS) return { status: 'too_large', reason: 'raw_text' };
    const text = normalizeResumeText(parsed.text);
    if (text.length > MAX_NORMALIZED_CHARACTERS) return { status: 'too_large', reason: 'normalized_text' };
    if (!text) return { status: 'no_extractable_text' };
    return {
      status: 'success', format: 'pdf', text, contentHash, extractorVersion: EXTRACTOR_VERSION,
      pageCount: parsed.pageCount, coverage: 'embedded_text_only',
    };
  } catch {
    return { status: 'extraction_failed', reason: 'parser_failed' };
  }
}
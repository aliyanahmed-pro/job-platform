'use server';

import { createClient } from '@/lib/supabase/server';
import { getClaims } from '@/lib/auth/claims';
import { loadAsync } from 'jszip';
import { revalidatePath } from 'next/cache';

const ALLOWED_EXTENSIONS = new Set(['pdf', 'doc', 'docx']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const BUCKET_ID = 'resumes';
const SIGNED_URL_EXPIRY = 60 * 15; // 15 minutes

function getExtension(filename: string): string {
  const parts = filename.split('.');
  return parts.length > 1 ? parts.pop()!.toLowerCase() : '';
}

function signatureForExtension(extension: string): Buffer | null {
  switch (extension) {
    case 'pdf':
      return Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2D]); // %PDF-
    case 'doc':
      return Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]); // OLE2 Compound Document
    case 'docx':
      return Buffer.from([0x50, 0x4B, 0x03, 0x04]); // PK\x03\x04 (ZIP)
    default:
      return null;
  }
}

function bufferStartsWith(buffer: Buffer, sig: Buffer): boolean {
  if (buffer.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buffer[i] !== sig[i]) return false;
  }
  return true;
}

async function validateFile(buffer: Buffer, filename: string): Promise<{ valid: boolean; error?: string }> {
  const extension = getExtension(filename);

  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return { valid: false, error: `Unsupported file type ".${extension}". Allowed: pdf, doc, docx.` };
  }

  const mimeType = (() => {
    switch (extension) {
      case 'pdf': return 'application/pdf';
      case 'doc': return 'application/msword';
      case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      default: return '';
    }
  })();

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return { valid: false, error: `Unsupported MIME type "${mimeType}".` };
  }

  if (buffer.length > MAX_FILE_SIZE) {
    return { valid: false, error: 'File exceeds 10 MB limit.' };
  }

  // File signature check
  const expectedSig = signatureForExtension(extension);
  if (expectedSig && !bufferStartsWith(buffer, expectedSig)) {
    return { valid: false, error: `File signature does not match a valid ${extension.toUpperCase()} file.` };
  }

  // DOCX is a ZIP archive; verify with jszip that it's a valid DOCX (not just any ZIP)
  if (extension === 'docx') {
    try {
      const zip = await loadAsync(buffer);
      const fileNames = Object.keys(zip.files);
      const hasWordXml = fileNames.some((n) => n === 'word/document.xml');
      if (!hasWordXml) {
        return { valid: false, error: 'Invalid DOCX file: missing word/document.xml.' };
      }
    } catch {
      return { valid: false, error: 'Invalid DOCX file: could not parse as a ZIP archive.' };
    }
  }

  return { valid: true };
}

function collisionResistantFilename(originalName: string): string {
  const ext = getExtension(originalName);
  const randomPart = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const timestamp = Date.now().toString(36);
  return `${timestamp}-${randomPart}${ext ? `.${ext}` : ''}`;
}

function sanitizeFilename(originalName: string): string {
  return originalName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 255) || 'resume';
}

type ResumeClient = Awaited<ReturnType<typeof createClient>>;

// Accept legacy bare filenames, but never reinterpret another folder as ours.
function ownedObjectPath(path: string, userId: string): string | null {
  const segments = path.split('/');
  if (segments.some(segment => !segment || segment === '.' || segment === '..') || path.includes('\\')) return null;
  if (segments.length === 1) return userId + '/' + path;
  return segments[0] === userId ? path : null;
}

async function removeObject(supabase: ResumeClient, path: string): Promise<boolean> {
  try {
    const { error } = await supabase.storage.from(BUCKET_ID).remove([path]);
    return !error;
  } catch {
    return false;
  }
}

export async function uploadResume(formData: FormData): Promise<{ success: true; message?: string } | { success: false; error: string }> {
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { success: false, error: 'You must be signed in to upload a resume.' };
    const userId = claims.sub;
    const file = formData instanceof FormData ? formData.get('resume') : null;
    if (!(file instanceof File) || !file.size) return { success: false, error: 'Please select a file to upload.' };
    if (file.size > MAX_FILE_SIZE) return { success: false, error: 'File exceeds 10 MiB limit.' };
    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = await validateFile(buffer, file.name);
    if (!validation.valid) return { success: false, error: validation.error! };

    const supabase = await createClient();
    // Snapshot before upload; the conditional write below detects concurrent changes.
    const { data: profile, error: readError } = await supabase.from('profiles')
      .select('resume_storage_path').eq('id', userId).maybeSingle();
    if (readError) return { success: false, error: 'Unable to load your profile. Please try again.' };
    if (!profile) return { success: false, error: 'Profile not found. Please save your profile first.' };
    const oldPath: string | null = profile.resume_storage_path ?? null;
    const oldObjectPath = oldPath ? ownedObjectPath(oldPath, userId) : null;
    if (oldPath && !oldObjectPath) return { success: false, error: 'Invalid resume path. Please contact support.' };
    const objectPath = userId + '/' + collisionResistantFilename(file.name);
    const contentTypes: Record<string, string> = {
      pdf: 'application/pdf', doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    const { error: uploadError } = await supabase.storage.from(BUCKET_ID).upload(objectPath, buffer, {
      contentType: contentTypes[getExtension(file.name)], upsert: false,
    });
    if (uploadError) return { success: false, error: 'Unable to confirm resume upload. Reload your profile before retrying.' };

    let update = supabase.from('profiles').update({
      resume_storage_path: objectPath, resume_original_filename: sanitizeFilename(file.name),
      updated_at: new Date().toISOString(),
    }).eq('id', userId);
    update = oldPath === null ? update.is('resume_storage_path', null) : update.eq('resume_storage_path', oldPath);
    const { data: updated, error: updateError } = await update.select('id').maybeSingle();
    // A lost response can hide a committed update. Never delete the new file on
    // an ambiguous error: it might now be the active resume.
    if (updateError) return { success: false, error: 'Unable to confirm profile update. Reload your profile before retrying; an unused upload may need cleanup.' };
    if (!updated) {
      const cleaned = await removeObject(supabase, objectPath);
      return { success: false, error: 'Profile changed during upload. Reload and try again.' +
        (cleaned ? '' : ' The unused upload could not be deleted. Please contact support.') };
    }
    const cleaned = !oldObjectPath || await removeObject(supabase, oldObjectPath);
    revalidatePath('/profile');
    return cleaned ? { success: true } : {
      success: true, message: 'Resume replaced, but the previous file could not be deleted. Please contact support.',
    };
  } catch {
    return { success: false, error: 'Unable to confirm resume upload. Reload your profile before retrying; an unused upload may need cleanup.' };
  }
}

export async function removeResume(): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { success: false, error: 'You must be signed in to remove a resume.' };
    const userId = claims.sub;
    const supabase = await createClient();
    const { data: profile, error: readError } = await supabase.from('profiles')
      .select('resume_storage_path').eq('id', userId).maybeSingle();
    if (readError) return { success: false, error: 'Unable to load your profile.' };
    const currentPath: string | null = profile?.resume_storage_path ?? null;
    if (!currentPath) return { success: false, error: 'No resume to remove.' };
    const objectPath = ownedObjectPath(currentPath, userId);
    if (!objectPath) return { success: false, error: 'Invalid resume path. Please contact support.' };
    const { data: updated, error: updateError } = await supabase.from('profiles').update({
      resume_storage_path: null, resume_original_filename: null, updated_at: new Date().toISOString(),
    }).eq('id', userId).eq('resume_storage_path', currentPath).select('id').maybeSingle();
    if (updateError) return { success: false, error: 'Unable to confirm resume removal. Reload your profile; the storage file has been retained.' };
    if (!updated) return { success: false, error: 'Profile changed during removal. Reload and try again.' };
    const cleaned = await removeObject(supabase, objectPath);
    revalidatePath('/profile');
    return cleaned ? { success: true } : {
      success: true, warning: 'Resume removed from your profile, but the file could not be deleted. Please contact support.',
    };
  } catch {
    return { success: false, error: 'Unable to confirm resume removal. Reload your profile before retrying.' };
  }
}

export async function getSignedResumeUrl(): Promise<{ url: string | null } | { success: false; error: string }> {
  try {
    const claims = await getClaims();
    if (!claims?.sub) return { success: false, error: 'You must be signed in.' };
    const supabase = await createClient();
    const { data: profile, error: readError } = await supabase.from('profiles')
      .select('resume_storage_path').eq('id', claims.sub).maybeSingle();
    if (readError) return { success: false, error: 'Failed to load profile.' };
    if (!profile?.resume_storage_path) return { url: null };
    const objectPath = ownedObjectPath(profile.resume_storage_path, claims.sub);
    if (!objectPath) return { success: false, error: 'Invalid resume path.' };
    const { data, error } = await supabase.storage.from(BUCKET_ID)
      .createSignedUrl(objectPath, SIGNED_URL_EXPIRY, { download: true });
    if (error || !data) return { success: false, error: 'Failed to generate signed URL.' };
    return { url: data.signedUrl };
  } catch {
    return { success: false, error: 'Failed to generate signed URL.' };
  }
}

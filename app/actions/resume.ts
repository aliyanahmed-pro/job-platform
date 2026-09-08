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
      return Buffer.from([0x25, 0x50, 0x44, 0x46]); // %PDF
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

async function ensureProfileExists(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<{ exists: boolean; error?: string }> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .single();

  if (error && error.code === 'PGRST116') {
    return { exists: false };
  }
  if (error) {
    return { exists: false, error: error.message };
  }

  return { exists: !!data };
}

export async function uploadResume(formData: FormData): Promise<{ success: true; message?: string } | { success: false; error: string }> {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { success: false, error: 'You must be signed in to upload a resume.' };
  }

  const userId = claims.sub;
  const file = formData.get('resume') as File | null;

  if (!file || file.size === 0) {
    return { success: false, error: 'Please select a file to upload.' };
  }

  const supabase = await createClient();

  // Check that a profiles row exists; do not create a stub
  const profileCheck = await ensureProfileExists(supabase, userId);
  if (!profileCheck.exists) {
    if (profileCheck.error) {
      return { success: false, error: profileCheck.error };
    }
    return { success: false, error: 'Profile not found. Please save your profile first.' };
  }

  // Read file into a buffer
  const bytes = new Uint8Array(await file.arrayBuffer());
  const buffer = Buffer.from(bytes);

  // Validate extension, MIME type, and file signature
  const validation = await validateFile(buffer, file.name);
  if (!validation.valid) {
    return { success: false, error: validation.error! };
  }

  // Generate collision-resistant filename preserving extension
  const safeFilename = collisionResistantFilename(file.name);
  const objectPath = `${userId}/${safeFilename}`;

  // Upload to Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from(BUCKET_ID)
    .upload(objectPath, buffer, {
      contentType: file.type || (() => {
        switch (getExtension(file.name)) {
          case 'pdf': return 'application/pdf';
          case 'doc': return 'application/msword';
          case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
          default: return '';
        }
      })(),
      upsert: false,
    });

  if (uploadError) {
    return { success: false, error: `Failed to upload resume: ${uploadError.message}` };
  }

  // Load current resume_storage_path from the DB
  const { data: currentProfile, error: fetchError } = await supabase
    .from('profiles')
    .select('resume_storage_path')
    .eq('id', userId)
    .single();

  if (fetchError && fetchError.code !== 'PGRST116') {
    // Rollback: delete the newly uploaded file
    await supabase.storage.from(BUCKET_ID).remove([objectPath]).catch(() => {});
    return { success: false, error: 'Failed to read profile. Upload rolled back.' };
  }

  const oldPath = currentProfile?.resume_storage_path ?? null;

  // Update DB with new path and sanitized original filename
  const { error: updateError } = await supabase
    .from('profiles')
    .update({ resume_storage_path: objectPath, resume_original_filename: sanitizeFilename(file.name), updated_at: new Date().toISOString() })
    .eq('id', userId);

  if (updateError) {
    // Rollback: delete the newly uploaded file
    await supabase.storage.from(BUCKET_ID).remove([objectPath]).catch(() => {});
    return { success: false, error: 'Failed to update profile. Upload rolled back.' };
  }

  // Delete old file if one existed
  let cleanupWarning: string | undefined;
  if (oldPath) {
    const oldObjectPath = oldPath.startsWith(`${userId}/`) ? oldPath : `${userId}/${oldPath}`;
    const { error: deleteError } = await supabase.storage.from(BUCKET_ID).remove([oldObjectPath]);
    if (deleteError) {
      cleanupWarning = 'Resume replaced successfully, but failed to delete the previous file. Please contact support.';
    }
  }

  revalidatePath('/profile');

  if (cleanupWarning) {
    return { success: true, message: cleanupWarning };
  }
  return { success: true };
}

export async function removeResume(): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { success: false, error: 'You must be signed in to remove a resume.' };
  }

  const userId = claims.sub;
  const supabase = await createClient();

  // Load current resume_storage_path server-side
  const { data: currentProfile, error: fetchError } = await supabase
    .from('profiles')
    .select('resume_storage_path')
    .eq('id', userId)
    .single();

  if (fetchError && fetchError.code !== 'PGRST116') {
    return { success: false, error: 'Failed to load profile.' };
  }

  const currentPath = currentProfile?.resume_storage_path ?? null;

  if (!currentPath) {
    return { success: false, error: 'No resume to remove.' };
  }

  // Clear DB path and original filename
  const { error: updateError } = await supabase
    .from('profiles')
    .update({ resume_storage_path: null, resume_original_filename: null, updated_at: new Date().toISOString() })
    .eq('id', userId);

  if (updateError) {
    return { success: false, error: 'Failed to clear resume from profile.' };
  }

  // Delete the storage object
  const objectPath = currentPath.startsWith(`${userId}/`) ? currentPath : `${userId}/${currentPath}`;
  const { error: deleteError } = await supabase.storage.from(BUCKET_ID).remove([objectPath]);

  if (deleteError) {
    // Keep DB path cleared, return cleanup warning
    revalidatePath('/profile');
    return {
      success: true,
      warning: 'Resume removed from your profile, but failed to delete the storage file. Please contact support to clean up the file.',
    };
  }

  revalidatePath('/profile');

  return { success: true };
}

export async function getSignedResumeUrl(): Promise<{ url: string | null } | { success: false; error: string }> {
  const claims = await getClaims();
  if (!claims || !claims.sub) {
    return { success: false, error: 'You must be signed in.' };
  }

  const userId = claims.sub;
  const supabase = await createClient();

  // Load current resume_storage_path server-side
  const { data: currentProfile, error: fetchError } = await supabase
    .from('profiles')
    .select('resume_storage_path')
    .eq('id', userId)
    .single();

  if (fetchError && fetchError.code !== 'PGRST116') {
    return { success: false, error: 'Failed to load profile.' };
  }

  const currentPath = currentProfile?.resume_storage_path ?? null;

  if (!currentPath) {
    return { url: null };
  }

  const objectPath = currentPath.startsWith(`${userId}/`) ? currentPath : `${userId}/${currentPath}`;

  const { data, error } = await supabase.storage
    .from(BUCKET_ID)
    .createSignedUrl(objectPath, SIGNED_URL_EXPIRY);

  if (error) {
    return { success: false, error: 'Failed to generate signed URL.' };
  }

  return { url: data.signedUrl };
}

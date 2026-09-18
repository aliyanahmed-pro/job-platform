import 'server-only';

import { createHash } from 'node:crypto';
import type { ResumeContentHash } from '@/lib/types/resume-extraction';

export function hashResumeBytes(bytes: Uint8Array): ResumeContentHash {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}
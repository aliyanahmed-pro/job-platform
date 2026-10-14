import 'server-only';

import { generateCoverLetterAIText, type AITextGenerationResult } from '../ai';
import { createProtectedCoverLetterAIRequest } from './ai-request';
import { loadCoverLetterContext } from './context';
import { providerPolicyPublicResult } from './provider-policy';
import { currentProviderPolicyEvidence } from './provider-policy-source';
import { createCoverLetterError, createCoverLetterSuccess } from './validation';
import type { CoverLetterResult } from './types';

type AITransportFailure = Extract<AITextGenerationResult, { status: 'failure' }>;

/** Sanitized mapping of a transport failure; raw provider errors never escape. */
function transportFailure(result: AITransportFailure): CoverLetterResult {
  if (result.code === 'timeout') return createCoverLetterError('timeout');
  if (result.code === 'invalid_response') return createCoverLetterError('invalid_response');
  return createCoverLetterError('generation_failed');
}

/**
 * Server-only cover-letter generation orchestrator.
 *
 * Accepts only an application id. Ownership, authentication, and minimization come
 * from the 3F-B loader; provider approval comes from the server-owned 3F-A policy
 * source; the protected request and its single-use capability come from 3F-A. No
 * prompt text, resume/job text, provider/model choice, or raw application object is
 * ever accepted from the caller, and the generic text-generation path is never used.
 */
export async function generateCoverLetter(applicationId: unknown): Promise<CoverLetterResult> {
  if (typeof applicationId !== 'string') return createCoverLetterError('not_found');

  let loaded: Awaited<ReturnType<typeof loadCoverLetterContext>>;
  try {
    loaded = await loadCoverLetterContext(applicationId);
  } catch {
    return createCoverLetterError('context_unavailable');
  }
  if (loaded.status !== 'success') return loaded;

  // Server-owned policy evidence only; caller input never reaches this resolver.
  let policyEvidence: unknown;
  try {
    policyEvidence = currentProviderPolicyEvidence();
  } catch {
    return createCoverLetterError('provider_policy_blocked');
  }
  // Reuses the 3F-A public boundary: any non-approved policy returns the fixed,
  // sanitized provider_policy_blocked result without revealing internal reasons.
  const blocked = providerPolicyPublicResult(policyEvidence);
  if (blocked) return blocked;

  let request: ReturnType<typeof createProtectedCoverLetterAIRequest>;
  try {
    request = createProtectedCoverLetterAIRequest(loaded.context, policyEvidence);
  } catch {
    return createCoverLetterError('generation_failed');
  }
  if (!request) return createCoverLetterError('generation_failed');

  // The opaque capability is passed by identity and consumed exactly once here.
  try {
    const transport = await generateCoverLetterAIText(request);
    if (transport.status === 'success') return createCoverLetterSuccess(transport.text, loaded.context.notices);
    if (transport.status === 'unavailable') return createCoverLetterError('unavailable');
    return transportFailure(transport);
  } catch {
    return createCoverLetterError('generation_failed');
  }
}

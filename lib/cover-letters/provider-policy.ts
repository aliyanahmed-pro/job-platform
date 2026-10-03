import 'server-only';

import { createCoverLetterError } from './validation';
import type { CoverLetterResult } from './types';

export const PROVIDER_POLICY_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

export type ProviderPolicyBlockReason =
  | 'not_configured'
  | 'invalid_policy'
  | 'incomplete_verification'
  | 'stale_verification'
  | 'dynamic_routing'
  | 'upstream_not_pinned'
  | 'openrouter_controls_missing';

export interface ProviderPolicyEvidence {
  providerIdentity: string;
  endpointIdentity: string;
  modelIdentity: string;
  routingMode: 'direct' | 'fixed' | 'dynamic';
  upstreamProviderIdentities?: string[];
  openRouterCompatible: boolean;
  requestControls?: {
    provider?: {
      zdr?: boolean;
      data_collection?: 'deny' | 'allow' | 'unknown';
    };
  };
  verification: {
    verifiedAt: string;
    retention: { verified: boolean; source: string };
    training: { verified: boolean; policy: 'disabled' | 'enabled' | 'unknown'; source: string };
    dataCollection: { verified: boolean; policy: 'deny' | 'allow' | 'unknown'; source: string };
    routing: { verified: boolean; source: string };
    applicationLogging: { reviewed: boolean; source: string };
  };
}

export type ProviderPolicyDecision =
  | { status: 'blocked'; reason: ProviderPolicyBlockReason }
  | {
      status: 'approved';
      requestRequirements?: { provider: { zdr: true; data_collection: 'deny' } };
    };

/** No configured evidence is the permanent default until a caller supplies a reviewed record. */
export const DEFAULT_PROVIDER_POLICY: ProviderPolicyDecision = Object.freeze({
  status: 'blocked', reason: 'not_configured',
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function boundedLabel(value: unknown, maxLength = 300): value is string {
  return typeof value === 'string' && value.trim().length > 0
    && value.length <= maxLength && !/[\u0000-\u001f\u007f]/u.test(value);
}

function validVerificationDate(value: unknown, nowMs: number): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u.test(value)) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time > nowMs + MAX_FUTURE_SKEW_MS) return null;
  return time;
}

function hasVerifiedSource(value: unknown, field: 'verified' | 'reviewed'): boolean {
  return isRecord(value) && value[field] === true && boundedLabel(value.source, 500);
}

/**
 * Pure, default-deny policy evaluation. Verification is valid for at most 90 days;
 * callers pass `nowMs` explicitly in tests and may use the current clock in actions.
 */
export function evaluateProviderPolicy(value?: unknown, nowMs = Date.now()): ProviderPolicyDecision {
  if (value === undefined || value === null) return DEFAULT_PROVIDER_POLICY;
  if (!isRecord(value) || !boundedLabel(value.providerIdentity, 200)
    || !boundedLabel(value.endpointIdentity, 300) || !boundedLabel(value.modelIdentity, 200)
    || !['direct', 'fixed', 'dynamic'].includes(String(value.routingMode))
    || typeof value.openRouterCompatible !== 'boolean' || !isRecord(value.verification)
    || !Number.isFinite(nowMs)) {
    return { status: 'blocked', reason: 'invalid_policy' };
  }

  const verification = value.verification;
  const verifiedAt = validVerificationDate(verification.verifiedAt, nowMs);
  if (verifiedAt === null) return { status: 'blocked', reason: 'invalid_policy' };
  if (nowMs - verifiedAt > PROVIDER_POLICY_MAX_AGE_MS) return { status: 'blocked', reason: 'stale_verification' };

  const controlsComplete = hasVerifiedSource(verification.retention, 'verified')
    && hasVerifiedSource(verification.training, 'verified')
    && isRecord(verification.training) && verification.training.policy === 'disabled'
    && hasVerifiedSource(verification.dataCollection, 'verified')
    && isRecord(verification.dataCollection) && verification.dataCollection.policy === 'deny'
    && hasVerifiedSource(verification.routing, 'verified')
    && hasVerifiedSource(verification.applicationLogging, 'reviewed');
  if (!controlsComplete) return { status: 'blocked', reason: 'incomplete_verification' };

  if (value.routingMode === 'dynamic') return { status: 'blocked', reason: 'dynamic_routing' };
  if (value.routingMode === 'fixed') {
    const upstreams = value.upstreamProviderIdentities;
    if (!Array.isArray(upstreams) || upstreams.length === 0
      || upstreams.some(upstream => !boundedLabel(upstream, 200))) {
      return { status: 'blocked', reason: 'upstream_not_pinned' };
    }
  }

  if (value.openRouterCompatible) {
    const options = value.requestControls;
    const provider = isRecord(options) && isRecord(options.provider) ? options.provider : null;
    if (!provider || provider.zdr !== true || provider.data_collection !== 'deny') {
      return { status: 'blocked', reason: 'openrouter_controls_missing' };
    }
    return {
      status: 'approved',
      requestRequirements: { provider: { zdr: true, data_collection: 'deny' } },
    };
  }
  return { status: 'approved' };
}

/** Stable public boundary; internal block reasons and evidence never leave the server. */
export function providerPolicyPublicResult(value?: unknown, nowMs = Date.now()): CoverLetterResult | null {
  return evaluateProviderPolicy(value, nowMs).status === 'approved'
    ? null
    : createCoverLetterError('provider_policy_blocked');
}

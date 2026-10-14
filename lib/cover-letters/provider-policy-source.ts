import 'server-only';

/**
 * Server-owned source of provider-policy evidence for the cover-letter path.
 *
 * No provider is approved for this project. This resolver intentionally returns
 * `undefined`, which the canonical evaluator maps to the default-deny `blocked`
 * decision, so the live generation path stays closed in production.
 *
 * A future, separately authorized record must be supplied here through a
 * server-owned channel only. Browser, caller, or request input must never reach
 * this resolver, and no fake approval may be introduced to open the gate.
 */
export function currentProviderPolicyEvidence(): unknown {
  return undefined;
}

# Phase 3F-A cover-letter foundation

This folder contains the offline contracts and validators for the later cover-letter generation action. Generation must accept only an application ID, derive its owner from verified claims, load the stored job/profile through the authenticated server client, and use `currentResumeEvidence()` for resume evidence. Resume tokens are lexical relevance hints, not proof of a qualification. Generated text remains ephemeral until a later, separately authorized save action is implemented.

## Provider retention gate

The foundation is default-deny. `lib/cover-letters/provider-policy.ts` returns `blocked` when policy evidence is absent, invalid, incomplete, stale (older than 90 days), or ambiguous. Approval requires named provider, endpoint, model, direct or pinned routing, current retention verification, verified no-training policy, verified `data_collection: deny`, routing verification, and application-logging review. Each control carries source metadata and one recorded verification timestamp. A dynamic route is blocked. A fixed router must name its approved upstream providers. Policy evaluation performs no network or database access.

Generic AI requests use `buildAIPrompt()` and `generateAIText()` and remain available to unrelated internal features. Cover-letter instructions are private to the server-only `cover-letters/ai-request.ts` module and are no longer exported from the generic prompt module. `createProtectedCoverLetterAIRequest()` checks the complete current provider evidence before it builds the prompt, then returns an opaque, single-use capability tracked by object identity. The provider transport accepts that capability only through `generateCoverLetterAIText()`; generic prompt objects and forged public shapes are rejected. This closes the earlier bypass by enforcing approval at the request/provider boundary rather than relying only on the cover-letter prompt builder.

The future server action must still obtain policy evidence from a server-owned source, authenticate/authorize before loading personal context, and return the fixed `provider_policy_blocked` result when evidence is missing or invalid. The policy record must never come from the browser. No provider is currently approved and live generation remains deferred.

### Local AI path audit

`lib/ai.ts` reads `AI_PROVIDER_BASE_URL`, `AI_PROVIDER_KEY`, and `AI_MODEL` only on the server. It appends `/chat/completions` to the configured base URL and sends the configured model through a generic OpenAI-compatible request. Source code does not identify the configured endpoint as OpenRouter, OmniRoute, or another specific provider. The actual provider and upstream route cannot be determined from local source without inspecting the deployment environment, which was intentionally not read. A configured generic router may choose upstreams; the source code does not establish whether routing is fixed or dynamic.

The adapter constructs a fixed request body (`model`, `messages`, `stream`, `n`, `max_tokens`) and has no caller-controlled provider-option passthrough. Therefore it cannot currently send OpenRouter's request-level `provider.zdr` or `provider.data_collection` options. No cover-letter generation action exists in this checkpoint.

The adapter and prompt builder contain no prompt, response, resume-text, or draft logging. The AI adapter returns only generated text or fixed sanitized errors and does not log provider response bodies. The new cover-letter foundation also adds no logging. Application logging is a separate retention layer and must be reviewed before approval.

### OpenRouter-specific verification requirements

For a future OpenRouter endpoint, ZDR is endpoint-level; a model name alone does not establish ZDR. The policy representation can require both request-level `provider.zdr: true` and `provider.data_collection: "deny"`. Those are represented as required constraints only; this checkpoint does not add them to a network request or assert they have been sent or accepted.

OpenRouter's statement about its own service not using inputs or outputs for model training does not establish the policies of the selected upstream model providers. Its free router can select free models/providers dynamically, so a generic/free dynamic route is not approved for sensitive resume data. Verify retention, training/data collection, and routing for the actual endpoint and every pinned upstream that can receive the request. OpenRouter's current service terms require users to be 18 or older; a future UI or action must preserve that requirement and must not bypass it.

Before any authorized live test with personal resume/application context, verify the current policy for the actual endpoint from authoritative provider documentation and account settings, verify the exact routing behavior, and review both upstream and application logging/retention. Do not treat an adapter flag or configuration value as proof that provider policy is enforced. No provider was live-verified or approved for this project during 3F-A. Verification must be refreshed when provider, endpoint, model, routing, terms, or privacy policies change; stale evidence returns to blocked.

Prompt role separation and JSON encoding are defense layers only; they do not guarantee immunity to instructions embedded in stored job or profile text. Output checks are similarly conservative safeguards, not proof of factuality. No personal data should be sent to a model until the provider gate has been explicitly approved and current.

The in-memory rate-limit interface, generation action, context loader, UI, and persistence are intentionally outside this foundation checkpoint.

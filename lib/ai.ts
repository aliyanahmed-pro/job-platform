import 'server-only';

import { buildAIPrompt, type AIPromptInput } from './ai-prompts';
import { consumeProtectedCoverLetterAIRequest, type ProtectedCoverLetterAIRequest } from './cover-letters/ai-request';

export type AIConfigurationResult = { status: 'configured' } | AIUnavailable;
export type AIUnavailable = {
  status: 'unavailable';
  code: 'missing_configuration' | 'invalid_configuration';
  error: string;
};
export type AITextGenerationInput = AIPromptInput;
export type AITextGenerationResult =
  | { status: 'success'; text: string }
  | AIUnavailable
  | { status: 'failure'; code: 'invalid_input' | 'timeout' | 'request_failed' | 'invalid_response'; error: string };

type ProviderConfiguration = { endpoint: string; key: string; model: string; timeoutMs: number };
const MAX_RESPONSE_BYTES = 128 * 1024;
const MAX_OUTPUT_CHARACTERS = 16000;

function unavailable(code: AIUnavailable['code']): AIUnavailable {
  return { status: 'unavailable', code, error: 'AI generation is unavailable. Contact the administrator.' };
}

// Configuration and credentials never leave this module. No caller overrides.
function readConfiguration(): ProviderConfiguration | AIUnavailable {
  const base = process.env.AI_PROVIDER_BASE_URL?.trim();
  const key = process.env.AI_PROVIDER_KEY?.trim();
  const model = process.env.AI_MODEL?.trim();
  if (!base || !key || !model) return unavailable('missing_configuration');
  const timeoutValue = process.env.AI_REQUEST_TIMEOUT_MS;
  const timeoutMs = timeoutValue === undefined ? 15000 : Number(timeoutValue);
  if ((timeoutValue !== undefined && !/^\d+$/.test(timeoutValue))
    || !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000
    || !/^[\x21-\x7e]+$/.test(key) || model.length > 200 || /[\u0000-\u001f\u007f]/.test(model)) {
    return unavailable('invalid_configuration');
  }
  try {
    if (!/^https?:\/\//i.test(base) || /[\s\\]/.test(base)) return unavailable('invalid_configuration');
    const url = new URL(base);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname
      || url.username || url.password || url.search || url.hash) return unavailable('invalid_configuration');
    // Base URL includes any API version prefix, e.g. https://provider.example/v1.
    url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions';
    return { endpoint: url.toString(), key, model, timeoutMs };
  } catch {
    return unavailable('invalid_configuration');
  }
}

export function getAIConfiguration(): AIConfigurationResult {
  const config = readConfiguration();
  return 'status' in config ? config : { status: 'configured' };
}

function failure(code: Extract<AITextGenerationResult, { status: 'failure' }>['code']): AITextGenerationResult {
  const errors = {
    invalid_input: 'AI input is invalid or too large.',
    timeout: 'AI generation timed out. Please try again.',
    request_failed: 'AI generation failed. Please try again.',
    invalid_response: 'AI returned an unusable response. Please try again.',
  };
  return { status: 'failure', code, error: errors[code] };
}

async function readBoundedResponse(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body) throw new Error('Invalid response');
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  let complete = false;
  try {
    const declaredSize = response.headers.get('content-length');
    if (declaredSize && Number(declaredSize) > MAX_RESPONSE_BYTES) throw new Error('Response too large');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let bytes = 0;
    while (true) {
      if (signal.aborted) throw new Error('Aborted');
      const chunk = await reader.read();
      if (signal.aborted) throw new Error('Aborted');
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new Error('Response too large');
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    complete = true;
    return JSON.parse(text) as unknown;
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!complete) cancel();
    reader.releaseLock();
  }
}

function generatedText(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('choices' in value)
    || !Array.isArray(value.choices) || value.choices.length !== 1) return null;
  const choice = value.choices[0];
  if (!choice || choice.finish_reason !== 'stop') return null;
  const message = choice.message;
  if (!message || message.role !== 'assistant' || typeof message.content !== 'string'
    || message.refusal || message.tool_calls || message.function_call) return null;
  const text = message.content.trim();
  return text && text.length <= MAX_OUTPUT_CHARACTERS ? text : null;
}

// Internal server helper, NOT a Server Action or public endpoint. Future actions
// must authenticate/authorize and verify provider retention before sending PII.
// The only provider-specific protocol mapping belongs here.
async function sendPrompt(prompt: { system: string; user: string }): Promise<AITextGenerationResult> {
  const config = readConfiguration();
  if ('status' in config) return config;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
        stream: false, n: 1, max_tokens: 2048,
      }),
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      return failure('request_failed');
    }
    try {
      const text = generatedText(await readBoundedResponse(response, controller.signal));
      return text === null ? failure('invalid_response') : { status: 'success', text };
    } catch {
      return failure(controller.signal.aborted ? 'timeout' : 'invalid_response');
    }
  } catch {
    return failure(controller.signal.aborted ? 'timeout' : 'request_failed');
  } finally {
    clearTimeout(timer);
  }
}

/** Generic text generation remains available to unrelated internal features. */
export async function generateAIText(input: AITextGenerationInput): Promise<AITextGenerationResult> {
  const prompt = buildAIPrompt(input);
  if (!prompt) return failure('invalid_input');
  return sendPrompt(prompt);
}

/** Cover-letter transport accepts only an opaque request created after policy approval. */
export async function generateCoverLetterAIText(request: ProtectedCoverLetterAIRequest): Promise<AITextGenerationResult> {
  const prompt = consumeProtectedCoverLetterAIRequest(request);
  if (!prompt) return failure('invalid_input');
  return sendPrompt(prompt);
}

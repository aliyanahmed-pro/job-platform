import 'server-only';

import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { Readable } from 'node:stream';
import {
  MAX_RESUME_BYTES, MAX_PDF_PAGES, MAX_RAW_TEXT_CHARACTERS,
  PARSER_TIMEOUT_MS, MAX_PARSER_RESULT_BYTES, PARSER_CLEANUP_TIMEOUT_MS,
} from './limits';

export type ResumeByteKind = 'pdf_candidate' | 'unsupported' | 'malformed';

export function classifyResumeBytes(bytes: Uint8Array): ResumeByteKind {
  const startsWith = (signature: number[]) =>
    bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf_candidate';
  // Local entry, empty archive, and spanning ZIP signatures. Never inflate ZIP input.
  if ([[0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06], [0x50, 0x4b, 0x07, 0x08]]
    .some(startsWith)) return 'unsupported';
  if (startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'unsupported';
  return 'malformed';
}

export type PDFParserResult =
  | { status: 'success'; text: string; pageCount: number }
  | { status: 'not_implemented' }
  | { status: 'invalid_file' }
  | { status: 'too_large'; reason: 'pages' | 'raw_text' }
  | { status: 'failure'; reason: 'password_protected' | 'timeout' | 'resource_limit' | 'parser_failed' };

type ParserSlot = { active: boolean; quarantined: boolean };
const SLOT_KEY = Symbol.for('job-platform.resume-parser.slot.v1');
// Shared across module copies/hot reload within this Node global, not across a fleet.
const registry = globalThis as typeof globalThis & { [key: symbol]: ParserSlot | undefined };
const slot = registry[SLOT_KEY] ??= { active: false, quarantined: false };

function parserEnvironment(): NodeJS.ProcessEnv {
  // Next.js declares NODE_ENV required, but an isolated child intentionally omits it.
  const env = { TZ: 'UTC' } as unknown as NodeJS.ProcessEnv;
  if (process.platform === 'win32') {
    // libuv supplies these from Windows defaults if omitted. Blank them explicitly.
    for (const key of ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'PATH', 'SYSTEMDRIVE',
      'TEMP', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR']) env[key] = '';
    env.SystemRoot = process.env.SystemRoot;
  }
  return env;
}
function failed(reason: Extract<PDFParserResult, { status: 'failure' }>['reason']): PDFParserResult {
  return { status: 'failure', reason };
}

function validateResult(value: unknown): PDFParserResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const exactKeys = (...keys: string[]) =>
    Object.keys(item).length === keys.length && keys.every(key => Object.hasOwn(item, key));
  switch (item.status) {
    case 'not_implemented':
    case 'invalid_file':
      return exactKeys('status') ? { status: item.status } : null;
    case 'too_large':
      return exactKeys('status', 'reason') && (item.reason === 'pages' || item.reason === 'raw_text')
        ? { status: 'too_large', reason: item.reason } : null;
    case 'failure':
      return exactKeys('status', 'reason')
        && (item.reason === 'password_protected' || item.reason === 'timeout'
          || item.reason === 'resource_limit' || item.reason === 'parser_failed')
        ? { status: 'failure', reason: item.reason } : null;
    case 'success':
      return exactKeys('status', 'text', 'pageCount') && typeof item.text === 'string'
        && item.text.length <= MAX_RAW_TEXT_CHARACTERS
        && typeof item.pageCount === 'number' && Number.isInteger(item.pageCount)
        && item.pageCount >= 1 && item.pageCount <= MAX_PDF_PAGES
        ? { status: 'success', text: item.text, pageCount: item.pageCount } : null;
    default:
      return null;
  }
}

// Private process boundary only. The production child remains a truthful stub.
// The heap flag is not a total-memory limit or an OS security sandbox.
export async function parsePDF(bytes: Uint8Array): Promise<PDFParserResult> {
  if (!(bytes instanceof Uint8Array)) return { status: 'invalid_file' };
  if (bytes.byteLength > MAX_RESUME_BYTES) return failed('resource_limit');
  if (classifyResumeBytes(bytes) !== 'pdf_candidate') return { status: 'invalid_file' };
  if (slot.active || slot.quarantined) return failed('resource_limit');
  slot.active = true;

  return new Promise<PDFParserResult>(resolveResult => {
    let child: ChildProcess | undefined;
    let output: Readable | undefined;
    let snapshot: Uint8Array | undefined;
    let resultBuffer: Uint8Array | undefined;
    let resultSize = 0;
    let offset = 0;
    let inputFinished = false;
    let outputEnded = false;
    let closed = false;
    let settled = false;
    let terminal: PDFParserResult | undefined;
    let cleanupTimer: ReturnType<typeof setTimeout> | undefined;

    const settle = (result: PDFParserResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      clearTimeout(cleanupTimer);
      snapshot = undefined;
      resultBuffer = undefined;
      resolveResult(result);
    };

    const onFailure = () => terminate(failed('parser_failed'));

    const removeListeners = () => {
      child?.off('error', onFailure);
      child?.off('close', onClose);
      child?.stdin?.off('error', onFailure);
      output?.off('error', onFailure);
      output?.off('data', onData);
      output?.off('end', onEnd);
    };

    const onClose = (code: number | null, signal: NodeJS.Signals | null) => {
      closed = true;
      clearTimeout(deadline);
      clearTimeout(cleanupTimer);
      removeListeners();
      // After the watchdog, quarantine lasts until this application process restarts.
      if (!slot.quarantined) slot.active = false;
      if (settled) return;
      if (terminal) { settle(terminal); return; }
      if (code !== 0 || signal !== null || !inputFinished || !outputEnded || !resultSize || !resultBuffer) {
        settle(failed('parser_failed'));
        return;
      }
      try {
        const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
          .decode(resultBuffer.subarray(0, resultSize));
        settle(validateResult(JSON.parse(text)) ?? failed('parser_failed'));
      } catch {
        settle(failed('parser_failed'));
      }
    };

    const terminate = (result: PDFParserResult) => {
      if (terminal || closed || settled) return;
      terminal = result; // Mark before destroying pipes/aborting the child.
      clearTimeout(deadline);
      snapshot = undefined;
      resultBuffer = undefined;
      child?.stdin?.destroy();
      output?.destroy();
      cleanupTimer = setTimeout(() => {
        if (closed) return;
        slot.quarantined = true;
        // Keep only error/close handlers until late close, so errors stay contained.
        output?.off('data', onData);
        output?.off('end', onEnd);
        settle(failed('resource_limit'));
      }, PARSER_CLEANUP_TIMEOUT_MS);
      try {
        // Node forcibly terminates on Windows for SIGKILL too; no taskkill/shell.
        child?.kill('SIGKILL');
      } catch {
        // The watchdog quarantines this slot if close cannot be confirmed.
      }
    };

    const onData = (chunk: Buffer) => {
      if (terminal || settled || !resultBuffer) return;
      if (!(chunk instanceof Uint8Array) || chunk.byteLength > MAX_PARSER_RESULT_BYTES - resultSize) {
        terminate(failed('parser_failed'));
        return;
      }
      resultBuffer.set(chunk, resultSize);
      resultSize += chunk.byteLength;
    };
    const onEnd = () => { outputEnded = true; };

    // Fixed-size sequential writes wait for each callback: bounded backpressure.
    const writeNext = () => {
      if (terminal || settled || closed || !snapshot || !child?.stdin) return;
      if (offset === snapshot.byteLength) {
        child.stdin.end(() => { inputFinished = true; });
        return;
      }
      const end = Math.min(offset + 64 * 1024, snapshot.byteLength);
      const chunk = snapshot.subarray(offset, end);
      offset = end;
      try {
        child.stdin.write(chunk, error => {
          if (error) onFailure();
          else writeNext();
        });
      } catch {
        onFailure();
      }
    };

    // Starts before spawn and covers startup, input transfer, result and normal exit.
    const deadline = setTimeout(() => terminate(failed('timeout')), PARSER_TIMEOUT_MS);
    try {
      snapshot = Uint8Array.from(bytes);
      resultBuffer = new Uint8Array(MAX_PARSER_RESULT_BYTES);
      const entry = resolve(process.cwd(), 'lib/resume/parser-process.mjs');
      child = spawn(process.execPath, ['--max-old-space-size=128', entry], {
        shell: false, detached: false, windowsHide: true,
        env: parserEnvironment(),
        cwd: resolve(process.cwd(), 'lib/resume'),
        stdio: ['pipe', 'ignore', 'ignore', 'pipe'],
      });
      child.on('error', onFailure);
      child.once('close', onClose);
      child.stdin?.on('error', onFailure);
      output = child.stdio[3] as Readable | undefined;
      if (!child.stdin || !output) { terminate(failed('parser_failed')); return; }
      output.on('error', onFailure);
      output.on('data', onData);
      output.once('end', onEnd);
      writeNext();
    } catch {
      if (child) terminate(failed('parser_failed'));
      else {
        slot.active = false; // No child was created, so no close event is possible.
        settle(failed('parser_failed'));
      }
    }
  });
}
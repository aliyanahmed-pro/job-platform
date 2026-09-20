// Private standalone Node entry. Receives document bytes only; no app imports.
import { createWriteStream } from 'node:fs';
import { MAX_RESUME_BYTES, MAX_PARSER_RESULT_BYTES } from './parser-protocol.mjs';

async function receiveCandidate() {
  const signature = [0x25, 0x50, 0x44, 0x46, 0x2d];
  const snapshot = new Uint8Array(MAX_RESUME_BYTES);
  let size = 0;
  for await (const chunk of process.stdin) {
    if (!(chunk instanceof Uint8Array)) return { status: 'invalid_file' };
    if (chunk.byteLength > MAX_RESUME_BYTES - size) {
      return { status: 'failure', reason: 'resource_limit' };
    }
    snapshot.set(chunk, size);
    size += chunk.byteLength;
  }
  if (size < signature.length || !signature.every((byte, index) => snapshot[index] === byte)) {
    return { status: 'invalid_file' };
  }
  const { extractPDFText } = await import('./pdf-extraction.mjs');
  return extractPDFText(snapshot.subarray(0, size));
}

async function main() {
  let result;
  try {
    result = await receiveCandidate();
  } catch {
    result = { status: 'failure', reason: 'parser_failed' };
  }
  process.stdin.destroy();
  const encoded = Buffer.from(JSON.stringify(result), 'utf8');
  if (encoded.byteLength > MAX_PARSER_RESULT_BYTES) {
    process.exitCode = 1;
    return;
  }
  // fd 3 is a private pipe, never stdout/stderr or a filesystem path.
  const output = createWriteStream('', { fd: 3, autoClose: true });
  await new Promise((resolve, reject) => {
    output.once('error', reject);
    output.end(encoded, resolve);
  });
}

main().catch(() => { process.exitCode = 1; });

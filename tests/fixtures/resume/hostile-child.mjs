// Test-only scenarios. Never imported by production; only synthetic input.
import { createWriteStream } from 'node:fs';
import { MAX_PARSER_RESULT_BYTES } from '../../../lib/resume/parser-protocol.mjs';

const mode = process.argv[2];
for await (const chunk of process.stdin) { void chunk; }
const output = createWriteStream('', { fd: 3, autoClose: true });
output.on('error', () => { process.exitCode = 1; });
const emit = value => output.end(typeof value === 'string' || value instanceof Uint8Array
  ? value : JSON.stringify(value));

switch (mode) {
  case 'normal': emit({ status: 'not_implemented' }); break;
  case 'crash': process.exit(23); break;
  case 'throw': throw Error('SYNTHETIC_PRIVATE_EXCEPTION');
  case 'hang':
    process.on('SIGTERM', () => {});
    setInterval(() => {}, 1000);
    break;
  case 'cpu':
    process.on('SIGTERM', () => {});
    for (;;) { /* Test actual termination of CPU-bound code. */ }
  case 'malformed': emit('{'); break;
  case 'utf8': emit(Uint8Array.from([0xff, 0xfe])); break;
  case 'oversized': emit(Buffer.alloc(MAX_PARSER_RESULT_BYTES + 1, 32)); break;
  case 'multiple': emit('{"status":"not_implemented"}{"status":"not_implemented"}'); break;
  case 'missing': output.end(); break;
  case 'nonzero':
    process.exitCode = 7;
    emit({ status: 'success', text: 'synthetic', pageCount: 1 });
    break;
  case 'noise':
    process.stdout.write('SYNTHETIC_PRIVATE_DOCUMENT\n');
    process.stderr.write('SYNTHETIC_PRIVATE_DOCUMENT\n');
    emit({ status: 'not_implemented' });
    break;
  case 'environment': {
    const forbidden = [
      'AI_PROVIDER_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
      'AUTH_SECRET', 'NODE_OPTIONS', 'NODE_PATH', 'HTTP_PROXY', 'HTTPS_PROXY',
      'HOME', 'USERPROFILE', 'VERCEL_TOKEN', 'ARBITRARY_APP_SECRET',
    ];
    const clean = forbidden.every(key => !process.env[key])
      && Object.entries(process.env).every(([key, value]) => key === 'TZ' || (process.platform === 'win32' && (key.toUpperCase() === 'SYSTEMROOT' || value === '')));
    emit(clean && process.env.TZ === 'UTC'
      ? { status: 'not_implemented' } : { status: 'failure', reason: 'parser_failed' });
    break;
  }
  case 'result': emit(process.argv[3]); break;
  case 'large-text': emit({ status: 'success', text: 'x'.repeat(100001), pageCount: 1 }); break;
  case 'escaped':
    emit({ status: 'success', text: '\0'.repeat(100000), pageCount: 20 });
    break;
  default: emit({ status: 'failure', reason: 'parser_failed' });
}
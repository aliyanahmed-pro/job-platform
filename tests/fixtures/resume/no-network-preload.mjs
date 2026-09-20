// Test-only preload: fail the real child on attempted network or rendering.
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import dgram from 'node:dgram';
const forbidden = () => { process.exitCode = 79; throw new Error('Forbidden test capability'); };
globalThis.fetch = forbidden;
globalThis.WebSocket = class { constructor() { forbidden(); } };
http.request = http.get = https.request = https.get = forbidden;
net.connect = net.createConnection = net.Socket.prototype.connect = forbidden;
tls.connect = dns.lookup = dns.resolve = dgram.createSocket = forbidden;
WebAssembly.compile = WebAssembly.instantiate = forbidden;
syncBuiltinESMExports();
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.includes('@napi-rs/canvas')) throw new Error('Canvas deliberately unavailable');
  return nextResolve(specifier, context);
} });

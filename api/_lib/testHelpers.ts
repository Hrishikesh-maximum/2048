import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';

export function createMockResponse() {
  const headers: Record<string, string | string[]> = {};
  let body = '';
  const res = {
    statusCode: 200,
    setHeader(k: string, v: string | string[]) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk?: string) {
      if (chunk) body += chunk;
    },
  } as unknown as ServerResponse;

  return {
    res,
    getStatus: () => res.statusCode,
    getHeaders: () => headers,
    getJson: () => (body ? JSON.parse(body) : null),
  };
}

export function createJsonPostReq(
  payload: unknown,
  ip: string,
  cookie?: string,
  extraHeaders: Record<string, string> = {}
): IncomingMessage {
  const stream = new EventEmitter() as IncomingMessage;
  stream.method = 'POST';
  stream.headers = {
    host: 'localhost:5173',
    origin: 'http://localhost:5173',
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
    ...(cookie ? { cookie } : {}),
    ...extraHeaders,
  };
  stream.socket = { remoteAddress: ip } as IncomingMessage['socket'];
  setTimeout(() => {
    stream.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'));
    stream.emit('end');
  }, 0);
  return stream;
}

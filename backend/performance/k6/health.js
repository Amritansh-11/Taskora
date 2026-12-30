import http from 'k6/http';
import { check, sleep } from 'k6';
import {
  buildK6Options,
  createSummaryHandler,
  getRuntimeConfig,
  recordResponseOutcome,
  safeJsonParse,
} from './config.js';

const config = getRuntimeConfig('smoke');

export const options = buildK6Options(config);

export function setup() {
  return {
    baseUrl: config.baseUrl,
    requestTimeout: config.requestTimeout,
    thinkTimeSeconds: config.thinkTimeSeconds,
  };
}

export default function healthTest(data) {
  const res = http.get(`${data.baseUrl}/health`, {
    tags: { endpoint: 'health' },
    timeout: data.requestTimeout,
  });

  const body = safeJsonParse(res);
  const ok = check(res, {
    'GET /health status is 200': (r) => r.status === 200,
    'GET /health body.ok is true': () => Boolean(body && body.ok === true),
    'GET /health body.time is present': () => Boolean(body && typeof body.time === 'string'),
  });

  recordResponseOutcome(res, ok);

  if (data.thinkTimeSeconds > 0) {
    sleep(data.thinkTimeSeconds);
  }
}

export const handleSummary = createSummaryHandler('health', config);

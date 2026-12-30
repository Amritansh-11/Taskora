import { Counter, Trend } from 'k6/metrics';
import {
  assertSafeTarget,
  buildScenarioDefinition,
  normalizeBaseUrl,
  resolveEffectiveScenario,
} from './scenarios.js';

export const successfulRequests = new Counter('successful_requests');
export const failedRequests = new Counter('failed_requests');
export const rateLimitedResponses = new Counter('rate_limited_responses');
export const timeoutErrors = new Counter('timeout_errors');
export const coldCacheDuration = new Trend('cold_cache_duration', true);
export const warmCacheDuration = new Trend('warm_cache_duration', true);

export function getRuntimeConfig(defaultScenario = 'smoke') {
  const baseUrl = normalizeBaseUrl(__ENV.BASE_URL);
  const requestedScenario = String(__ENV.SCENARIO || defaultScenario).trim().toLowerCase();
  const safety = assertSafeTarget(baseUrl, requestedScenario, __ENV);
  const effectiveScenario = resolveEffectiveScenario(requestedScenario, safety);

  const rawToken = String(__ENV.ACCESS_TOKEN || '').trim();
  const projectId = String(__ENV.PROJECT_ID || '').trim();
  const searchQuery = String(__ENV.SEARCH_QUERY || 'task').trim() || 'task';
  const requestTimeout = String(__ENV.REQUEST_TIMEOUT || '10s').trim();

  const defaultThinkMs = safety.conservativeProductionMode ? 1200 : 150;
  const parsedThink = Number.parseInt(String(__ENV.THINK_TIME_MS || ''), 10);
  const configuredThinkMs =
    Number.isFinite(parsedThink) && parsedThink >= 0 ? parsedThink : defaultThinkMs;
  const effectiveThinkMs = safety.conservativeProductionMode
    ? Math.max(1200, configuredThinkMs)
    : configuredThinkMs;
  const thinkTimeSeconds = effectiveThinkMs / 1000;

  return {
    baseUrl,
    scenario: effectiveScenario,
    requestedScenario,
    effectiveScenario,
    safety,
    hasToken: rawToken.length > 0,
    accessToken: rawToken,
    hasProjectId: projectId.length > 0,
    projectId,
    searchQuery,
    requestTimeout,
    thinkTimeSeconds,
    summaryOut: String(__ENV.K6_SUMMARY_OUT || '').trim(),
  };
}

export function buildThresholds(scenario, env) {
  const flag = String(env.K6_ENABLE_THRESHOLDS || '').trim().toLowerCase();
  const defaultEnabled = scenario !== 'stress' && scenario !== 'spike';
  const enabled = flag === 'true' || (flag !== 'false' && defaultEnabled);

  if (!enabled) {
    return {};
  }

  const p95Ms = Number.parseInt(String(env.K6_P95_THRESHOLD_MS || ''), 10) || 2000;
  const maxErrorRate = Number.parseFloat(String(env.K6_ERROR_RATE_THRESHOLD || '')) || 0.05;
  const minCheckRate = Number.parseFloat(String(env.K6_CHECKS_THRESHOLD || '')) || 0.95;

  return {
    http_req_failed: [{ threshold: `rate<${maxErrorRate}`, abortOnFail: false }],
    http_req_duration: [{ threshold: `p(95)<${p95Ms}`, abortOnFail: false }],
    checks: [{ threshold: `rate>${minCheckRate}`, abortOnFail: false }],
  };
}

export function buildK6Options(config) {
  return {
    scenarios: {
      default: buildScenarioDefinition(
        config.requestedScenario,
        config.safety,
        __ENV,
        config.effectiveScenario
      ),
    },
    summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max', 'count'],
    thresholds: buildThresholds(config.effectiveScenario, __ENV),
    discardResponseBodies: false,
  };
}

export function safeJsonParse(res) {
  try {
    return res.json();
  } catch {
    return null;
  }
}

export function buildAuthHeaders(config) {
  if (!config.hasToken) {
    return { Accept: 'application/json' };
  }
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${config.accessToken}`,
  };
}

export function recordResponseOutcome(res, passedChecks) {
  if (res.status === 429) {
    rateLimitedResponses.add(1);
  }
  if (res.status === 0 || res.error_code === 1050) {
    timeoutErrors.add(1);
  }
  if (passedChecks && res.status >= 200 && res.status < 300) {
    successfulRequests.add(1);
  } else {
    failedRequests.add(1);
  }
}

function num(value, digits = 2) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'n/a';
}

function extractMetricsSnapshot(data) {
  const m = data.metrics || {};
  const duration = (m.http_req_duration && m.http_req_duration.values) || {};
  const reqs = (m.http_reqs && m.http_reqs.values) || {};
  const failed = (m.http_req_failed && m.http_req_failed.values) || {};
  const checks = (m.checks && m.checks.values) || {};
  const cold = (m.cold_cache_duration && m.cold_cache_duration.values) || null;
  const warm = (m.warm_cache_duration && m.warm_cache_duration.values) || null;

  return {
    totalRequests: reqs.count || 0,
    throughputRps: reqs.rate || 0,
    successfulRequests: (m.successful_requests && m.successful_requests.values.count) || 0,
    failedRequests: (m.failed_requests && m.failed_requests.values.count) || 0,
    httpErrorRate: failed.rate || 0,
    rateLimitedCount: (m.rate_limited_responses && m.rate_limited_responses.values.count) || 0,
    timeoutCount: (m.timeout_errors && m.timeout_errors.values.count) || 0,
    checksPassed: checks.passes || 0,
    checksFailed: checks.fails || 0,
    latencyMs: {
      avg: duration.avg ?? null,
      p50: duration.med ?? null,
      p90: duration['p(90)'] ?? null,
      p95: duration['p(95)'] ?? null,
      p99: duration['p(99)'] ?? null,
      max: duration.max ?? null,
    },
    cacheComparisonMs:
      cold || warm
        ? {
            cold: cold
              ? {
                  count: cold.count ?? 0,
                  avg: cold.avg ?? null,
                  p50: cold.med ?? null,
                  p95: cold['p(95)'] ?? null,
                  p99: cold['p(99)'] ?? null,
                  max: cold.max ?? null,
                }
              : null,
            warm: warm
              ? {
                  count: warm.count ?? 0,
                  avg: warm.avg ?? null,
                  p50: warm.med ?? null,
                  p95: warm['p(95)'] ?? null,
                  p99: warm['p(99)'] ?? null,
                  max: warm.max ?? null,
                }
              : null,
          }
        : undefined,
  };
}

export function createSummaryHandler(suiteName, config) {
  return function handleSummary(data) {
    const snapshot = extractMetricsSnapshot(data);
    const report = {
      suite: suiteName,
      scenario: config.effectiveScenario,
      requestedScenario: config.requestedScenario,
      effectiveScenario: config.effectiveScenario,
      targetHost: config.safety.hostname,
      isLocalTarget: config.safety.isLocal,
      conservativeProductionMode: config.safety.conservativeProductionMode,
      durationMs: (data.state && data.state.testRunDurationMs) || null,
      metrics: snapshot,
    };

    const scenarioLabel =
      config.requestedScenario !== config.effectiveScenario
        ? `${config.effectiveScenario} (requested: ${config.requestedScenario})`
        : config.effectiveScenario;

    const lines = [
      '',
      `=== Taskora k6 Summary (${suiteName} / ${scenarioLabel}) ===`,
      `Requested scenario : ${report.requestedScenario}`,
      `Effective scenario : ${report.effectiveScenario}`,
      `Target host        : ${report.targetHost} (${report.isLocalTarget ? 'local' : 'production-clamped'})`,
      `Run duration (ms)  : ${num(report.durationMs, 0)}`,
      `Total requests     : ${snapshot.totalRequests}`,
      `Throughput (req/s) : ${num(snapshot.throughputRps)}`,
      `Successful / Failed: ${snapshot.successfulRequests} / ${snapshot.failedRequests}`,
      `HTTP error rate    : ${num(snapshot.httpErrorRate * 100)}%`,
      `Rate limited (429) : ${snapshot.rateLimitedCount}`,
      `Timeouts           : ${snapshot.timeoutCount}`,
      `Checks pass / fail : ${snapshot.checksPassed} / ${snapshot.checksFailed}`,
      `Latency (ms)       : avg=${num(snapshot.latencyMs.avg)} p50=${num(snapshot.latencyMs.p50)} p90=${num(snapshot.latencyMs.p90)} p95=${num(snapshot.latencyMs.p95)} p99=${num(snapshot.latencyMs.p99)} max=${num(snapshot.latencyMs.max)}`,
    ];

    if (snapshot.cacheComparisonMs) {
      const c = snapshot.cacheComparisonMs.cold;
      const w = snapshot.cacheComparisonMs.warm;
      if (c) {
        lines.push(
          `Cold cache (ms)    : n=${c.count} avg=${num(c.avg)} p50=${num(c.p50)} p95=${num(c.p95)} p99=${num(c.p99)} max=${num(c.max)}`
        );
      }
      if (w) {
        lines.push(
          `Warm cache (ms)    : n=${w.count} avg=${num(w.avg)} p50=${num(w.p50)} p95=${num(w.p95)} p99=${num(w.p99)} max=${num(w.max)}`
        );
      }
    }
    lines.push('');

    const output = {
      stdout: `${lines.join('\n')}\n`,
    };
    if (config.summaryOut) {
      output[config.summaryOut] = JSON.stringify(report, null, 2);
    }
    return output;
  };
}

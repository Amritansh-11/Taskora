import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const k6Dir = path.resolve(__dirname, '../k6');
const k6DirUrl = pathToFileURL(k6Dir + path.sep).href;

// Register a minimal ESM loader hook so Node --test can import k6 ESM scripts
// (backend/package.json has no "type": "module") with stubbed k6/* runtime APIs.
const loaderCode = `
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const K6_MODULES = new Set(['k6', 'k6/http', 'k6/metrics', 'k6/execution']);

export async function resolve(specifier, context, nextResolve) {
  if (K6_MODULES.has(specifier)) {
    return { shortCircuit: true, url: 'k6stub:' + specifier };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url === 'k6stub:k6') {
    return {
      shortCircuit: true,
      format: 'module',
      source: \`
        export const check = (_res, checks) => Object.values(checks).every((fn) => Boolean(fn(_res)));
        export const sleep = (secs) => { globalThis.__K6_MOCK_STATE__.sleeps.push(secs); };
        export default { check, sleep };
      \`,
    };
  }
  if (url === 'k6stub:k6/http') {
    return {
      shortCircuit: true,
      format: 'module',
      source: \`
        export default {
          get(url, params) {
            const state = globalThis.__K6_MOCK_STATE__;
            state.httpCalls.push({ url, params });
            return {
              status: 200,
              error_code: 0,
              timings: { duration: 4.2 },
              json() {
                if (url.endsWith('/health')) return { ok: true, env: 'test', time: '2026-01-01T00:00:00Z' };
                if (url.includes('/api/notifications')) return { success: true, data: [], meta: { unread: 0 } };
                if (url.includes('/api/search')) return { success: true, data: { projects: [], tasks: [] } };
                if (url.includes('/api/auth/me')) return { success: true, data: { _id: 'u1' } };
                if (/\\\\/api\\\\/projects\\\\/[^/?]+$/.test(url)) return { success: true, data: { _id: 'p1' } };
                return { success: true, data: [], meta: {} };
              },
            };
          },
        };
      \`,
    };
  }
  if (url === 'k6stub:k6/metrics') {
    return {
      shortCircuit: true,
      format: 'module',
      source: \`
        export class Counter { add() {} }
        export class Trend { add() {} }
      \`,
    };
  }
  if (url === 'k6stub:k6/execution') {
    return {
      shortCircuit: true,
      format: 'module',
      source: \`
        export default {
          get scenario() {
            return { iterationInTest: globalThis.__K6_MOCK_STATE__.iterationInTest };
          },
        };
      \`,
    };
  }
  if (url.startsWith(${JSON.stringify(k6DirUrl)}) && url.endsWith('.js')) {
    const source = fs.readFileSync(fileURLToPath(url), 'utf8');
    return { shortCircuit: true, format: 'module', source };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(loaderCode, 'utf8').toString('base64')}`);

const scenariosMod = await import(pathToFileURL(path.join(k6Dir, 'scenarios.js')).href);

function resetGlobals(envOverrides) {
  globalThis.__ENV = { ...envOverrides };
  globalThis.__K6_MOCK_STATE__ = {
    httpCalls: [],
    sleeps: [],
    iterationInTest: 0,
  };
}

let importNonce = 0;
async function loadFreshApiSuite(envOverrides) {
  resetGlobals(envOverrides);
  importNonce += 1;
  const suffix = `?case=${importNonce}`;
  const configMod = await import(`${pathToFileURL(path.join(k6Dir, 'config.js')).href}${suffix}`);
  const apiLoadMod = await import(`${pathToFileURL(path.join(k6Dir, 'api-load.js')).href}${suffix}`);
  return { configMod, apiLoadMod };
}

test('scenarios.js resolves effective scenario to smoke on production-clamped runs', () => {
  const prodSafety = scenariosMod.assertSafeTarget(
    'https://taskora-backend-uaw6.onrender.com',
    'cache-compare',
    { ALLOW_PRODUCTION_LOAD_TESTS: 'true' }
  );
  assert.equal(prodSafety.conservativeProductionMode, true);
  assert.equal(scenariosMod.resolveEffectiveScenario('cache-compare', prodSafety), 'smoke');
  assert.equal(scenariosMod.resolveEffectiveScenario('load', prodSafety), 'smoke');

  const clampedLoad = scenariosMod.buildScenarioDefinition('load', prodSafety, {
    K6_PROD_DURATION: '60s',
  });
  assert.equal(clampedLoad.executor, 'constant-vus');
  assert.equal(clampedLoad.vus, 1);
  assert.equal(clampedLoad.duration, '10s');
  assert.equal(clampedLoad.tags.requested_scenario, 'load');
  assert.equal(clampedLoad.tags.effective_scenario, 'smoke');
  assert.equal(clampedLoad.tags.scenario, 'smoke-prod-clamped');

  const localSafety = scenariosMod.assertSafeTarget('http://[::1]:4000', 'cache-compare', {});
  assert.equal(localSafety.isLocal, true);
  assert.equal(localSafety.conservativeProductionMode, false);
  assert.equal(scenariosMod.resolveEffectiveScenario('cache-compare', localSafety), 'cache-compare');
});

test('production-clamped cache-compare clamps to smoke and avoids multi-request cache burst', async () => {
  const { apiLoadMod } = await loadFreshApiSuite({
    BASE_URL: 'https://taskora-backend-uaw6.onrender.com',
    SCENARIO: 'cache-compare',
    ALLOW_PRODUCTION_LOAD_TESTS: 'true',
    ACCESS_TOKEN: 'dummy-test-token',
    PROJECT_ID: '507f1f77bcf86cd799439011',
  });

  assert.equal(apiLoadMod.options.scenarios.default.executor, 'constant-vus');
  assert.equal(apiLoadMod.options.scenarios.default.vus, 1);
  assert.equal(apiLoadMod.options.scenarios.default.duration, '10s');
  assert.equal(apiLoadMod.options.scenarios.default.tags.requested_scenario, 'cache-compare');
  assert.equal(apiLoadMod.options.scenarios.default.tags.effective_scenario, 'smoke');

  const setupData = apiLoadMod.setup();
  assert.equal(setupData.requestedScenario, 'cache-compare');
  assert.equal(setupData.effectiveScenario, 'smoke');
  assert.equal(setupData.conservativeProductionMode, true);

  apiLoadMod.default(setupData);
  const state = globalThis.__K6_MOCK_STATE__;
  assert.equal(
    state.httpCalls.length,
    1,
    'production-clamped run must send only 1 conservative request per iteration, not cache-compare multi-request burst'
  );
  assert.equal(state.sleeps[0], 1.2);

  const summary = apiLoadMod.handleSummary({
    state: { testRunDurationMs: 10000 },
    metrics: {},
  });
  assert.match(summary.stdout, /Requested scenario : cache-compare/);
  assert.match(summary.stdout, /Effective scenario : smoke/);
  assert.match(summary.stdout, /smoke \(requested: cache-compare\)/);
});

test('production-clamped load clamps to smoke and preserves requested vs effective scenarios in summary', async () => {
  const { apiLoadMod } = await loadFreshApiSuite({
    BASE_URL: 'https://taskora-backend-uaw6.onrender.com',
    SCENARIO: 'load',
    K6_LOAD_VUS: '25',
    ALLOW_PRODUCTION_LOAD_TESTS: 'true',
    ACCESS_TOKEN: 'dummy-test-token',
    PROJECT_ID: '507f1f77bcf86cd799439011',
    K6_SUMMARY_OUT: 'mem://summary.json',
  });

  assert.equal(apiLoadMod.options.scenarios.default.executor, 'constant-vus');
  assert.equal(apiLoadMod.options.scenarios.default.vus, 1);
  assert.equal(apiLoadMod.options.scenarios.default.tags.requested_scenario, 'load');
  assert.equal(apiLoadMod.options.scenarios.default.tags.effective_scenario, 'smoke');

  const setupData = apiLoadMod.setup();
  apiLoadMod.default(setupData);
  assert.equal(globalThis.__K6_MOCK_STATE__.httpCalls.length, 1);

  const summary = apiLoadMod.handleSummary({
    state: { testRunDurationMs: 10000 },
    metrics: {},
  });
  const parsed = JSON.parse(summary['mem://summary.json']);
  assert.equal(parsed.requestedScenario, 'load');
  assert.equal(parsed.effectiveScenario, 'smoke');
  assert.equal(parsed.conservativeProductionMode, true);
});

test('local cache-compare preserves multi-request cache-comparison behavior', async () => {
  const { apiLoadMod } = await loadFreshApiSuite({
    BASE_URL: 'http://localhost:4000',
    SCENARIO: 'cache-compare',
    ACCESS_TOKEN: 'dummy-test-token',
    PROJECT_ID: '507f1f77bcf86cd799439011',
  });

  assert.equal(apiLoadMod.options.scenarios.default.executor, 'per-vu-iterations');
  const setupData = apiLoadMod.setup();
  assert.equal(setupData.requestedScenario, 'cache-compare');
  assert.equal(setupData.effectiveScenario, 'cache-compare');
  assert.equal(setupData.conservativeProductionMode, false);

  apiLoadMod.default(setupData);
  assert.equal(
    globalThis.__K6_MOCK_STATE__.httpCalls.length,
    5,
    'local cache-compare with PROJECT_ID runs projects, tasks, sprints, activity, and auth/me'
  );
});

test('local load preserves ramping-vus scenario and matches requested/effective scenario', async () => {
  const { apiLoadMod } = await loadFreshApiSuite({
    BASE_URL: 'http://127.0.0.1:4000',
    SCENARIO: 'load',
    K6_LOAD_VUS: '8',
    ACCESS_TOKEN: 'dummy-test-token',
    K6_SUMMARY_OUT: 'mem://local-load.json',
  });

  assert.equal(apiLoadMod.options.scenarios.default.executor, 'ramping-vus');
  assert.equal(apiLoadMod.options.scenarios.default.stages[0].target, 8);

  const summary = apiLoadMod.handleSummary({
    state: { testRunDurationMs: 55000 },
    metrics: {},
  });
  const parsed = JSON.parse(summary['mem://local-load.json']);
  assert.equal(parsed.requestedScenario, 'load');
  assert.equal(parsed.effectiveScenario, 'load');
  assert.equal(parsed.conservativeProductionMode, false);
});

test('production duration cannot be extended via K6_PROD_DURATION', async () => {
  const { apiLoadMod } = await loadFreshApiSuite({
    BASE_URL: 'https://taskora-backend-uaw6.onrender.com',
    SCENARIO: 'load',
    K6_PROD_DURATION: '60s',
    ALLOW_PRODUCTION_LOAD_TESTS: 'true',
    ACCESS_TOKEN: 'dummy-test-token',
  });

  assert.equal(apiLoadMod.options.scenarios.default.executor, 'constant-vus');
  assert.equal(apiLoadMod.options.scenarios.default.vus, 1);
  assert.equal(apiLoadMod.options.scenarios.default.duration, '10s');
});

test('production pacing enforces minimum 1.2s think time while allowing larger values and preserving local config', async () => {
  // 1. THINK_TIME_MS=0 in production clamps to 1.2s
  const zeroProd = await loadFreshApiSuite({
    BASE_URL: 'https://taskora-backend-uaw6.onrender.com',
    SCENARIO: 'smoke',
    THINK_TIME_MS: '0',
    ALLOW_PRODUCTION_LOAD_TESTS: 'true',
    ACCESS_TOKEN: 'dummy-test-token',
  });
  zeroProd.apiLoadMod.default(zeroProd.apiLoadMod.setup());
  assert.equal(zeroProd.configMod.getRuntimeConfig().thinkTimeSeconds, 1.2);
  assert.equal(globalThis.__K6_MOCK_STATE__.sleeps[0], 1.2);

  // 2. Smaller positive THINK_TIME_MS in production clamps to 1.2s
  const smallProd = await loadFreshApiSuite({
    BASE_URL: 'https://taskora-backend-uaw6.onrender.com',
    SCENARIO: 'load',
    THINK_TIME_MS: '250',
    ALLOW_PRODUCTION_LOAD_TESTS: 'true',
    ACCESS_TOKEN: 'dummy-test-token',
  });
  smallProd.apiLoadMod.default(smallProd.apiLoadMod.setup());
  assert.equal(smallProd.configMod.getRuntimeConfig().thinkTimeSeconds, 1.2);
  assert.equal(globalThis.__K6_MOCK_STATE__.sleeps[0], 1.2);

  // 3. Larger production think time remains allowed
  const largeProd = await loadFreshApiSuite({
    BASE_URL: 'https://taskora-backend-uaw6.onrender.com',
    SCENARIO: 'load',
    THINK_TIME_MS: '2500',
    ALLOW_PRODUCTION_LOAD_TESTS: 'true',
    ACCESS_TOKEN: 'dummy-test-token',
  });
  largeProd.apiLoadMod.default(largeProd.apiLoadMod.setup());
  assert.equal(largeProd.configMod.getRuntimeConfig().thinkTimeSeconds, 2.5);
  assert.equal(globalThis.__K6_MOCK_STATE__.sleeps[0], 2.5);

  // 4. Local think-time configuration retains existing flexible behavior (including 0 and default 150ms)
  const zeroLocal = await loadFreshApiSuite({
    BASE_URL: 'http://localhost:4000',
    SCENARIO: 'smoke',
    THINK_TIME_MS: '0',
    ACCESS_TOKEN: 'dummy-test-token',
  });
  zeroLocal.apiLoadMod.default(zeroLocal.apiLoadMod.setup());
  assert.equal(zeroLocal.configMod.getRuntimeConfig().thinkTimeSeconds, 0);
  assert.equal(globalThis.__K6_MOCK_STATE__.sleeps.length, 0);

  const defaultLocal = await loadFreshApiSuite({
    BASE_URL: 'http://127.0.0.1:4000',
    SCENARIO: 'smoke',
    ACCESS_TOKEN: 'dummy-test-token',
  });
  assert.equal(defaultLocal.configMod.getRuntimeConfig().thinkTimeSeconds, 0.15);
});

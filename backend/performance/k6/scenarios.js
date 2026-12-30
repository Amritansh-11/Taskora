export const SUPPORTED_SCENARIOS = [
  'smoke',
  'load',
  'stress',
  'spike',
  'soak',
  'cache-compare',
];

const LOCAL_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  'host.docker.internal',
]);

export const KNOWN_PRODUCTION_HOSTS = new Set([
  'taskora-backend-uaw6.onrender.com',
  'taskora-x98k.vercel.app',
]);

export function normalizeBaseUrl(rawUrl) {
  const value = (rawUrl || 'http://localhost:4000').trim();
  return value.replace(/\/+$/, '');
}

export function extractHostname(baseUrl) {
  const match = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/(\[[^\]]+\](?::[0-9]+)?|[^/?#:[\]]+(?::[0-9]+)?)/.exec(
    baseUrl
  );
  if (!match) {
    throw new Error(`Invalid BASE_URL "${baseUrl}". Expected http(s)://host[:port].`);
  }
  const hostPort = match[1];
  if (hostPort.startsWith('[')) {
    const endBracket = hostPort.indexOf(']');
    return hostPort.slice(0, endBracket + 1).toLowerCase();
  }
  return hostPort.split(':')[0].toLowerCase();
}

export function isLocalTarget(baseUrl) {
  const hostname = extractHostname(baseUrl);
  return LOCAL_HOSTNAMES.has(hostname);
}

export function assertSafeTarget(baseUrl, scenario, env) {
  if (!SUPPORTED_SCENARIOS.includes(scenario)) {
    throw new Error(
      `Unsupported SCENARIO "${scenario}". Supported scenarios: ${SUPPORTED_SCENARIOS.join(', ')}.`
    );
  }

  const local = isLocalTarget(baseUrl);
  const hostname = extractHostname(baseUrl);
  const explicitProdHost = KNOWN_PRODUCTION_HOSTS.has(hostname);

  if (local && !explicitProdHost) {
    return { isLocal: true, conservativeProductionMode: false, hostname };
  }

  if (scenario === 'stress' || scenario === 'spike' || scenario === 'soak') {
    throw new Error(
      `[SAFETY BLOCK] Scenario "${scenario}" is forbidden against non-local/production target (${hostname}). Stress, spike, and soak tests may only run locally.`
    );
  }

  if (String(env.ALLOW_PRODUCTION_LOAD_TESTS || '').toLowerCase() !== 'true') {
    throw new Error(
      `[SAFETY BLOCK] Target (${hostname}) is non-local/production. Set ALLOW_PRODUCTION_LOAD_TESTS=true to run a conservative smoke-only check.`
    );
  }

  return { isLocal: false, conservativeProductionMode: true, hostname };
}

function intEnv(env, key, fallback, min = 1) {
  const parsed = Number.parseInt(String(env[key] || ''), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

function strEnv(env, key, fallback) {
  const val = String(env[key] || '').trim();
  return val || fallback;
}

export function resolveEffectiveScenario(requestedScenario, safety) {
  if (safety && safety.conservativeProductionMode) {
    return 'smoke';
  }
  return requestedScenario;
}

export function buildScenarioDefinition(
  requestedScenario,
  safety,
  env,
  effectiveScenario = resolveEffectiveScenario(requestedScenario, safety)
) {
  if (safety.conservativeProductionMode) {
    // Even with ALLOW_PRODUCTION_LOAD_TESTS=true, clamp production runs to a fixed conservative smoke profile.
    return {
      executor: 'constant-vus',
      vus: 1,
      duration: '10s',
      gracefulStop: '5s',
      tags: {
        scenario: `${effectiveScenario}-prod-clamped`,
        requested_scenario: requestedScenario,
        effective_scenario: effectiveScenario,
      },
    };
  }

  switch (effectiveScenario) {
    case 'smoke':
      return {
        executor: 'constant-vus',
        vus: intEnv(env, 'K6_SMOKE_VUS', 1),
        duration: strEnv(env, 'K6_SMOKE_DURATION', '15s'),
        gracefulStop: '5s',
        tags: { scenario: 'smoke' },
      };

    case 'load': {
      const targetVus = intEnv(env, 'K6_LOAD_VUS', 10);
      return {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
          { duration: strEnv(env, 'K6_LOAD_RAMP_UP', '15s'), target: targetVus },
          { duration: strEnv(env, 'K6_LOAD_HOLD', '30s'), target: targetVus },
          { duration: strEnv(env, 'K6_LOAD_RAMP_DOWN', '10s'), target: 0 },
        ],
        gracefulRampDown: '5s',
        tags: { scenario: 'load' },
      };
    }

    case 'stress': {
      const s1 = intEnv(env, 'K6_STRESS_STAGE1_VUS', 15);
      const s2 = intEnv(env, 'K6_STRESS_STAGE2_VUS', 30);
      const s3 = intEnv(env, 'K6_STRESS_STAGE3_VUS', 50);
      const stageDur = strEnv(env, 'K6_STRESS_STAGE_DURATION', '20s');
      return {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
          { duration: strEnv(env, 'K6_STRESS_RAMP_UP', '15s'), target: s1 },
          { duration: stageDur, target: s2 },
          { duration: stageDur, target: s3 },
          { duration: strEnv(env, 'K6_STRESS_RAMP_DOWN', '15s'), target: 0 },
        ],
        gracefulRampDown: '10s',
        tags: { scenario: 'stress' },
      };
    }

    case 'spike': {
      const baseVus = intEnv(env, 'K6_SPIKE_BASE_VUS', 2);
      const peakVus = intEnv(env, 'K6_SPIKE_PEAK_VUS', 60);
      return {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
          { duration: strEnv(env, 'K6_SPIKE_WARMUP', '10s'), target: baseVus },
          { duration: strEnv(env, 'K6_SPIKE_SURGE', '5s'), target: peakVus },
          { duration: strEnv(env, 'K6_SPIKE_HOLD', '20s'), target: peakVus },
          { duration: strEnv(env, 'K6_SPIKE_RECOVERY', '15s'), target: baseVus },
          { duration: '5s', target: 0 },
        ],
        gracefulRampDown: '5s',
        tags: { scenario: 'spike' },
      };
    }

    case 'soak': {
      const soakVus = intEnv(env, 'K6_SOAK_VUS', 10);
      return {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
          { duration: strEnv(env, 'K6_SOAK_RAMP_UP', '30s'), target: soakVus },
          { duration: strEnv(env, 'K6_SOAK_DURATION', '10m'), target: soakVus },
          { duration: strEnv(env, 'K6_SOAK_RAMP_DOWN', '15s'), target: 0 },
        ],
        gracefulRampDown: '10s',
        tags: { scenario: 'soak' },
      };
    }

    case 'cache-compare':
      return {
        executor: 'per-vu-iterations',
        vus: intEnv(env, 'K6_CACHE_VUS', 1),
        iterations: intEnv(env, 'K6_CACHE_ITERATIONS', 20),
        maxDuration: strEnv(env, 'K6_CACHE_MAX_DURATION', '60s'),
        tags: { scenario: 'cache-compare' },
      };

    default:
      throw new Error(`Unhandled scenario "${effectiveScenario}".`);
  }
}

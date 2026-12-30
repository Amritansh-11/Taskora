import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import {
  buildAuthHeaders,
  buildK6Options,
  coldCacheDuration,
  createSummaryHandler,
  getRuntimeConfig,
  recordResponseOutcome,
  safeJsonParse,
  warmCacheDuration,
} from './config.js';

const config = getRuntimeConfig('load');
const allowPublicOnly = String(__ENV.ALLOW_PUBLIC_ONLY || '').toLowerCase() === 'true';

if (!config.hasToken && !allowPublicOnly) {
  throw new Error(
    '[k6 api-load] ACCESS_TOKEN env var is required for authenticated read-only API testing (pass ALLOW_PUBLIC_ONLY=true to fall back to /health only).'
  );
}

export const options = buildK6Options(config);

function runGet(name, url, headers, validateBody) {
  const res = http.get(url, {
    headers,
    tags: { endpoint: name },
    timeout: config.requestTimeout,
  });
  const body = safeJsonParse(res);
  const passed = check(res, {
    [`${name} status is 200`]: (r) => r.status === 200,
    [`${name} valid payload`]: () => validateBody(body),
  });
  recordResponseOutcome(res, passed);
  return res;
}

function isApiSuccess(body) {
  return Boolean(body && body.success === true && 'data' in body);
}

export function setup() {
  if (config.hasToken && !config.hasProjectId) {
    console.log('[k6 api-load] PROJECT_ID not set; project-scoped read routes will be skipped.');
  }
  return {
    baseUrl: config.baseUrl,
    requestedScenario: config.requestedScenario,
    effectiveScenario: config.effectiveScenario,
    conservativeProductionMode: config.safety.conservativeProductionMode,
    hasToken: config.hasToken,
    hasProjectId: config.hasProjectId,
    projectId: config.projectId,
    searchQuery: encodeURIComponent(config.searchQuery),
    thinkTimeSeconds: config.thinkTimeSeconds,
    cacheColdLimit: Number.parseInt(String(__ENV.K6_CACHE_PROBE_LIMIT || '19'), 10) || 19,
  };
}

function runCacheComparisonIteration(data, headers) {
  const isCold = exec.scenario.iterationInTest === 0;
  const phase = isCold ? 'cold' : 'warm';
  const metric = isCold ? coldCacheDuration : warmCacheDuration;
  const pLimit = data.cacheColdLimit;

  const projectsRes = runGet(
    `projects_list_${phase}`,
    `${data.baseUrl}/api/projects?page=1&limit=${pLimit}`,
    headers,
    (b) => isApiSuccess(b) && Array.isArray(b.data)
  );
  if (projectsRes.status === 200) metric.add(projectsRes.timings.duration);

  if (data.hasProjectId) {
    const tasksRes = runGet(
      `tasks_list_${phase}`,
      `${data.baseUrl}/api/projects/${data.projectId}/tasks?page=1&limit=${pLimit}`,
      headers,
      (b) => isApiSuccess(b) && Array.isArray(b.data)
    );
    if (tasksRes.status === 200) metric.add(tasksRes.timings.duration);

    const sprintsRes = runGet(
      `sprints_list_${phase}`,
      `${data.baseUrl}/api/projects/${data.projectId}/sprints`,
      headers,
      (b) => isApiSuccess(b) && Array.isArray(b.data)
    );
    if (sprintsRes.status === 200) metric.add(sprintsRes.timings.duration);

    const activityRes = runGet(
      `activity_feed_${phase}`,
      `${data.baseUrl}/api/projects/${data.projectId}/activity?limit=${pLimit}`,
      headers,
      (b) => isApiSuccess(b) && Array.isArray(b.data)
    );
    if (activityRes.status === 200) metric.add(activityRes.timings.duration);
  }

  // Uncached control request
  runGet('auth_me_uncached', `${data.baseUrl}/api/auth/me`, headers, (b) =>
    Boolean(b && b.success === true && b.data)
  );

  if (data.thinkTimeSeconds > 0) {
    sleep(data.thinkTimeSeconds);
  }
}

export default function apiLoadTest(data) {
  const headers = buildAuthHeaders(config);

  if (!data.hasToken) {
    runGet('health', `${data.baseUrl}/health`, { Accept: 'application/json' }, (b) =>
      Boolean(b && b.ok === true)
    );
    if (data.thinkTimeSeconds > 0) sleep(data.thinkTimeSeconds);
    return;
  }

  const shouldRunCacheCompare =
    !data.conservativeProductionMode && data.effectiveScenario === 'cache-compare';

  if (shouldRunCacheCompare) {
    runCacheComparisonIteration(data, headers);
    return;
  }

  // Read-only weighted mix across discovered Taskora endpoints
  const roll = Math.random();

  if (roll < 0.1) {
    runGet('health', `${data.baseUrl}/health`, { Accept: 'application/json' }, (b) =>
      Boolean(b && b.ok === true)
    );
  } else if (roll < 0.25) {
    runGet('auth_me', `${data.baseUrl}/api/auth/me`, headers, (b) =>
      Boolean(b && b.success === true && b.data)
    );
  } else if (roll < 0.45) {
    runGet('projects_list', `${data.baseUrl}/api/projects?page=1&limit=20`, headers, (b) =>
      Boolean(isApiSuccess(b) && Array.isArray(b.data))
    );
  } else if (roll < 0.55) {
    runGet('notifications_list', `${data.baseUrl}/api/notifications?limit=30`, headers, (b) =>
      Boolean(isApiSuccess(b) && Array.isArray(b.data) && b.meta && typeof b.meta.unread === 'number')
    );
  } else if (roll < 0.65) {
    runGet('pending_invites', `${data.baseUrl}/api/projects/invitations/pending`, headers, (b) =>
      Boolean(isApiSuccess(b) && Array.isArray(b.data))
    );
  } else if (roll < 0.72) {
    runGet('workspace_search', `${data.baseUrl}/api/search?q=${data.searchQuery}`, headers, (b) =>
      Boolean(isApiSuccess(b) && b.data && Array.isArray(b.data.projects) && Array.isArray(b.data.tasks))
    );
  } else if (data.hasProjectId) {
    const projectRoll = Math.random();
    if (projectRoll < 0.45) {
      runGet(
        'tasks_list',
        `${data.baseUrl}/api/projects/${data.projectId}/tasks?page=1&limit=25`,
        headers,
        (b) => Boolean(isApiSuccess(b) && Array.isArray(b.data))
      );
    } else if (projectRoll < 0.65) {
      runGet(
        'project_detail',
        `${data.baseUrl}/api/projects/${data.projectId}`,
        headers,
        (b) => Boolean(isApiSuccess(b) && b.data && b.data._id)
      );
    } else if (projectRoll < 0.85) {
      runGet(
        'sprints_list',
        `${data.baseUrl}/api/projects/${data.projectId}/sprints`,
        headers,
        (b) => Boolean(isApiSuccess(b) && Array.isArray(b.data))
      );
    } else {
      runGet(
        'activity_feed',
        `${data.baseUrl}/api/projects/${data.projectId}/activity?limit=30`,
        headers,
        (b) => Boolean(isApiSuccess(b) && Array.isArray(b.data))
      );
    }
  } else {
    // Fallback read-only workspace query when PROJECT_ID is omitted
    runGet('projects_list', `${data.baseUrl}/api/projects?page=1&limit=20`, headers, (b) =>
      Boolean(isApiSuccess(b) && Array.isArray(b.data))
    );
  }

  if (data.thinkTimeSeconds > 0) {
    sleep(data.thinkTimeSeconds);
  }
}

export const handleSummary = createSummaryHandler('api-load', config);

import { Types } from 'mongoose';
import { Whiteboard } from '../models/Whiteboard';
import { logger } from '../config/logger';

export const MAX_ELEMENTS_PER_UPDATE = 500;
export const MAX_ELEMENTS_PER_SCENE = 5000;
export const MAX_SCENE_BYTES = 2 * 1024 * 1024;
export const DEBOUNCE_SAVE_MS = 2000;
export const DELETED_PURGE_AGE_MS = 24 * 60 * 60 * 1000;

export const ALLOWED_WHITEBOARD_ELEMENT_TYPES = new Set([
  'rectangle',
  'diamond',
  'ellipse',
  'arrow',
  'line',
  'freedraw',
  'text',
  'frame',
  'magicframe',
  'embeddable',
  'iframe',
  'selection',
]);

export interface WhiteboardElement extends Record<string, unknown> {
  id: string;
  type: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  updated?: number;
}

interface SceneState {
  elementsById: Map<string, WhiteboardElement>;
  dirty: boolean;
  lastUpdatedBy?: string;
  timer?: NodeJS.Timeout;
  loadPromise?: Promise<void>;
}

const scenes = new Map<string, SceneState>();

export function validateWhiteboardElements(
  raw: unknown,
): { ok: true; elements: WhiteboardElement[] } | { ok: false; code: string; message: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_PAYLOAD', message: 'elements must be an array' };
  }
  if (raw.length > MAX_ELEMENTS_PER_UPDATE) {
    return {
      ok: false,
      code: 'UPDATE_TOO_LARGE',
      message: `Update exceeds maximum of ${MAX_ELEMENTS_PER_UPDATE} elements`,
    };
  }

  const validated: WhiteboardElement[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, code: 'INVALID_ELEMENT', message: 'Each element must be an object' };
    }
    const el = item as Record<string, unknown>;
    if (typeof el.id !== 'string' || el.id.length === 0 || el.id.length > 128) {
      return { ok: false, code: 'INVALID_ELEMENT', message: 'Element id must be a non-empty string' };
    }
    if (typeof el.version !== 'number' || !Number.isFinite(el.version) || el.version < 0) {
      return { ok: false, code: 'INVALID_ELEMENT', message: 'Element version must be a non-negative number' };
    }
    if (typeof el.versionNonce !== 'number' || !Number.isFinite(el.versionNonce)) {
      return { ok: false, code: 'INVALID_ELEMENT', message: 'Element versionNonce must be a finite number' };
    }
    if (typeof el.type !== 'string' || !ALLOWED_WHITEBOARD_ELEMENT_TYPES.has(el.type)) {
      const msg =
        el.type === 'image'
          ? 'Image elements are not supported on the whiteboard'
          : 'Element has an unsupported type';
      return { ok: false, code: 'UNSUPPORTED_ELEMENT_TYPE', message: msg };
    }
    validated.push(el as WhiteboardElement);
  }

  return { ok: true, elements: validated };
}

export function shouldAcceptIncomingElement(
  existing: WhiteboardElement | undefined,
  incoming: WhiteboardElement,
): boolean {
  if (!existing) return true;
  if (incoming.version > existing.version) return true;
  if (incoming.version < existing.version) return false;
  return incoming.versionNonce < existing.versionNonce;
}

export function mergeElementsIntoMap(
  current: Map<string, WhiteboardElement>,
  incoming: WhiteboardElement[],
): { nextMap: Map<string, WhiteboardElement>; accepted: WhiteboardElement[] } {
  const nextMap = new Map(current);
  const accepted: WhiteboardElement[] = [];

  for (const el of incoming) {
    const existing = nextMap.get(el.id);
    if (shouldAcceptIncomingElement(existing, el)) {
      nextMap.set(el.id, el);
      accepted.push(el);
    }
  }

  return { nextMap, accepted };
}

export function purgeExpiredDeletedElements(
  elements: WhiteboardElement[],
  nowMs = Date.now(),
): WhiteboardElement[] {
  return elements.filter((el) => {
    if (el.isDeleted !== true) return true;
    const deletedTs = typeof el.updated === 'number' && Number.isFinite(el.updated) ? el.updated : nowMs;
    return nowMs - deletedTs <= DELETED_PURGE_AGE_MS;
  });
}

async function getOrLoadScene(projectId: string): Promise<SceneState> {
  let state = scenes.get(projectId);
  if (!state) {
    state = {
      elementsById: new Map(),
      dirty: false,
    };
    const loadingState = state;
    loadingState.loadPromise = (async () => {
      const doc = await Whiteboard.findOne({ projectId }).lean();
      if (doc && Array.isArray(doc.elements)) {
        for (const rawEl of doc.elements) {
          if (
            typeof rawEl === 'object' &&
            rawEl !== null &&
            typeof (rawEl as Record<string, unknown>).id === 'string' &&
            typeof (rawEl as Record<string, unknown>).version === 'number' &&
            typeof (rawEl as Record<string, unknown>).versionNonce === 'number' &&
            typeof (rawEl as Record<string, unknown>).type === 'string' &&
            ALLOWED_WHITEBOARD_ELEMENT_TYPES.has((rawEl as Record<string, unknown>).type as string)
          ) {
            const el = rawEl as WhiteboardElement;
            loadingState.elementsById.set(el.id, el);
          }
        }
      }
    })();
    scenes.set(projectId, state);
  }

  if (state.loadPromise) {
    try {
      await state.loadPromise;
    } catch (err) {
      scenes.delete(projectId);
      throw err;
    }
    state.loadPromise = undefined;
  }

  return state;
}

export async function loadWhiteboardScene(projectId: string): Promise<WhiteboardElement[]> {
  const state = await getOrLoadScene(projectId);
  return Array.from(state.elementsById.values());
}

export async function applyWhiteboardUpdate(
  projectId: string,
  userId: string,
  rawElements: unknown,
): Promise<
  | { ok: true; accepted: WhiteboardElement[] }
  | { ok: false; code: string; message: string }
> {
  const validation = validateWhiteboardElements(rawElements);
  if (!validation.ok) {
    return validation;
  }

  const state = await getOrLoadScene(projectId);
  const { nextMap, accepted } = mergeElementsIntoMap(state.elementsById, validation.elements);

  if (nextMap.size > MAX_ELEMENTS_PER_SCENE) {
    return {
      ok: false,
      code: 'SCENE_TOO_LARGE',
      message: `Whiteboard cannot exceed ${MAX_ELEMENTS_PER_SCENE} elements`,
    };
  }

  if (accepted.length > 0) {
    const serializedBytes = Buffer.byteLength(JSON.stringify(Array.from(nextMap.values())), 'utf8');
    if (serializedBytes > MAX_SCENE_BYTES) {
      return {
        ok: false,
        code: 'SCENE_TOO_LARGE',
        message: 'Whiteboard exceeds maximum size limit of 2 MB',
      };
    }

    state.elementsById = nextMap;
    state.dirty = true;
    state.lastUpdatedBy = userId;
    scheduleDebouncedSave(projectId, state);
  }

  return { ok: true, accepted };
}

function scheduleDebouncedSave(projectId: string, state: SceneState) {
  if (state.timer) {
    clearTimeout(state.timer);
  }
  state.timer = setTimeout(() => {
    state.timer = undefined;
    void saveWhiteboardSceneNow(projectId).catch((err) => {
      logger.error({ err, projectId }, 'Debounced whiteboard save failed');
    });
  }, DEBOUNCE_SAVE_MS);
  state.timer.unref?.();
}

export async function saveWhiteboardSceneNow(projectId: string, nowMs = Date.now()): Promise<void> {
  const state = scenes.get(projectId);
  if (!state) return;

  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = undefined;
  }

  if (!state.dirty) return;

  const purged = purgeExpiredDeletedElements(Array.from(state.elementsById.values()), nowMs);
  state.elementsById = new Map(purged.map((el) => [el.id, el]));
  state.dirty = false;

  await Whiteboard.findOneAndUpdate(
    { projectId: new Types.ObjectId(projectId) },
    {
      $set: {
        elements: purged,
        ...(state.lastUpdatedBy ? { updatedBy: new Types.ObjectId(state.lastUpdatedBy) } : {}),
      },
    },
    { upsert: true, new: true },
  );
}

export async function flushWhiteboardSave(projectId: string, evictIfClean = false): Promise<void> {
  try {
    await saveWhiteboardSceneNow(projectId);
    if (evictIfClean) {
      const state = scenes.get(projectId);
      if (state && !state.dirty && !state.timer) {
        scenes.delete(projectId);
      }
    }
  } catch (err) {
    logger.error({ err, projectId }, 'Failed to flush whiteboard save');
  }
}

export async function flushAllWhiteboards(): Promise<void> {
  const projectIds = Array.from(scenes.keys());
  await Promise.allSettled(projectIds.map((pid) => saveWhiteboardSceneNow(pid)));
}

export function resetWhiteboardCacheForTests(): void {
  for (const state of scenes.values()) {
    if (state.timer) clearTimeout(state.timer);
  }
  scenes.clear();
}

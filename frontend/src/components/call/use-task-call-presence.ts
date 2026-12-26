'use client';

import { useSyncExternalStore } from 'react';
import type { CallPresencePayload } from '@/lib/types';

const listeners = new Set<() => void>();
let presenceByTask: Record<string, CallPresencePayload> = {};
const EMPTY_PRESENCE: Readonly<Record<string, CallPresencePayload>> = {};

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function applyCallPresence(payload: CallPresencePayload) {
  if (!payload?.taskId) return;
  const next = { ...presenceByTask };
  if (payload.count <= 0) {
    delete next[payload.taskId];
  } else {
    next[payload.taskId] = payload;
  }
  presenceByTask = next;
  emitChange();
}

export function applyCallPresenceSnapshot(entries: CallPresencePayload[]) {
  if (!Array.isArray(entries)) return;
  const next: Record<string, CallPresencePayload> = {};
  for (const entry of entries) {
    if (entry?.taskId && entry.count > 0) {
      next[entry.taskId] = entry;
    }
  }
  presenceByTask = next;
  emitChange();
}

export function clearCallPresence() {
  if (Object.keys(presenceByTask).length === 0) return;
  presenceByTask = {};
  emitChange();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return presenceByTask;
}

function getServerSnapshot() {
  return EMPTY_PRESENCE;
}

export function useTaskCallPresence(taskId: string): CallPresencePayload {
  const all = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return all[taskId] ?? { taskId, count: 0, userIds: [] };
}

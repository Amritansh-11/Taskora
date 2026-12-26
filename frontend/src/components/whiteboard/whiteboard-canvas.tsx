'use client';

import '@excalidraw/excalidraw/index.css';

import { useCallback, useEffect, useRef } from 'react';
import {
  CaptureUpdateAction,
  Excalidraw,
  MainMenu,
  reconcileElements,
} from '@excalidraw/excalidraw';
import type {
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from '@excalidraw/excalidraw/types';
import { toast } from 'sonner';
import type {
  WhiteboardElementPayload,
  WhiteboardParticipant,
  WhiteboardPointerPayload,
} from './types';

const UPDATE_THROTTLE_MS = 80;
const POINTER_THROTTLE_MS = 50; // ~20 updates/sec
const MAX_ELEMENTS_PER_BATCH = 500;

export function WhiteboardCanvas({
  theme,
  viewOnly,
  currentUserId,
  participants,
  sendUpdate,
  sendPointer,
  registerSyncHandlers,
}: {
  theme: 'light' | 'dark';
  viewOnly: boolean;
  currentUserId: string;
  participants: WhiteboardParticipant[];
  sendUpdate: (elements: WhiteboardElementPayload[]) => void;
  sendPointer: (pointer: { x: number; y: number; button: 'up' | 'down' }) => void;
  registerSyncHandlers: (handlers: {
    onInit: (elements: WhiteboardElementPayload[], users: WhiteboardParticipant[]) => void;
    onRemoteUpdate: (elements: WhiteboardElementPayload[]) => void;
    onRemotePointer: (pointer: WhiteboardPointerPayload) => void;
    onUserLeft: (userId: string) => void;
  }) => void;
}) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const initializedRef = useRef(false);
  const pendingInitRef = useRef<WhiteboardElementPayload[] | null>(null);
  const lastSyncedVersionsRef = useRef<Map<string, number>>(new Map());
  const pendingBatchRef = useRef<Map<string, WhiteboardElementPayload>>(new Map());
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointerAtRef = useRef(0);
  const collaboratorsRef = useRef<Map<SocketId, Collaborator>>(new Map());

  const syncCollaborators = useCallback((users: WhiteboardParticipant[]) => {
    const next = new Map<SocketId, Collaborator>();
    for (const user of users) {
      if (user.userId === currentUserId) continue;
      const key = user.userId as SocketId;
      const existing = collaboratorsRef.current.get(key);
      next.set(key, {
        ...existing,
        id: user.userId,
        socketId: key,
        username: user.name,
        color: { background: user.color, stroke: user.color },
      });
    }
    collaboratorsRef.current = next;
    apiRef.current?.updateScene({ collaborators: new Map(next) });
  }, [currentUserId]);

  useEffect(() => {
    syncCollaborators(participants);
  }, [participants, syncCollaborators]);

  const applyInitElements = useCallback((elements: WhiteboardElementPayload[]) => {
    const api = apiRef.current;
    if (!api) {
      pendingInitRef.current = elements;
      return;
    }

    const filtered = elements.filter((el) => el.type !== 'image');
    const localElements = api.getSceneElementsIncludingDeleted();
    const reconciled =
      localElements.length > 0
        ? reconcileElements(localElements as any, filtered as any, api.getAppState())
        : (filtered as any[]);

    for (const el of filtered) {
      const prev = lastSyncedVersionsRef.current.get(el.id) ?? -1;
      if (el.version > prev) {
        lastSyncedVersionsRef.current.set(el.id, el.version);
      }
    }
    for (const el of reconciled as WhiteboardElementPayload[]) {
      if (!lastSyncedVersionsRef.current.has(el.id)) {
        lastSyncedVersionsRef.current.set(el.id, el.version);
      }
    }

    initializedRef.current = true;
    api.updateScene({
      elements: reconciled as any,
      collaborators: new Map(collaboratorsRef.current),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, []);

  const handleInit = useCallback(
    (elements: WhiteboardElementPayload[], users: WhiteboardParticipant[]) => {
      syncCollaborators(users);
      applyInitElements(elements);
    },
    [applyInitElements, syncCollaborators],
  );

  const handleRemoteUpdate = useCallback((remoteElements: WhiteboardElementPayload[]) => {
    const api = apiRef.current;
    if (!api || remoteElements.length === 0) return;

    const filtered = remoteElements.filter((el) => el.type !== 'image');
    if (filtered.length === 0) return;

    const localElements = api.getSceneElementsIncludingDeleted();
    const reconciled = reconcileElements(localElements as any, filtered as any, api.getAppState());

    for (const remote of filtered) {
      const matched = (reconciled as WhiteboardElementPayload[]).find((el) => el.id === remote.id);
      if (matched && matched.version === remote.version) {
        lastSyncedVersionsRef.current.set(matched.id, matched.version);
      }
    }

    api.updateScene({
      elements: reconciled as any,
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, []);

  const handleRemotePointer = useCallback(
    (pointer: WhiteboardPointerPayload) => {
      if (pointer.userId === currentUserId) return;
      const key = pointer.userId as SocketId;
      const existing = collaboratorsRef.current.get(key);
      collaboratorsRef.current.set(key, {
        ...existing,
        id: pointer.userId,
        socketId: key,
        username: pointer.name,
        color: { background: pointer.color, stroke: pointer.color },
        pointer: {
          x: pointer.x,
          y: pointer.y,
          tool: 'pointer',
          renderCursor: true,
        },
        button: pointer.button ?? 'up',
      });
      apiRef.current?.updateScene({ collaborators: new Map(collaboratorsRef.current) });
    },
    [currentUserId],
  );

  const handleUserLeft = useCallback((userId: string) => {
    const key = userId as SocketId;
    if (collaboratorsRef.current.delete(key)) {
      apiRef.current?.updateScene({ collaborators: new Map(collaboratorsRef.current) });
    }
  }, []);

  useEffect(() => {
    registerSyncHandlers({
      onInit: handleInit,
      onRemoteUpdate: handleRemoteUpdate,
      onRemotePointer: handleRemotePointer,
      onUserLeft: handleUserLeft,
    });
  }, [registerSyncHandlers, handleInit, handleRemoteUpdate, handleRemotePointer, handleUserLeft]);

  const flushBatch = useCallback(() => {
    batchTimerRef.current = null;
    if (pendingBatchRef.current.size === 0) return;

    const changed = Array.from(pendingBatchRef.current.values());
    pendingBatchRef.current.clear();

    for (let i = 0; i < changed.length; i += MAX_ELEMENTS_PER_BATCH) {
      const chunk = changed.slice(i, i + MAX_ELEMENTS_PER_BATCH);
      for (const el of chunk) {
        lastSyncedVersionsRef.current.set(el.id, el.version);
      }
      sendUpdate(chunk);
    }
  }, [sendUpdate]);

  useEffect(() => {
    return () => {
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
      }
    };
  }, []);

  const handleChange = useCallback(
    (elements: readonly Record<string, unknown>[]) => {
      if (viewOnly || !initializedRef.current) return;

      let queued = false;
      for (const raw of elements) {
        const el = raw as WhiteboardElementPayload;
        if (!el.id || el.type === 'image') continue;
        const lastVersion = lastSyncedVersionsRef.current.get(el.id);
        if (lastVersion === undefined || el.version > lastVersion) {
          pendingBatchRef.current.set(el.id, el);
          queued = true;
        }
      }

      if (queued && !batchTimerRef.current) {
        batchTimerRef.current = setTimeout(flushBatch, UPDATE_THROTTLE_MS);
      }
    },
    [viewOnly, flushBatch],
  );

  const handlePointerUpdate = useCallback(
    (payload: { pointer: { x: number; y: number }; button: 'up' | 'down' }) => {
      if (!initializedRef.current) return;
      const now = Date.now();
      if (now - lastPointerAtRef.current < POINTER_THROTTLE_MS) return;
      lastPointerAtRef.current = now;
      sendPointer({
        x: payload.pointer.x,
        y: payload.pointer.y,
        button: payload.button,
      });
    },
    [sendPointer],
  );

  return (
    <div className="h-full w-full">
      <Excalidraw
        excalidrawAPI={(api) => {
          apiRef.current = api;
          if (pendingInitRef.current) {
            const pending = pendingInitRef.current;
            pendingInitRef.current = null;
            applyInitElements(pending);
          }
        }}
        theme={theme}
        viewModeEnabled={viewOnly}
        isCollaborating={participants.length > 0}
        onChange={handleChange}
        onPointerUpdate={handlePointerUpdate}
        onPaste={(data) => {
          if (data.files && Object.keys(data.files).length > 0) {
            toast.error('Images are not supported on the whiteboard.');
            return false;
          }
          return true;
        }}
        UIOptions={{
          tools: { image: false },
          welcomeScreen: false,
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            export: false,
            toggleTheme: false,
          },
        }}
      >
        <MainMenu>
          {!viewOnly && <MainMenu.DefaultItems.ClearCanvas />}
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
    </div>
  );
}

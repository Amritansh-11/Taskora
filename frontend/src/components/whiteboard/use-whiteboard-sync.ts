'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { getSocket } from '@/lib/socket';
import { useAuth } from '@/store/auth';
import type {
  WhiteboardElementPayload,
  WhiteboardErrorPayload,
  WhiteboardInitPayload,
  WhiteboardParticipant,
  WhiteboardPointerPayload,
  WhiteboardUpdatePayload,
} from './types';

export type WhiteboardConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export function useWhiteboardSync({
  projectId,
  enabled,
  onInit,
  onRemoteUpdate,
  onRemotePointer,
  onUserLeft,
}: {
  projectId: string;
  enabled: boolean;
  onInit: (elements: WhiteboardElementPayload[], users: WhiteboardParticipant[]) => void;
  onRemoteUpdate: (elements: WhiteboardElementPayload[]) => void;
  onRemotePointer: (pointer: WhiteboardPointerPayload) => void;
  onUserLeft: (userId: string) => void;
}) {
  const accessToken = useAuth((s) => s.accessToken);
  const [participants, setParticipants] = useState<WhiteboardParticipant[]>([]);
  const [serverViewOnly, setServerViewOnly] = useState<boolean>(false);
  const [status, setStatus] = useState<WhiteboardConnectionStatus>('connecting');
  const [error, setError] = useState<WhiteboardErrorPayload | null>(null);

  const onInitRef = useRef(onInit);
  const onRemoteUpdateRef = useRef(onRemoteUpdate);
  const onRemotePointerRef = useRef(onRemotePointer);
  const onUserLeftRef = useRef(onUserLeft);

  onInitRef.current = onInit;
  onRemoteUpdateRef.current = onRemoteUpdate;
  onRemotePointerRef.current = onRemotePointer;
  onUserLeftRef.current = onUserLeft;

  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);

  useEffect(() => {
    if (!enabled || !accessToken) return;

    let socket: ReturnType<typeof getSocket>;
    try {
      socket = getSocket();
    } catch {
      setStatus('error');
      setError({ code: 'UNAUTHORIZED', message: 'Authentication required to open whiteboard.' });
      return;
    }

    socketRef.current = socket;
    setStatus(socket.connected ? 'connecting' : 'disconnected');

    const joinBoard = () => {
      setStatus('connecting');
      socket.emit('whiteboard:join', { projectId });
    };

    const handleConnect = () => {
      joinBoard();
    };

    const handleDisconnect = () => {
      setStatus('disconnected');
      setError({
        code: 'DISCONNECTED',
        message: 'Lost connection to whiteboard. Reconnecting automatically…',
      });
    };

    const handleConnectError = () => {
      setStatus('disconnected');
      setError({
        code: 'DISCONNECTED',
        message: 'Unable to reach whiteboard server. Retrying…',
      });
    };

    const handleInit = (payload: WhiteboardInitPayload) => {
      if (payload.projectId !== projectId) return;
      setParticipants(payload.users);
      setServerViewOnly(payload.viewOnly);
      setStatus('connected');
      setError(null);
      onInitRef.current(payload.elements, payload.users);
    };

    const handleUpdate = (payload: WhiteboardUpdatePayload) => {
      if (payload.projectId !== projectId) return;
      onRemoteUpdateRef.current(payload.elements);
    };

    const handlePointer = (payload: WhiteboardPointerPayload) => {
      if (payload.projectId !== projectId) return;
      onRemotePointerRef.current(payload);
    };

    const handleUserJoined = (payload: { projectId: string; user: WhiteboardParticipant }) => {
      if (payload.projectId !== projectId) return;
      setParticipants((prev) =>
        prev.some((u) => u.userId === payload.user.userId) ? prev : [...prev, payload.user],
      );
    };

    const handleUserLeft = (payload: { projectId: string; userId: string }) => {
      if (payload.projectId !== projectId) return;
      setParticipants((prev) => prev.filter((u) => u.userId !== payload.userId));
      onUserLeftRef.current(payload.userId);
    };

    const handleError = (payload: WhiteboardErrorPayload) => {
      if (payload.code === 'FORBIDDEN' || payload.code === 'NOT_FOUND') {
        setStatus('error');
        setError(payload);
        toast.error(payload.message);
      } else if (payload.code === 'SCENE_TOO_LARGE' || payload.code === 'UPDATE_TOO_LARGE') {
        setError(payload);
        toast.error(payload.message);
      } else if (payload.code === 'UNSUPPORTED_ELEMENT_TYPE') {
        toast.error(payload.message);
      } else {
        toast.error(payload.message || 'Whiteboard error');
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('whiteboard:init', handleInit);
    socket.on('whiteboard:update', handleUpdate);
    socket.on('whiteboard:pointer', handlePointer);
    socket.on('whiteboard:user_joined', handleUserJoined);
    socket.on('whiteboard:user_left', handleUserLeft);
    socket.on('whiteboard:error', handleError);

    if (socket.connected) {
      joinBoard();
    }

    return () => {
      socket.emit('whiteboard:leave', { projectId });
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('whiteboard:init', handleInit);
      socket.off('whiteboard:update', handleUpdate);
      socket.off('whiteboard:pointer', handlePointer);
      socket.off('whiteboard:user_joined', handleUserJoined);
      socket.off('whiteboard:user_left', handleUserLeft);
      socket.off('whiteboard:error', handleError);
    };
  }, [projectId, enabled, accessToken]);

  const sendUpdate = useCallback(
    (elements: WhiteboardElementPayload[]) => {
      if (elements.length === 0) return;
      socketRef.current?.emit('whiteboard:update', { projectId, elements });
    },
    [projectId],
  );

  const sendPointer = useCallback(
    (pointer: { x: number; y: number; button: 'up' | 'down' }) => {
      socketRef.current?.emit('whiteboard:pointer', {
        projectId,
        x: pointer.x,
        y: pointer.y,
        button: pointer.button,
      });
    },
    [projectId],
  );

  return {
    participants,
    serverViewOnly,
    status,
    error,
    sendUpdate,
    sendPointer,
  };
}

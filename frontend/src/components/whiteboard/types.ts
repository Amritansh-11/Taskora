import type { Role } from '@/lib/types';

export interface WhiteboardParticipant {
  userId: string;
  name: string;
  role: Role;
  color: string;
}

export interface WhiteboardElementPayload extends Record<string, unknown> {
  id: string;
  type: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  updated?: number;
}

export interface WhiteboardInitPayload {
  projectId: string;
  elements: WhiteboardElementPayload[];
  users: WhiteboardParticipant[];
  viewOnly: boolean;
}

export interface WhiteboardUpdatePayload {
  projectId: string;
  elements: WhiteboardElementPayload[];
  userId: string;
}

export interface WhiteboardPointerPayload {
  projectId: string;
  userId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  button?: 'up' | 'down';
}

export interface WhiteboardErrorPayload {
  code?: string;
  message: string;
}

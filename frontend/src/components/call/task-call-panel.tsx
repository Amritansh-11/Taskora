'use client';

import '@livekit/components-styles';
import './task-call-panel.css';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DisconnectButton,
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  TrackToggle,
  useParticipants,
  useTracks,
} from '@livekit/components-react';
import { MediaDeviceFailure, Track } from 'livekit-client';
import { AlertCircle, Loader2, PhoneOff } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { emitCallJoin, emitCallLeave } from '@/lib/socket';

function formatDeviceFailure(failure?: MediaDeviceFailure, kind?: MediaDeviceKind): string {
  const target = kind === 'videoinput' ? 'Camera' : kind === 'audioinput' ? 'Microphone' : 'Camera or microphone';
  switch (failure) {
    case MediaDeviceFailure.PermissionDenied:
      return `${target} permission was denied. Allow access in your browser settings to turn it on.`;
    case MediaDeviceFailure.NotFound:
      return `No ${target.toLowerCase()} device was found on this computer.`;
    case MediaDeviceFailure.DeviceInUse:
      return `${target} is currently in use by another application.`;
    default:
      return `Unable to access ${target.toLowerCase()}.`;
  }
}

function CallStage({
  onManualLeave,
  onDeviceError,
}: {
  onManualLeave: () => void;
  onDeviceError: (error: Error) => void;
}) {
  const participants = useParticipants();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between border-b border-border pb-2 font-mono text-[11px] text-muted-foreground">
        <span>
          {participants.length} {participants.length === 1 ? 'participant' : 'participants'} connected
        </span>
        <span>Mic &amp; camera start muted</span>
      </div>

      <div className="min-h-[300px] flex-1 overflow-hidden rounded-md border bg-muted/20 p-2 sm:min-h-[380px]">
        <GridLayout tracks={tracks}>
          <ParticipantTile />
        </GridLayout>
      </div>

      <div
        role="toolbar"
        aria-label="Call controls"
        className="flex flex-wrap items-center justify-center gap-2 border-t border-border pt-3"
      >
        <TrackToggle
          source={Track.Source.Microphone}
          showIcon={true}
          onDeviceError={onDeviceError}
          aria-label="Toggle microphone"
        >
          Microphone
        </TrackToggle>

        <TrackToggle
          source={Track.Source.Camera}
          showIcon={true}
          onDeviceError={onDeviceError}
          aria-label="Toggle camera"
        >
          Camera
        </TrackToggle>

        <DisconnectButton onClick={onManualLeave} aria-label="Leave call">
          <PhoneOff className="h-3.5 w-3.5" />
          <span>Leave</span>
        </DisconnectButton>
      </div>
    </div>
  );
}

export function TaskCallPanel({
  taskId,
  taskTitle,
  url,
  token,
  onClose,
}: {
  taskId: string;
  taskTitle: string;
  url: string;
  token: string;
  onClose: () => void;
}) {
  const [connected, setConnected] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const joinedRef = useRef(false);
  const leftSentRef = useRef(false);
  const manualLeaveRef = useRef(false);

  const sendLeaveOnce = useCallback(() => {
    if (joinedRef.current && !leftSentRef.current) {
      leftSentRef.current = true;
      emitCallLeave(taskId);
    }
  }, [taskId]);

  useEffect(() => {
    const onPageClose = () => sendLeaveOnce();
    window.addEventListener('beforeunload', onPageClose);
    window.addEventListener('pagehide', onPageClose);
    return () => {
      window.removeEventListener('beforeunload', onPageClose);
      window.removeEventListener('pagehide', onPageClose);
      sendLeaveOnce();
    };
  }, [sendLeaveOnce]);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      manualLeaveRef.current = true;
      sendLeaveOnce();
      onClose();
    }
  };

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[95vw] max-w-4xl flex-col overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Task video call
          </p>
          <DialogTitle className="truncate font-serif text-xl font-normal tracking-tight sm:text-2xl">
            {taskTitle}
          </DialogTitle>
          <DialogDescription className="font-mono text-xs">
            Room: task-{taskId}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-6 py-4">
          {callError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{callError}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                className="h-7 shrink-0 rounded-md font-mono text-[11px]"
              >
                Close
              </Button>
            </div>
          )}

          {!connected && !callError && (
            <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3.5 py-2 font-mono text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Connecting to call…</span>
            </div>
          )}

          <div className="taskora-call-panel flex-1" data-lk-theme="default">
            <LiveKitRoom
              serverUrl={url}
              token={token}
              connect={true}
              audio={false}
              video={false}
              onConnected={() => {
                joinedRef.current = true;
                leftSentRef.current = false;
                setConnected(true);
                setCallError(null);
                emitCallJoin(taskId);
              }}
              onDisconnected={() => {
                setConnected(false);
                sendLeaveOnce();
                if (manualLeaveRef.current) {
                  onClose();
                } else {
                  setCallError('Lost connection to the video call.');
                }
              }}
              onMediaDeviceFailure={(failure, kind) => {
                setCallError(formatDeviceFailure(failure, kind));
              }}
              onError={(err) => {
                setCallError(err?.message || 'Unable to connect to the video call.');
              }}
              className="h-full"
            >
              <RoomAudioRenderer />
              <CallStage
                onManualLeave={() => {
                  manualLeaveRef.current = true;
                }}
                onDeviceError={(err) => {
                  const failure = MediaDeviceFailure.getFailure(err);
                  setCallError(
                    failure
                      ? formatDeviceFailure(failure)
                      : err?.message || 'Camera or microphone permission denied.',
                  );
                }}
              />
            </LiveKitRoom>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Loader2, Video } from 'lucide-react';
import { toast } from 'sonner';
import { api, type ApiError } from '@/lib/api';
import type { CallTokenResponse } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { useTaskCallPresence } from './use-task-call-presence';

const TaskCallPanel = dynamic(
  () => import('./task-call-panel').then((m) => m.TaskCallPanel),
  { ssr: false },
);

export function TaskCallButton({
  taskId,
  taskTitle,
}: {
  taskId: string;
  taskTitle: string;
}) {
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState<CallTokenResponse | null>(null);
  const { count } = useTaskCallPresence(taskId);

  const joinCall = async () => {
    setLoading(true);
    try {
      const result = await api<CallTokenResponse>(`/api/tasks/${taskId}/call/token`, {
        method: 'POST',
      });
      setSession(result);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.status === 503) {
        toast.error(apiErr.message || 'Group video calls are not configured on this server.');
      } else if (apiErr.status === 403) {
        toast.error('Only members of this project can join this call.');
      } else {
        toast.error(apiErr.message || 'Could not join call.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={loading}
        onClick={joinCall}
        aria-label={count > 0 ? `Join call (${count} in call)` : 'Join call'}
        className="h-8 rounded-md font-mono text-xs"
      >
        {loading ? (
          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Video className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{count > 0 ? `Join call (${count})` : 'Join call'}</span>
      </Button>

      {session && (
        <TaskCallPanel
          taskId={taskId}
          taskTitle={taskTitle}
          url={session.url}
          token={session.token}
          onClose={() => setSession(null)}
        />
      )}
    </>
  );
}

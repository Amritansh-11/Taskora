'use client';

import { useState } from 'react';
import { Check, Loader2, Mail, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { PendingInvitation } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

function getInviterName(invitedBy: PendingInvitation['invitedBy']): string {
  if (!invitedBy) return 'A teammate';
  if (typeof invitedBy === 'string') return 'A teammate';
  return invitedBy.name || invitedBy.email || 'A teammate';
}

export function PendingInvitationsSection({
  invitations,
  onAccepted,
  onDeclined,
}: {
  invitations: PendingInvitation[] | null;
  onAccepted: (invitationId: string, projectId: string) => void;
  onDeclined: (invitationId: string) => void;
}) {
  const [busyId, setBusyId] = useState<{ id: string; action: 'accept' | 'decline' } | null>(null);

  const handleAccept = async (invite: PendingInvitation) => {
    setBusyId({ id: invite._id, action: 'accept' });
    try {
      const result = await api<{ projectId: string }>(
        `/api/projects/invitations/${invite._id}/accept`,
        { method: 'POST' },
      );
      toast.success(`Joined ${invite.project.name}`);
      onAccepted(invite._id, result.projectId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (invite: PendingInvitation) => {
    setBusyId({ id: invite._id, action: 'decline' });
    try {
      await api(`/api/projects/invitations/${invite._id}/decline`, { method: 'POST' });
      toast.success(`Declined invitation to ${invite.project.name}`);
      onDeclined(invite._id);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="pending-invitations-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="pending-invitations-heading" className="text-lg font-semibold tracking-tight text-foreground">
            Pending invitations
          </h2>
          <p className="text-sm text-muted-foreground">
            Project invitations addressed to your account email.
          </p>
        </div>

        {invitations !== null && invitations.length > 0 && (
          <span className="rounded border bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-foreground">
            {invitations.length} pending
          </span>
        )}
      </div>

      {invitations === null ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
        </div>
      ) : invitations.length === 0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-dashed bg-card/60 px-5 py-4 text-sm text-muted-foreground">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground">
            <Mail className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="font-medium text-foreground">No pending invitations</p>
            <p className="text-xs text-muted-foreground">
              When a teammate invites you to a project, it will appear here.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {invitations.map((invite) => {
            const isBusy = busyId?.id === invite._id;
            const isAccepting = isBusy && busyId?.action === 'accept';
            const isDeclining = isBusy && busyId?.action === 'decline';
            const inviterName = getInviterName(invite.invitedBy);

            return (
              <div
                key={invite._id}
                className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold tracking-tight text-foreground">
                      {invite.project.name}
                    </h3>
                    <span className="rounded border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-foreground">
                      {invite.role}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Invited by <span className="font-medium text-foreground">{inviterName}</span>
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground/85">
                    Sent {formatDistanceToNow(new Date(invite.createdAt), { addSuffix: true })}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => handleDecline(invite)}
                    className="h-8 rounded-md font-mono text-xs"
                  >
                    {isDeclining ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <X className="mr-1 h-3.5 w-3.5" />
                    )}
                    Decline
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => handleAccept(invite)}
                    className="h-8 rounded-md font-mono text-xs"
                  >
                    {isAccepting ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="mr-1 h-3.5 w-3.5" />
                    )}
                    Accept
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiRaw } from '@/lib/api';
import type { Project } from '@/lib/types';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { cn, initials } from '@/lib/utils';

interface Props {
  open: boolean;
  project: Project;
  onClose: () => void;
  onTransferred: () => void;
}

export function TransferOwnershipDialog({ open, project, onClose, onTransferred }: Props) {
  const [selectedUserId, setSelectedUserId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const members = project.members.filter((m) => m.role !== 'admin');

  const handleTransfer = async () => {
    if (!selectedUserId) {
      setError('Select a member to transfer to.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await apiRaw(`/api/projects/${project._id}/transfer`, {
        method: 'PATCH',
        body: { newOwnerId: selectedUserId },
      });
      onTransferred();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to transfer ownership.');
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal tracking-tight">
            Transfer ownership
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            You will lose admin access after transferring. This cannot be undone.
          </p>

          <div className="space-y-1.5">
            <Label>Transfer to</Label>
            {members.length === 0 ? (
              <p className="text-xs text-muted-foreground">No other members to transfer to.</p>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-md border">
                {members.map((m) => {
                  const user = m.user;
                  return (
                    <label
                      key={user._id}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors',
                        selectedUserId === user._id ? 'bg-muted' : 'hover:bg-muted/50',
                      )}
                    >
                      <input
                        type="radio"
                        name="transfer-target"
                        value={user._id}
                        checked={selectedUserId === user._id}
                        onChange={() => setSelectedUserId(user._id)}
                        className="accent-foreground"
                      />
                      <div className="flex h-7 w-7 items-center justify-center rounded-full border bg-background font-mono text-[10px] font-medium text-foreground">
                        {initials(user.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">{user.email}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={loading}
            className="rounded-md font-mono text-xs"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleTransfer}
            disabled={loading || !selectedUserId || members.length === 0}
            className="rounded-md bg-destructive font-mono text-xs text-destructive-foreground hover:bg-destructive/90"
          >
            {loading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {loading ? 'Transferring…' : 'Transfer ownership'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

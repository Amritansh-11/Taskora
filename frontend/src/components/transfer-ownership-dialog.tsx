'use client';
import { useState } from 'react';
import { api, apiRaw } from '@/lib/api';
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
    if (!selectedUserId) { setError('Select a member to transfer to.'); return; }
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
          <DialogTitle>Transfer ownership</DialogTitle>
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
              <div className="sketch-card divide-y divide-[var(--sketch-stroke)]/15 overflow-hidden">
                {members.map((m) => {
                  const user = m.user;
                  const initials = user.name?.slice(0, 2).toUpperCase() ?? '??';
                  return (
                    <label
                      key={user._id}
                      className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors ${
                        selectedUserId === user._id
                          ? 'bg-[#ffec99] text-[#1e1e1e]'
                          : 'hover:bg-muted/60'
                      }`}
                    >
                      <input
                        type="radio"
                        name="transfer-target"
                        value={user._id}
                        checked={selectedUserId === user._id}
                        onChange={() => setSelectedUserId(user._id)}
                        className="accent-[#6965db]"
                      />
                      <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1e1e1e] bg-[#a5d8ff] text-[10px] font-bold text-[#1e1e1e]">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{user.name}</p>
                        <p className="truncate text-xs opacity-75">{user.email}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {error && <p role="alert" className="text-xs font-semibold text-[#c92a2a] dark:text-[#ff8787]">{error}</p>}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleTransfer}
            disabled={loading || !selectedUserId || members.length === 0}
          >
            {loading ? 'Transferring…' : 'Transfer ownership'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
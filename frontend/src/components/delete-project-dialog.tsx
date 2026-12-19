'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

interface Props {
  open: boolean;
  projectId: string;
  projectName: string;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteProjectDialog({ open, projectId, projectName, onClose, onDeleted }: Props) {
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isMatch = confirm === projectName;

  const handleDelete = async () => {
    if (!isMatch) return;
    setLoading(true);
    setError('');
    try {
      await api(`/api/projects/${projectId}`, { method: 'DELETE' });
      onDeleted();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete project.');
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          onClose();
          setConfirm('');
        }
      }}
    >
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal tracking-tight text-destructive">
            Delete project
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            This will permanently delete{' '}
            <span className="font-semibold text-foreground">{projectName}</span> and all its
            tasks. This action <span className="font-semibold text-foreground">cannot be undone</span>.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="delete-project-confirm">
              Type <span className="font-semibold text-foreground">{projectName}</span> to confirm
            </Label>
            <Input
              id="delete-project-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={projectName}
              className="rounded-md border border-input bg-background"
            />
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
            onClick={() => {
              onClose();
              setConfirm('');
            }}
            disabled={loading}
            className="rounded-md font-mono text-xs"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDelete}
            disabled={!isMatch || loading}
            className="rounded-md bg-destructive font-mono text-xs text-destructive-foreground hover:bg-destructive/90"
          >
            {loading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {loading ? 'Deleting…' : 'Delete project'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

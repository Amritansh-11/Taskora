'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiRaw } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface Props {
  open: boolean;
  projectId: string;
  projectName: string;
  onClose: () => void;
  onArchived: () => void;
}

export function ArchiveProjectDialog({ open, projectId, projectName, onClose, onArchived }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleArchive = async () => {
    setLoading(true);
    setError('');
    try {
      await apiRaw(`/api/projects/${projectId}`, {
        method: 'PATCH',
        body: { status: 'archived' },
      });
      onArchived();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to archive project.');
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal tracking-tight">
            Archive project
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2 py-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">{projectName}</span> will be hidden
            from active views. You can restore it later from settings.
          </p>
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
            size="sm"
            onClick={handleArchive}
            disabled={loading}
            className="rounded-md font-mono text-xs"
          >
            {loading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {loading ? 'Archiving…' : 'Archive project'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

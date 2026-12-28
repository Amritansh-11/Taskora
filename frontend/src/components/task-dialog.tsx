'use client';

import { useEffect, useState } from 'react';
import { Loader2, Paperclip, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, apiRaw, downloadProjectFile, uploadWithProgress } from '@/lib/api';
import { useTasks } from '@/store/tasks';
import { emitEditing, emitStopEditing } from '@/lib/socket';
import type { ProjectMember, Sprint, Task, TaskPriority, TaskStatus } from '@/lib/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { initials } from '@/lib/utils';

export function TaskDialog({
  projectId,
  taskId,
  members,
  canEdit,
  canDelete,
  onClose,
}: {
  projectId: string;
  taskId: string;
  members: ProjectMember[];
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
}) {
  const task = useTasks((s) => s.byProject[projectId]?.[taskId]);
  const presence = useTasks((s) => s.presence[projectId]?.[taskId]);
  const upsert = useTasks((s) => s.upsert);
  const remove = useTasks((s) => s.remove);

  const [draft, setDraft] = useState<Partial<Task> | null>(null);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    apiRaw<Sprint[]>(`/api/projects/${projectId}/sprints`)
      .then((res) => {
        if (alive) setSprints(res.data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (task && !draft) setDraft({ ...task });
  }, [task, draft]);

  useEffect(() => {
    if (!canEdit) return;
    emitEditing(projectId, taskId);
    return () => emitStopEditing(projectId, taskId);
  }, [canEdit, projectId, taskId]);

  if (!task) return null;
  const current = draft ?? task;

  const save = async () => {
    setSaving(true);
    try {
      const patch: Record<string, unknown> = {
        expectedVersion: task.version,
      };
      if (current.title !== task.title) patch.title = current.title;
      if (current.description !== task.description) patch.description = current.description;
      if (current.status !== task.status) patch.status = current.status;
      if (current.priority !== task.priority) patch.priority = current.priority;
      if (current.dueDate !== task.dueDate) patch.dueDate = current.dueDate ?? null;
      if ((current.sprintId ?? null) !== (task.sprintId ?? null)) {
        patch.sprintId = current.sprintId ?? null;
      }

      if (Object.keys(patch).length === 1) {
        onClose();
        return;
      }
      const updated = await api<Task>(`/api/projects/${projectId}/tasks/${task._id}`, {
        method: 'PATCH',
        body: patch,
      });
      upsert(projectId, updated);
      toast.success('Saved');
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!confirm('Delete this task? This cannot be undone.')) return;
    try {
      await api(`/api/projects/${projectId}/tasks/${task._id}`, { method: 'DELETE' });
      remove(projectId, task._id);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const onFileChange = async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    form.append('taskId', task._id);
    setUploadPct(0);
    try {
      const result = await uploadWithProgress(
        `/api/projects/${projectId}/files`,
        form,
        (pct) => setUploadPct(pct),
      );
      // Refresh task to pull in new attachment array.
      const refreshed = await api<Task>(`/api/projects/${projectId}/tasks/${task._id}`);
      upsert(projectId, refreshed);
      toast.success(`Uploaded ${result.filename}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUploadPct(null);
    }
  };

  const removeAttachment = async (fileId: string) => {
    try {
      await api(`/api/projects/${projectId}/files/${fileId}`, { method: 'DELETE' });
      const refreshed = await api<Task>(`/api/projects/${projectId}/tasks/${task._id}`);
      upsert(projectId, refreshed);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const presenceCount = presence?.size ?? 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal tracking-tight">
            Edit task
          </DialogTitle>
          {presenceCount > 0 && (
            <DialogDescription className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
              {presenceCount} other {presenceCount === 1 ? 'person is' : 'people are'} viewing this task
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-task-title">Title</Label>
            <Input
              id="edit-task-title"
              value={current.title ?? ''}
              onChange={(e) => setDraft({ ...current, title: e.target.value })}
              disabled={!canEdit}
              className="rounded-md border border-input bg-background"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-task-description">Description</Label>
            <Textarea
              id="edit-task-description"
              rows={5}
              value={current.description ?? ''}
              onChange={(e) => setDraft({ ...current, description: e.target.value })}
              disabled={!canEdit}
              className="rounded-md border border-input bg-background"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-task-status">Status</Label>
              <Select
                value={current.status}
                onValueChange={(v) => setDraft({ ...current, status: v as TaskStatus })}
                disabled={!canEdit}
              >
                <SelectTrigger id="edit-task-status" className="rounded-md border border-input bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">To do</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="review">Review</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-task-priority">Priority</Label>
              <Select
                value={current.priority}
                onValueChange={(v) => setDraft({ ...current, priority: v as TaskPriority })}
                disabled={!canEdit}
              >
                <SelectTrigger id="edit-task-priority" className="rounded-md border border-input bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className={sprints.length > 0 ? 'grid grid-cols-2 gap-3' : undefined}>
            <div className="space-y-1.5">
              <Label htmlFor="edit-task-due-date">Due date</Label>
              <Input
                id="edit-task-due-date"
                type="date"
                value={current.dueDate ? new Date(current.dueDate).toISOString().slice(0, 10) : ''}
                onChange={(e) =>
                  setDraft({
                    ...current,
                    dueDate: e.target.value ? new Date(e.target.value).toISOString() : null,
                  })
                }
                disabled={!canEdit}
                className="rounded-md border border-input bg-background"
              />
            </div>

            {sprints.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="edit-task-sprint">Sprint</Label>
                <Select
                  value={current.sprintId ?? 'none'}
                  onValueChange={(v) => setDraft({ ...current, sprintId: v === 'none' ? null : v })}
                  disabled={!canEdit}
                >
                  <SelectTrigger id="edit-task-sprint" className="rounded-md border border-input bg-background">
                    <SelectValue placeholder="No sprint" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No sprint</SelectItem>
                    {sprints.map((s) => (
                      <SelectItem key={s._id} value={s._id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {task.assignees.length > 0 && (
            <div className="space-y-1.5">
              <Label>Assignees</Label>
              <div className="flex flex-wrap gap-2">
                {task.assignees.map((a) => {
                  const name = typeof a === 'string' ? a : a.name;
                  return (
                    <span
                      key={typeof a === 'string' ? a : a._id}
                      className="inline-flex items-center gap-2 rounded-full border bg-background px-2.5 py-0.5 text-xs"
                    >
                      <Avatar className="h-5 w-5 border">
                        <AvatarFallback className="bg-muted font-mono text-[9px] text-foreground">
                          {initials(name)}
                        </AvatarFallback>
                      </Avatar>
                      {name}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Attachments ({task.attachments.length})</Label>
            <div className="space-y-1.5">
              {task.attachments.map((a) => (
                <div
                  key={a.fileId}
                  className="flex items-center justify-between rounded-md border p-2 text-sm"
                >
                  <button
                    type="button"
                    onClick={() => {
                      void downloadProjectFile({
                        projectId,
                        fileId: a.fileId,
                        filename: a.filename,
                        mimeType: a.mimeType,
                      }).catch((err) => {
                        toast.error((err as Error).message || 'Unable to download attachment');
                      });
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 truncate text-left underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{a.filename}</span>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {(a.size / 1024).toFixed(1)} KB
                    </span>
                  </button>
                  {canEdit && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                      aria-label={`Remove ${a.filename}`}
                      onClick={() => removeAttachment(a.fileId)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {canEdit && (
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground transition-colors hover:bg-muted/50">
                  {uploadPct === null ? (
                    <>
                      <Paperclip className="h-4 w-4" aria-hidden="true" /> Attach file (≤5MB)
                    </>
                  ) : (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Uploading… {uploadPct}%
                    </>
                  )}
                  <input
                    type="file"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onFileChange(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-between pt-2">
          {canDelete ? (
            <Button
              variant="destructive"
              onClick={del}
              className="rounded-md bg-destructive font-mono text-xs text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} className="rounded-md font-mono text-xs">
              Cancel
            </Button>
            <Button
              onClick={save}
              disabled={!canEdit || saving}
              className="rounded-md font-mono text-xs"
            >
              {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

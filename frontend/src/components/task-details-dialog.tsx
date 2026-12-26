'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  Loader2,
  MessageCircle,
  Paperclip,
  Send,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useTasks } from '@/store/tasks';
import type { ProjectMember, Task, UserRef } from '@/lib/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { initials, cn } from '@/lib/utils';
import { TaskDialog } from './task-dialog';
import { TaskCallButton } from './call/task-call-button';

const STATUS_LABEL: Record<string, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  review: 'Review',
  completed: 'Completed',
};

const PRIORITY_BADGE: Record<string, string> = {
  low: 'border-border bg-background text-muted-foreground',
  medium: 'border-border bg-muted/70 text-foreground',
  high: 'border-foreground/40 bg-muted text-foreground',
  critical: 'border-foreground bg-foreground text-background',
};

function isUserRef(value: UserRef | string): value is UserRef {
  return typeof value !== 'string';
}

export function TaskDetailsDialog({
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
  const remove = useTasks((s) => s.remove);
  const upsert = useTasks((s) => s.upsert);

  const [editOpen, setEditOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [savingComment, setSavingComment] = useState(false);
  const [mentions, setMentions] = useState<string[]>([]);

  const mentionOpen = comment.includes('@');

  const selectedMentionNames = useMemo(() => {
    return members
      .filter((m) => mentions.includes(m.user._id))
      .map((m) => m.user.name);
  }, [members, mentions]);

  if (!task) return null;

  const del = async () => {
    if (!confirm('Delete this task? This cannot be undone.')) return;

    try {
      await api(`/api/projects/${projectId}/tasks/${task._id}`, {
        method: 'DELETE',
      });
      remove(projectId, task._id);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const addComment = async () => {
    if (!comment.trim()) return;

    setSavingComment(true);

    try {
      const updated = await api<Task>(
        `/api/projects/${projectId}/tasks/${task._id}/comments`,
        {
          method: 'POST',
          body: {
            text: comment.trim(),
            mentions,
          },
        },
      );

      upsert(projectId, updated);
      setComment('');
      setMentions([]);
      toast.success('Comment added');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingComment(false);
    }
  };

  const dueDate = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'No due date';

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden p-0">
          <DialogHeader className="border-b px-6 py-5">
            <div className="flex items-start justify-between gap-4 pr-8">
              <div className="min-w-0 flex-1">
                <DialogTitle className="break-words font-serif text-2xl font-normal leading-tight sm:text-3xl">
                  {task.title}
                </DialogTitle>
                <DialogDescription className="mt-1">
                  View task details, attachments and discussion
                </DialogDescription>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <TaskCallButton taskId={task._id} taskTitle={task.title} />
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => setEditOpen(true)}
                    aria-label="Edit task"
                  >
                    <Edit3 className="h-4 w-4" />
                  </Button>
                )}

                {canDelete && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-md text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={del}
                    aria-label="Delete task"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            <div>
              <h4 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Description
              </h4>
              <div className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-4 text-sm leading-6 text-muted-foreground">
                {task.description || 'No description added.'}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <InfoCard label="Status">
                <span className="inline-flex rounded border bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-foreground">
                  {STATUS_LABEL[task.status] ?? task.status}
                </span>
              </InfoCard>

              <InfoCard label="Priority">
                <span
                  className={cn(
                    'inline-flex rounded border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider',
                    PRIORITY_BADGE[task.priority],
                  )}
                >
                  {task.priority}
                </span>
              </InfoCard>

              <InfoCard label="Due date">
                <div className="flex items-center gap-2 font-mono text-xs text-foreground">
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  {dueDate}
                </div>
              </InfoCard>
            </div>

            <div>
              <h4 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Assignees
              </h4>

              {task.assignees.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {task.assignees.map((a) => {
                    const id = typeof a === 'string' ? a : a._id;
                    const name = typeof a === 'string' ? a : a.name;

                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-2 rounded-full border bg-background px-2.5 py-1 text-xs"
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
              ) : (
                <p className="text-sm text-muted-foreground">No assignees added.</p>
              )}
            </div>

            <div>
              <h4 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Attachments ({task.attachments.length})
              </h4>

              {task.attachments.length > 0 ? (
                <div className="space-y-2">
                  {task.attachments.map((a) => (
                    <a
                      key={a.fileId}
                      href={`${process.env.NEXT_PUBLIC_API_URL}/api/projects/${projectId}/files/${a.fileId}/download`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-md border p-3 text-sm transition-colors hover:bg-muted/50"
                    >
                      <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{a.filename}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        {(a.size / 1024).toFixed(1)} KB
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No attachments added.</p>
              )}
            </div>

            <div className="border-t pt-5">
              <div className="mb-4 flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <h4 className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Comments ({task.comments?.length ?? 0})
                </h4>
              </div>

              <div className="space-y-3">
                {task.comments && task.comments.length > 0 ? (
                  task.comments.map((c) => {
                    const authorName = isUserRef(c.author) ? c.author.name : 'User';
                    const createdAt = c.createdAt
                      ? new Date(c.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';

                    return (
                      <div key={c._id} className="rounded-md border bg-background p-3.5">
                        <div className="mb-1.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <Avatar className="h-6 w-6 border">
                              <AvatarFallback className="bg-muted font-mono text-[9px] text-foreground">
                                {initials(authorName)}
                              </AvatarFallback>
                            </Avatar>
                            <p className="text-sm font-medium text-foreground">{authorName}</p>
                          </div>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {createdAt}
                          </span>
                        </div>

                        <p className="whitespace-pre-wrap break-words pl-8 text-sm leading-6 text-muted-foreground">
                          {c.text}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
                    No comments yet.
                  </p>
                )}
              </div>

              <div className="mt-4 rounded-md border bg-muted/20 p-3">
                <Textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Write a comment... type @ to mention members"
                  rows={3}
                  aria-label="Write a comment"
                  className="resize-none rounded-md border border-input bg-background"
                />

                {selectedMentionNames.length > 0 && (
                  <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                    Mentioning: {selectedMentionNames.join(', ')}
                  </p>
                )}

                {mentionOpen && (
                  <div className="mt-2 rounded-md border bg-background p-2">
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      Mention members
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      {members.map((m) => {
                        const selected = mentions.includes(m.user._id);

                        return (
                          <button
                            key={m.user._id}
                            type="button"
                            onClick={() => {
                              setMentions((prev) =>
                                selected
                                  ? prev.filter((id) => id !== m.user._id)
                                  : [...prev, m.user._id],
                              );

                              if (!comment.includes(`@${m.user.name}`)) {
                                setComment((prev) => `${prev} @${m.user.name}`);
                              }
                            }}
                            className={cn(
                              'rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors hover:bg-muted',
                              selected && 'border-foreground bg-foreground text-background hover:bg-foreground/90',
                            )}
                          >
                            @{m.user.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-3 flex justify-end">
                  <Button
                    disabled={!comment.trim() || savingComment}
                    onClick={addComment}
                    className="rounded-md font-mono text-xs"
                  >
                    {savingComment ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {savingComment ? 'Posting…' : 'Comment'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {editOpen && (
        <TaskDialog
          projectId={projectId}
          taskId={taskId}
          members={members}
          canEdit={canEdit}
          canDelete={canDelete}
          onClose={() => setEditOpen(false)}
        />
      )}
    </>
  );
}

function InfoCard({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-md border bg-background p-3">
      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      {children}
    </div>
  );
}

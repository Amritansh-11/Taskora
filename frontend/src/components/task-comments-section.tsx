'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { CornerDownRight, Loader2, MessageCircle, Send, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, apiRaw } from '@/lib/api';
import { subscribeCommentEvents } from '@/lib/socket';
import type { ProjectMember, TaskCommentItem, UserRef } from '@/lib/types';
import { useAuth } from '@/store/auth';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn, initials } from '@/lib/utils';

function resolveAuthor(author: UserRef | string): { id: string; name: string } {
  if (typeof author === 'string') return { id: author, name: 'Teammate' };
  return { id: author._id, name: author.name };
}

function getMentionHandle(member: ProjectMember): string {
  const prefix = member.user.email.split('@')[0];
  return prefix || member.user.name.replace(/\s+/g, '');
}

export function TaskCommentsSection({
  projectId,
  taskId,
  members,
  canComment,
  isAdmin,
}: {
  projectId: string;
  taskId: string;
  members: ProjectMember[];
  canComment: boolean;
  isAdmin: boolean;
}) {
  const me = useAuth((s) => s.user);
  const [comments, setComments] = useState<TaskCommentItem[] | null>(null);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<TaskCommentItem | null>(null);
  const [mentions, setMentions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let alive = true;
    setComments(null);
    (async () => {
      try {
        const res = await apiRaw<TaskCommentItem[]>(
          `/api/projects/${projectId}/tasks/${taskId}/comments?page=1&limit=100`,
        );
        if (alive) setComments(res.data);
      } catch (err) {
        if (alive) {
          setComments([]);
          toast.error((err as Error).message);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectId, taskId]);

  useEffect(() => {
    return subscribeCommentEvents(
      (payload) => {
        if (payload.taskId !== taskId || !payload.comment) return;
        setComments((prev) => {
          if (!prev) return [payload.comment];
          if (prev.some((c) => c._id === payload.comment._id)) return prev;
          return [...prev, payload.comment];
        });
      },
      (payload) => {
        if (payload.taskId !== taskId) return;
        const removeSet = new Set(payload.deletedIds ?? [payload.commentId]);
        setComments((prev) => (prev ? prev.filter((c) => !removeSet.has(c._id)) : prev));
      },
    );
  }, [taskId]);

  const filteredMembers = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return members.filter((m) => {
      const handle = getMentionHandle(m).toLowerCase();
      return (
        m.user.name.toLowerCase().includes(q) ||
        m.user.email.toLowerCase().includes(q) ||
        handle.includes(q)
      );
    });
  }, [members, mentionQuery]);

  const updateMentionAutocomplete = (value: string, cursorPos: number | null) => {
    const pos = cursorPos ?? value.length;
    const beforeCursor = value.slice(0, pos);
    const match = /(?:^|[\s(])@([a-zA-Z0-9._-]*)$/.exec(beforeCursor);
    if (match) {
      setMentionQuery(match[1] ?? '');
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (member: ProjectMember) => {
    const el = textareaRef.current;
    const cursorPos = el?.selectionStart ?? body.length;
    const beforeCursor = body.slice(0, cursorPos);
    const afterCursor = body.slice(cursorPos);
    const handle = getMentionHandle(member);
    const nextBefore = beforeCursor.replace(/@([a-zA-Z0-9._-]*)$/, `@${handle} `);
    const nextBody = `${nextBefore}${afterCursor}`;

    setBody(nextBody);
    setMentions((prev) => (prev.includes(member.user._id) ? prev : [...prev, member.user._id]));
    setMentionQuery(null);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextBefore.length, nextBefore.length);
      }
    });
  };

  const submitComment = async () => {
    const trimmed = body.trim();
    if (!trimmed || !canComment) return;

    setSubmitting(true);
    try {
      const created = await api<TaskCommentItem>(
        `/api/projects/${projectId}/tasks/${taskId}/comments`,
        {
          method: 'POST',
          body: {
            body: trimmed,
            parentId: replyTo?._id ?? null,
            mentions,
          },
        },
      );
      setComments((prev) => {
        if (!prev) return [created];
        if (prev.some((c) => c._id === created._id)) return prev;
        return [...prev, created];
      });
      setBody('');
      setReplyTo(null);
      setMentions([]);
      setMentionQuery(null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const removeComment = async (commentId: string) => {
    setDeletingId(commentId);
    try {
      const res = await api<{ commentId: string; deletedIds?: string[] }>(
        `/api/projects/${projectId}/tasks/${taskId}/comments/${commentId}`,
        { method: 'DELETE' },
      );
      const removeSet = new Set(res.deletedIds ?? [commentId]);
      setComments((prev) => (prev ? prev.filter((c) => !removeSet.has(c._id)) : prev));
      if (replyTo && removeSet.has(replyTo._id)) {
        setReplyTo(null);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const { topLevel, repliesByParent } = useMemo(() => {
    const list = comments ?? [];
    const parents: TaskCommentItem[] = [];
    const children = new Map<string, TaskCommentItem[]>();
    for (const c of list) {
      if (c.parentId) {
        const arr = children.get(c.parentId) ?? [];
        arr.push(c);
        children.set(c.parentId, arr);
      } else {
        parents.push(c);
      }
    }
    return { topLevel: parents, repliesByParent: children };
  }, [comments]);

  const renderComment = (c: TaskCommentItem, isReply: boolean) => {
    const author = resolveAuthor(c.authorId);
    const canDeleteThis = Boolean(me && (me._id === author.id || isAdmin));
    const timeLabel = c.createdAt
      ? formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })
      : '';

    return (
      <div
        key={c._id}
        className={cn(
          'rounded-md border bg-background p-3.5',
          isReply && 'ml-6 border-l-2 border-l-foreground/30',
        )}
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar className="h-6 w-6 border">
              <AvatarFallback className="bg-muted font-mono text-[9px] text-foreground">
                {initials(author.name)}
              </AvatarFallback>
            </Avatar>
            <p className="truncate text-sm font-medium text-foreground">{author.name}</p>
            <span className="font-mono text-[10px] text-muted-foreground">{timeLabel}</span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {canComment && !isReply && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setReplyTo(c);
                  textareaRef.current?.focus();
                }}
                className="h-6 px-2 font-mono text-[10px] text-muted-foreground hover:text-foreground"
              >
                <CornerDownRight className="mr-1 h-3 w-3" aria-hidden="true" />
                Reply
              </Button>
            )}
            {canDeleteThis && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={deletingId === c._id}
                onClick={() => removeComment(c._id)}
                aria-label="Delete comment"
                className="h-6 w-6 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                {deletingId === c._id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
              </Button>
            )}
          </div>
        </div>

        <p className="whitespace-pre-wrap break-words pl-8 text-sm leading-6 text-muted-foreground">
          {c.body}
        </p>
      </div>
    );
  };

  return (
    <div className="border-t pt-5">
      <div className="mb-4 flex items-center gap-2">
        <MessageCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h4 className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          Comments ({comments?.length ?? 0})
        </h4>
      </div>

      <div className="space-y-3">
        {comments === null ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full rounded-md" />
            <Skeleton className="h-16 w-full rounded-md" />
          </div>
        ) : topLevel.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
            No comments yet.
          </p>
        ) : (
          topLevel.map((parent) => (
            <div key={parent._id} className="space-y-2">
              {renderComment(parent, false)}
              {(repliesByParent.get(parent._id) ?? []).map((reply) => renderComment(reply, true))}
            </div>
          ))
        )}
      </div>

      {canComment && (
        <div className="relative mt-4 rounded-md border bg-muted/20 p-3">
          {replyTo && (
            <div className="mb-2 flex items-center justify-between rounded border bg-background px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
              <span>Replying to {resolveAuthor(replyTo.authorId).name}</span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
                className="rounded p-0.5 hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <Textarea
            ref={textareaRef}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              updateMentionAutocomplete(e.target.value, e.target.selectionStart);
            }}
            onKeyDown={(e) => {
              if (mentionQuery !== null && filteredMembers.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionIndex((i) => (i + 1) % filteredMembers.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionIndex((i) => (i - 1 + filteredMembers.length) % filteredMembers.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  const chosen = filteredMembers[mentionIndex];
                  if (chosen) insertMention(chosen);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setMentionQuery(null);
                  return;
                }
              }
            }}
            placeholder="Write a comment... type @ to mention project members"
            rows={3}
            maxLength={2000}
            aria-label="Write a comment"
            className="resize-none rounded-md border border-input bg-background"
          />

          {mentionQuery !== null && filteredMembers.length > 0 && (
            <div
              role="listbox"
              aria-label="Mention project member"
              className="mt-2 max-h-44 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
            >
              {filteredMembers.map((m, idx) => (
                <button
                  key={m.user._id}
                  type="button"
                  role="option"
                  aria-selected={idx === mentionIndex}
                  onClick={() => insertMention(m)}
                  className={cn(
                    'flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs transition-colors',
                    idx === mentionIndex ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  <span className="font-medium text-foreground">{m.user.name}</span>
                  <span className="font-mono text-[10px]">@{getMentionHandle(m)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              disabled={!body.trim() || submitting}
              onClick={submitComment}
              className="rounded-md font-mono text-xs"
            >
              {submitting ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="mr-1.5 h-3.5 w-3.5" />
              )}
              {submitting ? 'Posting…' : replyTo ? 'Post reply' : 'Comment'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Loader2, Plus, Trash2, Users } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { Project, Role } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { initials } from '@/lib/utils';

const inviteSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  role: z.enum(['admin', 'member', 'viewer']),
});
type InviteValues = z.infer<typeof inviteSchema>;

export function ProjectMembersPanel({
  project,
  canManage,
  onUpdated,
}: {
  project: Project;
  canManage: boolean;
  onUpdated: (p: Project) => void;
}) {
  const [open, setOpen] = useState(false);
  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting }, reset } =
    useForm<InviteValues>({
      resolver: zodResolver(inviteSchema),
      defaultValues: { role: 'member', email: '' },
    });

  const invite = async (data: InviteValues) => {
    try {
      const res = await api<{ emailSent?: boolean; sent?: boolean; persisted?: boolean }>(
        `/api/projects/${project._id}/invites`,
        { method: 'POST', body: data },
      );
      if (res.emailSent ?? res.sent) {
        toast.success(`Invitation sent to ${data.email}`);
      } else {
        toast.info(
          `Invitation saved for ${data.email}. They can accept it from their Taskora dashboard (email delivery unavailable).`,
        );
      }
      reset({ email: '', role: 'member' });
      setOpen(false);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const changeRole = async (userId: string, role: Role) => {
    try {
      const updated = await api<Project>(`/api/projects/${project._id}/members/${userId}`, {
        method: 'PATCH',
        body: { role },
      });
      onUpdated(updated);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const removeMember = async (userId: string) => {
    if (!confirm('Remove this member from the project?')) return;
    try {
      const updated = await api<Project>(`/api/projects/${project._id}/members/${userId}`, {
        method: 'DELETE',
      });
      onUpdated(updated);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const validMembers = project.members.filter((m) => typeof m.user !== 'string' && m.user?._id);

  return (
    <Card className="rounded-lg border bg-card shadow-sm">
      <CardHeader className="border-b px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <CardTitle className="text-sm font-semibold tracking-tight">Members</CardTitle>
            <span className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {validMembers.length}
            </span>
          </div>
          {canManage && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="h-8 rounded-md font-mono text-xs">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Invite
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Invite a teammate</DialogTitle>
                  <DialogDescription>
                    Send an email invitation to join {project.name}.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit(invite)} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-email">Email</Label>
                    <Input
                      id="invite-email"
                      type="email"
                      placeholder="teammate@company.com"
                      aria-invalid={Boolean(errors.email)}
                      className="rounded-md border border-input bg-background"
                      {...register('email')}
                    />
                    {errors.email && (
                      <p role="alert" className="text-xs font-medium text-destructive">
                        {errors.email.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-role">Role</Label>
                    <Select
                      value={watch('role')}
                      onValueChange={(v) => setValue('role', v as Role)}
                    >
                      <SelectTrigger id="invite-role" className="rounded-md border border-input bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="admin">Admin — manage project & members</SelectItem>
                        <SelectItem value="member">Member — create & edit tasks</SelectItem>
                        <SelectItem value="viewer">Viewer — read-only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <DialogFooter>
                    <Button type="submit" disabled={isSubmitting} className="rounded-md font-mono text-xs">
                      {isSubmitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                      {isSubmitting ? 'Sending…' : 'Send invitation'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 p-4">
        {validMembers.map((m) => {
          const isOwner = typeof project.owner !== 'string' && m.user._id === project.owner._id;
          return (
            <div key={`${m.user._id}-${m.role}`} className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar className="h-7 w-7 border">
                  <AvatarFallback className="bg-muted font-mono text-[10px] font-medium text-foreground">
                    {initials(m.user.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{m.user.name}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{m.user.email}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {canManage && !isOwner ? (
                  <Select value={m.role} onValueChange={(v) => changeRole(m.user._id, v as Role)}>
                    <SelectTrigger
                      className="h-8 w-[104px] rounded-md border border-input bg-background font-mono text-xs"
                      aria-label={`Role for ${m.user.name}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="member">Member</SelectItem>
                      <SelectItem value="viewer">Viewer</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="rounded border bg-muted/60 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    {isOwner ? 'Owner' : m.role}
                  </span>
                )}
                {canManage && !isOwner && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                    onClick={() => removeMember(m.user._id)}
                    aria-label={`Remove ${m.user.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

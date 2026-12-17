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
import { Badge } from '@/components/ui/badge';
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
  email: z.string().email('Please enter a valid email address'),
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
      await api(`/api/projects/${project._id}/invites`, { method: 'POST', body: data });
      toast.success(`Invitation sent to ${data.email}`);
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
    <Card>
      <CardHeader className="border-b-2 border-[var(--sketch-stroke)]/20 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-foreground" aria-hidden="true" />
            <CardTitle className="text-2xl">Members</CardTitle>
            <Badge variant="secondary" className="text-[11px]">
              {validMembers.length}
            </Badge>
          </div>
          {canManage && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                  <Plus className="h-3.5 w-3.5" />
                  Invite
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Invite a teammate</DialogTitle>
                  <DialogDescription>
                    Send an email invite to join {project.name}.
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
                      {...register('email')}
                    />
                    {errors.email && (
                      <p role="alert" className="text-xs font-semibold text-[#c92a2a] dark:text-[#ff8787]">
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
                      <SelectTrigger id="invite-role">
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
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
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
                <Avatar className="h-8 w-8 border-[1.5px] border-[var(--sketch-stroke)]">
                  <AvatarFallback className="bg-[#a5d8ff] text-xs font-bold text-[#1e1e1e]">
                    {initials(m.user.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{m.user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.user.email}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {canManage && !isOwner ? (
                  <Select value={m.role} onValueChange={(v) => changeRole(m.user._id, v as Role)}>
                    <SelectTrigger className="h-8 w-[104px] text-xs" aria-label={`Role for ${m.user.name}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="member">Member</SelectItem>
                      <SelectItem value="viewer">Viewer</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge variant={isOwner ? 'default' : 'secondary'} className="capitalize">
                    {isOwner ? 'Owner' : m.role}
                  </Badge>
                )}
                {canManage && !isOwner && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:bg-[#ffc9c9] hover:text-[#1e1e1e]"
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

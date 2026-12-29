import { Types } from 'mongoose';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Project, type ProjectDoc, type ProjectRole } from '../models/Project';
import { User, type UserDoc } from '../models/User';
import { Invitation, type InvitationDoc } from '../models/Invitation';
import { Notification } from '../models/Notification';
import { Task } from '../models/Task';
import { File as FileModel } from '../models/File';
import { Activity } from '../models/Activity';
import { invalidateProjectActivityCache, logActivity } from './activityService';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { signToken, verifyToken, type InvitePayload } from '../utils/jwt';
import { parseDurationMs } from '../utils/ms';
import { invitationEmail, sendEmail } from './emailService';
import { emitToUser } from '../sockets/emit';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { CACHE_TTL, cacheService } from '../cache/cacheService';
import { cacheKey } from '../cache/memoryCache';
import { invalidateProjectTaskCache } from './taskService';
import { invalidateProjectSprintCache } from './sprint.service';
import { escapeRegex } from '../utils/regex';

const PROJECT_LIST_TTL = CACHE_TTL.PROJECT_LIST;

function isListResult(v: unknown): v is { items: unknown[]; total: number } {
  return (
    typeof v === 'object' &&
    v !== null &&
    Array.isArray((v as { items?: unknown }).items) &&
    typeof (v as { total?: unknown }).total === 'number'
  );
}

interface ListOpts {
  userId: string;
  status?: 'active' | 'archived';
  search?: string;
  page: number;
  limit: number;
}

export async function listProjectsForUser(opts: ListOpts) {
  const loader = async () => {
    const uid = new Types.ObjectId(opts.userId);
    const filter: Record<string, unknown> = {
      $or: [{ owner: uid }, { 'members.user': uid }],
    };
    if (opts.status) filter.status = opts.status;
    if (opts.search) filter.name = { $regex: escapeRegex(opts.search), $options: 'i' };

    const [items, total] = await Promise.all([
      Project.find(filter)
        .sort({ updatedAt: -1 })
        .skip((opts.page - 1) * opts.limit)
        .limit(opts.limit)
        .populate('owner', 'name email avatarUrl')
        .populate('members.user', 'name email avatarUrl')
        .lean(),
      Project.countDocuments(filter),
    ]);

    return { items, total };
  };

  if (opts.search) return loader();

  return cacheService.getOrSetScoped({
    scope: `projects:${opts.userId}`,
    subKey: cacheKey(opts.status ?? 'all', opts.page, opts.limit),
    ttlSeconds: PROJECT_LIST_TTL,
    validate: isListResult,
    loader,
  });
}

function extractUserId(ref: unknown): string | null {
  if (!ref) return null;
  if (typeof ref === 'string') return ref;
  if (ref instanceof Types.ObjectId) return String(ref);
  if (typeof ref === 'object' && '_id' in ref) {
    return String((ref as { _id: unknown })._id);
  }
  return String(ref);
}

export async function invalidateProjectMembersCache(
  project: { owner?: unknown; members?: { user?: unknown }[] },
  extraUserIds: (string | undefined | null)[] = [],
) {
  const userIds = new Set<string>();
  const ownerId = extractUserId(project.owner);
  if (ownerId) userIds.add(ownerId);
  for (const m of project.members ?? []) {
    const memberId = extractUserId(m.user);
    if (memberId) userIds.add(memberId);
  }
  for (const id of extraUserIds) {
    if (id) userIds.add(id);
  }
  await Promise.all(Array.from(userIds).map((uid) => invalidateUserProjectCache(uid)));
}

export async function invalidateUserProjectCache(userId: string) {
  await cacheService.invalidateScope(`projects:${userId}`);
}

export async function getProjectById(projectId: string) {
  const project = await Project.findById(projectId)
    .populate('owner', 'name email avatarUrl')
    .populate('members.user', 'name email avatarUrl')
    .lean();
  if (!project) throw new NotFoundError('Project not found');
  return project;
}

export async function createProject(userId: string, input: { name: string; description?: string }): Promise<ProjectDoc> {
  const project = await Project.create({
    name: input.name,
    description: input.description,
    owner: new Types.ObjectId(userId),
    members: [{ user: new Types.ObjectId(userId), role: 'admin', joinedAt: new Date() }],
    status: 'active',
  });
  await invalidateUserProjectCache(userId);
  await logActivity({
    project: project._id,
    actor: userId,
    action: 'project.created',
    target: { kind: 'project', id: project._id },
    metadata: { name: project.name },
  });
  return project;
}

export async function updateProject(
  projectId: string,
  userId: string,
  patch: Partial<{ name: string; description: string; status: 'active' | 'archived' }>,
) {
  const project = await Project.findByIdAndUpdate(projectId, patch, {
    new: true,
    runValidators: true,
  })
    .populate('owner', 'name email avatarUrl')
    .populate('members.user', 'name email avatarUrl');

  if (!project) throw new NotFoundError('Project not found');

  await invalidateProjectMembersCache(project, [userId]);

  await logActivity({
    project: project._id,
    actor: userId,
    action: patch.status === 'archived' ? 'project.archived' : 'project.updated',
    target: { kind: 'project', id: project._id },
    metadata: patch,
  });

  return project;
}

export async function deleteProject(projectId: string, userId: string) {
  const project = await Project.findById(projectId);
  if (!project) throw new NotFoundError('Project not found');
  if (String(project.owner) !== userId) throw new ForbiddenError('Only the owner can delete a project');

  // Cascade. In a larger app this would also delete Cloudinary objects via a queue.
  await Promise.all([
    Task.deleteMany({ project: project._id }),
    FileModel.deleteMany({ project: project._id }),
    Activity.deleteMany({ project: project._id }),
    Invitation.deleteMany({ project: project._id }),
  ]);
  await project.deleteOne();
  await Promise.all([
    invalidateProjectMembersCache(project, [userId]),
    invalidateProjectTaskCache(projectId),
    invalidateProjectSprintCache(projectId),
    invalidateProjectActivityCache(projectId),
  ]);
}

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function tokensMatch(rawToken: string, storedHash: string): boolean {
  const actual = Buffer.from(hashInviteToken(rawToken), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function inviteMember(projectId: string, inviterId: string, email: string, role: ProjectRole) {
  const normalizedEmail = email.trim().toLowerCase();
  const project = await Project.findById(projectId).populate('owner', 'name');
  if (!project) throw new NotFoundError('Project not found');

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    const already = String(project.owner._id) === String(existing._id) ||
      project.members.some((m) => String(m.user) === String(existing._id));
    if (already) throw new ConflictError('User is already a member of this project');
  }

  const jti = randomUUID();
  const expiresAt = new Date(Date.now() + parseDurationMs(env.INVITE_TOKEN_TTL));
  const token = signToken<InvitePayload>('invite', {
    projectId,
    email: normalizedEmail,
    role,
    type: 'invite',
    jti,
  });

  // Revoke any older pending invitations for the same project + email before persisting the new one.
  await Invitation.updateMany(
    {
      project: project._id,
      email: normalizedEmail,
      acceptedAt: { $exists: false },
      declinedAt: { $exists: false },
      revokedAt: { $exists: false },
      $or: [{ status: 'pending' }, { status: { $exists: false } }],
    },
    { $set: { status: 'revoked', revokedAt: new Date() } },
  );

  const invitation = await Invitation.create({
    project: project._id,
    email: normalizedEmail,
    role,
    jti,
    tokenHash: hashInviteToken(token),
    status: 'pending',
    invitedBy: inviterId,
    expiresAt,
  });

  const inviter = await User.findById(inviterId).select('name').lean();
  const inviterName = inviter?.name || 'A teammate';
  const inviteUrl = `${env.FRONTEND_URL}/invitations/accept?token=${encodeURIComponent(token)}`;
  const { subject, html } = invitationEmail({
    inviteUrl,
    projectName: project.name,
    inviterName,
    role,
  });

  // Email delivery is best-effort: failures (e.g. Resend testing sender restrictions)
  // must not delete or invalidate the persisted in-app invitation.
  let emailSent = false;
  try {
    await sendEmail({ to: normalizedEmail, subject, html });
    emailSent = true;
  } catch (err) {
    const emailDomain = normalizedEmail.split('@')[1] || 'unknown';
    const errorCode =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : undefined;
    const errorMessage = err instanceof Error ? err.message : 'Unknown email error';
    logger.warn(
      { projectId, emailDomain, errorCode, errorMessage },
      'Invitation persisted in database; best-effort email delivery failed',
    );
  }

  await logActivity({
    project: project._id,
    actor: inviterId,
    action: 'project.invite_sent',
    metadata: { email: normalizedEmail, role, emailSent },
  });

  if (existing) {
    const existingUnreadInviteNotif = await Notification.exists({
      user: existing._id,
      project: project._id,
      kind: 'project.invited',
      read: false,
    });
    if (!existingUnreadInviteNotif) {
      const notification = await Notification.create({
        user: existing._id,
        kind: 'project.invited',
        project: project._id,
        actor: inviterId,
        message: `${inviterName} invited you to join ${project.name} as ${role}`,
      });
      emitToUser(String(existing._id), 'notification', notification.toJSON());
    }
    emitToUser(String(existing._id), 'project:invited', {
      projectId: String(project._id),
      invitationId: String(invitation._id),
    });
  }

  const adminMessage = emailSent
    ? `Invitation sent to ${normalizedEmail} for ${project.name} (${role})`
    : `Invitation created for ${normalizedEmail} on ${project.name} (${role}) — ready in their dashboard (email not delivered)`;

  const existingUnreadAdminNotif = await Notification.exists({
    user: inviterId,
    project: project._id,
    kind: 'project.invite_sent',
    message: adminMessage,
    read: false,
  });
  if (!existingUnreadAdminNotif) {
    const adminNotif = await Notification.create({
      user: inviterId,
      kind: 'project.invite_sent',
      project: project._id,
      actor: inviterId,
      message: adminMessage,
    });
    emitToUser(inviterId, 'notification', adminNotif.toJSON());
  }

  return {
    invitationId: String(invitation._id),
    persisted: true,
    emailSent,
    token,
    expiresAt,
  };
}

export async function listPendingInvitations(userId: string, fallbackEmail: string) {
  const user = await User.findById(userId).select('email').lean();
  const normalizedEmail = (user?.email ?? fallbackEmail).trim().toLowerCase();
  const now = new Date();

  const invites = await Invitation.find({
    email: normalizedEmail,
    expiresAt: { $gt: now },
    acceptedAt: { $exists: false },
    declinedAt: { $exists: false },
    revokedAt: { $exists: false },
    $or: [{ status: 'pending' }, { status: { $exists: false } }],
  })
    .select('-tokenHash -jti')
    .populate('project', 'name description status')
    .populate('invitedBy', 'name email avatarUrl')
    .sort({ createdAt: -1 })
    .lean();

  return invites
    .filter((inv) => Boolean(inv.project))
    .map((inv) => ({
      _id: String(inv._id),
      project: inv.project,
      invitedBy: inv.invitedBy,
      role: inv.role,
      status: inv.status ?? 'pending',
      createdAt: inv.createdAt,
      expiresAt: inv.expiresAt,
    }));
}

async function assertPendingInviteForUser(invite: InvitationDoc | null, user: UserDoc) {
  if (!invite) throw new NotFoundError('Invitation not found');
  if (user.email.trim().toLowerCase() !== invite.email.trim().toLowerCase()) {
    throw new ForbiddenError('This invitation was sent to a different email address');
  }
  if (invite.revokedAt || invite.status === 'revoked') {
    throw new BadRequestError('Invitation has been revoked');
  }
  if (invite.declinedAt || invite.status === 'declined') {
    throw new BadRequestError('Invitation has been declined');
  }
  if (invite.acceptedAt || invite.status === 'accepted') {
    throw new ConflictError('Invitation has already been accepted');
  }
  if (invite.expiresAt <= new Date() || invite.status === 'expired') {
    if (invite.status !== 'expired') {
      invite.status = 'expired';
      await invite.save();
    }
    throw new BadRequestError('Invitation has expired');
  }
}

async function finalizeInvitationAcceptance(invite: InvitationDoc, user: UserDoc) {
  const userId = String(user._id);
  const project = await Project.findById(invite.project);
  if (!project) throw new NotFoundError('Project no longer exists');

  const already = String(project.owner) === userId ||
    project.members.some((m) => String(m.user) === userId);
  if (already) {
    invite.status = 'accepted';
    invite.acceptedAt = new Date();
    invite.acceptedBy = user._id;
    await invite.save();
    return project;
  }

  project.members.push({ user: user._id, role: invite.role, joinedAt: new Date() });
  await project.save();

  invite.status = 'accepted';
  invite.acceptedAt = new Date();
  invite.acceptedBy = user._id;
  await invite.save();

  await invalidateProjectMembersCache(project, [userId]);
  await logActivity({
    project: project._id,
    actor: userId,
    action: 'project.invite_accepted',
    target: { kind: 'user', id: user._id },
    metadata: { role: invite.role },
  });

  return project;
}

export async function acceptInvitation(rawToken: string, userId: string) {
  let payload: InvitePayload;
  try {
    payload = verifyToken<InvitePayload>('invite', rawToken);
  } catch {
    throw new BadRequestError('Invitation is invalid or has expired');
  }

  const invite = await Invitation.findOne({ jti: payload.jti }).select('+tokenHash');
  if (!invite) throw new NotFoundError('Invitation not found');
  if (invite.tokenHash && !tokensMatch(rawToken, invite.tokenHash)) {
    throw new BadRequestError('Invitation is invalid or has expired');
  }

  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');
  if (user.email.trim().toLowerCase() !== payload.email.trim().toLowerCase()) {
    throw new ForbiddenError('This invitation was sent to a different email address');
  }

  await assertPendingInviteForUser(invite, user);
  return finalizeInvitationAcceptance(invite, user);
}

export async function acceptInvitationById(invitationId: string, userId: string) {
  const [invite, user] = await Promise.all([
    Invitation.findById(invitationId),
    User.findById(userId),
  ]);
  if (!user) throw new NotFoundError('User not found');

  await assertPendingInviteForUser(invite, user);
  return finalizeInvitationAcceptance(invite!, user);
}

export async function declineInvitationById(invitationId: string, userId: string) {
  const [invite, user] = await Promise.all([
    Invitation.findById(invitationId),
    User.findById(userId),
  ]);
  if (!user) throw new NotFoundError('User not found');

  await assertPendingInviteForUser(invite, user);

  invite!.status = 'declined';
  invite!.declinedAt = new Date();
  invite!.declinedBy = user._id;
  await invite!.save();

  const projectExists = await Project.exists({ _id: invite!.project });
  if (projectExists) {
    await logActivity({
      project: invite!.project,
      actor: userId,
      action: 'project.invite_declined',
      target: { kind: 'user', id: user._id },
      metadata: { role: invite!.role },
    });
  }

  return { invitationId: String(invite!._id), status: invite!.status };
}

export async function changeMemberRole(projectId: string, actorId: string, targetUserId: string, role: ProjectRole) {
  const project = await Project.findById(projectId);
  if (!project) throw new NotFoundError('Project not found');

  if (String(project.owner) === targetUserId) {
    throw new BadRequestError("Cannot change the owner's role");
  }

  const member = project.members.find((m) => String(m.user) === targetUserId);
  if (!member) throw new NotFoundError('User is not a member of this project');

  member.role = role;
  await project.save();

  await invalidateProjectMembersCache(project, [actorId, targetUserId]);

  await logActivity({
    project: project._id,
    actor: actorId,
    action: 'project.member_role_changed',
    target: { kind: 'user', id: targetUserId },
    metadata: { role },
  });

  await project.populate([
    { path: 'owner', select: 'name email avatarUrl' },
    { path: 'members.user', select: 'name email avatarUrl' },
  ]);
  return project;
}

export async function removeMember(projectId: string, actorId: string, targetUserId: string) {
  const project = await Project.findById(projectId);
  if (!project) throw new NotFoundError('Project not found');

  if (String(project.owner) === targetUserId) {
    throw new BadRequestError('Cannot remove the project owner');
  }

  const before = project.members.length;
  project.members = project.members.filter((m) => String(m.user) !== targetUserId);

  if (project.members.length === before) {
    throw new NotFoundError('User is not a member of this project');
  }

  await project.save();

  await invalidateProjectMembersCache(project, [actorId, targetUserId]);

  await logActivity({
    project: project._id,
    actor: actorId,
    action: 'project.member_removed',
    target: { kind: 'user', id: targetUserId },
  });

  await project.populate([
    { path: 'owner', select: 'name email avatarUrl' },
    { path: 'members.user', select: 'name email avatarUrl' },
  ]);
  return project;
}
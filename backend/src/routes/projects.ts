import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { inviteLimiter } from '../middleware/rateLimit';
import { requireProjectRole } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import {
  acceptInviteSchema,
  activityQuery,
  invitationIdParam,
  inviteSchema,
  memberRoleSchema,
  projectCreateSchema,
  projectListQuery,
  projectUpdateSchema,
} from '../validators/project';
import * as ctrl from '../controllers/projectController';

const r = Router();

r.use(requireAuth);

r.get('/', validate(projectListQuery, 'query'), ctrl.list);
r.post('/', validate(projectCreateSchema), ctrl.create);
r.get('/invitations/pending', ctrl.pendingInvites);
r.post('/accept-invite', inviteLimiter, validate(acceptInviteSchema), ctrl.acceptInvite);
r.post('/invitations/:invitationId/accept', inviteLimiter, validate(invitationIdParam, 'params'), ctrl.acceptInviteById);
r.post('/invitations/:invitationId/decline', inviteLimiter, validate(invitationIdParam, 'params'), ctrl.declineInviteById);

r.get('/:projectId', requireProjectRole('viewer'), ctrl.detail);
r.patch('/:projectId', requireProjectRole('admin'), validate(projectUpdateSchema), ctrl.update);
r.delete('/:projectId', requireProjectRole('admin'), ctrl.remove);

r.post('/:projectId/invites', requireProjectRole('admin'), inviteLimiter, validate(inviteSchema), ctrl.invite);

r.patch(
  '/:projectId/members/:userId',
  requireProjectRole('admin'),
  validate(memberRoleSchema),
  ctrl.setMemberRole,
);
r.delete('/:projectId/members/:userId', requireProjectRole('admin'), ctrl.removeMemberCtrl);

r.get('/:projectId/activity', requireProjectRole('viewer'), validate(activityQuery, 'query'), ctrl.activityFeed);

export const projectsRouter = r;

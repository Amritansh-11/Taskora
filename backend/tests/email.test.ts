import './setup';
import request from 'supertest';
import nodemailer from 'nodemailer';
import { Invitation } from '../src/models/Invitation';
import { Project } from '../src/models/Project';

const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn((..._args: unknown[]) => ({ sendMail: mockSendMail }));
const mockResendSend = jest.fn();

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: (...args: unknown[]) => mockCreateTransport(...args),
  },
}));

jest.mock('resend', () => ({
  __esModule: true,
  Resend: jest.fn(() => ({
    emails: {
      send: (...args: unknown[]) => mockResendSend(...args),
    },
  })),
}));

// Set SMTP env vars before importing app/env so env.ts parses EMAIL_PROVIDER=smtp
process.env.EMAIL_PROVIDER = 'smtp';
process.env.SMTP_HOST = 'localhost';
process.env.SMTP_PORT = '1025';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_FROM = 'SYNC <noreply@local.test>';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/app') as typeof import('../src/app');

const app = createApp();

describe('Email provider selection & SMTP delivery', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    mockSendMail.mockReset();
    mockCreateTransport.mockClear();
    mockResendSend.mockReset();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('selects smtpProvider when EMAIL_PROVIDER=smtp and uses Mailpit-compatible settings', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.EMAIL_PROVIDER = 'smtp';
      process.env.SMTP_HOST = 'localhost';
      process.env.SMTP_PORT = '1025';
      process.env.SMTP_USER = '';
      process.env.SMTP_PASS = '';
      process.env.SMTP_SECURE = 'false';

      const { getEmail } = require('../src/services/email') as typeof import('../src/services/email');
      const provider = getEmail();
      expect(provider.name).toBe('smtp');

      mockSendMail.mockResolvedValueOnce({ messageId: '<msg-1@local.test>', accepted: ['a@example.com'], rejected: [] });
      await provider.send({ to: 'a@example.com', subject: 'Hello', html: '<p>Test</p>' });

      expect(mockCreateTransport).toHaveBeenCalledWith({
        host: 'localhost',
        port: 1025,
        secure: false,
        ignoreTLS: true,
        auth: undefined,
      });
      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'a@example.com',
          subject: 'Hello',
          html: '<p>Test</p>',
        })
      );
    });
  });

  it('preserves consoleProvider when EMAIL_PROVIDER=console', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.EMAIL_PROVIDER = 'console';
      const { getEmail } = require('../src/services/email') as typeof import('../src/services/email');
      expect(getEmail().name).toBe('console');
    });
  });

  it('falls back to consoleProvider when EMAIL_PROVIDER=smtp lacks SMTP_HOST', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.EMAIL_PROVIDER = 'smtp';
      process.env.SMTP_HOST = '';
      const { getEmail } = require('../src/services/email') as typeof import('../src/services/email');
      expect(getEmail().name).toBe('console');
    });
  });

  it('throws EMAIL_DELIVERY_FAILED without leaking credentials or tokens when SMTP fails or rejects', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.EMAIL_PROVIDER = 'smtp';
      process.env.SMTP_HOST = 'localhost';
      process.env.SMTP_PORT = '1025';
      process.env.SMTP_USER = 'secret-smtp-user';
      process.env.SMTP_PASS = 'super-secret-password';
      process.env.SMTP_SECURE = 'false';

      const { logger } = require('../src/config/logger') as typeof import('../src/config/logger');
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => logger);
      try {
        const { smtpProvider } = require('../src/services/email/smtpProvider') as typeof import('../src/services/email/smtpProvider');

        mockSendMail.mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:1025'), { code: 'ECONNREFUSED' }));
        await expect(
          smtpProvider.send({
            to: 'priya@example.com',
            subject: 'Invite',
            html: '<a href="http://localhost:3000/invitations/accept?token=secret-invite-jwt">Accept</a>',
          })
        ).rejects.toMatchObject({
          status: 502,
          code: 'EMAIL_DELIVERY_FAILED',
          message: 'Failed to send email via SMTP',
        });

        const loggedText = JSON.stringify(errorSpy.mock.calls);
        expect(loggedText).not.toContain('super-secret-password');
        expect(loggedText).not.toContain('secret-smtp-user');
        expect(loggedText).not.toContain('secret-invite-jwt');

        mockSendMail.mockResolvedValueOnce({ messageId: '<msg-2>', accepted: [], rejected: ['bad@example.com'] });
        await expect(
          smtpProvider.send({ to: 'bad@example.com', subject: 'Invite', html: '<p>x</p>' })
        ).rejects.toMatchObject({
          status: 502,
          code: 'EMAIL_DELIVERY_FAILED',
        });
      } finally {
        errorSpy.mockRestore();
      }
    });
  });

  it('does not report success or leave orphaned invitations when SMTP delivery fails', async () => {
    const ownerRes = await request(app).post('/api/auth/register').send({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'Password1',
    });
    expect(ownerRes.status).toBe(201);
    const ownerToken = ownerRes.body.data.accessToken as string;

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Mailpit Test Project' });
    expect(projRes.status).toBe(201);
    const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

    mockSendMail.mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:1025'), { code: 'ECONNREFUSED' }));

    const inviteRes = await request(app)
      .post(`/api/projects/${projectId}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'priya@example.com', role: 'member' });

    expect(inviteRes.status).toBe(502);
    expect(inviteRes.body.success).toBe(false);
    expect(inviteRes.body.error.code).toBe('EMAIL_DELIVERY_FAILED');

    const orphanedCount = await Invitation.countDocuments({ project: projectId, email: 'priya@example.com' });
    expect(orphanedCount).toBe(0);
  });

  it('sends invitation email via SMTP and allows accepting the delivered token', async () => {
    // Silence pino error logs during failure test cleanup; ensure nodemailer mock is in clean state
    expect(nodemailer.createTransport).toBeDefined();

    const ownerRes = await request(app).post('/api/auth/register').send({
      name: 'Owner',
      email: 'owner2@example.com',
      password: 'Password1',
    });
    const ownerToken = ownerRes.body.data.accessToken as string;

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Taskora Core' });
    const projectId = (projRes.body.data._id || projRes.body.data.id) as string;

    mockSendMail.mockResolvedValueOnce({
      messageId: '<invite-msg@local.test>',
      accepted: ['priya@example.com'],
      rejected: [],
    });

    const inviteRes = await request(app)
      .post(`/api/projects/${projectId}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'priya@example.com', role: 'member' });

    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.success).toBe(true);
    expect(inviteRes.body.data.sent).toBe(true);
    expect(mockSendMail).toHaveBeenCalledTimes(1);

    const sentMail = mockSendMail.mock.calls[0][0] as { to: string; subject: string; html: string };
    expect(sentMail.to).toBe('priya@example.com');
    expect(sentMail.subject).toContain('Taskora Core');
    const tokenMatch = sentMail.html.match(/\/invitations\/accept\?token=([^"&]+)/);
    expect(tokenMatch).toBeTruthy();
    const inviteToken = decodeURIComponent(tokenMatch![1]);

    const inviteeRes = await request(app).post('/api/auth/register').send({
      name: 'Priya',
      email: 'priya@example.com',
      password: 'Password1',
    });
    const inviteeToken = inviteeRes.body.data.accessToken as string;
    const inviteeId = (inviteeRes.body.data.user.id || inviteeRes.body.data.user._id) as string;

    const acceptRes = await request(app)
      .post('/api/projects/accept-invite')
      .set('Authorization', `Bearer ${inviteeToken}`)
      .send({ token: inviteToken });

    expect(acceptRes.status).toBe(200);
    const updatedProject = await Project.findById(projectId).lean();
    expect(updatedProject?.members.some((m) => String(m.user) === String(inviteeId) && m.role === 'member')).toBe(true);
  });

  it('uses Resend when configured, handles Resend errors safely, and fails in prod without API key', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.NODE_ENV = 'test';
      process.env.EMAIL_PROVIDER = 'resend';
      process.env.RESEND_API_KEY = 're_test_secret_key_value';
      process.env.RESEND_FROM = 'Taskora <noreply@example.com>';

      const { getEmail } = require('../src/services/email') as typeof import('../src/services/email');
      const provider = getEmail();
      expect(provider.name).toBe('resend');

      mockResendSend.mockResolvedValueOnce({ data: { id: 're_123' }, error: null });
      await provider.send({ to: 'user@gmail.com', subject: 'Invite', html: '<p>Hi</p>' });
      expect(mockResendSend).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'Taskora <noreply@example.com>',
          to: 'user@gmail.com',
          subject: 'Invite',
        })
      );

      const { logger } = require('../src/config/logger') as typeof import('../src/config/logger');
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => logger);
      try {
        mockResendSend.mockResolvedValueOnce({
          data: null,
          error: { name: 'validation_error', message: 'Domain not verified' },
        });
        await expect(
          provider.send({
            to: 'user@gmail.com',
            subject: 'Invite',
            html: '<a href="http://localhost:3000/invitations/accept?token=secret-resend-token">Accept</a>',
          })
        ).rejects.toMatchObject({
          status: 502,
          code: 'EMAIL_DELIVERY_FAILED',
        });
        const loggedText = JSON.stringify(errorSpy.mock.calls);
        expect(loggedText).not.toContain('re_test_secret_key_value');
        expect(loggedText).not.toContain('secret-resend-token');
      } finally {
        errorSpy.mockRestore();
      }
    });

    await jest.isolateModulesAsync(async () => {
      process.env.NODE_ENV = 'production';
      process.env.EMAIL_PROVIDER = 'resend';
      process.env.RESEND_API_KEY = '';
      process.env.MONGO_URI = 'mongodb://localhost/test';

      const { getEmail } = require('../src/services/email') as typeof import('../src/services/email');
      expect(() => getEmail()).toThrow('EMAIL_PROVIDER=resend requires RESEND_API_KEY in production');
    });
  });

  it('retrieves normalized pending invitations only for matching recipient and supports dashboard accept/decline & expiry', async () => {
    const ownerRes = await request(app).post('/api/auth/register').send({
      name: 'Admin User',
      email: 'admin@example.com',
      password: 'Password1',
    });
    const ownerToken = ownerRes.body.data.accessToken as string;

    const recipientRes = await request(app).post('/api/auth/register').send({
      name: 'Priya',
      email: 'priya@gmail.com',
      password: 'Password1',
    });
    const recipientToken = recipientRes.body.data.accessToken as string;
    const recipientId = (recipientRes.body.data.user.id || recipientRes.body.data.user._id) as string;

    const otherRes = await request(app).post('/api/auth/register').send({
      name: 'Other User',
      email: 'other@gmail.com',
      password: 'Password1',
    });
    const otherToken = otherRes.body.data.accessToken as string;

    const proj1Res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Alpha Board' });
    const proj1Id = (proj1Res.body.data._id || proj1Res.body.data.id) as string;

    const proj2Res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Beta Board' });
    const proj2Id = (proj2Res.body.data._id || proj2Res.body.data.id) as string;

    mockSendMail.mockResolvedValue({
      messageId: '<invite-multi@local.test>',
      accepted: ['priya@gmail.com'],
      rejected: [],
    });

    await request(app)
      .post(`/api/projects/${proj1Id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: '  PRIYA@gmail.com ', role: 'member' })
      .expect(201);

    await request(app)
      .post(`/api/projects/${proj2Id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'priya@gmail.com', role: 'viewer' })
      .expect(201);

    // Unrelated user sees no invitations
    const otherPending = await request(app)
      .get('/api/projects/invitations/pending')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherPending.status).toBe(200);
    expect(otherPending.body.data).toHaveLength(0);

    // Recipient sees both invitations without exposed token/tokenHash/jti
    const pendingRes = await request(app)
      .get('/api/projects/invitations/pending')
      .set('Authorization', `Bearer ${recipientToken}`);
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data).toHaveLength(2);
    for (const inv of pendingRes.body.data) {
      expect(inv.token).toBeUndefined();
      expect(inv.tokenHash).toBeUndefined();
      expect(inv.jti).toBeUndefined();
      expect(inv.status).toBe('pending');
      expect(inv.invitedBy.name).toBe('Admin User');
    }

    const alphaInv = pendingRes.body.data.find((i: any) => i.project.name === 'Alpha Board');
    const betaInv = pendingRes.body.data.find((i: any) => i.project.name === 'Beta Board');

    // Unrelated user cannot accept or decline recipient's invitation
    await request(app)
      .post(`/api/projects/invitations/${alphaInv._id}/accept`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);

    // Recipient accepts Alpha Board from dashboard
    const acceptDash = await request(app)
      .post(`/api/projects/invitations/${alphaInv._id}/accept`)
      .set('Authorization', `Bearer ${recipientToken}`);
    expect(acceptDash.status).toBe(200);
    expect(acceptDash.body.data.projectId).toBe(proj1Id);

    const storedAlpha = await Invitation.findById(alphaInv._id).lean();
    expect(storedAlpha?.status).toBe('accepted');
    expect(storedAlpha?.acceptedAt).toBeTruthy();

    const proj1 = await Project.findById(proj1Id).lean();
    expect(proj1?.members.some((m) => String(m.user) === recipientId && m.role === 'member')).toBe(true);

    // Recipient declines Beta Board from dashboard
    const declineDash = await request(app)
      .post(`/api/projects/invitations/${betaInv._id}/decline`)
      .set('Authorization', `Bearer ${recipientToken}`);
    expect(declineDash.status).toBe(200);
    expect(declineDash.body.data.status).toBe('declined');

    // Declined invite cannot be accepted later and no longer appears in pending
    await request(app)
      .post(`/api/projects/invitations/${betaInv._id}/accept`)
      .set('Authorization', `Bearer ${recipientToken}`)
      .expect(400);

    const afterPending = await request(app)
      .get('/api/projects/invitations/pending')
      .set('Authorization', `Bearer ${recipientToken}`);
    expect(afterPending.status).toBe(200);
    expect(afterPending.body.data).toHaveLength(0);

    // Expired invitations are excluded and rejected on accept
    const proj3Res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Gamma Board' });
    const proj3Id = (proj3Res.body.data._id || proj3Res.body.data.id) as string;

    await request(app)
      .post(`/api/projects/${proj3Id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'priya@gmail.com', role: 'admin' })
      .expect(201);

    const gammaPending = await Invitation.findOne({ project: proj3Id, email: 'priya@gmail.com' });
    gammaPending!.expiresAt = new Date(Date.now() - 60_000);
    await gammaPending!.save();

    const withExpiredPending = await request(app)
      .get('/api/projects/invitations/pending')
      .set('Authorization', `Bearer ${recipientToken}`);
    expect(withExpiredPending.body.data).toHaveLength(0);

    await request(app)
      .post(`/api/projects/invitations/${gammaPending!._id}/accept`)
      .set('Authorization', `Bearer ${recipientToken}`)
      .expect(400);
  });
});

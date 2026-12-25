import './setup';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { createApp } from '../src/app';

describe('Refresh cookie configuration', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function buildIsolatedAuthApp() {
    const authServiceMock = {
      registerUser: jest.fn().mockResolvedValue({
        user: { id: 'u1', email: 'cookie@example.com', name: 'Cookie Tester' },
        tokens: {
          accessToken: 'access-1',
          refreshToken: 'refresh-1',
          refreshExpiresAt: new Date(Date.now() + 60_000),
        },
      }),
      loginUser: jest.fn(),
      rotateRefreshToken: jest.fn().mockResolvedValue({
        accessToken: 'access-2',
        refreshToken: 'refresh-2',
        refreshExpiresAt: new Date(Date.now() + 60_000),
      }),
      revokeRefreshToken: jest.fn(),
      requestPasswordReset: jest.fn(),
      resetPassword: jest.fn(),
    };
    jest.doMock('../src/services/authService', () => authServiceMock);
    const { authRouter } = require('../src/routes/auth') as typeof import('../src/routes/auth');
    const { errorHandler } = require('../src/middleware/errorHandler') as typeof import('../src/middleware/errorHandler');
    const isolatedApp = express();
    isolatedApp.use(cookieParser());
    isolatedApp.use(express.json());
    isolatedApp.use('/api/auth', authRouter);
    isolatedApp.use(errorHandler);
    return isolatedApp;
  }

  it('auto-selects SameSite=Lax when COOKIE_SECURE=false and COOKIE_SAMESITE is unset', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.COOKIE_SECURE = 'false';
      process.env.COOKIE_SAMESITE = '';
      process.env.COOKIE_PATH = '/api/auth';

      const app = buildIsolatedAuthApp();
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Cookie Tester',
        email: 'cookie-lax@example.com',
        password: 'Password1',
      });
      expect(reg.status).toBe(201);

      const cookies = (reg.headers['set-cookie'] as unknown as string[]) ?? [];
      const refreshCookie = cookies.find((c) => c.startsWith('sync_rt='));
      expect(refreshCookie).toBeTruthy();
      expect(refreshCookie).toContain('SameSite=Lax');
      expect(refreshCookie).not.toContain('Secure');

      const refresh = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', refreshCookie!)
        .send();
      expect(refresh.status).toBe(200);
      expect(refresh.body.data.accessToken).toBe('access-2');
    });
  });

  it('falls back to SameSite=Lax when COOKIE_SAMESITE=none on insecure HTTP', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.COOKIE_SECURE = 'false';
      process.env.COOKIE_SAMESITE = 'none';
      process.env.COOKIE_PATH = '/api/auth';

      const app = buildIsolatedAuthApp();
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Fallback Tester',
        email: 'cookie-fallback@example.com',
        password: 'Password1',
      });
      expect(reg.status).toBe(201);

      const cookies = (reg.headers['set-cookie'] as unknown as string[]) ?? [];
      const refreshCookie = cookies.find((c) => c.startsWith('sync_rt='));
      expect(refreshCookie).toContain('SameSite=Lax');
      expect(refreshCookie).not.toContain('Secure');
    });
  });

  it('uses SameSite=None and Secure when COOKIE_SECURE=true', async () => {
    await jest.isolateModulesAsync(async () => {
      process.env.COOKIE_SECURE = 'true';
      delete process.env.COOKIE_SAMESITE;
      process.env.COOKIE_PATH = '/api/auth';

      const app = buildIsolatedAuthApp();
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Secure Tester',
        email: 'cookie-secure@example.com',
        password: 'Password1',
      });
      expect(reg.status).toBe(201);

      const cookies = (reg.headers['set-cookie'] as unknown as string[]) ?? [];
      const refreshCookie = cookies.find((c) => c.startsWith('sync_rt='));
      expect(refreshCookie).toContain('SameSite=None');
      expect(refreshCookie).toContain('Secure');
    });
  });

  it('rotates real refresh token via cookie end-to-end', async () => {
    const app = createApp();
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Real Refresh',
      email: 'real-refresh@example.com',
      password: 'Password1',
    });
    expect(reg.status).toBe(201);

    const cookies = (reg.headers['set-cookie'] as unknown as string[]) ?? [];
    const refreshCookie = cookies.find((c) => c.startsWith('sync_rt='));
    expect(refreshCookie).toBeTruthy();

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie!)
      .send();
    expect(refresh.status).toBe(200);
    expect(refresh.body.data.accessToken).toBeTruthy();
  });
});

import './setup';
import request from 'supertest';

const mockS3Send = jest.fn(async (_cmd?: unknown) => ({}));
const mockPutObjectCommand = jest.fn((input: unknown) => ({ __command: 'PutObjectCommand', input }));
const mockDeleteObjectCommand = jest.fn((input: unknown) => ({ __command: 'DeleteObjectCommand', input }));
const mockGetObjectCommand = jest.fn((input: unknown) => ({ __command: 'GetObjectCommand', input }));
const mockGetSignedUrl = jest.fn(
  async (_client?: unknown, _cmd?: unknown, _opts?: unknown) => 'https://signed.s3.test/object?sig=1',
);

// Mock AWS S3 SDK and presigner before loading app/storage so Jest never loads
// ESM dynamic imports from @aws-sdk inside its CommonJS VM and never hits S3/R2.
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn(() => ({ send: (cmd: unknown) => mockS3Send(cmd) })),
  PutObjectCommand: jest.fn((input: unknown) => mockPutObjectCommand(input)),
  DeleteObjectCommand: jest.fn((input: unknown) => mockDeleteObjectCommand(input)),
  GetObjectCommand: jest.fn((input: unknown) => mockGetObjectCommand(input)),
}));

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn((client: unknown, cmd: unknown, opts: unknown) => mockGetSignedUrl(client, cmd, opts)),
}));

// Keep Cloudinary mocked as well in case storage module references it.
jest.mock('../src/config/cloudinary', () => {
  return {
    getCloudinary: () => ({
      uploader: {
        upload_stream: (_opts: unknown, cb: (err: Error | null, res: unknown) => void) => {
          let chunks = 0;
          return {
            end: (buf: Buffer) => {
              chunks = buf.length;
              cb(null, {
                secure_url: `https://res.cloudinary.test/sync/fake-${Date.now()}.bin`,
                public_id: `sync/fake-${Date.now()}`,
                bytes: chunks,
              });
            },
          };
        },
        destroy: async () => ({ result: 'ok' }),
      },
      utils: {
        private_download_url: (publicId: string) => `https://res.cloudinary.test/${publicId}?signed=1`,
      },
    }),
  };
});

const prevStorageProvider = process.env.STORAGE_PROVIDER;
const prevS3Bucket = process.env.S3_BUCKET;
const prevS3Endpoint = process.env.S3_ENDPOINT;
const prevS3AccessKey = process.env.S3_ACCESS_KEY;
const prevS3SecretKey = process.env.S3_SECRET_KEY;

process.env.STORAGE_PROVIDER = 's3';
process.env.S3_BUCKET = process.env.S3_BUCKET || 'sync-test';
process.env.S3_ENDPOINT = process.env.S3_ENDPOINT || 'http://localhost:9000';
process.env.S3_ACCESS_KEY = process.env.S3_ACCESS_KEY || 'test-access-key';
process.env.S3_SECRET_KEY = process.env.S3_SECRET_KEY || 'test-secret-key';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/app') as typeof import('../src/app');

const app = createApp();

describe('File upload', () => {
  beforeEach(() => {
    mockS3Send.mockClear();
    mockPutObjectCommand.mockClear();
    mockDeleteObjectCommand.mockClear();
    mockGetObjectCommand.mockClear();
    mockGetSignedUrl.mockClear();
  });

  afterAll(() => {
    if (prevStorageProvider === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = prevStorageProvider;
    if (prevS3Bucket === undefined) delete process.env.S3_BUCKET;
    else process.env.S3_BUCKET = prevS3Bucket;
    if (prevS3Endpoint === undefined) delete process.env.S3_ENDPOINT;
    else process.env.S3_ENDPOINT = prevS3Endpoint;
    if (prevS3AccessKey === undefined) delete process.env.S3_ACCESS_KEY;
    else process.env.S3_ACCESS_KEY = prevS3AccessKey;
    if (prevS3SecretKey === undefined) delete process.env.S3_SECRET_KEY;
    else process.env.S3_SECRET_KEY = prevS3SecretKey;
  });

  it('uploads an image via S3 storage, attaches it to a task, and serves an authenticated download', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Owner One', email: 'owner@example.com', password: 'Password1',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken as string;
    expect(token).toBeTruthy();

    const proj = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${token}`).send({ name: 'Files' });
    expect(proj.status).toBe(201);
    const projectId = proj.body.data._id as string;

    const t = await request(app).post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${token}`).send({ title: 'With file' });
    expect(t.status).toBe(201);
    const taskId = t.body.data._id as string;

    const png = Buffer.from('89504E470D0A1A0A0000000D49484452', 'hex'); // minimal PNG header
    const res = await request(app)
      .post(`/api/projects/${projectId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .field('taskId', taskId)
      .attach('file', png, { filename: 'tiny.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body.data.filename).toBe('tiny.png');
    expect(res.body.data.task).toBe(taskId);
    expect(res.body.data.resourceType).toBe('image');

    expect(mockPutObjectCommand).toHaveBeenCalledTimes(1);
    expect(mockPutObjectCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        Bucket: process.env.S3_BUCKET,
        Key: expect.stringContaining(`${projectId}/`),
        Body: expect.any(Buffer),
        ContentType: 'image/png',
      }),
    );
    expect(mockS3Send).toHaveBeenCalledTimes(1);

    const fileId = res.body.data._id as string;
    const unauthDownload = await request(app).get(`/api/projects/${projectId}/files/${fileId}/download`);
    expect(unauthDownload.status).toBe(401);

    const authDownload = await request(app)
      .get(`/api/projects/${projectId}/files/${fileId}/download`)
      .set('Authorization', `Bearer ${token}`);
    expect(authDownload.status).toBe(302);
    expect(authDownload.headers.location).toBe('https://signed.s3.test/object?sig=1');
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);

    const origFetch = global.fetch;
    const fetchSpy = jest.fn(async () => new Response(png, { status: 200 }));
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const streamDownload = await request(app)
        .get(`/api/projects/${projectId}/files/${fileId}/download?stream=1`)
        .set('Authorization', `Bearer ${token}`);
      expect(streamDownload.status).toBe(200);
      expect(Buffer.from(streamDownload.body)).toEqual(png);
      expect(streamDownload.headers['content-disposition']).toContain('filename="tiny.png"');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith('https://signed.s3.test/object?sig=1');

      // S3 must NOT bypass presigned URL failures with an unsigned file.url fallback
      fetchSpy.mockResolvedValueOnce(new Response('Denied', { status: 403 }));
      const failedStream = await request(app)
        .get(`/api/projects/${projectId}/files/${fileId}/download?stream=1`)
        .set('Authorization', `Bearer ${token}`);
      expect(failedStream.status).toBe(502);
      expect(failedStream.body.error.code).toBe('STORAGE_FETCH_FAILED');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      global.fetch = origFetch;
    }
  });

  it('rejects disallowed mime types independently', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Owner Two', email: 'o@example.com', password: 'Password1',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken as string;
    expect(token).toBeTruthy();

    const proj = await request(app).post('/api/projects')
      .set('Authorization', `Bearer ${token}`).send({ name: 'P' });
    expect(proj.status).toBe(201);

    const res = await request(app)
      .post(`/api/projects/${proj.body.data._id}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('binary'), { filename: 'hack.exe', contentType: 'application/x-msdownload' });

    expect(res.status).toBe(400);
    expect(mockS3Send).not.toHaveBeenCalled();
  });
});

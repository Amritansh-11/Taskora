import './setup';
import path from 'node:path';
import request from 'supertest';

const mockUploadStream = jest.fn();
const mockDestroy = jest.fn(async (_publicId: string, _opts?: unknown) => ({ result: 'ok' }));
const mockPrivateDownloadUrl = jest.fn(
  (publicId: string, format: string, opts: { resource_type?: string; type?: string; attachment?: boolean; expires_at?: number }) => {
    const rt = opts.resource_type || 'image';
    const query = new URLSearchParams({
      public_id: publicId,
      ...(format ? { format } : {}),
      ...(opts.type ? { type: opts.type } : {}),
      ...(opts.attachment !== undefined ? { attachment: String(opts.attachment) } : {}),
      expires_at: String(opts.expires_at ?? 0),
      api_key: 'test-key-secret-do-not-log',
      signature: 'test-signature-do-not-log',
    });
    return `https://api.cloudinary.com/v1_1/demo/${rt}/download?${query.toString()}`;
  },
);

jest.mock('../src/config/cloudinary', () => ({
  getCloudinary: () => ({
    uploader: {
      upload_stream: (
        opts: { folder?: string; resource_type?: string; filename_override?: string },
        cb: (err: Error | null, res: unknown) => void,
      ) => {
        mockUploadStream(opts);
        return {
          end: (buf: Buffer) => {
            const filename = opts.filename_override || 'random_id';
            const ext = path.extname(filename);
            const stem = path.basename(filename, ext).replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';
            const rt = opts.resource_type === 'image' ? 'image' : 'raw';
            const extNoDot = ext.startsWith('.') ? ext.slice(1).toLowerCase() : '';
            const publicId =
              rt === 'image'
                ? `${opts.folder}/${stem}_u1`
                : `${opts.folder}/${stem}_u1${ext}`;
            const secureUrl =
              rt === 'image'
                ? `https://res.cloudinary.com/demo/image/upload/v1700000001/${publicId}.${extNoDot || 'png'}`
                : `https://res.cloudinary.com/demo/raw/upload/v1700000001/${publicId}`;

            cb(null, {
              secure_url: secureUrl,
              public_id: publicId,
              resource_type: rt,
              format: rt === 'image' ? extNoDot : undefined,
              bytes: buf.length,
            });
          },
        };
      },
      destroy: (publicId: string, opts?: unknown) => mockDestroy(publicId, opts),
    },
    utils: {
      private_download_url: (publicId: string, format: string, opts: any) =>
        mockPrivateDownloadUrl(publicId, format, opts),
    },
  }),
}));

const prevStorageProvider = process.env.STORAGE_PROVIDER;
process.env.STORAGE_PROVIDER = 'cloudinary';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/app') as typeof import('../src/app');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { File: FileModel } = require('../src/models/File') as typeof import('../src/models/File');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Task } = require('../src/models/Task') as typeof import('../src/models/Task');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Invitation } = require('../src/models/Invitation') as typeof import('../src/models/Invitation');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { logger } = require('../src/config/logger') as typeof import('../src/config/logger');

const app = createApp();

async function registerUser(name: string, email: string) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'Password1',
  });
  return {
    token: res.body.data.accessToken as string,
    id: res.body.data.user.id as string,
  };
}

function binaryParser(res: request.Response, callback: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

describe('Cloudinary upload and download integration', () => {
  const origFetch = global.fetch;

  beforeEach(() => {
    mockUploadStream.mockClear();
    mockDestroy.mockClear();
    mockPrivateDownloadUrl.mockClear();
    global.fetch = origFetch;
  });

  afterAll(() => {
    global.fetch = origFetch;
    if (prevStorageProvider === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = prevStorageProvider;
  });

  it('uploads and downloads images, PDFs, and ZIPs with valid Cloudinary params and RFC 5987 Content-Disposition', async () => {
    const owner = await registerUser('CloudOwner', 'cld-owner@example.com');
    const project = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Cloudinary Files' });
    const projectId = project.body.data._id as string;

    const task = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Attachments check' });
    const taskId = task.body.data._id as string;

    const pngBytes = Buffer.from('89504E470D0A1A0A0000000D49484452', 'hex');
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');
    const zipBytes = Buffer.from('504B030414000000', 'hex');

    const imgUpload = await request(app)
      .post(`/api/projects/${projectId}/files`)
      .set('Authorization', `Bearer ${owner.token}`)
      .field('taskId', taskId)
      .attach('file', pngBytes, { filename: 'avatar preview.png', contentType: 'image/png' });
    expect(imgUpload.status).toBe(201);
    expect(imgUpload.body.data.resourceType).toBe('image');

    const pdfUpload = await request(app)
      .post(`/api/projects/${projectId}/files`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', pdfBytes, {
        filename: 'Project Spec — Final (2026).pdf',
        contentType: 'application/pdf',
      });
    expect(pdfUpload.status).toBe(201);
    expect(pdfUpload.body.data.resourceType).toBe('raw');

    const zipUpload = await request(app)
      .post(`/api/projects/${projectId}/files`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', zipBytes, { filename: 'release bundle.zip', contentType: 'application/zip' });
    expect(zipUpload.status).toBe(201);
    expect(zipUpload.body.data.resourceType).toBe('raw');

    // Verify filename_override passed to upload_stream
    expect(mockUploadStream).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ resource_type: 'image', filename_override: 'avatar preview.png' }),
    );
    expect(mockUploadStream).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ resource_type: 'raw', filename_override: 'Project Spec — Final (2026).pdf' }),
    );
    expect(mockUploadStream).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ resource_type: 'raw', filename_override: 'release bundle.zip' }),
    );

    const fetchMock = jest.fn(async (input: string | URL | Request) => {
      const targetUrl = String(input);
      if (targetUrl.includes('/image/download') && targetUrl.includes('format=png') && targetUrl.includes('type=upload')) {
        return new Response(pngBytes, { status: 200 });
      }
      if (targetUrl.includes('/raw/download') && targetUrl.includes('format=pdf') && targetUrl.includes('type=upload')) {
        return new Response(pdfBytes, { status: 200 });
      }
      if (targetUrl.includes('/raw/download') && targetUrl.includes('format=zip') && targetUrl.includes('type=upload')) {
        return new Response(zipBytes, { status: 200 });
      }
      return new Response('Bad request', { status: 400 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    // 1. Download image
    const imgDl = await request(app)
      .get(`/api/projects/${projectId}/files/${imgUpload.body.data._id}/download?stream=1`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(imgDl.status).toBe(200);
    expect(Buffer.from(imgDl.body)).toEqual(pngBytes);
    expect(imgDl.headers['content-type']).toContain('image/png');
    expect(imgDl.headers['content-disposition']).toBe(
      `inline; filename="avatar preview.png"; filename*=UTF-8''avatar%20preview.png`,
    );
    expect(mockPrivateDownloadUrl).toHaveBeenLastCalledWith(
      imgUpload.body.data.publicId,
      'png',
      expect.objectContaining({ resource_type: 'image', type: 'upload', attachment: false }),
    );

    // 2. Download PDF (spaces & Unicode in filename)
    const pdfDl = await request(app)
      .get(`/api/projects/${projectId}/files/${pdfUpload.body.data._id}/download?stream=1`)
      .set('Authorization', `Bearer ${owner.token}`)
      .buffer(true)
      .parse(binaryParser);
    expect(pdfDl.status).toBe(200);
    expect(Buffer.from(pdfDl.body)).toEqual(pdfBytes);
    expect(pdfDl.headers['content-type']).toContain('application/pdf');
    expect(pdfDl.headers['content-disposition']).toContain('inline; filename="Project Spec _ Final (2026).pdf"');
    expect(pdfDl.headers['content-disposition']).toContain(
      "filename*=UTF-8''Project%20Spec%20%E2%80%94%20Final%20%282026%29.pdf",
    );
    expect(mockPrivateDownloadUrl).toHaveBeenLastCalledWith(
      pdfUpload.body.data.publicId,
      'pdf',
      expect.objectContaining({ resource_type: 'raw', type: 'upload', attachment: true }),
    );

    // 3. Download ZIP (attachment)
    const zipDl = await request(app)
      .get(`/api/projects/${projectId}/files/${zipUpload.body.data._id}/download?stream=1`)
      .set('Authorization', `Bearer ${owner.token}`)
      .buffer(true)
      .parse(binaryParser);
    expect(zipDl.status).toBe(200);
    expect(Buffer.from(zipDl.body)).toEqual(zipBytes);
    expect(zipDl.headers['content-type']).toContain('application/zip');
    expect(zipDl.headers['content-disposition']).toBe(
      `attachment; filename="release bundle.zip"; filename*=UTF-8''release%20bundle.zip`,
    );

    // 4. Delete task-attached image and confirm Cloudinary destroy + Task.attachments sync
    const taskBeforeDel = await Task.findById(taskId).lean();
    expect(taskBeforeDel?.attachments).toHaveLength(1);

    const delRes = await request(app)
      .delete(`/api/projects/${projectId}/files/${imgUpload.body.data._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(204);
    expect(mockDestroy).toHaveBeenCalledWith(imgUpload.body.data.publicId, { resource_type: 'image' });

    const taskAfterDel = await Task.findById(taskId).lean();
    expect(taskAfterDel?.attachments).toHaveLength(0);
    expect(taskAfterDel?.version).toBe(2);
  });

  it('supports legacy extensionless MongoDB File records via fallback and logs safe diagnostics without leaking secrets', async () => {
    const owner = await registerUser('LegacyOwner', 'cld-legacy@example.com');
    const outsider = await registerUser('Outsider', 'cld-outsider@example.com');
    const viewer = await registerUser('Viewer', 'cld-viewer@example.com');

    const project = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Legacy Compat' });
    const projectId = project.body.data._id as string;

    // Add viewer member
    await request(app)
      .post(`/api/projects/${projectId}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'cld-viewer@example.com', role: 'viewer' });
    const inv = await Invitation.findOne({ project: projectId, email: 'cld-viewer@example.com' });
    await request(app)
      .post(`/api/projects/invitations/${String(inv!._id)}/accept`)
      .set('Authorization', `Bearer ${viewer.token}`);

    // Legacy raw file record created before filename_override (no extension in publicId or url)
    const legacyBytes = Buffer.from('%PDF-1.7 legacy payload');
    const legacyDoc = await FileModel.create({
      project: projectId,
      filename: 'legacy report.pdf',
      mimeType: 'application/pdf',
      size: legacyBytes.length,
      url: `https://res.cloudinary.com/demo/raw/upload/v1700000000/sync/${projectId}/legacy_raw_id`,
      publicId: `sync/${projectId}/legacy_raw_id`,
      resourceType: 'raw',
      uploadedBy: owner.id,
    });

    // Enforce auth & RBAC before fetching from storage
    const unauth = await request(app).get(
      `/api/projects/${projectId}/files/${String(legacyDoc._id)}/download?stream=1`,
    );
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .get(`/api/projects/${projectId}/files/${String(legacyDoc._id)}/download?stream=1`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(forbidden.status).toBe(403);

    const warnSpy = jest.spyOn(logger, 'warn');
    const fetchMock = jest.fn(async (input: string | URL | Request) => {
      const target = String(input);
      if (target.startsWith('https://api.cloudinary.com/')) {
        return new Response('Not Found', {
          status: 404,
          statusText: 'Not Found',
          headers: { 'x-cld-error': 'Resource not found - extension missing' },
        });
      }
      if (target === legacyDoc.url) {
        return new Response(legacyBytes, { status: 200 });
      }
      return new Response('Unexpected', { status: 500 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const viewerDl = await request(app)
      .get(`/api/projects/${projectId}/files/${String(legacyDoc._id)}/download?stream=1`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerDl.status).toBe(200);
    expect(Buffer.from(viewerDl.body)).toEqual(legacyBytes);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Ensure safe diagnostics logged without signature/api_key/query parameters
    const warnPayloads = warnSpy.mock.calls.map((c) => JSON.stringify(c));
    expect(warnPayloads.some((s) => s.includes('Resource not found - extension missing'))).toBe(true);
    expect(warnPayloads.some((s) => s.includes('test-signature-do-not-log'))).toBe(false);
    expect(warnPayloads.some((s) => s.includes('test-key-secret-do-not-log'))).toBe(false);
    expect(warnPayloads.some((s) => s.includes('signature='))).toBe(false);

    // When both primary & fallback fail (e.g., Cloudinary PDF/ZIP delivery blocked), return 502
    fetchMock.mockImplementation(async () => {
      return new Response('Blocked', {
        status: 401,
        statusText: 'Unauthorized',
        headers: { 'x-cld-error': 'Customer is marked as untrusted' },
      });
    });

    const blockedRes = await request(app)
      .get(`/api/projects/${projectId}/files/${String(legacyDoc._id)}/download?stream=1`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(blockedRes.status).toBe(502);
    expect(blockedRes.body.error.code).toBe('STORAGE_FETCH_FAILED');

    warnSpy.mockRestore();
  });
});

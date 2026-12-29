import { asyncHandler } from '../utils/asyncHandler';
import { created, noContent, ok } from '../utils/apiResponse';
import { AppError, BadRequestError, UnauthorizedError } from '../utils/errors';
import { logger } from '../config/logger';
import * as svc from '../services/fileService';
import { emitToProject } from '../sockets/emit';

const INLINE_SAFE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

function normalizeUploadedFilename(originalname: string): string {
  // Multer 1.x / Busboy decodes multipart Content-Disposition filenames as Latin-1 by default.
  if (/[^\x00-\xFF]/.test(originalname) || !/[\x80-\xFF]/.test(originalname)) {
    return originalname;
  }
  const bytes = Buffer.from(originalname, 'latin1');
  const decoded = bytes.toString('utf8');
  return Buffer.from(decoded, 'utf8').equals(bytes) ? decoded : originalname;
}

function safeAsciiFilename(filename: string): string {
  const sanitized = filename
    .replace(/[\r\n"\\]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_');
  return sanitized || 'download';
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function buildContentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  return `${disposition}; filename="${safeAsciiFilename(filename)}"; filename*=UTF-8''${encodeRfc5987(filename)}`;
}

function sanitizeUrlForLog(rawUrl: string): { upstreamHost?: string; upstreamPath?: string } {
  try {
    const u = new URL(rawUrl);
    return { upstreamHost: u.host, upstreamPath: u.pathname };
  } catch {
    return {};
  }
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Upstream fetch error';
  return raw.replace(/\?[^\s]+/g, '');
}

export const upload = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();
  const file = req.file;
  if (!file) throw new BadRequestError('No file uploaded (field "file")');
  const taskId = (req.body?.taskId as string | undefined) || undefined;
  const doc = await svc.uploadFile({
    projectId: req.projectId!,
    taskId,
    actorId: req.user.id,
    buffer: file.buffer,
    filename: normalizeUploadedFilename(file.originalname),
    mimeType: file.mimetype,
    size: file.size,
  });
  if (taskId) {
    emitToProject(req.projectId!, 'task:attachment_added', { taskId, file: doc.toJSON() });
  }
  return created(res, doc.toJSON());
});

export const list = asyncHandler(async (req, res) => {
  const items = await svc.listFiles(req.projectId!, req.query.taskId as string | undefined);
  return ok(res, items);
});

export const download = asyncHandler(async (req, res) => {
  const file = await svc.getFileMeta(req.projectId!, req.params.fileId);
  const url = await svc.signedDownloadUrl(file);

  if (req.query.stream === '1' || req.query.stream === 'true') {
    const provider = svc.getStorageProviderName();
    let upstream: globalThis.Response | null = null;
    try {
      upstream = await fetch(url);
    } catch (err) {
      logger.warn(
        {
          fileId: String(file._id),
          projectId: req.projectId,
          provider,
          resourceType: file.resourceType,
          error: sanitizeErrorMessage(err),
          ...sanitizeUrlForLog(url),
        },
        'Primary storage download fetch threw network error',
      );
    }

    if (!upstream || !upstream.ok) {
      if (upstream) {
        const cldError = upstream.headers.get('x-cld-error') ?? undefined;
        logger.warn(
          {
            fileId: String(file._id),
            projectId: req.projectId,
            provider,
            resourceType: file.resourceType,
            upstreamStatus: upstream.status,
            upstreamStatusText: upstream.statusText,
            ...(cldError ? { cldError } : {}),
            ...sanitizeUrlForLog(url),
          },
          'Primary storage download fetch failed',
        );
      }

      if (provider === 'cloudinary' && file.url && file.url !== url) {
        let fallbackUpstream: globalThis.Response | null = null;
        try {
          fallbackUpstream = await fetch(file.url);
        } catch (err) {
          logger.warn(
            {
              fileId: String(file._id),
              projectId: req.projectId,
              provider,
              resourceType: file.resourceType,
              error: sanitizeErrorMessage(err),
              ...sanitizeUrlForLog(file.url),
            },
            'Cloudinary fallback download fetch threw network error',
          );
        }

        if (fallbackUpstream && fallbackUpstream.ok) {
          upstream = fallbackUpstream;
        } else {
          if (fallbackUpstream) {
            const cldError = fallbackUpstream.headers.get('x-cld-error') ?? undefined;
            logger.warn(
              {
                fileId: String(file._id),
                projectId: req.projectId,
                provider,
                resourceType: file.resourceType,
                upstreamStatus: fallbackUpstream.status,
                upstreamStatusText: fallbackUpstream.statusText,
                ...(cldError ? { cldError } : {}),
                ...sanitizeUrlForLog(file.url),
              },
              'Cloudinary fallback download fetch failed',
            );
          }
          throw new AppError('Failed to fetch file from storage', 502, 'STORAGE_FETCH_FAILED');
        }
      } else {
        throw new AppError('Failed to fetch file from storage', 502, 'STORAGE_FETCH_FAILED');
      }
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    const disposition = INLINE_SAFE_MIME.has(file.mimeType) ? 'inline' : 'attachment';
    res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', buildContentDisposition(disposition, file.filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Length', String(buffer.length));
    return res.send(buffer);
  }

  // Default: redirect to signed URL — keeps existing API behavior intact.
  return res.redirect(302, url);
});

export const remove = asyncHandler(async (req, res) => {
  if (!req.user) throw new UnauthorizedError();
  const isAdmin = req.projectRole === 'admin';
  await svc.deleteFile(req.projectId!, req.params.fileId, req.user.id, isAdmin);
  emitToProject(req.projectId!, 'task:attachment_removed', { fileId: req.params.fileId });
  return noContent(res);
});

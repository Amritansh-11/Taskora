import path from 'node:path';
import { getCloudinary } from '../../config/cloudinary';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { StorageProvider, StorageResourceType, UploadParams, UploadResult } from './types';

function extractFormatFromUrl(rawUrl: string): string {
  try {
    const { pathname } = new URL(rawUrl);
    const lastSegment = pathname.split('/').pop() ?? '';
    const dotIdx = lastSegment.lastIndexOf('.');
    if (dotIdx > 0 && dotIdx < lastSegment.length - 1) {
      return lastSegment.slice(dotIdx + 1).toLowerCase();
    }
    return '';
  } catch {
    return '';
  }
}

function extractFormatFromFilename(filename: string): string {
  const ext = path.extname(filename);
  return ext.startsWith('.') ? ext.slice(1).toLowerCase() : '';
}

function extractDeliveryTypeFromUrl(rawUrl: string): 'upload' | 'private' | 'authenticated' {
  try {
    const { pathname } = new URL(rawUrl);
    const match = /\/(?:image|video|raw|auto)\/(upload|private|authenticated)\//.exec(pathname);
    if (match?.[1] === 'private' || match?.[1] === 'authenticated' || match?.[1] === 'upload') {
      return match[1];
    }
  } catch {
    /* default to 'upload' */
  }
  return 'upload';
}

export const cloudinaryStorage: StorageProvider = {
  name: 'cloudinary',

  async upload({ buffer, folder, filename, mimeType }: UploadParams): Promise<UploadResult> {
    const cloud = getCloudinary();
    const resourceType: StorageResourceType = mimeType.startsWith('image/') ? 'image' : 'raw';

    const upload = await new Promise<any>((resolve, reject) => {
      const stream = cloud.uploader.upload_stream(
        {
          folder: `${env.CLOUDINARY_UPLOAD_FOLDER}/${folder}`,
          resource_type: resourceType,
          filename_override: filename,
          use_filename: true,
          unique_filename: true,
        },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      stream.end(buffer);
    });

    const resolvedResourceType: StorageResourceType =
      upload.resource_type === 'image' ||
      upload.resource_type === 'raw' ||
      upload.resource_type === 'video'
        ? upload.resource_type
        : resourceType;

    return {
      url: upload.secure_url,
      publicId: upload.public_id,
      resourceType: resolvedResourceType,
      size: upload.bytes ?? buffer.length,
    };
  },

  async delete({ publicId, resourceType }) {
    const cloud = getCloudinary();
    await cloud.uploader.destroy(publicId, { resource_type: resourceType }).catch((err) => {
      logger.warn({ err, publicId }, 'Cloudinary destroy failed');
    });
  },

  async signedDownloadUrl(file) {
    const cloud = getCloudinary();
    try {
      const deliveryType = extractDeliveryTypeFromUrl(file.url);
      const urlFormat = extractFormatFromUrl(file.url);
      const format =
        file.resourceType === 'image'
          ? urlFormat || extractFormatFromFilename(file.filename)
          : urlFormat;

      return cloud.utils.private_download_url(file.publicId, format, {
        resource_type: file.resourceType === 'auto' ? 'image' : file.resourceType,
        type: deliveryType,
        expires_at: Math.floor(Date.now() / 1000) + 300,
        attachment: file.resourceType !== 'image',
      });
    } catch (err) {
      logger.warn({ err }, 'Cloudinary signed URL failed, falling back to direct URL');
      return file.url;
    }
  },
};

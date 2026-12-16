import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { AppError } from './errors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB
export const LOCAL_UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

const ALLOWED_MIME_EXT = {
  // Images
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  // Videos
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  // Documents
  'application/pdf': 'pdf',
  // Audio / Voice Clips
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/aac': 'aac',
};

const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 5,
  },
  fileFilter(_req, file, cb) {
    if (ALLOWED_MIME_EXT[file.mimetype]) {
      return cb(null, true);
    }
    return cb(
      new AppError(
        'Unsupported attachment format. Allowed: images, video, PDF, and audio clips.',
        400,
        'INVALID_MEDIA_TYPE'
      )
    );
  },
});

export function handleChatAttachmentUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }
  chatUpload.any()(req, res, (err) => {
    if (!err) {
      if (Array.isArray(req.files) && req.files.length > 5) {
        return next(
          new AppError('Maximum 5 attachments allowed per message.', 400, 'TOO_MANY_FILES')
        );
      }
      return next();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError('Attachment exceeds the 25MB limit.', 400, 'FILE_TOO_LARGE')
        );
      }
      return next(new AppError(err.message, 400, 'UPLOAD_ERROR'));
    }
    return next(err);
  });
}

function sanitizeFilename(originalName = 'file') {
  return String(originalName)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 120) || 'attachment';
}

export async function storeChatAttachment(file, userId, durationSec = null) {
  const ext = ALLOWED_MIME_EXT[file.mimetype] || 'bin';
  const objectName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const cleanName = sanitizeFilename(file.originalname);

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_CHAT_BUCKET?.trim() || 'post-media';

  let url = '';
  if (supabaseUrl && serviceKey) {
    const baseUrl = supabaseUrl.replace(/\/$/, '');
    const objectPath = `chat/${userId}/${objectName}`;
    const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;

    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': file.mimetype,
        'x-upsert': 'true',
      },
      body: file.buffer,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new AppError(
        `Failed to upload attachment to storage (${response.status}). ${detail}`.trim(),
        502,
        'STORAGE_UPLOAD_FAILED'
      );
    }

    url = `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
  } else {
    const userDir = path.join(LOCAL_UPLOADS_DIR, 'chat', String(userId));
    await fs.mkdir(userDir, { recursive: true });
    await fs.writeFile(path.join(userDir, objectName), file.buffer);
    url = `/uploads/chat/${userId}/${objectName}`;
  }

  return {
    url,
    name: cleanName,
    mime_type: file.mimetype,
    size_bytes: file.size,
    ...(durationSec != null && Number.isFinite(Number(durationSec))
      ? { duration_sec: Math.max(0, Number(durationSec)) }
      : {}),
  };
}

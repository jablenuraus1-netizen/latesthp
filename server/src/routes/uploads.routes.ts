import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

export const ALLOWED_UPLOAD_CATEGORIES = new Set([
  'patients',
  'guardians',
  'staff',
  'profiles',
  'visitors',
  'assets',
  'ambulances',
  'facility',
  'documents',
  'consents',
  'general',
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function getCandidateUploadDirs(): string[] {
  const dirs = [
    process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : null,
    path.resolve(__dirname, '../../uploads'),
    path.resolve(process.cwd(), 'uploads'),
    '/tmp/evercare-hms/uploads',
  ].filter((d): d is string => Boolean(d));
  return Array.from(new Set(dirs));
}

function detectImageType(buf: Buffer): { ext: 'jpg' | 'png' | 'webp'; mimeType: string } | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const SAFE_FILENAME_RE = /^[a-zA-Z0-9_-]{4,120}\.(jpg|jpeg|png|webp)$/;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    if (!allowedMimes.has((file.mimetype || '').toLowerCase())) {
      cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'Only JPEG, PNG, and WebP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeCategory(raw: unknown): string {
  const s = String(raw ?? 'general').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return ALLOWED_UPLOAD_CATEGORIES.has(s) ? s : 'general';
}

function writeBufferWithFallback(category: string, filename: string, buffer: Buffer): string {
  const dirs = getCandidateUploadDirs();
  let lastErr: unknown = null;
  for (const baseDir of dirs) {
    try {
      const catDir = path.resolve(baseDir, category);
      if (!catDir.startsWith(baseDir + path.sep)) {
        throw new Error('Invalid upload path');
      }
      fs.mkdirSync(catDir, { recursive: true });
      const target = path.resolve(catDir, filename);
      if (!target.startsWith(catDir + path.sep)) {
        throw new Error('Invalid target file path');
      }
      fs.writeFileSync(target, buffer, { mode: 0o644 });
      return target;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Unable to persist uploaded file');
}

const router = Router();

// Publicly readable confined image endpoint for <img src="..."> tags
router.get('/files/:category/:filename', (req, res) => {
  const category = String(req.params.category ?? '').toLowerCase();
  const filename = String(req.params.filename ?? '');
  if (!ALLOWED_UPLOAD_CATEGORIES.has(category) || !SAFE_FILENAME_RE.test(filename)) {
    return fail(res, 'Image not found', 404);
  }
  const ext = filename.split('.').pop()?.toLowerCase() ?? 'jpg';
  const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';

  for (const baseDir of getCandidateUploadDirs()) {
    const resolved = path.resolve(baseDir, category, filename);
    if (!resolved.startsWith(baseDir + path.sep)) continue;
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        res.setHeader('Content-Type', contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return res.sendFile(resolved);
      }
    } catch {
      // try next candidate directory
    }
  }
  return fail(res, 'Image not found', 404);
});

// Authenticated image upload endpoint
router.post(
  '/image',
  authenticate,
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ]),
  async (req: AuthRequest, res) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const file = files?.file?.[0] ?? files?.image?.[0];
    if (!file) {
      return fail(res, 'No image file provided. Choose a JPEG, PNG, or WebP file (max 5 MB).', 400);
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return fail(res, 'Image file exceeds the 5 MB limit.', 400);
    }

    const detected = detectImageType(file.buffer);
    if (!detected) {
      return fail(res, 'Invalid or corrupted image file. Only JPEG, PNG, and WebP images are supported.', 400);
    }

    const category = sanitizeCategory(req.body?.category ?? req.query?.category);
    const randomSuffix = crypto.randomBytes(8).toString('hex');
    const filename = `${category}-${Date.now()}-${randomSuffix}.${detected.ext}`;

    writeBufferWithFallback(category, filename, file.buffer);

    const url = `/api/uploads/files/${category}/${filename}`;
    const legacyUrl = `/uploads/${category}/${filename}`;

    await writeAudit(req, 'CREATE', 'UploadedImage', filename, null, {
      category,
      mimeType: detected.mimeType,
      size: file.size,
      url,
    });

    return ok(
      res,
      {
        url,
        legacyUrl,
        filename,
        category,
        mimeType: detected.mimeType,
        size: file.size,
      },
      201,
    );
  },
);

export default router;

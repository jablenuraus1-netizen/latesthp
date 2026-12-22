import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { fail } from '../utils/response';
import { mapPrismaError, sendDuplicate } from '../utils/duplicateCheck';

export const errorHandler = (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return fail(res, 'Image file exceeds the 5 MB size limit.', 400);
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return fail(res, err.field || 'Only JPEG, PNG, and WebP images are supported.', 400);
    }
    return fail(res, err.message || 'Upload validation failed.', 400);
  }
  const mapped = mapPrismaError(err, 'record');
  if (mapped) {
    if (mapped.isDuplicate) return sendDuplicate(res, mapped.message);
    return fail(res, mapped.message, mapped.status);
  }
  console.error('[SERVER ERROR]', err.message);
  return fail(res, 'An unexpected server error occurred', 500);
};

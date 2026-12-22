import { Response } from 'express';

export const ok = <T>(res: Response, data: T, status = 200) =>
  res.status(status).json({ success: true, data, error: null });

export const fail = (res: Response, error: string, status = 400) =>
  res.status(status).json({ success: false, data: null, error });

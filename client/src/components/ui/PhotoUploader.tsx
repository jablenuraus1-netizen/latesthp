import React, { useRef, useState } from 'react';
import { Camera, Eye, Image as ImageIcon, Loader2, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/auth.store';
import { useLanguage } from '../../i18n/LanguageContext';
import { Avatar } from './Avatar';

export type UploadCategory =
  | 'patients'
  | 'guardians'
  | 'staff'
  | 'profiles'
  | 'visitors'
  | 'assets'
  | 'ambulances'
  | 'facility'
  | 'documents'
  | 'consents'
  | 'general';

export interface UploadedImageMeta {
  url: string;
  filename: string;
  category: string;
  mimeType: string;
  size: number;
}

export interface PhotoUploaderProps {
  value?: string | null;
  onChange: (url: string | null, meta?: UploadedImageMeta) => void;
  category: UploadCategory;
  label?: string;
  helperText?: string;
  fallbackName?: string;
  shape?: 'circle' | 'rounded';
  compact?: boolean;
  enableCamera?: boolean;
  cameraFacing?: 'user' | 'environment';
  disabled?: boolean;
}

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;

function postImageWithProgress(
  file: File,
  category: UploadCategory,
  token: string | null,
  onProgress: (pct: number) => void,
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/uploads/image', true);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      onProgress(100);
      try {
        const parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        resolve({ status: xhr.status, body: parsed });
      } catch {
        resolve({ status: xhr.status, body: { success: false, error: `Upload failed (HTTP ${xhr.status})` } });
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload. Please try again.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));

    const fd = new FormData();
    fd.append('category', category);
    fd.append('file', file);
    xhr.send(fd);
  });
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const newToken = json?.data?.accessToken;
    if (json?.success && newToken) {
      useAuthStore.getState().setAccessToken(newToken);
      return newToken;
    }
  } catch {
    return null;
  }
  return null;
}

export function PhotoUploader({
  value,
  onChange,
  category,
  label,
  helperText = 'JPEG, PNG, or WebP up to 5 MB',
  fallbackName,
  shape = 'rounded',
  compact = false,
  enableCamera = false,
  cameraFacing,
  disabled = false,
}: PhotoUploaderProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const trimmedValue = typeof value === 'string' ? value.trim() : '';
  const hasPhoto = Boolean(trimmedValue);

  const handleFile = async (file: File | undefined | null) => {
    if (!file || disabled || uploading) return;
    setError(null);

    const mime = (file.type || '').toLowerCase();
    if (!ALLOWED_MIME.has(mime) && !ALLOWED_EXT_RE.test(file.name)) {
      const msg = t('Unsupported format. Please select a JPEG, PNG, or WebP image.');
      setError(msg);
      toast.error(msg);
      return;
    }
    if (file.size > MAX_BYTES) {
      const msg = `Image is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max allowed size is 5 MB.`;
      setError(msg);
      toast.error(msg);
      return;
    }

    setUploading(true);
    setProgress(10);
    try {
      let token = useAuthStore.getState().accessToken;
      let res = await postImageWithProgress(file, category, token, setProgress);

      if (res.status === 401) {
        const refreshed = await tryRefreshAccessToken();
        if (refreshed) {
          token = refreshed;
          setProgress(15);
          res = await postImageWithProgress(file, category, token, setProgress);
        }
      }

      if (res.status < 200 || res.status >= 300 || !res.body?.success || !res.body?.data?.url) {
        const msg = res.body?.error || `Upload failed (HTTP ${res.status})`;
        setError(msg);
        toast.error(msg);
        return;
      }

      const data = res.body.data as UploadedImageMeta;
      onChange(data.url, data);
      toast.success(t('Photo uploaded'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      setProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled || uploading) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) void handleFile(file);
  };

  const facing = cameraFacing ?? (shape === 'circle' ? 'user' : 'environment');

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          {t(label)}
        </label>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`flex items-center gap-3 rounded-xl border transition-colors ${
          compact ? 'p-2.5' : 'p-3'
        } ${
          dragOver
            ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
            : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
        }`}
      >
        {/* Preview Thumbnail */}
        <div className="relative shrink-0">
          {hasPhoto ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              title="Click to preview full image"
              className={`group relative overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 block ${
                shape === 'circle' ? 'rounded-full' : 'rounded-lg'
              } ${compact ? 'w-12 h-12' : 'w-16 h-16'}`}
            >
              <img
                src={trimmedValue}
                alt={label ?? 'Uploaded preview'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <span className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <Eye className="w-4 h-4" />
              </span>
            </button>
          ) : shape === 'circle' && fallbackName ? (
            <Avatar
              src={null}
              name={fallbackName}
              size={compact ? 'lg' : 'xl'}
              shape="circle"
              className={compact ? '!w-12 !h-12' : '!w-16 !h-16'}
            />
          ) : (
            <div
              className={`flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 ${
                shape === 'circle' ? 'rounded-full' : 'rounded-lg'
              } ${compact ? 'w-12 h-12' : 'w-16 h-16'}`}
            >
              <ImageIcon className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
            </div>
          )}
        </div>

        {/* Controls & Progress */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={disabled || uploading}
              onChange={(e) => void handleFile(e.target.files?.[0])}
              className="hidden"
            />
            {enableCamera && (
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture={facing}
                disabled={disabled || uploading}
                onChange={(e) => void handleFile(e.target.files?.[0])}
                className="hidden"
              />
            )}

            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-teal-600" />
              )}
              {uploading ? t(`Uploading ${progress}%`) : hasPhoto ? t('Replace Photo') : t('Upload Photo')}
            </button>

            {enableCamera && (
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5 text-sky-600" />
                {t('Camera')}
              </button>
            )}

            {hasPhoto && !uploading && (
              <>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {t('Preview')}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setError(null);
                    onChange(null);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('Remove')}
                </button>
              </>
            )}
          </div>

          {uploading ? (
            <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-teal-600 h-full transition-all duration-150"
                style={{ width: `${Math.max(8, progress)}%` }}
              />
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {dragOver ? t('Drop image here to upload…') : t(helperText)}
            </p>
          )}

          {error && <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">{error}</p>}
        </div>
      </div>

      {/* Full-size Preview Lightbox */}
      {lightboxOpen && hasPhoto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t(label ?? 'Image Preview')}
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-lg p-2">
              <img
                src={trimmedValue}
                alt={label ?? 'Preview'}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';

export interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'rounded';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const PALETTES = [
  'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-900/40 dark:text-teal-200 dark:border-teal-800',
  'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-200 dark:border-sky-800',
  'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-900/40 dark:text-indigo-200 dark:border-indigo-800',
  'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-800',
  'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-800',
  'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
];

export function getInitials(name?: string | null): string {
  const cleaned = String(name ?? '').trim();
  if (!cleaned) return '?';
  const stripped = cleaned.replace(/^(Dr\.?|Prof\.?|Mr\.?|Mrs\.?|Ms\.?)\s+/i, '');
  const parts = (stripped || cleaned).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function getPaletteIndex(name?: string | null): number {
  const s = String(name ?? 'user');
  let hash = 0;
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return hash % PALETTES.length;
}

export function Avatar({
  src,
  name,
  size = 'md',
  shape = 'circle',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const trimmedSrc = typeof src === 'string' ? src.trim() : '';
  const showImage = Boolean(trimmedSrc) && !failed;
  const shapeClass = shape === 'rounded' ? 'rounded-lg' : 'rounded-full';
  const initials = useMemo(() => getInitials(name), [name]);
  const paletteClass = useMemo(() => PALETTES[getPaletteIndex(name)], [name]);

  if (showImage) {
    return (
      <div
        className={`relative inline-flex shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 select-none ${SIZE_CLASSES[size]} ${shapeClass} ${className}`}
        title={name ?? undefined}
      >
        <img
          src={trimmedSrc}
          alt={name ? `${name} photo` : 'Photo'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden border font-semibold select-none ${SIZE_CLASSES[size]} ${shapeClass} ${paletteClass} ${className}`}
      title={name ?? undefined}
      aria-label={name ?? 'Avatar'}
    >
      {initials}
    </div>
  );
}

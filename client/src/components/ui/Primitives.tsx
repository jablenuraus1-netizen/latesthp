import React from 'react';
import { cn, humanizeBadgeText } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }
>(({ className, variant = 'primary', ...props }, ref) => {
  const styles = {
    primary: 'bg-[#7FD1C3] text-[#232A3F] hover:bg-[#6BC4B5] font-semibold shadow-sm',
    secondary:
      'border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#F6F3EC] dark:hover:bg-[#252D42]',
    ghost: 'text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#232A3F]/8 dark:hover:bg-[#EEF0F6]/10',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 font-semibold shadow-sm',
  };
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F3EC] dark:focus-visible:ring-offset-[#141824] disabled:opacity-50 disabled:pointer-events-none',
        styles[variant],
        className,
      )}
      {...props}
    />
  );
});
Button.displayName = 'Button';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-[20px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6]',
        className,
      )}
      {...props}
    />
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] placeholder:text-[#232A3F]/45 dark:placeholder:text-[#EEF0F6]/40 px-3.5 py-2 text-sm outline-none transition focus:border-[#7FD1C3] focus:ring-2 focus:ring-[#7FD1C3]/40',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#141824] text-[#232A3F] dark:text-[#EEF0F6] px-3.5 py-2 text-sm outline-none transition focus:border-[#7FD1C3] focus:ring-2 focus:ring-[#7FD1C3]/40',
        className,
      )}
      {...props}
    />
  ),
);
Select.displayName = 'Select';

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: 'emerald' | 'teal' | 'amber' | 'orange' | 'indigo' | 'rose' | 'blue' | 'neutral';
  className?: string;
}) {
  const { tn } = useLanguage();
  const map = {
    emerald: 'bg-[#CDEFE8] text-[#232A3F] border-[#7FD1C3]/60 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    teal: 'bg-[#7FD1C3]/25 text-[#232A3F] border-[#7FD1C3]/60 dark:bg-[#7FD1C3]/20 dark:text-[#7FD1C3] dark:border-[#7FD1C3]/40',
    amber: 'bg-[#FBEBB5] text-[#232A3F] border-amber-300/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    orange: 'bg-orange-100 text-[#232A3F] border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
    indigo: 'bg-[#CFE5F8] text-[#232A3F] border-sky-300/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    rose: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    blue: 'bg-[#CFE5F8] text-[#232A3F] border-sky-300/70 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    neutral: 'bg-[#F6F3EC] text-[#232A3F] border-[#232A3F]/15 dark:bg-[#141824] dark:text-[#EEF0F6] dark:border-[#EEF0F6]/15',
  };
  const content =
    typeof children === 'string'
      ? humanizeBadgeText(children)
      : typeof children === 'number'
        ? tn(children)
        : children;
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium', map[tone], className)}>
      {content}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-[#232A3F]/10 dark:bg-[#EEF0F6]/10', className)} />;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center">
          <p className="text-base font-semibold text-rose-600">Something went wrong loading this page.</p>
          <Button className="mt-4" onClick={() => window.location.reload()}>Reload Page</Button>
        </div>
      );
    }
    return this.props.children;
  }
}

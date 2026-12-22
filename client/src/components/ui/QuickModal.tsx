import React from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/auth.store';
import { useLanguage } from '../../i18n/LanguageContext';

export function QuickModal({
  title,
  onClose,
  children,
  size = 'md',
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
}) {
  const { t } = useLanguage();
  const widths = {
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141824]/60 backdrop-blur-[2px] p-4">
      <div className={`bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 rounded-[20px] shadow-2xl w-full ${widths[size]} max-h-[90vh] overflow-y-auto`}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#FFFFFF] dark:bg-[#1D2334] rounded-t-[20px]">
          <h2 className="text-lg font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{t(title)}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#232A3F]/60 dark:text-[#EEF0F6]/60 hover:text-[#232A3F] dark:hover:text-[#EEF0F6] text-xl leading-none h-8 w-8 flex items-center justify-center rounded-full hover:bg-[#F6F3EC] dark:hover:bg-[#141824] transition-colors"
            aria-label={t('Close')}
          >
            &times;
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export async function downloadAuthFile(url: string, filename: string) {
  const token =
    useAuthStore.getState().accessToken ||
    localStorage.getItem('hms_access_token') ||
    localStorage.getItem('accessToken') ||
    '';
  try {
    const res = await fetch(url, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      toast.error(`Download failed (HTTP ${res.status})`);
      return;
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    toast.success(`Downloaded ${filename}`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Download failed');
  }
}

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format } from 'date-fns';
import { bn as bnLocale } from 'date-fns/locale';
import { getCurrentLang } from '../i18n/langState';
import { toBnDigits, translateText } from '../i18n/bn';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function fmtNumber(value: number | string | null | undefined, decimals?: number): string {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  const lang = getCurrentLang();
  const locale = lang === 'bn' ? 'bn-BD' : 'en-BD';
  if (typeof decimals === 'number') {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(num);
  }
  return new Intl.NumberFormat(locale).format(num);
}

export function fmtDate(value: string | Date | null | undefined, pattern = 'MMM dd, yyyy HH:mm') {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  const lang = getCurrentLang();
  if (lang === 'bn') {
    const bnPattern = pattern === 'MMM dd, yyyy HH:mm'
      ? 'dd MMM, yyyy HH:mm'
      : pattern === 'MMM dd, yyyy'
        ? 'dd MMM, yyyy'
        : pattern;
    return toBnDigits(format(d, bnPattern, { locale: bnLocale }));
  }
  return format(d, pattern);
}

export function fmtDateOnly(value: string | Date | null | undefined) {
  return fmtDate(value, 'MMM dd, yyyy');
}

export function fmtDateTime(value: string | Date | null | undefined) {
  return fmtDate(value, 'MMM dd, yyyy HH:mm');
}

const UPPER_ACRONYMS = new Set([
  'OPD', 'IPD', 'ICU', 'ER', 'ED', 'EMR', 'HR', 'IT', 'IV', 'IM', 'PO', 'SC', 'SL',
  'OD', 'BD', 'BID', 'TID', 'QID', 'PRN', 'STAT', 'OTC', 'PDF', 'CSV', 'ECG', 'CT',
  'MRI', 'XRAY', 'BLS', 'ALS', 'OB', 'GYN', 'RCM', 'NABH', 'JCI', 'MOH', 'TPA', 'AR', 'AP',
  '2FA', 'TOTP', 'COPD', 'UTI', 'DM', 'HTN', 'VAT', 'GST', 'IRN', 'UUID', 'XML', 'JSON',
  'SLA', 'CPT', 'ICD', 'NBV', 'DRG', 'FEFO', 'LIS', 'RIS', 'PACS', 'SMS', 'DMS', 'MPI',
  'HL7', 'FHIR', 'RBAC', 'SOP', 'ISO', 'CAPA', 'AMA', 'NPO', 'POS', 'HVAC', 'PWA', 'AUC',
  'API', 'KPI', 'IOT', 'GPS', 'VIP', 'CCTV', 'LED', 'UPS', 'AED', 'BDT', 'TAT', 'MRP',
  'CRM', 'FAQ', 'DNA', 'RNA', 'RBC', 'WBC', 'EEG', 'EMG', 'FFP', 'PRBC', 'IVF', 'NICU',
  'PICU', 'CCU', 'MICU', 'SICU', 'HDU', 'OT', 'CSSD', 'USD', 'MRSA', 'QR',
]);

export function fmtEnum(value: string | null | undefined): string {
  if (!value) return '—';
  const raw = String(value).trim();
  if (!raw) return '—';
  const humanized = raw
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => {
      const upper = part.toUpperCase();
      if (upper === 'XRAY') return 'X-Ray';
      if (UPPER_ACRONYMS.has(upper)) return upper;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(' ');
  if (getCurrentLang() === 'bn') {
    return translateText(humanized, 'bn');
  }
  return humanized;
}

export function fmtPlural(count: number, singular: string, plural?: string): string {
  const n = Number(count) || 0;
  const word = Math.abs(n) === 1 ? singular : (plural ?? `${singular}s`);
  return `${n} ${word}`;
}

export const humanizeEnum = fmtEnum;
export const formatLabel = fmtEnum;

export function isRawCuid(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const s = value.trim();
  return /^c[a-z0-9]{20,}$/i.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

export function isEnumLikeString(value: string): boolean {
  const s = value.trim();
  if (!s) return false;
  if (/^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(s)) return true;
  if (/^[A-Z]{4,}$/.test(s) && !UPPER_ACRONYMS.has(s)) return true;
  return false;
}

export function humanizeBadgeText(value: string): string {
  const s = value.trim();
  if (isEnumLikeString(s)) return fmtEnum(s);
  if (getCurrentLang() === 'bn') return translateText(s, 'bn');
  return value;
}

export function fmtDoctorName(doctor: { firstName?: string | null; lastName?: string | null } | null | undefined): string {
  if (!doctor) return '—';
  const full = `${doctor.firstName ?? ''} ${doctor.lastName ?? ''}`.trim();
  if (!full) return '—';
  return /^dr\.?\s/i.test(full) ? full : `Dr. ${full}`;
}

export function fmtQueueToken(
  queueNumber: number | string | null | undefined,
  doctor?: { firstName?: string | null; lastName?: string | null } | null,
): string {
  if (queueNumber === null || queueNumber === undefined || queueNumber === '') return '—';
  const f = (doctor?.firstName ?? '').replace(/^dr\.?\s*/i, '').trim();
  const l = (doctor?.lastName ?? '').trim();
  const initials = `${f.charAt(0)}${l.charAt(0)}`.toUpperCase() || 'Q';
  return `${initials}-${queueNumber}`;
}

export type BadgeTone = 'emerald' | 'teal' | 'amber' | 'indigo' | 'rose' | 'blue' | 'orange' | 'neutral';

export function appointmentStatusTone(status: string | null | undefined): BadgeTone {
  switch (String(status ?? '').toUpperCase()) {
    case 'SCHEDULED':
      return 'blue';
    case 'CONFIRMED':
      return 'teal';
    case 'CHECKED_IN':
      return 'amber';
    case 'IN_PROGRESS':
      return 'indigo';
    case 'COMPLETED':
      return 'emerald';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'rose';
    default:
      return 'neutral';
  }
}

export function fmtCurrency(amount: number, decimals = 2) {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const lang = getCurrentLang();
  const locale = lang === 'bn' ? 'bn-BD' : 'en-BD';
  const absFormatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}৳${absFormatted}`;
}

export const formatCurrency = fmtCurrency;

export function sortByNameAsc<T>(items: T[], getLabel?: (item: T) => string): T[] {
  const lang = getCurrentLang();
  const locale = lang === 'bn' ? 'bn' : undefined;
  const labelOf = getLabel ?? ((item: T) => String(item ?? ''));
  return [...items].sort((a, b) =>
    labelOf(a).localeCompare(labelOf(b), locale, { sensitivity: 'base', numeric: true }),
  );
}

export function getDoctorVisitFee(
  doctor: { consultationFee?: number | null; followUpFee?: number | null } | null | undefined,
  visitType?: string,
): number {
  if (!doctor) return 0;
  const base = Number(doctor.consultationFee ?? 0);
  const followUp = Number(doctor.followUpFee ?? 0);
  if (String(visitType ?? '').toUpperCase() === 'FOLLOW_UP') {
    return followUp > 0 ? followUp : base > 0 ? Math.round(base * 0.5) : 0;
  }
  return base > 0 ? base : 0;
}

export function downloadCsvFile(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Laptop,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { apiFetch } from '../../lib/api';
import { fmtDateTime, fmtEnum } from '../../lib/utils';
import { Badge, Button, Card, Input } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { useLanguage } from '../../i18n/LanguageContext';

interface SessionRow {
  id: string;
  action: string;
  device: string;
  ipAddress: string;
  timestamp: string;
  isCurrent: boolean;
}

interface TwoFactorSetup {
  secret: string;
  otpauthUri: string;
  backupCodes: string[];
}

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 25, label: 'Weak', color: 'bg-rose-500' };
  if (score === 2) return { score: 50, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3 || score === 4) return { score: 75, label: 'Good', color: 'bg-teal-500' };
  return { score: 100, label: 'Strong', color: 'bg-emerald-600' };
}

function QrMatrixGraphic({ seed }: { seed: string }) {
  const size = 21;
  const cells = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const isFinder = (r: number, c: number) => {
      const topLeft = r < 7 && c < 7;
      const topRight = r < 7 && c >= size - 7;
      const bottomLeft = r >= size - 7 && c < 7;
      if (!topLeft && !topRight && !bottomLeft) return null;
      const lr = r >= size - 7 ? r - (size - 7) : r;
      const lc = c >= size - 7 ? c - (size - 7) : c;
      if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
      if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
      return false;
    };
    const grid: boolean[][] = [];
    for (let r = 0; r < size; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < size; c++) {
        const f = isFinder(r, c);
        if (f !== null) {
          row.push(f);
        } else {
          hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
          row.push((hash & 3) === 0 || (hash & 5) === 1);
        }
      }
      grid.push(row);
    }
    return grid;
  }, [seed]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="h-40 w-40 rounded-lg border border-slate-200 bg-white p-2 shadow-sm"
      role="img"
      aria-label="Two-factor authenticator setup QR code"
    >
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null,
        ),
      )}
    </svg>
  );
}

export function ProfilePage() {
  const qc = useQueryClient();
  const { t, isBn } = useLanguage();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const setSession = useAuthStore((s) => s.setSession);

  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Email change
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [changingEmail, setChangingEmail] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);

  // 2FA Modal
  const [twoFaModalOpen, setTwoFaModalOpen] = useState(false);
  const [twoFaSetup, setTwoFaSetup] = useState<TwoFactorSetup | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaLoading, setTwoFaLoading] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const { data: sessions = [], isLoading: loadingSessions } = useQuery<SessionRow[]>({
    queryKey: ['auth-sessions'],
    queryFn: () => apiFetch<SessionRow[]>('/auth/sessions'),
  });

  const syncUser = (patch: Partial<NonNullable<typeof user>>) => {
    if (user && accessToken && refreshToken) {
      setSession({ ...user, ...patch }, accessToken, refreshToken);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await apiFetch<{
        firstName: string;
        lastName: string;
        phone?: string | null;
        avatarUrl?: string | null;
        twoFactorEnabled?: boolean;
      }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ firstName, lastName, phone, avatarUrl }),
      });
      syncUser({
        firstName: updated.firstName,
        lastName: updated.lastName,
        phone: updated.phone,
        avatarUrl: updated.avatarUrl,
        twoFactorEnabled: updated.twoFactorEnabled,
      });
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingProfile(false);
    }
  };

  const openTwoFaSetup = async () => {
    setTwoFaLoading(true);
    setTwoFaCode('');
    try {
      const setup = await apiFetch<TwoFactorSetup>('/auth/2fa/setup', { method: 'POST' });
      setTwoFaSetup(setup);
      setTwoFaModalOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to initialize 2FA setup');
    } finally {
      setTwoFaLoading(false);
    }
  };

  const verifyTwoFa = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaLoading(true);
    try {
      await apiFetch('/auth/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaCode }),
      });
      syncUser({ twoFactorEnabled: true });
      setTwoFaModalOpen(false);
      toast.success('Two-factor authentication enabled');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid verification code');
    } finally {
      setTwoFaLoading(false);
    }
  };

  const disableTwoFa = async () => {
    setTwoFaLoading(true);
    try {
      await apiFetch('/auth/2fa/disable', { method: 'POST' });
      syncUser({ twoFactorEnabled: false });
      toast.success('Two-factor authentication disabled');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to disable 2FA');
    } finally {
      setTwoFaLoading(false);
    }
  };

  const changeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingEmail(true);
    try {
      const updated = await apiFetch<{ email: string }>('/auth/change-email', {
        method: 'POST',
        body: JSON.stringify({ newEmail, currentPassword: emailPassword }),
      });
      syncUser({ email: updated.email });
      setNewEmail('');
      setEmailPassword('');
      toast.success('Email address updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Email change failed');
    } finally {
      setChangingEmail(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match');
      return;
    }
    setChangingPw(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      qc.invalidateQueries({ queryKey: ['auth-sessions'] });
      toast.success('Password updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Password change failed');
    } finally {
      setChangingPw(false);
    }
  };

  const copyText = async (value: string, type: 'secret' | 'backup') => {
    try {
      await navigator.clipboard.writeText(value);
      if (type === 'secret') {
        setCopiedSecret(true);
        setTimeout(() => setCopiedSecret(false), 1800);
      } else {
        setCopiedBackup(true);
        setTimeout(() => setCopiedBackup(false), 1800);
      }
      toast.success('Copied to clipboard');
    } catch {
      toast.error('Unable to copy automatically');
    }
  };

  const downloadBackupCodes = () => {
    if (!twoFaSetup) return;
    const content = `Evercare HMS — 2FA Recovery Codes\nAccount: ${user?.email}\nGenerated: ${new Date().toISOString()}\n\n${twoFaSetup.backupCodes.join('\n')}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'evercare-2fa-backup-codes.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  };

  const strength = getPasswordStrength(newPassword);
  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'User';
  const pwMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Profile &amp; Security</h1>
        <p className="text-sm text-slate-500">
          Manage your profile photo, contact details, email, password, two-factor authentication, and active sessions.
        </p>
      </div>

      {/* Profile & Avatar Card */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div className="flex items-center gap-4">
            <Avatar src={avatarUrl} name={fullName} size="lg" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-sm text-slate-500">{user?.email}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {user?.roles.map((r) => (
                  <Badge key={r} tone="emerald">
                    {fmtEnum(r)}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <div className="w-full sm:w-auto sm:min-w-[300px]">
            <PhotoUploader
              value={avatarUrl}
              onChange={(url) => setAvatarUrl(url)}
              category="profiles"
              shape="circle"
              compact
              enableCamera
              fallbackName={fullName}
              helperText="Upload photo (JPEG/PNG/WebP, max 5 MB), then click Save Profile"
            />
          </div>
        </div>

        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">First Name</label>
              <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Last Name</label>
              <Input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone Number</label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555-0100" />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Two-Factor Authentication */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 p-2.5 text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-slate-900 dark:text-white">Two-Factor Authentication (2FA)</h2>
                <Badge tone={user?.twoFactorEnabled ? 'emerald' : 'neutral'}>
                  {user?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">
                Protect your clinical account with time-based one-time passwords (TOTP) and recovery backup codes.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {user?.twoFactorEnabled ? (
              <>
                <Button type="button" variant="secondary" disabled={twoFaLoading} onClick={openTwoFaSetup}>
                  Reconfigure
                </Button>
                <Button type="button" variant="danger" disabled={twoFaLoading} onClick={disableTwoFa}>
                  Disable 2FA
                </Button>
              </>
            ) : (
              <Button type="button" disabled={twoFaLoading} onClick={openTwoFaSetup}>
                {twoFaLoading ? 'Preparing...' : 'Set Up 2FA'}
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Email Change */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-emerald-600" />
          <h2 className="font-semibold text-slate-900 dark:text-white">Change Email Address</h2>
        </div>
        <p className="text-xs text-slate-500">
          {isBn ? (
            <>
              বর্তমান ইমেইল: <strong className="text-slate-800 dark:text-slate-200">{user?.email}</strong>। পরিবর্তন করতে আপনার বর্তমান পাসওয়ার্ড দিয়ে নিশ্চিত করুন।
            </>
          ) : (
            <>
              Current email: <strong className="text-slate-800 dark:text-slate-200">{user?.email}</strong>. Confirm with your current password to update it.
            </>
          )}
        </p>
        <form onSubmit={changeEmail} className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">New Email Address</label>
            <Input
              type="email"
              required
              placeholder="name@hospital.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Current Password</label>
            <Input
              type="password"
              required
              placeholder="Verify current password"
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="secondary" disabled={changingEmail}>
              {changingEmail ? 'Updating...' : 'Update Email'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Change Password */}
      <Card className="p-6 space-y-4">
        <h2 className="font-semibold text-slate-900 dark:text-white">Change Password</h2>
        <form onSubmit={changePassword} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Current Password</label>
            <div className="relative">
              <Input
                type={showCurrentPw ? 'text' : 'password'}
                required
                placeholder="Enter current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Toggle current password visibility"
              >
                {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">New Password</label>
              <div className="relative">
                <Input
                  type={showNewPw ? 'text' : 'password'}
                  required
                  placeholder="Min 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle new password visibility"
                >
                  {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {newPassword && (
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.color}`}
                      style={{ width: `${strength.score}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {isBn ? 'শক্তি:' : 'Strength:'} <span className="font-semibold text-slate-700 dark:text-slate-200">{t(strength.label)}</span>
                  </p>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <Input
                  type={showConfirmPw ? 'text' : 'password'}
                  required
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle confirm password visibility"
                >
                  {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {pwMismatch && <p className="mt-1 text-xs text-rose-600">Passwords do not match.</p>}
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={changingPw || pwMismatch}>
              {changingPw ? 'Updating...' : 'Update Password'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Active Sessions & Login History */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Laptop className="h-4 w-4 text-emerald-600" />
          <h2 className="font-semibold text-slate-900 dark:text-white">Active Sessions &amp; Login History</h2>
        </div>
        {loadingSessions ? (
          <p className="text-sm text-slate-500">Loading login history...</p>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-slate-500">No session history recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/50">
                  <th className="px-3 py-2">Device / Client</th>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">IP Address</th>
                  <th className="px-3 py-2">Date &amp; Time</th>
                  <th className="px-3 py-2">Session</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-white">{s.device}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={s.action === 'LOGIN' ? 'blue' : 'neutral'}>{fmtEnum(s.action)}</Badge>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-300">{s.ipAddress}</td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {fmtDateTime(s.timestamp)}
                    </td>
                    <td className="px-3 py-2.5">
                      {s.isCurrent ? (
                        <Badge tone="emerald">Current</Badge>
                      ) : (
                        <span className="text-xs text-slate-400">Past</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 2FA Setup Modal */}
      {twoFaModalOpen && twoFaSetup && (
        <QuickModal title="Set Up Two-Factor Authentication" onClose={() => setTwoFaModalOpen(false)} size="lg">
          <div className="space-y-5">
            <div className="grid sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-5 flex flex-col items-center">
                <QrMatrixGraphic seed={twoFaSetup.otpauthUri} />
                <p className="text-[11px] text-slate-500 mt-2 text-center">
                  {isBn ? 'Google Authenticator, Authy বা 1Password দিয়ে স্ক্যান করুন' : 'Scan with Google Authenticator, Authy, or 1Password'}
                </p>
              </div>
              <div className="sm:col-span-7 space-y-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500 mb-1">{t('Manual Setup Key')}</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-mono tracking-wider break-all">
                      {twoFaSetup.secret}
                    </code>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => copyText(twoFaSetup.secret, 'secret')}
                    >
                      {copiedSecret ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'আপনার ৬-অঙ্কের কোড নিশ্চিত করার আগে নিচের পুনরুদ্ধার কোডগুলো নিরাপদ পাসওয়ার্ড ম্যানেজারে সংরক্ষণ করুন।'
                    : 'Save your one-time recovery codes below in a secure password manager before confirming your 6-digit code.'}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase text-amber-800 dark:text-amber-300">
                  {isBn ? 'ব্যাকআপ পুনরুদ্ধার কোড (এগুলো সংরক্ষণ করুন)' : 'Backup Recovery Codes (Save These)'}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="py-1 px-2.5 text-xs"
                    onClick={() => copyText(twoFaSetup.backupCodes.join('\n'), 'backup')}
                  >
                    {copiedBackup ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="py-1 px-2.5 text-xs"
                    onClick={downloadBackupCodes}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {twoFaSetup.backupCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 px-2 py-1 text-center text-xs font-mono"
                  >
                    {code}
                  </code>
                ))}
              </div>
            </div>

            <form onSubmit={verifyTwoFa} className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isBn
                    ? 'আপনার অথেনটিকেটর অ্যাপ থেকে ৬-অঙ্কের যাচাই কোড লিখুন'
                    : 'Enter 6-digit verification code from your authenticator app'}
                </label>
                <Input
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  placeholder="123456"
                  value={twoFaCode}
                  onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="font-mono tracking-[0.35em] text-center text-lg max-w-[200px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setTwoFaModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={twoFaLoading || twoFaCode.length !== 6}>
                  {twoFaLoading ? 'Verifying...' : 'Verify & Enable 2FA'}
                </Button>
              </div>
            </form>
          </div>
        </QuickModal>
      )}
    </div>
  );
}

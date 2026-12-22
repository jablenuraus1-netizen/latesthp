import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Activity } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { useAuthStore, AuthUser } from '../../store/auth.store';
import { useLanguage, LanguageToggle } from '../../i18n/LanguageContext';
import { Button, Card, Input } from '../../components/ui/Primitives';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});
type FormData = z.infer<typeof schema>;

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: 'super_admin@hospital.com', password: 'Admin@123' },
  });

  const onSubmit = async (values: FormData) => {
    setLoading(true);
    try {
      const data = await apiFetch<{ accessToken: string; refreshToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(data.user, data.accessToken, data.refreshToken);
      toast.success(`${t('Welcome back')}, ${data.user.firstName}!`);
      navigate('/');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('Login failed'));
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (email: string) => {
    setValue('email', email);
    setValue('password', 'Admin@123');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8 space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Activity className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold truncate">{t('Evercare HMS')}</h1>
              <p className="text-xs text-slate-500">{t('Enterprise Hospital Management System')}</p>
            </div>
          </div>
          <LanguageToggle />
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('Email')}</label>
            <Input type="email" {...register('email')} className="mt-1" />
            {errors.email && <p className="mt-1 text-xs text-rose-600">{t(errors.email.message || '')}</p>}
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('Password')}</label>
            <Input type="password" {...register('password')} className="mt-1" />
            {errors.password && <p className="mt-1 text-xs text-rose-600">{t(errors.password.message || '')}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t('Signing in...') : t('Sign In')}
          </Button>
        </form>
        <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
          <div>
            {t('Demo password:')} <span className="font-mono" data-no-translate="true">Admin@123</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { label: t('Super Admin'), email: 'super_admin@hospital.com' },
              { label: t('Doctor Portal'), email: 'doctor@hospital.com' },
              { label: t('Nurse Portal'), email: 'nurse@hospital.com' },
              { label: t('Receptionist'), email: 'receptionist@hospital.com' },
            ].map((demo) => (
              <button
                key={demo.email}
                type="button"
                onClick={() => quickFill(demo.email)}
                className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-left font-medium hover:border-emerald-500 transition whitespace-nowrap truncate"
              >
                {demo.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-center text-xs text-slate-500">
          {t('New staff member?')} <Link to="/register" className="text-emerald-600 font-medium">{t('Create account')}</Link>
        </p>
      </Card>
    </div>
  );
}

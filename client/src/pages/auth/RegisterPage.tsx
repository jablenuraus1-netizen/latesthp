import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { useLanguage, LanguageToggle } from '../../i18n/LanguageContext';
import { Button, Card, Input } from '../../components/ui/Primitives';

const schema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8, 'Minimum 8 characters'),
});
type FormData = z.infer<typeof schema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormData) => {
    setLoading(true);
    try {
      await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(values) });
      toast.success(t('Account created! Please sign in.'));
      navigate('/login');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">{t('Staff Registration')}</h1>
          <LanguageToggle />
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium">{t('First Name')}</label><Input {...register('firstName')} /></div>
            <div><label className="text-xs font-medium">{t('Last Name')}</label><Input {...register('lastName')} /></div>
          </div>
          <div><label className="text-xs font-medium">{t('Email')}</label><Input type="email" {...register('email')} /></div>
          <div><label className="text-xs font-medium">{t('Phone')}</label><Input {...register('phone')} /></div>
          <div>
            <label className="text-xs font-medium">{t('Password')}</label>
            <Input type="password" {...register('password')} />
            {errors.password && <p className="text-xs text-rose-600 mt-1">{t(errors.password.message || '')}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={loading}>{loading ? t('Creating...') : t('Register')}</Button>
        </form>
        <p className="text-center text-xs text-slate-500">
          {t('Already have an account?')} <Link to="/login" className="text-emerald-600 font-medium">{t('Sign in')}</Link>
        </p>
      </Card>
    </div>
  );
}

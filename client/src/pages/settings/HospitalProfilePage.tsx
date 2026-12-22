import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Globe, Phone, RefreshCw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Button, Card, Input } from '../../components/ui/Primitives';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { useLanguage } from '../../i18n/LanguageContext';

export function HospitalProfilePage() {
  const qc = useQueryClient();
  const { t, isBn } = useLanguage();

  const [form, setForm] = useState({
    hospitalNameEn: 'Evercare Hospital Dhaka',
    hospitalNameBn: 'এভারকেয়ার হসপিটাল ঢাকা',
    tagline: 'Comprehensive Tertiary Healthcare & Research',
    logoUrl: '',
    address: 'Plot 81, Block E, Bashundhara R/A',
    city: 'Dhaka',
    district: 'Dhaka',
    postalCode: '1229',
    country: 'Bangladesh',
    primaryPhone: '+880 2 8431661',
    secondaryPhone: '+880 9666 771122',
    emergencyHotline: '10668',
    ambulanceHotline: '+880 1999 888777',
    email: 'info@evercarebd.com',
    website: 'https://www.evercarebd.com',
    socialLink: 'https://facebook.com/evercarebd',
    licenseNo: 'DGHS-10892-BD',
    tinBinNo: 'BIN-000492817-0101',
    opdHours: 'Sat-Thu: 8:00 AM - 9:00 PM',
    emergencyHours: '24/7 Emergency & Trauma Care',
    visitingHours: '4:00 PM - 7:00 PM Daily',
    footerDisclaimer: 'This is a computer-generated clinical document from Evercare HMS. Valid with official hospital seal and authorized signature.',
  });

  const { data, isLoading, refetch } = useQuery<any>({
    queryKey: ['hospital-profile'],
    queryFn: () => apiFetch('/system/hospital-profile'),
  });

  useEffect(() => {
    if (data) {
      setForm((prev) => ({ ...prev, ...data }));
    }
  }, [data]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/system/hospital-profile', {
      method: 'PUT',
      body: JSON.stringify(form),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hospital-profile'] });
      toast.success(t('Hospital profile & branding saved successfully.'));
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save hospital profile'),
  });

  if (isLoading) {
    return <Card className="p-8 text-center text-sm text-slate-500">Loading hospital profile...</Card>;
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Building2 className="h-6 w-6 text-emerald-600" />
            {isBn ? 'হাসপাতালের প্রোফাইল ও ব্র্যান্ডিং' : 'Hospital Profile & Branding'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isBn
              ? 'প্রেসক্রিপশন, ইনভয়েস, ল্যাব রিপোর্ট এবং হেডার ব্র্যান্ডিংয়ে ব্যবহৃত প্রাতিষ্ঠানিক তথ্য কনফিগার করুন।'
              : 'Configure official institution details displayed on prescriptions, invoices, lab reports, and header branding.'}
          </p>
        </div>
        <Button variant="secondary" onClick={() => refetch()} className="whitespace-nowrap shrink-0">
          <RefreshCw className="h-4 w-4" /> {t('Refresh')}
        </Button>
      </div>

      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
        {/* Branding & Logo */}
        <Card className="p-5 space-y-4">
          <h2 className="font-semibold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="h-4 w-4 text-indigo-600" /> {t('Logo & Identity')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">{t('Hospital Logo')}</label>
              <PhotoUploader
                category="visitors"
                label="Hospital Emblem / Logo"
                shape="rounded"
                value={form.logoUrl}
                onChange={(url) => setForm((f) => ({ ...f, logoUrl: url ?? '' }))}
              />
            </div>
            <div className="md:col-span-2 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Hospital Name (English)')}</label>
                <Input required value={form.hospitalNameEn} onChange={(e) => setForm({ ...form, hospitalNameEn: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Hospital Name (Bangla / বাংলা)')}</label>
                <Input required value={form.hospitalNameBn} onChange={(e) => setForm({ ...form, hospitalNameBn: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Tagline / Subtitle')}</label>
                <Input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} />
              </div>
            </div>
          </div>
        </Card>

        {/* Address & Contact */}
        <Card className="p-5 space-y-4">
          <h2 className="font-semibold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Phone className="h-4 w-4 text-emerald-600" /> {t('Address & Contact Hotlines')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Street Address')}</label>
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('City')}</label>
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('District')}</label>
              <Input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Postal Code')}</label>
              <Input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Country')}</label>
              <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Primary Phone')}</label>
              <Input value={form.primaryPhone} onChange={(e) => setForm({ ...form, primaryPhone: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Secondary Phone')}</label>
              <Input value={form.secondaryPhone} onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Emergency Hotline')}</label>
              <Input value={form.emergencyHotline} onChange={(e) => setForm({ ...form, emergencyHotline: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Ambulance Hotline')}</label>
              <Input value={form.ambulanceHotline} onChange={(e) => setForm({ ...form, ambulanceHotline: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Email Address')}</label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Official Website')}</label>
              <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </div>
          </div>
        </Card>

        {/* Licenses & Operating Hours */}
        <Card className="p-5 space-y-4">
          <h2 className="font-semibold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600" /> {t('Licenses, VAT & Operating Hours')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('License / Registration No. (DGHS/BMDC)')}</label>
              <Input value={form.licenseNo} onChange={(e) => setForm({ ...form, licenseNo: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('TIN / BIN (VAT) Number')}</label>
              <Input value={form.tinBinNo} onChange={(e) => setForm({ ...form, tinBinNo: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('OPD Hours')}</label>
              <Input value={form.opdHours} onChange={(e) => setForm({ ...form, opdHours: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Emergency Hours')}</label>
              <Input value={form.emergencyHours} onChange={(e) => setForm({ ...form, emergencyHours: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Visiting Hours')}</label>
              <Input value={form.visitingHours} onChange={(e) => setForm({ ...form, visitingHours: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('Footer Disclaimer / Print Note')}</label>
              <textarea
                rows={3}
                value={form.footerDisclaimer}
                onChange={(e) => setForm({ ...form, footerDisclaimer: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </Card>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="submit" disabled={saveMut.isPending} className="px-6 py-2.5">
            <Check className="h-4 w-4" /> {saveMut.isPending ? t('Saving...') : t('Save Hospital Profile')}
          </Button>
        </div>
      </form>
    </div>
  );
}

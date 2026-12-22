import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { CrudModulePage } from '../../components/ui/CrudModule';
import { CRUD_MODULES } from '../../lib/crudSchemas';
import { SmartDataView } from '../../components/ui/SmartDataView';
import { RcmPage } from '../finance/RcmPage';
import { ArApPage } from '../finance/ArApPage';
import { CostBudgetingPage } from '../finance/CostBudgetingPage';
import { FixedAssetsPage } from '../finance/FixedAssetsPage';
import { TaxCompliancePage } from '../finance/TaxCompliancePage';
import { PayerContractsPage } from '../finance/PayerContractsPage';
import { RecruitmentPage } from '../workforce/RecruitmentPage';
import { TrainingPage } from '../workforce/TrainingPage';
import { CredentialingPage } from '../workforce/CredentialingPage';
import { WorkforceAnalyticsPage } from '../workforce/WorkforceAnalyticsPage';
import { QualityPage } from '../governance/QualityPage';
import { ConsentsPage } from '../governance/ConsentsPage';
import { GrievancesPage } from '../governance/GrievancesPage';
import { ClinicalAuditPage } from '../governance/ClinicalAuditPage';
import { StatutoryPage } from '../governance/StatutoryPage';
import { InteropPage } from '../interop/InteropPage';
import { MpiPage } from '../interop/MpiPage';
import { DmsPage } from '../interop/DmsPage';
import { MobilePwaPage } from '../interop/MobilePwaPage';
import { AiPlatformPage } from '../interop/AiPlatformPage';
import { IotPage } from '../interop/IotPage';
import { CrmPage } from '../engagement/CrmPage';
import { PatientEducationPage } from '../engagement/PatientEducationPage';
import { ReferralsPage } from '../engagement/ReferralsPage';
import { HealthPackagesPage } from '../engagement/HealthPackagesPage';

export function EnterprisePage({ title, endpoint, subtitle }: {
  title: string; endpoint: string; subtitle: string; pdfAction?: unknown;
}) {
  if (endpoint === 'rcm') return <RcmPage />;
  if (endpoint === 'ar-ap') return <ArApPage />;
  if (endpoint === 'cost-accounting') return <CostBudgetingPage />;
  if (endpoint === 'fixed-assets') return <FixedAssetsPage />;
  if (endpoint === 'tax-compliance') return <TaxCompliancePage />;
  if (endpoint === 'payer-contracts') return <PayerContractsPage />;
  if (endpoint === 'recruitment') return <RecruitmentPage />;
  if (endpoint === 'training') return <TrainingPage />;
  if (endpoint === 'credentialing') return <CredentialingPage />;
  if (endpoint === 'workforce-analytics') return <WorkforceAnalyticsPage />;
  if (endpoint === 'quality') return <QualityPage />;
  if (endpoint === 'consents') return <ConsentsPage />;
  if (endpoint === 'grievances') return <GrievancesPage />;
  if (endpoint === 'clinical-audit') return <ClinicalAuditPage />;
  if (endpoint === 'statutory') return <StatutoryPage />;
  if (endpoint === 'interop') return <InteropPage />;
  if (endpoint === 'mpi') return <MpiPage />;
  if (endpoint === 'dms') return <DmsPage />;
  if (endpoint === 'mobile-pwa') return <MobilePwaPage />;
  if (endpoint === 'ai-platform') return <AiPlatformPage />;
  if (endpoint === 'iot') return <IotPage />;
  if (endpoint === 'crm') return <CrmPage />;
  if (endpoint === 'patient-education') return <PatientEducationPage />;
  if (endpoint === 'referrals') return <ReferralsPage />;
  if (endpoint === 'health-packages') return <HealthPackagesPage />;

  const cfg = CRUD_MODULES[endpoint];
  if (cfg) {
    return <CrudModulePage title={cfg.title} subtitle={cfg.subtitle} resources={cfg.resources} />;
  }
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['enterprise', endpoint],
    queryFn: () => apiFetch<unknown>(`/enterprise/${endpoint}`),
  });
  return (
    <SmartDataView
      title={title}
      subtitle={subtitle}
      data={data}
      isLoading={isLoading}
      isError={isError}
      onRefresh={() => { refetch(); }}
      badgeLabel="Enterprise"
    />
  );
}

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { CrudModulePage } from '../../components/ui/CrudModule';
import { CRUD_MODULES } from '../../lib/crudSchemas';
import { SmartDataView } from '../../components/ui/SmartDataView';
import { CpoePage } from './CpoePage';
import { CdssPage } from './CdssPage';
import { RisPacsPage } from './RisPacsPage';
import { LisQcPage } from './LisQcPage';
import { BiomedicalPage } from './BiomedicalPage';
import { CodingPage } from './CodingPage';
import { FacilityPage } from './FacilityPage';
import { TransportPage } from './TransportPage';
import { CafeteriaPage } from './CafeteriaPage';
import { ParkingPage } from './ParkingPage';

export function OperationsPage({ title, endpoint, subtitle }: {
  title: string; endpoint: string; subtitle: string; pdfAction?: unknown;
}) {
  if (endpoint === 'cpoe') return <CpoePage />;
  if (endpoint === 'cdss') return <CdssPage />;
  if (endpoint === 'ris-pacs') return <RisPacsPage />;
  if (endpoint === 'lis-qc') return <LisQcPage />;
  if (endpoint === 'biomedical') return <BiomedicalPage />;
  if (endpoint === 'coding') return <CodingPage />;
  if (endpoint === 'facility') return <FacilityPage />;
  if (endpoint === 'transport') return <TransportPage />;
  if (endpoint === 'cafeteria') return <CafeteriaPage />;
  if (endpoint === 'parking') return <ParkingPage />;

  const cfg = CRUD_MODULES[endpoint];
  if (cfg) {
    return <CrudModulePage title={cfg.title} subtitle={cfg.subtitle} resources={cfg.resources} />;
  }
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['ops', endpoint],
    queryFn: () => apiFetch<unknown>(`/ops/${endpoint}`),
  });
  return (
    <SmartDataView
      title={title}
      subtitle={subtitle}
      data={data}
      isLoading={isLoading}
      isError={isError}
      onRefresh={() => { refetch(); }}
      badgeLabel="Operations"
    />
  );
}

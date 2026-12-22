import React from 'react';
import { CrudModulePage } from '../../components/ui/CrudModule';
import { CRUD_MODULES } from '../../lib/crudSchemas';
import { IcuPage } from './IcuPage';
import { NursingPage } from './NursingPage';
import { BloodBankPage } from './BloodBankPage';
import { DialysisPage } from './DialysisPage';
import { OncologyPage } from './OncologyPage';
import { MaternityPage } from './MaternityPage';
import { DentalPage } from './DentalPage';
import { OphthalmologyPage } from './OphthalmologyPage';
import { PhysioPage } from './PhysioPage';
import { DietaryPage } from './DietaryPage';
import { EndoscopyPage } from './EndoscopyPage';
import { CardiologyPage } from './CardiologyPage';

export function SpecialtyPage({ endpoint }: { title: string; endpoint: string; subtitle: string }) {
  if (endpoint === 'icu') return <IcuPage />;
  if (endpoint === 'nursing') return <NursingPage />;
  if (endpoint === 'blood-bank') return <BloodBankPage />;
  if (endpoint === 'dialysis') return <DialysisPage />;
  if (endpoint === 'oncology') return <OncologyPage />;
  if (endpoint === 'maternity') return <MaternityPage />;
  if (endpoint === 'dental') return <DentalPage />;
  if (endpoint === 'ophthalmology') return <OphthalmologyPage />;
  if (endpoint === 'physio') return <PhysioPage />;
  if (endpoint === 'dietary') return <DietaryPage />;
  if (endpoint === 'endoscopy') return <EndoscopyPage />;
  if (endpoint === 'cardiology') return <CardiologyPage />;

  const cfg = CRUD_MODULES[endpoint];
  if (!cfg) return <div className="p-6 text-sm text-slate-500">Module config not found: {endpoint}</div>;
  return <CrudModulePage title={cfg.title} subtitle={cfg.subtitle} resources={cfg.resources} />;
}

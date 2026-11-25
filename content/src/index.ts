import academiesJson from '../catalog/academies.json';
import instrumentsJson from '../catalog/instruments.json';
import pathwaysJson from '../catalog/pathways.json';

export interface Localized {
  en: string;
  am: string;
}

export type AcademyId = 'mezmur' | 'kebero' | 'tsenatsil' | 'begena' | 'krar';
export type InstrumentId = 'voice' | 'kebero' | 'tsenatsil' | 'begena' | 'krar';
export type CurriculumStatus = 'pending-instructor-review' | 'in-review' | 'published';

export interface Academy {
  id: AcademyId;
  order: number;
  instrumentId: InstrumentId;
  name: Localized & { native: string };
  tagline: Localized;
  focusAreas: Localized[];
  levels: string[];
  lessonsPlannedPhase: number;
  practicePlannedPhase: number;
  curriculumStatus: CurriculumStatus;
}

export interface TuningProfileRef {
  id: string;
  qenet: string | null;
  status: string;
  note?: string;
}

export interface Instrument {
  id: InstrumentId;
  family: string;
  name: Localized;
  description?: Localized;
  strings?: number;
  analysis: string[];
  tuningProfiles: TuningProfileRef[];
}

export interface PathwayStep {
  id: string;
  route: string;
  availableInPhase: number;
}

export interface Pathway {
  id: string;
  audience: string;
  name: Localized;
  summary: Localized;
  steps: PathwayStep[];
}

export const academies = (academiesJson.academies as Academy[]).slice().sort((a, b) => a.order - b.order);
export const instruments = instrumentsJson.instruments as Instrument[];
export const pathways = pathwaysJson.pathways as Pathway[];

export function getAcademy(id: string): Academy | undefined {
  return academies.find((a) => a.id === id);
}

export function getInstrument(id: string): Instrument | undefined {
  return instruments.find((i) => i.id === id);
}

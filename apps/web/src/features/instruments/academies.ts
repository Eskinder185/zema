import type { InstrumentId } from '@zema/music-engine';

export const INSTRUMENT_ACADEMIES: InstrumentId[] = ['kebero', 'tsenatsil', 'begena', 'krar'];
export const isInstrumentAcademy = (id: string): id is InstrumentId => (INSTRUMENT_ACADEMIES as string[]).includes(id);

/**
 * Ethiopian modal systems.
 *
 * IMPORTANT — cultural accuracy:
 *  - Qenet (ቅኝት) intervals below are the widely published 12-TET
 *    *approximations*. Real performance practice uses intervals that deviate
 *    from equal temperament and varies by region, performer and instrument.
 *    Evaluation code must therefore use generous, mode-aware tolerances and
 *    must never mark a learner "wrong" purely for deviating from 12-TET.
 *  - The liturgical zema modes of St. Yared (Ge'ez, Ezel, Araray) are NOT
 *    encoded as interval sets. Their definition requires review by qualified
 *    church musicians (e.g. a merigeta / memhir) and is tracked as content
 *    work in CONTENT_POLICY.md.
 */

export type ReviewStatus = 'approximation-published' | 'requires-expert-definition' | 'expert-reviewed';

export interface Qenet {
  id: 'tezeta-major' | 'tezeta-minor' | 'bati-major' | 'bati-minor' | 'ambassel' | 'anchihoye';
  name: { en: string; am: string };
  /** Semitone offsets from the tonic (12-TET approximation). */
  semitones: readonly number[];
  reviewStatus: ReviewStatus;
}

export const QENETS: readonly Qenet[] = [
  { id: 'tezeta-major', name: { en: 'Tezeta (major)', am: 'ትዝታ (ሜጀር)' }, semitones: [0, 2, 4, 7, 9], reviewStatus: 'approximation-published' },
  { id: 'tezeta-minor', name: { en: 'Tezeta (minor)', am: 'ትዝታ (ማይነር)' }, semitones: [0, 2, 3, 7, 8], reviewStatus: 'approximation-published' },
  { id: 'bati-major', name: { en: 'Bati (major)', am: 'ባቲ (ሜጀር)' }, semitones: [0, 4, 5, 7, 11], reviewStatus: 'approximation-published' },
  { id: 'bati-minor', name: { en: 'Bati (minor)', am: 'ባቲ (ማይነር)' }, semitones: [0, 3, 5, 7, 10], reviewStatus: 'approximation-published' },
  { id: 'ambassel', name: { en: 'Ambassel', am: 'አምባሰል' }, semitones: [0, 1, 5, 7, 8], reviewStatus: 'approximation-published' },
  { id: 'anchihoye', name: { en: 'Anchihoye', am: 'አንቺሆዬ' }, semitones: [0, 1, 5, 6, 9], reviewStatus: 'approximation-published' },
];

export interface LiturgicalMode {
  id: 'geez' | 'ezel' | 'araray';
  name: { en: string; am: string; gez: string };
  description: { en: string; am: string };
  reviewStatus: ReviewStatus;
}

export const LITURGICAL_MODES: readonly LiturgicalMode[] = [
  {
    id: 'geez',
    name: { en: "Ge'ez", am: 'ግዕዝ', gez: 'ግዕዝ' },
    description: {
      en: 'One of the three modes of Yaredic chant. Interval structure pending expert definition.',
      am: 'ከሦስቱ የያሬድ ዜማ ስልቶች አንዱ። የድምፅ ርቀት አወቃቀሩ በባለሙያ እስኪገለጽ ይጠበቃል።',
    },
    reviewStatus: 'requires-expert-definition',
  },
  {
    id: 'ezel',
    name: { en: 'Ezel', am: 'ዕዝል', gez: 'ዕዝል' },
    description: {
      en: 'One of the three modes of Yaredic chant. Interval structure pending expert definition.',
      am: 'ከሦስቱ የያሬድ ዜማ ስልቶች አንዱ። የድምፅ ርቀት አወቃቀሩ በባለሙያ እስኪገለጽ ይጠበቃል።',
    },
    reviewStatus: 'requires-expert-definition',
  },
  {
    id: 'araray',
    name: { en: 'Araray', am: 'አራራይ', gez: 'አራራይ' },
    description: {
      en: 'One of the three modes of Yaredic chant. Interval structure pending expert definition.',
      am: 'ከሦስቱ የያሬድ ዜማ ስልቶች አንዱ። የድምፅ ርቀት አወቃቀሩ በባለሙያ እስኪገለጽ ይጠበቃል።',
    },
    reviewStatus: 'requires-expert-definition',
  },
];

export function getQenet(id: Qenet['id']): Qenet {
  const q = QENETS.find((x) => x.id === id);
  if (!q) throw new Error(`Unknown qenet: ${id}`);
  return q;
}

/** MIDI notes of a qenet across octaves within [lowMidi, highMidi]. */
export function qenetPitches(id: Qenet['id'], tonicMidi: number, lowMidi: number, highMidi: number): number[] {
  const q = getQenet(id);
  const out: number[] = [];
  for (let octave = -8; octave <= 8; octave++) {
    for (const s of q.semitones) {
      const m = tonicMidi + octave * 12 + s;
      if (m >= lowMidi && m <= highMidi) out.push(m);
    }
  }
  return out.sort((a, b) => a - b);
}

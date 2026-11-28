import { useMemo } from 'react';
import { curriculumProgress, normaliseManualMarks } from '@zema/music-engine';
import { useProfile } from '../../app/store';

/** Attempts, confirmations and derived competency progress for the current learner (all from recorded data). */
export function useLearning() {
  const attempts = useProfile((s) => s.attempts);
  const manualDone = useProfile((s) => s.manualDone);
  const manualMarks = useProfile((s) => s.manualMarks);
  return useMemo(() => {
    const marks = normaliseManualMarks(manualDone, manualMarks);
    return { attempts, marks, progress: curriculumProgress(attempts, marks) };
  }, [attempts, manualDone, manualMarks]);
}

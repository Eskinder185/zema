import { useEffect, useState } from 'react';
import { detectAudioCapabilities } from '@zema/audio-engine';
import type { AudioCapabilities } from '@zema/audio-engine';

export function useAudioCapabilities(refreshKey?: unknown) {
  const [caps, setCaps] = useState<AudioCapabilities | null>(null);
  useEffect(() => {
    let cancelled = false;
    void detectAudioCapabilities().then((c) => {
      if (!cancelled) setCaps(c);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);
  return caps;
}

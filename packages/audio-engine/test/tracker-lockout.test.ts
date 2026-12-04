import { describe, expect, it } from 'vitest';
import { harmonicTone, whiteNoise } from '../src';
import { PitchTracker } from '../src/pitch/tracker';

const SR = 48000;
const B3 = 246.9417;

describe('pitch tracker start-up', () => {
  it('still hears a steady note after a loud unpitched first block', () => {
    const tone = harmonicTone(B3, SR, SR * 2, 6, 0.3);
    const click = whiteNoise(2048, 0.3);
    const tracker = new PitchTracker({ inputSampleRate: SR });
    tracker.process(click, 0);
    let voiced = 0;
    let total = 0;
    for (let i = 2048; i + 2048 <= tone.length; i += 512) {
      total++;
      if (tracker.process(tone.slice(i, i + 2048), i).voiced) voiced++;
    }
    expect(voiced / total).toBeGreaterThan(0.95);
  });
});

/**
 * One AudioContext shared by capture and playback so both use the same sample
 * clock (AUDIO_ENGINE_SPEC §2). Reference-counted: closed when the last user
 * releases it, so audio resources never outlive a practice screen.
 */
let ctx: AudioContext | null = null;
let users = 0;

export function acquireAudioContext(): AudioContext {
  if (!ctx || ctx.state === 'closed') ctx = new AudioContext({ latencyHint: 'interactive' });
  users++;
  return ctx;
}

export async function releaseAudioContext(): Promise<void> {
  users = Math.max(0, users - 1);
  if (users === 0 && ctx) {
    const c = ctx;
    ctx = null;
    try {
      await c.close();
    } catch {
      /* already closed */
    }
  }
}

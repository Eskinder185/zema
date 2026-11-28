/**
 * One AudioContext shared by capture and playback so both use the same sample
 * clock (AUDIO_ENGINE_SPEC §2). Reference-counted: closed when the last user
 * releases it, so audio resources never outlive a practice screen.
 */
let ctx: AudioContext | null = null;
let users = 0;

type AudioContextCtor = typeof AudioContext;

/** Throws a TypeError (mapped to the "unsupported" audio error) when Web Audio is missing, instead of a ReferenceError. */
function audioContextClass(): AudioContextCtor {
  const g = globalThis as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) throw new TypeError('Web Audio (AudioContext) is not available in this browser');
  return Ctor;
}

/** A standalone AudioContext (previews, tone playback) with the same graceful failure and prefixed fallback. */
export function createAudioContext(options?: AudioContextOptions): AudioContext {
  return new (audioContextClass())(options);
}

export function acquireAudioContext(): AudioContext {
  if (!ctx || ctx.state === 'closed') ctx = new (audioContextClass())({ latencyHint: 'interactive' });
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

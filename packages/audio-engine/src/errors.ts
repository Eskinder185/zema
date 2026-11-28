export type AudioErrorCode =
  | 'unsupported'
  | 'insecure-context'
  | 'permission-denied'
  | 'device-not-found'
  | 'device-busy'
  | 'interrupted'
  | 'aborted'
  | 'unknown';

/** User-facing guidance keys live in @zema/i18n under `audio.errors.<code>`. */
export class AudioEngineError extends Error {
  readonly code: AudioErrorCode;
  override readonly cause?: unknown;

  constructor(code: AudioErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'AudioEngineError';
    this.code = code;
    this.cause = cause;
  }
}

interface NamedError {
  name?: string;
  message?: string;
  constraint?: string;
}

/** Normalises getUserMedia / AudioContext failures into stable error codes. */
export function toAudioEngineError(
  error: unknown,
  env: { isSecureContext?: boolean } = globalThis,
): AudioEngineError {
  if (error instanceof AudioEngineError) return error;
  const e = (typeof error === 'object' && error !== null ? error : {}) as NamedError;
  const message = e.message ?? String(error);
  switch (e.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return new AudioEngineError('permission-denied', message, error);
    case 'SecurityError':
      return env.isSecureContext === false
        ? new AudioEngineError('insecure-context', message, error)
        : new AudioEngineError('permission-denied', message, error);
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return new AudioEngineError('device-not-found', message, error);
    case 'NotReadableError':
    case 'TrackStartError':
      return new AudioEngineError('device-busy', message, error);
    case 'AbortError':
      return new AudioEngineError('aborted', message, error);
    case 'NotSupportedError':
    case 'TypeError':
      return new AudioEngineError('unsupported', message, error);
    default:
      return new AudioEngineError('unknown', message, error);
  }
}

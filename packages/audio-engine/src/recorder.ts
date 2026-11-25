import { RECORDER_MIME_CANDIDATES } from './capabilities';
import { AudioEngineError } from './errors';

export interface RecordedTake {
  blob: Blob;
  mimeType: string;
  /** Duration measured on the AudioContext clock when provided, else wall clock. */
  durationSeconds: number;
}

export function pickRecorderMimeType(
  isTypeSupported: (t: string) => boolean = (t) => globalThis.MediaRecorder?.isTypeSupported?.(t) ?? false,
): string | null {
  return RECORDER_MIME_CANDIDATES.find((t) => isTypeSupported(t)) ?? null;
}

/**
 * Records a MediaStream with MediaRecorder. Recordings stay in memory on the
 * device; uploading is always an explicit, separate user action.
 */
export class SessionRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private readonly clock: () => number;

  constructor(
    private readonly stream: MediaStream,
    clock?: () => number,
  ) {
    this.clock = clock ?? (() => performance.now() / 1000);
  }

  get recording(): boolean {
    return this.recorder?.state === 'recording';
  }

  start(): void {
    if (this.recording) return;
    const mimeType = pickRecorderMimeType();
    if (!mimeType || typeof MediaRecorder === 'undefined') {
      throw new AudioEngineError('unsupported', 'MediaRecorder is not available in this browser');
    }
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream, { mimeType });
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.startedAt = this.clock();
    this.recorder.start(250);
  }

  stop(): Promise<RecordedTake> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.reject(new AudioEngineError('aborted', 'Recorder is not running'));
    }
    return new Promise((resolve) => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType;
        resolve({
          blob: new Blob(this.chunks, { type: mimeType }),
          mimeType,
          durationSeconds: this.clock() - this.startedAt,
        });
        this.chunks = [];
        this.recorder = null;
      };
      recorder.stop();
    });
  }

  cancel(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.recorder = null;
    this.chunks = [];
  }
}

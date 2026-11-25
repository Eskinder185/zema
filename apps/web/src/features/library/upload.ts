import type { LibraryItemMeta, LibraryItemRead } from '@zema/contracts';
import { API_BASE_URL, authHeaders } from '../../lib/api';

export const ACCEPTED_EXTENSIONS = ['wav', 'mp3', 'm4a', 'flac', 'ogg', 'webm', 'oga', 'opus', 'aac', 'mp4'];
export const MAX_UPLOAD_MB = 50;

export type UploadOutcome =
  | { kind: 'created'; item: LibraryItemRead }
  | { kind: 'duplicate'; existingItemId: string }
  | { kind: 'error'; status: number; detail: string }
  | { kind: 'aborted' };

/** Client-side pre-check; the server re-validates by content (magic bytes, decoding limits). */
export function validateFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ACCEPTED_EXTENSIONS.includes(ext) && !file.type.startsWith('audio/')) return 'type';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return 'size';
  if (file.size === 0) return 'empty';
  return null;
}

/** XHR upload (progress + abort). Resolves with a typed outcome; never throws for HTTP errors. */
export function uploadFile(file: Blob, filename: string, meta: LibraryItemMeta, onProgress: (fraction: number) => void): { promise: Promise<UploadOutcome>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<UploadOutcome>((resolve) => {
    xhr.open('POST', `${API_BASE_URL}/api/v1/library/uploads`);
    for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(xhr.responseText || '{}');
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status === 201) resolve({ kind: 'created', item: body as unknown as LibraryItemRead });
      else if (xhr.status === 409) resolve({ kind: 'duplicate', existingItemId: String(body.existing_item_id) });
      else resolve({ kind: 'error', status: xhr.status, detail: typeof body.detail === 'string' ? body.detail : '' });
    };
    xhr.onerror = () => resolve({ kind: 'error', status: 0, detail: 'network' });
    xhr.onabort = () => resolve({ kind: 'aborted' });
    const form = new FormData();
    form.append('file', file, filename);
    form.append('metadata', JSON.stringify(meta));
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}

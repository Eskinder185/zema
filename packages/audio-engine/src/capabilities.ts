export type CapabilityIssueCode =
  | 'insecure-context'
  | 'no-media-devices'
  | 'no-get-user-media'
  | 'no-audio-context'
  | 'no-audio-worklet'
  | 'no-media-recorder'
  | 'permission-denied'
  | 'ios-requires-gesture'
  | 'mobile-background-suspension'
  | 'no-output-device-selection';

export interface CapabilityIssue {
  code: CapabilityIssueCode;
  severity: 'blocking' | 'warning';
}

export interface AudioCapabilities {
  secureContext: boolean;
  mediaDevices: boolean;
  getUserMedia: boolean;
  enumerateDevices: boolean;
  audioContext: boolean;
  audioWorklet: boolean;
  mediaRecorder: boolean;
  recorderMimeTypes: string[];
  outputDeviceSelection: boolean;
  microphonePermission: PermissionState | 'unknown';
  platform: { mobile: boolean; ios: boolean; safari: boolean };
  /** True when live microphone analysis can run. */
  canAnalyseMicrophone: boolean;
  issues: CapabilityIssue[];
}

/** Recorder formats in preference order. */
export const RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
] as const;

/** The subset of the browser global the detector reads; injectable for tests. */
export interface CapabilityEnvironment {
  isSecureContext?: boolean;
  navigator?: {
    userAgent?: string;
    maxTouchPoints?: number;
    mediaDevices?: Partial<MediaDevices>;
    permissions?: { query(desc: { name: string }): Promise<{ state: PermissionState }> };
  };
  AudioContext?: unknown;
  webkitAudioContext?: unknown;
  AudioWorkletNode?: unknown;
  MediaRecorder?: { isTypeSupported?: (type: string) => boolean };
  HTMLMediaElement?: { prototype: object };
}

export function detectPlatform(userAgent: string, maxTouchPoints = 0) {
  const ua = userAgent.toLowerCase();
  // iPadOS 13+ reports a desktop Mac UA but has touch points.
  const ios = /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && maxTouchPoints > 1);
  const mobile = ios || /android|mobile/.test(ua);
  const safari = ua.includes('safari') && !/chrome|chromium|crios|fxios|edg|android/.test(ua);
  return { mobile, ios, safari };
}

export async function detectAudioCapabilities(
  env: CapabilityEnvironment = globalThis as unknown as CapabilityEnvironment,
): Promise<AudioCapabilities> {
  const nav = env.navigator;
  const md = nav?.mediaDevices;
  const secureContext = env.isSecureContext !== false;
  const mediaDevices = !!md;
  const getUserMedia = typeof md?.getUserMedia === 'function';
  const enumerateDevices = typeof md?.enumerateDevices === 'function';
  const audioContext = typeof env.AudioContext === 'function' || typeof env.webkitAudioContext === 'function';
  const audioWorklet = typeof env.AudioWorkletNode === 'function';
  const mediaRecorder = typeof env.MediaRecorder === 'function';
  const recorderMimeTypes = mediaRecorder
    ? RECORDER_MIME_CANDIDATES.filter((t) => env.MediaRecorder?.isTypeSupported?.(t) ?? false)
    : [];
  const outputDeviceSelection = !!env.HTMLMediaElement && 'setSinkId' in env.HTMLMediaElement.prototype;
  const platform = detectPlatform(nav?.userAgent ?? '', nav?.maxTouchPoints ?? 0);

  let microphonePermission: PermissionState | 'unknown' = 'unknown';
  try {
    if (nav?.permissions?.query) {
      microphonePermission = (await nav.permissions.query({ name: 'microphone' })).state;
    }
  } catch {
    // Firefox/Safari may reject the 'microphone' descriptor; leave as unknown.
  }

  const issues: CapabilityIssue[] = [];
  const block = (code: CapabilityIssueCode) => issues.push({ code, severity: 'blocking' });
  const warn = (code: CapabilityIssueCode) => issues.push({ code, severity: 'warning' });
  if (!secureContext) block('insecure-context');
  if (!mediaDevices) block('no-media-devices');
  else if (!getUserMedia) block('no-get-user-media');
  if (!audioContext) block('no-audio-context');
  else if (!audioWorklet) block('no-audio-worklet');
  if (microphonePermission === 'denied') block('permission-denied');
  if (!mediaRecorder || recorderMimeTypes.length === 0) warn('no-media-recorder');
  if (platform.ios) warn('ios-requires-gesture');
  if (platform.mobile) warn('mobile-background-suspension');
  if (!outputDeviceSelection) warn('no-output-device-selection');

  return {
    secureContext,
    mediaDevices,
    getUserMedia,
    enumerateDevices,
    audioContext,
    audioWorklet,
    mediaRecorder,
    recorderMimeTypes,
    outputDeviceSelection,
    microphonePermission,
    platform,
    canAnalyseMicrophone: !issues.some((i) => i.severity === 'blocking'),
    issues,
  };
}

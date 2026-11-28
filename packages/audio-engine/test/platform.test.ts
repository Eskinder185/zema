import { describe, expect, it, vi } from 'vitest';
import {
  AudioEngineError,
  MicrophoneSession,
  detectAudioCapabilities,
  detectPlatform,
  estimateReportedLatency,
  isBluetoothLabel,
  listAudioInputDevices,
  toAudioEngineError,
} from '../src';
import type { CapabilityEnvironment } from '../src';

describe('error normalisation', () => {
  it.each([
    ['NotAllowedError', 'permission-denied'],
    ['NotSupportedError', 'unsupported'],
    ['NotFoundError', 'device-not-found'],
    ['OverconstrainedError', 'device-not-found'],
    ['NotReadableError', 'device-busy'],
    ['AbortError', 'aborted'],
    ['TypeError', 'unsupported'],
    ['Weird', 'unknown'],
  ])('maps %s to %s', (name, code) => {
    expect(toAudioEngineError({ name, message: 'x' }).code).toBe(code);
  });

  it('distinguishes insecure contexts for SecurityError', () => {
    expect(toAudioEngineError({ name: 'SecurityError' }, { isSecureContext: false }).code).toBe('insecure-context');
    expect(toAudioEngineError({ name: 'SecurityError' }, { isSecureContext: true }).code).toBe('permission-denied');
  });
});

describe('capability detection', () => {
  const fullEnv = (): CapabilityEnvironment => ({
    isSecureContext: true,
    navigator: {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537.36',
      maxTouchPoints: 0,
      mediaDevices: { getUserMedia: vi.fn(), enumerateDevices: vi.fn() } as unknown as MediaDevices,
      permissions: { query: async () => ({ state: 'prompt' as PermissionState }) },
    },
    AudioContext: function AudioContext() {},
    AudioWorkletNode: function AudioWorkletNode() {},
    MediaRecorder: Object.assign(function MediaRecorder() {}, { isTypeSupported: (t: string) => t.startsWith('audio/webm') }),
    HTMLMediaElement: { prototype: { setSinkId: () => {} } },
  });

  it('reports a fully capable desktop browser', async () => {
    const caps = await detectAudioCapabilities(fullEnv());
    expect(caps.canAnalyseMicrophone).toBe(true);
    expect(caps.recorderMimeTypes).toEqual(['audio/webm;codecs=opus', 'audio/webm']);
    expect(caps.issues).toEqual([]);
  });

  it('blocks on insecure contexts and missing AudioWorklet', async () => {
    const env = fullEnv();
    env.isSecureContext = false;
    delete env.AudioWorkletNode;
    const caps = await detectAudioCapabilities(env);
    expect(caps.canAnalyseMicrophone).toBe(false);
    expect(caps.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['insecure-context', 'no-audio-worklet']));
  });

  it('blocks when microphone permission was denied', async () => {
    const env = fullEnv();
    env.navigator!.permissions = { query: async () => ({ state: 'denied' as PermissionState }) };
    const caps = await detectAudioCapabilities(env);
    expect(caps.microphonePermission).toBe('denied');
    expect(caps.canAnalyseMicrophone).toBe(false);
  });

  it('tolerates browsers that reject the microphone permission query', async () => {
    const env = fullEnv();
    env.navigator!.permissions = { query: async () => Promise.reject(new TypeError('unsupported')) };
    expect((await detectAudioCapabilities(env)).microphonePermission).toBe('unknown');
  });

  it('detects iPadOS masquerading as macOS', () => {
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17 Safari/605', 5)).toEqual({
      mobile: true,
      ios: true,
      safari: true,
    });
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36').safari).toBe(false);
  });
});

describe('devices', () => {
  it('labels unnamed devices and flags Bluetooth headsets', async () => {
    const devices = await listAudioInputDevices({
      enumerateDevices: async () =>
        [
          { kind: 'audioinput', deviceId: 'default', groupId: 'g', label: '' },
          { kind: 'audioinput', deviceId: 'abc', groupId: 'h', label: 'AirPods Pro' },
          { kind: 'videoinput', deviceId: 'cam', groupId: 'c', label: 'Cam' },
        ] as MediaDeviceInfo[],
    });
    expect(devices).toHaveLength(2);
    expect(devices[0]).toMatchObject({ label: 'Microphone 1', isDefault: true });
    expect(devices[1]).toMatchObject({ bluetoothSuspected: true, isDefault: false });
    expect(isBluetoothLabel('Realtek High Definition Audio')).toBe(false);
  });
});

describe('latency', () => {
  it('sums reported components and flags high output latency', () => {
    const est = estimateReportedLatency({ baseLatency: 0.01, outputLatency: 0.2 }, 0.005);
    expect(est.totalMs).toBeCloseTo(215);
    expect(est.highLatencySuspected).toBe(true);
    expect(estimateReportedLatency(null).totalMs).toBeNull();
  });
});

describe('MicrophoneSession lifecycle', () => {
  function fakes() {
    const track = {
      stop: vi.fn(),
      label: 'Fake mic',
      getSettings: () => ({ deviceId: 'dev1', channelCount: 1 }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
    const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    const port = { onmessage: null as null | ((e: MessageEvent) => void), postMessage: vi.fn() };
    const workletNode = { ...node(), port };
    const ctx = {
      state: 'running',
      sampleRate: 48000,
      destination: {},
      audioWorklet: { addModule: vi.fn(async () => {}) },
      resume: vi.fn(async () => {}),
      close: vi.fn(async function (this: { state: string }) {
        this.state = 'closed';
      }),
      createMediaStreamSource: vi.fn(() => node()),
      createAnalyser: vi.fn(() => ({ ...node(), fftSize: 0, smoothingTimeConstant: 0 })),
      createGain: vi.fn(() => ({ ...node(), gain: { value: 1 } })),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    return { track, stream, ctx, workletNode, port };
  }

  it('starts, emits timestamped levels, and releases every resource', async () => {
    const f = fakes();
    const session = new MicrophoneSession({
      workletUrl: '/worklet.js',
      mediaDevices: { getUserMedia: vi.fn(async () => f.stream) },
      createAudioContext: () => f.ctx as unknown as AudioContext,
      createWorkletNode: () => f.workletNode as unknown as AudioWorkletNode,
    });
    const states: string[] = [];
    session.on('state', (s) => states.push(s));
    const levels: number[] = [];
    session.on('level', (l) => levels.push(l.time));

    await session.start();
    expect(session.state).toBe('running');
    expect(session.trackInfo).toMatchObject({ label: 'Fake mic', sampleRate: 48000 });

    f.port.onmessage!({
      data: { type: 'block', frameIndex: 96000, sampleRate: 48000, samples: new Float32Array(4), rms: 0.1, peak: 0.2, clippedSamples: 0 },
    } as MessageEvent);
    expect(levels).toEqual([2]);
    expect(session.timebase?.startFrame).toBe(96000);

    await session.release();
    await session.release(); // idempotent
    expect(f.track.stop).toHaveBeenCalledTimes(1);
    expect(f.ctx.close).toHaveBeenCalledTimes(1);
    expect(f.workletNode.disconnect).toHaveBeenCalled();
    expect(states).toEqual(['requesting', 'running', 'released']);
    await expect(session.start()).rejects.toBeInstanceOf(AudioEngineError);
  });

  it('maps permission denial to an error state without leaking resources', async () => {
    const session = new MicrophoneSession({
      workletUrl: '/w.js',
      mediaDevices: {
        getUserMedia: vi.fn(async () => {
          throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
        }),
      },
    });
    await expect(session.start()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(session.state).toBe('error');
  });
});

import type { AudioInputDevice } from './types';

const BLUETOOTH_HINTS = /bluetooth|airpods|buds|headset|hands-?free|\bbt\b|wh-1000|bose|beats/i;

export function isBluetoothLabel(label: string): boolean {
  return BLUETOOTH_HINTS.test(label);
}

/**
 * Lists audio inputs. Labels are empty until microphone permission is granted;
 * a numbered fallback label is used so the selector is still usable.
 */
export async function listAudioInputDevices(
  mediaDevices: Pick<MediaDevices, 'enumerateDevices'>,
): Promise<AudioInputDevice[]> {
  const all = await mediaDevices.enumerateDevices();
  const inputs = all.filter((d) => d.kind === 'audioinput');
  return inputs.map((d, i) => ({
    deviceId: d.deviceId,
    groupId: d.groupId,
    label: d.label || `Microphone ${i + 1}`,
    isDefault: d.deviceId === 'default' || (i === 0 && !inputs.some((x) => x.deviceId === 'default')),
    bluetoothSuspected: isBluetoothLabel(d.label),
  }));
}

/** Subscribes to device hot-plug events. Returns an unsubscribe function. */
export function watchDeviceChanges(
  mediaDevices: Pick<MediaDevices, 'addEventListener' | 'removeEventListener'>,
  onChange: () => void,
): () => void {
  mediaDevices.addEventListener('devicechange', onChange);
  return () => mediaDevices.removeEventListener('devicechange', onChange);
}

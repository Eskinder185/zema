import { describe, expect, it } from 'vitest';
import { resumeWithin } from '../src';

describe('resumeWithin', () => {
  it('gives up waiting when resume never settles', async () => {
    await expect(resumeWithin({ resume: () => new Promise<void>(() => {}) }, 20)).resolves.toBeUndefined();
  });
  it('still reports a rejected resume', async () => {
    await expect(resumeWithin({ resume: () => Promise.reject(new Error('blocked')) }, 20)).rejects.toThrow('blocked');
  });
});

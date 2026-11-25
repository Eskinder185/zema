import { describe, expect, it } from 'vitest';
import { am, en, containsEthiopic, detectPreferredLanguage, ethiopicRatio, toEthiopicNumeral } from '../src';

type Tree = { [k: string]: Tree | string | readonly string[] };

function collect(tree: Tree, prefix = ''): Map<string, string | number> {
  const out = new Map<string, string | number>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else if (Array.isArray(v)) out.set(key, v.length);
    else for (const [kk, vv] of collect(v as Tree, key)) out.set(kk, vv);
  }
  return out;
}

const interpolations = (s: string) => (s.match(/{{\s*\w+\s*}}/g) ?? []).sort();

describe('locale parity', () => {
  const enKeys = collect(en as unknown as Tree);
  const amKeys = collect(am as unknown as Tree);

  it('Amharic has exactly the English keys', () => {
    expect([...amKeys.keys()].sort()).toEqual([...enKeys.keys()].sort());
  });

  it('arrays have matching lengths and interpolation variables match', () => {
    for (const [key, value] of enKeys) {
      const other = amKeys.get(key);
      if (typeof value === 'number') expect(other, key).toBe(value);
      else expect(interpolations(String(other)), key).toEqual(interpolations(value));
    }
  });

  it('no Amharic string is empty or left in English (except brand/technical terms)', () => {
    const allowLatin = new Set(['common.english', 'app.nativeName']);
    for (const [key, value] of amKeys) {
      if (typeof value !== 'string' || allowLatin.has(key)) continue;
      expect(value.trim().length, key).toBeGreaterThan(0);
      expect(containsEthiopic(value), `${key} should contain Ethiopic script`).toBe(true);
    }
  });
});

describe('Ethiopic utilities', () => {
  it('detects Ethiopic script', () => {
    expect(containsEthiopic('መዝሙር')).toBe(true);
    expect(containsEthiopic('mezmur')).toBe(false);
    expect(ethiopicRatio('ዜማ ZEMA')).toBeCloseTo(2 / 6);
  });

  it.each([
    [1, '፩'],
    [10, '፲'],
    [19, '፲፱'],
    [100, '፻'],
    [101, '፻፩'],
    [200, '፪፻'],
    [1000, '፲፻'],
    [2026, '፳፻፳፮'],
    [10000, '፼'],
    [10001, '፼፩'],
    [12345, '፼፳፫፻፵፭'],
  ])('converts %i to %s', (n, s) => {
    expect(toEthiopicNumeral(n)).toBe(s);
  });

  it('rejects non-positive numbers', () => {
    expect(() => toEthiopicNumeral(0)).toThrow(RangeError);
  });

  it('detects the preferred supported language', () => {
    expect(detectPreferredLanguage(['am-ET', 'en-US'])).toBe('am');
    expect(detectPreferredLanguage(['fr-FR'])).toBe('en');
  });
});

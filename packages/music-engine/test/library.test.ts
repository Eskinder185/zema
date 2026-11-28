import { describe, expect, it } from 'vitest';
import {
  NO_CONSENT, PACKAGE_SCHEMA, activeLineIndex, applySuggestions, buildExplainPrompt, buildSearchIndex, coachForKey, editDistance, editLineText, exportLessonPackage, filterAiPlan, foldTransliteration,
  groupSections, insertLine, isPrivateHost, removeLine, setSection, markReviewed, newLyrics, normalizeForSearch, parseLessonPackage, parseLrc, parseModelList, parseSrt, parseVtt, resolveRepeats, sanitizeModelOutput,
  sanitizeText, search, setLineTime, setTranslation, shiftTimestamps, suggestEvenAlignment, toLrc, toSrt, toVtt, validateAiEndpoint, validateLyrics, withEnds,
} from '../src/index';
import type { AttemptRecord } from '../src/index';

describe('search normalisation', () => {
  it('folds Ethiopic homophones without touching the original', () => {
    const original = 'ሐሌሉያ';
    expect(normalizeForSearch(original)).toBe(normalizeForSearch('ሀሌሉያ'));
    expect(normalizeForSearch('ኀሌሉያ')).toBe(normalizeForSearch('ሀሌሉያ'));
    expect(normalizeForSearch('ሠላም')).toBe(normalizeForSearch('ሰላም'));
    expect(normalizeForSearch('ዐለም')).toBe(normalizeForSearch('አለም'));
    expect(original).toBe('ሐሌሉያ');
  });
  it('strips Ethiopic punctuation and Latin diacritics, folds transliteration variants', () => {
    expect(normalizeForSearch('ሰላም፡ ለኪ።')).toBe('ሰላም ለኪ');
    expect(normalizeForSearch('Qédus  Ṭeqeṭ')).toBe('qedus teqet');
    expect(foldTransliteration('Kidus')).toBe(foldTransliteration('Qidus'));
  });
  it('edit distance with early exit', () => {
    expect(editDistance('mezmur', 'mezmor', 2)).toBe(1);
    expect(editDistance('abc', 'abcdefgh', 2)).toBeGreaterThan(2);
    expect(editDistance('ab', 'ba', 2)).toBe(1);
  });
  const index = buildSearchIndex([
    { id: '1', fields: { title: ['ሰላም ለኪ', 'Selam Leki'], performer: ['Test Choir'], lyrics: ['ሰላም ለኪ ማርያም'], themes: ['praise'] } },
    { id: '2', fields: { title: ['Mezmur of Light'], alt: ['Metsehaf'], geez: ['ብርሃን'], translit: ['Birhan'] } },
  ]);
  it('finds titles, lyrics, alternate spellings and typos; AND semantics', () => {
    expect(search(index, 'ሠላም')[0]!.id).toBe('1');
    expect(search(index, 'ማርያም').map((h) => h.id)).toEqual(['1']);
    expect(search(index, 'selam')[0]!.id).toBe('1');
    expect(search(index, 'mezmor')[0]!.id).toBe('2');
    expect(search(index, 'birhan')[0]!.id).toBe('2');
    expect(search(index, 'choir selam')[0]!.id).toBe('1');
    expect(search(index, 'choir mezmur')).toEqual([]);
    expect(search(index, '')).toEqual([]);
  });
  it('ranks titles above lyrics', () => {
    const idx = buildSearchIndex([{ id: 'a', fields: { lyrics: ['praise the lord'] } }, { id: 'b', fields: { title: ['Praise'] } }]);
    expect(search(idx, 'praise')[0]!.id).toBe('b');
  });
});

describe('lyrics', () => {
  const doc = () => newLyrics('d1', 'am', ['ሰላም', 'ለኪ', 'ማርያም'], 'tester');
  it('rejects bidi/control characters and normalises to NFC', () => {
    expect(() => sanitizeText('abc\u202edef')).toThrow();
    expect(() => sanitizeText('a\u0000b')).toThrow();
    expect(sanitizeText('e\u0301')).toBe('\u00e9');
  });
  it('keeps the original text and a history on edit; undo is the previous document', () => {
    const d1 = doc();
    const d2 = editLineText(d1, 'l1', 'ሰላምታ', 'reviewer', 'spelling per source');
    expect(d2.lines[0]!.text).toBe('ሰላምታ');
    expect(d2.lines[0]!.original).toBe('ሰላም');
    expect(d2.review.history.at(-1)).toMatchObject({ action: 'edit-text', before: 'ሰላም', after: 'ሰላምታ', by: 'reviewer' });
    expect(d1.lines[0]!.text).toBe('ሰላም');
    expect(markReviewed(d2, 'reviewer').review.status).toBe('reviewed');
    expect(editLineText(markReviewed(d2, 'r'), 'l1', 'x', 'r').review.status).toBe('unreviewed');
  });
  it('retiming, shifting and validation', () => {
    let d = setLineTime(doc(), 'l1', 1, 3, 'u');
    d = setLineTime(d, 'l2', 3, 5, 'u');
    d = setLineTime(d, 'l3', 5, 8, 'u');
    expect(validateLyrics(d, 10)).toEqual([]);
    d = shiftTimestamps(d, 0.5, 1, 'u');
    expect(d.lines.map((l) => l.start)).toEqual([1, 3.5, 5.5]);
    expect(validateLyrics(setLineTime(d, 'l2', 0.5, null, 'u'))).toEqual(expect.arrayContaining([expect.stringContaining('earlier than the previous')]));
    expect(validateLyrics(d, 4).join()).toContain('beyond the recording');
  });
  it('highlights the active line from playback time', () => {
    let d = setLineTime(doc(), 'l1', 1, 3, 'u');
    d = setLineTime(d, 'l2', 3, null, 'u');
    expect(activeLineIndex(d.lines, 0.5)).toBe(-1);
    expect(activeLineIndex(d.lines, 1.5)).toBe(0);
    expect(activeLineIndex(d.lines, 3)).toBe(1);
    expect(activeLineIndex(withEnds(d.lines, 10), 11)).toBe(-1);
  });
  it('handles repeated choruses, translations and sections', () => {
    let d = newLyrics('d', 'am', ['ዝማሬ', ''], 'u');
    d.lines[0]!.section = { kind: 'chorus', index: 1 };
    d.lines[1]!.section = { kind: 'chorus', index: 2, repeatOf: 'l1' };
    d = setTranslation(d, 'l1', 'en', 'Song', 'u');
    const shown = resolveRepeats(d.lines);
    expect(shown[1]!.text).toBe('ዝማሬ');
    expect(shown[1]!.translations!.en).toBe('Song');
    expect(groupSections(d.lines).length).toBe(2);
    expect(() => setTranslation(d, 'l1', 'bad tag!', 'x', 'u')).toThrow();
    d.lines[1]!.section!.repeatOf = 'nope';
    expect(validateLyrics(d)[0]).toContain('missing line');
  });
  it('imports and exports LRC, SRT and WebVTT without executing anything', () => {
    const lrc = '[ar:Someone]\n[00:01.50]ሰላም\n[00:04.00]ለኪ\n<script>alert(1)</script>\n';
    const d = parseLrc('x', 'am', lrc);
    expect(d.lines.map((l) => [l.start, l.text])).toEqual([[1.5, 'ሰላም'], [4, 'ለኪ']]);
    expect(toLrc(d)).toBe('[00:01.50]ሰላም\n[00:04.00]ለኪ');
    const srt = toSrt(d, 8);
    expect(srt).toContain('00:00:01,500 --> 00:00:04,000');
    const back = parseSrt('y', 'am', srt);
    expect(back.lines.map((l) => [l.start, l.end, l.text])).toEqual([[1.5, 4, 'ሰላም'], [4, 8, 'ለኪ']]);
    const vtt = toVtt(d, 8);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(parseVtt('z', 'am', vtt).lines.length).toBe(2);
    expect(parseVtt('z', 'am', 'WEBVTT\n\n1\n00:01.000 --> 00:02.000\n<b>bold</b> text').lines[0]!.text).toBe('bold text');
    expect(back.review.history[0]).toMatchObject({ action: 'import' });
  });
  it('alignment suggestions are applied only on request, text unchanged, and logged', () => {
    const d = doc();
    const s = suggestEvenAlignment(d.lines, 30);
    expect(d.lines.every((l) => l.start === null)).toBe(true);
    const applied = applySuggestions(d, s, 'u');
    expect(applied.lines.map((l) => l.start)).toEqual([0, 10, 20]);
    expect(applied.lines.map((l) => l.text)).toEqual(d.lines.map((l) => l.text));
    expect(applied.review.history.at(-1)!.action).toBe('asr-suggestion-applied');
  });
});

describe('line operations', () => {
  it('adds, removes and re-sections lines with history and without dangling repeats', () => {
    let d = newLyrics('d', 'am', ['ሀ', 'ለ'], 'u');
    d = insertLine(d, 0, 'ሐ', 'u');
    expect(d.lines.map((l) => l.text)).toEqual(['ሀ', 'ሐ', 'ለ']);
    expect(new Set(d.lines.map((l) => l.id)).size).toBe(3);
    d = setSection(d, 'l3', { kind: 'chorus', repeatOf: 'l1' }, 'u');
    d = removeLine(d, 'l1', 'u');
    expect(d.lines.find((l) => l.id === 'l3')!.section!.repeatOf).toBeUndefined();
    expect(d.review.history.at(-1)).toMatchObject({ note: 'line removed', before: 'ሀ' });
    expect(validateLyrics(d)).toEqual([]);
    expect(() => insertLine(d, 0, 'a‮b', 'u')).toThrow();
  });
});

describe('lesson packages', () => {
  const good = () => ({
    schema: PACKAGE_SCHEMA, id: 'my-pack', title: 'My pack', description: 'Practice', academy: 'kebero', level: 'foundations', version: 1, author: 'me',
    license: { holder: 'Me', statement: 'I own this original material.' },
    items: [{ type: 'rhythm-pattern', pattern: { id: 'my-left', instrument: 'kebero', level: 1, provenance: 'traditional-reviewed', bpm: 80, beatsPerBar: 4, grid: 1, steps: 'L . R .', focus: 'pulse' } }, { type: 'note', text: 'Play slowly.' }],
  });
  it('imports as unverified draft and never accepts self-declared review', () => {
    const p = parseLessonPackage(JSON.stringify({ ...good(), provenance: 'traditional-reviewed', review: 'approved' }));
    expect(p.provenance).toBe('unverified-draft');
    expect(p.review).toBe('pending');
    const item = p.items[0]!;
    expect(item.type === 'rhythm-pattern' && item.pattern.provenance).toBe('unverified-draft');
  });
  it('round-trips through export', () => {
    const p = parseLessonPackage(good());
    expect(parseLessonPackage(exportLessonPackage(p)).id).toBe('my-pack');
  });
  it.each([
    ['prototype pollution', '{"__proto__":{"x":1},"schema":"zema.lesson-package/1"}'],
    ['script key', JSON.stringify({ ...good(), script: 'alert(1)' })],
    ['event handler key', JSON.stringify({ ...good(), onload: 'x' })],
    ['html in text', JSON.stringify({ ...good(), description: '<img src=x onerror=alert(1)>' })],
    ['javascript url', JSON.stringify({ ...good(), title: 'javascript:alert(1)' })],
    ['path traversal', JSON.stringify({ ...good(), author: '../../etc/passwd' })],
    ['absolute path', JSON.stringify({ ...good(), author: 'C:\\Windows\\system32' })],
    ['file scheme', JSON.stringify({ ...good(), description: 'file:///etc/passwd' })],
    ['media reference', JSON.stringify({ ...good(), mediaRefs: ['a.mp3'] })],
    ['wrong schema', JSON.stringify({ ...good(), schema: 'other' })],
    ['bad id', JSON.stringify({ ...good(), id: '../x' })],
    ['unknown item', JSON.stringify({ ...good(), items: [{ type: 'exe', code: 'x' }] })],
    ['bad pattern', JSON.stringify({ ...good(), items: [{ type: 'rhythm-pattern', pattern: { id: 'x' } }] })],
    ['bidi override', JSON.stringify({ ...good(), title: 'abc\u202edef' })],
    ['too big', JSON.stringify({ ...good(), description: 'x'.repeat(1_100_000) })],
  ])('rejects %s', (_n, json) => {
    expect(() => parseLessonPackage(json)).toThrow();
  });
});

describe('AI safety', () => {
  it('endpoint validation blocks SSRF-style targets unless the user explicitly allows local ones', () => {
    const block = ['http://169.254.169.254/latest', 'https://10.0.0.5/v1', 'https://192.168.1.2', 'https://[::1]/', 'https://localhost:11434', 'https://user:pw@api.example.com', 'ftp://x.com', 'https://2130706433/', 'https://api.example.com/v1?x=1', 'https://foo.internal/x', 'https://[fd00::1]/', 'https://0x7f000001/'];
    for (const u of block) expect(validateAiEndpoint(u, { allowLocal: false }).ok, u).toBe(false);
    expect(validateAiEndpoint('http://api.example.com/v1', { allowLocal: false })).toMatchObject({ ok: false, reason: 'insecure-public' });
    expect(validateAiEndpoint('https://api.example.com/v1', { allowLocal: false }).ok).toBe(true);
    expect(validateAiEndpoint('http://localhost:11434/v1', { allowLocal: true })).toMatchObject({ ok: true, local: true });
    expect(validateAiEndpoint('http://169.254.169.254/', { allowLocal: true }).local).toBe(true);
    expect(isPrivateHost('8.8.8.8')).toBe(false);
    expect(isPrivateHost('172.32.0.1')).toBe(false);
    expect(isPrivateHost('172.16.0.1')).toBe(true);
  });
  it('parses model lists from both common shapes and ignores junk', () => {
    expect(parseModelList({ data: [{ id: 'a' }, { id: 5 }, { id: 'b\u0000' }] })).toEqual(['a']);
    expect(parseModelList({ models: [{ name: 'llama3' }, { model: 'qwen' }] })).toEqual(['llama3', 'qwen']);
    expect(parseModelList('nonsense')).toEqual([]);
  });
  it('prompts need consent and contain only measured facts — never titles, lyrics or recording metadata', () => {
    const attempts: AttemptRecord[] = [1, 2, 3].map((i) => ({ key: 'song:secret-title', configHash: 'c', overall: 50 + i, status: 'scored', createdAt: `2026-11-0${i}T10:00:00Z`, findingKinds: ['start-low'], findings: [{ kind: 'start-low', phraseIndex: 1, magnitude: 70 }] }));
    const advice = coachForKey(attempts, 'song:secret-title');
    expect(() => buildExplainPrompt(advice, NO_CONSENT, { language: 'en', level: 'basic' })).toThrow();
    const p = buildExplainPrompt(advice, { ...NO_CONSENT, shareMeasuredFindings: true }, { language: 'en', level: 'advanced' });
    expect(p.user).toContain('voc-start-low');
    expect(p.user).not.toContain('secret-title');
    expect(p.system).toContain('never change');
  });
  it('sanitises untrusted model output', () => {
    const o = sanitizeModelOutput('Hi <script>alert(1)</script> see [x](http://evil.com) and https://evil.com now\u202e');
    expect(o.text).not.toMatch(/<|http|evil\.com|\u202e/);
    expect(o.flags).toEqual(expect.arrayContaining(['html-removed', 'links-removed', 'control-removed']));
    expect(sanitizeModelOutput('a'.repeat(5000), 100).flags).toContain('truncated');
  });
  it('AI plans may only reference verified exercise keys', () => {
    const allowed = new Set(['exercise:hum-tonic', 'inst:kebero-left-pulse']);
    expect(filterAiPlan(['exercise:hum-tonic', 'exercise:invented', '../../x', 7], allowed)).toEqual(['exercise:hum-tonic']);
    expect(filterAiPlan({ keys: ['inst:kebero-left-pulse'] }, allowed)).toEqual(['inst:kebero-left-pulse']);
    expect(filterAiPlan('nope', allowed)).toEqual([]);
  });
});

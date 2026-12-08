// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { inspectWorkerChunks } from './check-worker-chunks.mjs';

describe('check-worker-chunks (V2)', () => {
  it('passes when an engine worker chunk has no parser libraries and ignores the main UI index chunk', () => {
    const chunks = [
      { name: 'index-main.js', code: 'SCHEDULE_CYCLE .xlsx' },
      { name: 'engine-worker-abc.js', code: 'self.onmessage=()=>{};' },
      { name: 'import-worker-def.js', code: '/* papaparse */' },
    ];
    expect(inspectWorkerChunks(chunks, { requireEngine: true })).toEqual({
      ok: true,
      engineChunks: ['engine-worker-abc.js'],
    });
  });

  it('fails when an engine worker chunk bundles a parser library', () => {
    const chunks = [{ name: 'worker-xyz.js', code: 'SCHEDULE_CYCLE fast-xml-parser' }];
    const result = inspectWorkerChunks(chunks, { requireEngine: true });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('fast-xml-parser');
  });

  it('fails when an engine worker chunk bundles jspdf (Release 1 R33)', () => {
    const chunks = [{ name: 'engine-worker-abc.js', code: 'self.onmessage=()=>{}; "jsPDF"' }];
    const result = inspectWorkerChunks(chunks, { requireEngine: true });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe(
      'Engine chunk engine-worker-abc.js contains parser library marker jspdf.',
    );
  });

  it('fails when an index entry chunk bundles jspdf, and lets a lazy chunk hold it (R33)', () => {
    const engine = { name: 'engine-worker-abc.js', code: 'self.onmessage=()=>{};' };
    const result = inspectWorkerChunks([{ name: 'index-abc.js', code: '"jsPDF"' }, engine], {
      requireEngine: true,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('Entry chunk index-abc.js contains jspdf.');
    const lazy = [
      { name: 'index-abc.js', code: '["assets/jspdf.es.min-def.js"]' },
      { name: 'jspdf.es.min-def.js', code: '"jsPDF"' },
      { name: 'export-pdf-ghi.js', code: '"data:font/ttf;base64,AAEAAA"' },
      engine,
    ];
    expect(inspectWorkerChunks(lazy, { requireEngine: true }).ok).toBe(true);
  });

  it('lets the entry chunk import() jspdf and fails on its code in any quotes (S7)', () => {
    const engine = { name: 'engine-worker-abc.js', code: 'self.onmessage=()=>{};' };
    const entry = (code) =>
      inspectWorkerChunks([{ name: 'index-abc.js', code }, engine], { requireEngine: true });
    expect(entry('let{jsPDF:e}=await import(`./jspdf.es.min-def.js`);new e;').ok).toBe(true);
    expect(
      [
        'oa.error(`jsPDF PubSub Error`,e)',
        "W('/Producer ('+t('jsPDF '+Z.version))",
        'case`jsPDF`:',
      ].map((code) => entry(code).reason),
    ).toEqual([
      'Entry chunk index-abc.js contains jspdf.',
      'Entry chunk index-abc.js contains jspdf.',
      'Entry chunk index-abc.js contains jspdf.',
    ]);
  });

  it('keeps jspdf and the PDF font out of the entry chunk and both workers (S7)', () => {
    const engine = { name: 'worker-abc.js', code: 'SCHEDULE_CYCLE' };
    const font = '"data:font/ttf;base64,AAEAAA"';
    const reasons = [
      [{ name: 'worker-def.js', code: 'ERMHDR "jsPDF"' }],
      [{ name: 'in-thread-def.js', code: 'ERMHDR "jsPDF"' }],
      [{ name: 'worker-def.js', code: `ERMHDR ${font}` }],
      [{ name: 'in-thread-abc.js', code: `SCHEDULE_CYCLE ${font}` }],
      [{ name: 'index-abc.js', code: font }],
    ].map((chunks) => inspectWorkerChunks([engine, ...chunks], { requireEngine: true }).reason);
    expect(reasons).toEqual([
      'Worker chunk worker-def.js contains jspdf.',
      'Worker chunk in-thread-def.js contains jspdf.',
      'Worker chunk worker-def.js contains the PDF font.',
      'Worker chunk in-thread-abc.js contains the PDF font.',
      'Entry chunk index-abc.js contains the PDF font.',
    ]);
  });

  it('fails when requireEngine is true and no engine chunk exists', () => {
    expect(inspectWorkerChunks([], { requireEngine: true }).ok).toBe(false);
    expect(inspectWorkerChunks([], { requireEngine: false }).ok).toBe(true);
  });
});

// Verifies the CPM engine builds as its own worker chunk without parser libraries (Phase 4 V2), and
// that jspdf and the PDF font stay out of the index entry chunk and both workers (with their
// in-thread fallbacks): they load only when the user exports a PDF (Release 1 spec R33, S7).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMainModule } from './is-main-module.mjs';

// jsPDF's code holds string literals such as `jsPDF PubSub Error` and `jsPDF ` (its producer line),
// which the minifier may write in any quotes. The entry chunk may still name jsPDF unquoted: the lazy
// chunk's file (`jspdf.es.min-<hash>.js`) in its preload list, and the export that
// `const { jsPDF } = await import('jspdf')` destructures (`let{jsPDF:e}=await import(…)`).
const JSPDF_MARKER = { name: 'jspdf', pattern: /[`"']jsPDF[`"' ]/ };
// src/features/report/pdf-fonts.ts imports the vendored .ttf files with `?inline`, which Vite
// turns into data URLs.
const PDF_FONT_MARKER = { name: 'the PDF font', pattern: /data:font\/ttf;base64,/ };
const PDF_MARKERS = [JSPDF_MARKER, PDF_FONT_MARKER];

const FORBIDDEN_MARKERS = [
  { name: 'fast-xml-parser', pattern: /fast-xml-parser/i },
  { name: 'papaparse', pattern: /papaparse/i },
  { name: 'xlsx', pattern: /SheetJS|xlsx/i },
  JSPDF_MARKER,
];

function isEntryChunk(chunk) {
  return /^index-.*\.js$/.test(chunk.name);
}

// The engine and import workers, and the in-thread fallbacks that run their code on the main thread.
function isWorkerChunk(chunk) {
  return /(?:worker|in-thread)/i.test(chunk.name);
}

function isEngineChunk(chunk) {
  if (/engine.*worker/i.test(chunk.name)) return true;
  if (isWorkerChunk(chunk) && /SCHEDULE_CYCLE/.test(chunk.code) && !/ERMHDR/.test(chunk.code)) {
    return true;
  }
  return false;
}

export function inspectWorkerChunks(chunks, { requireEngine = false } = {}) {
  const engineChunks = chunks.filter(isEngineChunk);
  const engineNames = engineChunks.map((c) => c.name);
  if (requireEngine && engineChunks.length === 0) {
    return { ok: false, engineChunks: [], reason: 'No engine worker chunk found in build output.' };
  }
  for (const chunk of engineChunks) {
    for (const marker of FORBIDDEN_MARKERS) {
      if (marker.pattern.test(chunk.code)) {
        return {
          ok: false,
          engineChunks: engineNames,
          reason: `Engine chunk ${chunk.name} contains parser library marker ${marker.name}.`,
        };
      }
    }
  }
  const lazyOnly = [
    ...chunks.filter(isWorkerChunk).map((chunk) => ({ chunk, kind: 'Worker' })),
    ...chunks.filter(isEntryChunk).map((chunk) => ({ chunk, kind: 'Entry' })),
  ];
  for (const { chunk, kind } of lazyOnly) {
    for (const marker of PDF_MARKERS) {
      if (marker.pattern.test(chunk.code)) {
        return {
          ok: false,
          engineChunks: engineNames,
          reason: `${kind} chunk ${chunk.name} contains ${marker.name}.`,
        };
      }
    }
  }
  return { ok: true, engineChunks: engineNames };
}

if (isMainModule(import.meta.url)) {
  const args = process.argv.slice(2);
  const requireEngine = args.includes('--require-engine');
  const outDir = args.find((arg) => !arg.startsWith('--')) ?? 'dist';
  const assetsDir = join(process.cwd(), outDir, 'assets');
  const chunks = readdirSync(assetsDir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({ name, code: readFileSync(join(assetsDir, name), 'utf8') }));
  const result = inspectWorkerChunks(chunks, { requireEngine });
  if (!result.ok) {
    console.error(`Worker chunk check failed: ${result.reason}`);
    process.exitCode = 1;
  } else {
    console.log(
      result.engineChunks.length > 0
        ? `Worker chunks OK: ${result.engineChunks.join(', ')}`
        : 'Worker chunks OK: no engine worker chunk yet',
    );
  }
}

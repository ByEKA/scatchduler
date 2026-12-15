import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { reactRefresh } from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const ADAPTER_PATTERN = {
  group: [
    '@/data/mock',
    '@/data/mock/*',
    '@/data/supabase',
    '@/data/supabase/*',
    '**/data/mock/*',
    '**/data/supabase/*',
  ],
  message: 'UI code must go through hooks; only src/data/index.ts may import adapters.',
};

// src/import/** has its own `@/data/*` rule (PURE_IMPORT_PATTERN), so it repeats only the relative
// half of ADAPTER_PATTERN: the whole group would report '@/data/mock/seed' twice.
const RELATIVE_ADAPTER_PATTERN = {
  regex: '^\\.{1,2}/(?:.*/)?data/(?:mock|supabase)(?:/|$)',
  message: ADAPTER_PATTERN.message,
};

const PARSER_LIBRARIES = ['xlsx', 'papaparse', 'fast-xml-parser', 'fflate'];
const PARSER_LIBRARY_MESSAGE =
  'Parser libraries are imported statically only inside src/import; elsewhere use import().';
const PARSER_LIBRARY_PATHS = PARSER_LIBRARIES.map((name) => ({
  name,
  message: PARSER_LIBRARY_MESSAGE,
}));
// `paths` matches the bare name only; this group covers subpaths such as 'fflate/browser'.
const PARSER_LIBRARY_SUBPATHS = {
  group: PARSER_LIBRARIES.map((name) => `${name}/*`),
  message: PARSER_LIBRARY_MESSAGE,
};

// Release 1 spec §5.4 and R33 (Release 2 spec R33): jspdf loads only when the user exports a PDF,
// so only these report modules import it, and the app loads them through import(). Type imports are
// erased, so they're allowed anywhere (pdf-fonts.ts takes a jsPDF document).
const PDF_REPORT_FILES = [
  'src/features/report/pdf-draw2d.ts',
  'src/features/report/render-report.ts',
  'src/features/report/render-analysis-report.ts',
];
const PDF_LIBRARY_PATTERN = {
  regex: '^jspdf(?:/|$)',
  allowTypeImports: true,
  message: `jspdf is imported only by ${PDF_REPORT_FILES.join(', ')}; elsewhere use import().`,
};
// The PDF modules carry jspdf and the embedded font, so only the import() in
// src/features/report/export-pdf.ts loads them (no-restricted-imports doesn't check import()).
// Between themselves they import statically: render-report and render-analysis-report →
// pdf-draw2d → pdf-fonts.
const pdfModulesPattern = (modules) => ({
  regex: `^(?:@/features/report/|\\.{1,2}/(?:.*/)?)(?:${modules.join('|')})$`,
  allowTypeImports: true,
  message:
    'The PDF report modules load only through import() in src/features/report/export-pdf.ts.',
});
const PDF_MODULES_PATTERN = pdfModulesPattern([
  'pdf-draw2d',
  'pdf-fonts',
  'render-report',
  'render-analysis-report',
]);

// `group` patterns follow .gitignore rules: a bare '@/data' also matches '@/data/' as the parent
// of '@/data/types', and a file under an excluded parent can't be re-included by '!@/data/types'.
// So a bare specifier next to a negation is restricted through `paths` (an exact match) instead.
const PURE_IMPORT_MESSAGE = 'src/import is pure TypeScript: no React, hooks, UI or adapters.';
const PURE_IMPORT_PATTERN = {
  group: [
    'react',
    'react/*',
    'react-dom',
    'react-dom/*',
    '@/hooks',
    '@/hooks/*',
    '@/components',
    '@/components/*',
    '@/features',
    '@/features/*',
    '@/pages',
    '@/pages/*',
    '@/data/*',
    '!@/data/types',
    '!@/data/schedule-dates',
  ],
  message: PURE_IMPORT_MESSAGE,
};
const PURE_IMPORT_PATHS = [{ name: '@/data', message: PURE_IMPORT_MESSAGE }];

const HOOKS_IMPORT_MESSAGE =
  'Hooks use the import parser through @/import/client; other src/import modules for types only.';

const PURE_ENGINE_MESSAGE =
  'src/engine is pure TypeScript: no React, hooks, UI, adapters, DOM or parser libraries.';
const PURE_ENGINE_COMMON_GROUPS = [
  'react',
  'react/*',
  'react-dom',
  'react-dom/*',
  '@/hooks',
  '@/hooks/*',
  '@/components',
  '@/components/*',
  '@/features',
  '@/features/*',
  '@/pages',
  '@/pages/*',
  '@/data/*',
  '!@/data/types',
  '!@/data/schedule-types',
  '!@/data/schedule-dates',
];
const PURE_ENGINE_PATTERN = {
  group: [...PURE_ENGINE_COMMON_GROUPS, '@/import', '@/import/*'],
  message: PURE_ENGINE_MESSAGE,
};
const PURE_ENGINE_MATERIALIZE_PATTERN = {
  group: [...PURE_ENGINE_COMMON_GROUPS, '@/import/*', '!@/import/model'],
  message: PURE_ENGINE_MESSAGE,
};
const ENGINE_DATA_TYPES_ONLY = [
  { name: '@/data', message: PURE_ENGINE_MESSAGE },
  { name: '@/data/types', allowTypeImports: true, message: PURE_ENGINE_MESSAGE },
  { name: '@/data/schedule-types', allowTypeImports: true, message: PURE_ENGINE_MESSAGE },
];
const HOOKS_ENGINE_MESSAGE =
  'Hooks use the schedule engine through @/engine/client; other src/engine modules for types only.';
const ENGINE_HOOKS_ONLY_PATTERN = {
  group: ['@/engine', '@/engine/*'],
  allowTypeImports: true,
  message: 'Only hooks use the schedule engine, through @/engine/client.',
};
const PURE_GANTT_MESSAGE =
  'Pure Gantt and chart modules import no React or hooks so they can run headless and in PDF export.';
const ENGINE_RESTRICTED_GLOBALS = [
  'error',
  'document',
  'window',
  'HTMLCanvasElement',
  'OffscreenCanvas',
];
// The general src block's patterns before the PDF ones; the PDF report files' block reuses them.
const UI_IMPORT_PATTERNS = [
  ADAPTER_PATTERN,
  {
    group: ['@/import', '@/import/*'],
    message: 'Only hooks use the import parser, through @/import/client.',
  },
  ENGINE_HOOKS_ONLY_PATTERN,
  PARSER_LIBRARY_SUBPATHS,
];

export default defineConfig([
  globalIgnores([
    '.claude',
    'dist',
    'dist-e2e',
    'dist-supabase',
    'playwright-report-supabase',
    'test-results-supabase',
    'coverage',
    'playwright-report',
    'test-results',
    // Wrangler's local state and generated bundles (`wrangler dev`).
    '.wrangler',
    'src/components/ui',
    'src/data/supabase/database.types.ts',
    // Deno code (P2 spec §12); logic.ts next to it is linted.
    'supabase/functions/**/index.ts',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      jsxA11y.flatConfigs.recommended,
    ],
    plugins: { 'react-refresh': reactRefresh.plugin },
    languageOptions: { globals: globals.browser },
    rules: {
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['public/**/*.js'],
    languageOptions: { sourceType: 'script', globals: globals.browser },
  },
  {
    files: ['scripts/**', '*.config.*'],
    languageOptions: { globals: globals.node },
  },
  // Import boundaries (P2 data layer; P3 core & P4 core spec §3 and S7). A flat-config block
  // replaces `no-restricted-imports` instead of merging it, so each block that touches a file
  // lists every rule that applies there. scripts/import-boundaries.test.mjs pins these blocks.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/data/**', 'src/test/**', 'src/hooks/**', 'src/import/**', 'src/engine/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [...UI_IMPORT_PATTERNS, PDF_LIBRARY_PATTERN, PDF_MODULES_PATTERN],
          paths: PARSER_LIBRARY_PATHS,
        },
      ],
    },
  },
  {
    // The block above, but these files may import jspdf and the PDF modules below them.
    files: PDF_REPORT_FILES,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...UI_IMPORT_PATTERNS,
            pdfModulesPattern(['render-report', 'render-analysis-report']),
          ],
          paths: PARSER_LIBRARY_PATHS,
        },
      ],
    },
  },
  {
    files: ['src/hooks/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ADAPTER_PATTERN,
            {
              group: ['@/import/*', '!@/import/client'],
              allowTypeImports: true,
              message: HOOKS_IMPORT_MESSAGE,
            },
            {
              group: ['@/engine/*', '!@/engine/client'],
              allowTypeImports: true,
              message: HOOKS_ENGINE_MESSAGE,
            },
            PARSER_LIBRARY_SUBPATHS,
            PDF_LIBRARY_PATTERN,
            PDF_MODULES_PATTERN,
          ],
          paths: [
            { name: '@/import', allowTypeImports: true, message: HOOKS_IMPORT_MESSAGE },
            { name: '@/engine', allowTypeImports: true, message: HOOKS_ENGINE_MESSAGE },
            ...PARSER_LIBRARY_PATHS,
          ],
        },
      ],
    },
  },
  {
    files: ['src/data/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [PARSER_LIBRARY_SUBPATHS, PDF_LIBRARY_PATTERN, PDF_MODULES_PATTERN],
          paths: PARSER_LIBRARY_PATHS,
        },
      ],
    },
  },
  {
    // Release 1 spec §5.1: the engine and the import reader load this module at runtime, so it
    // stays as pure as they are.
    files: ['src/data/schedule-dates.ts'],
    rules: {
      'no-restricted-globals': ENGINE_RESTRICTED_GLOBALS,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PURE_ENGINE_PATTERN,
            RELATIVE_ADAPTER_PATTERN,
            PARSER_LIBRARY_SUBPATHS,
            PDF_LIBRARY_PATTERN,
          ],
          paths: [...ENGINE_DATA_TYPES_ONLY, ...PARSER_LIBRARY_PATHS],
        },
      ],
    },
  },
  {
    files: ['src/import/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [PURE_IMPORT_PATTERN, RELATIVE_ADAPTER_PATTERN, PDF_LIBRARY_PATTERN],
          paths: PURE_IMPORT_PATHS,
        },
      ],
    },
  },
  {
    files: ['src/import/client.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PURE_IMPORT_PATTERN,
            RELATIVE_ADAPTER_PATTERN,
            {
              group: ['./*', '!./protocol'],
              allowTypeImports: true,
              message:
                'client.ts statically imports only ./protocol; it loads ./in-thread with import().',
            },
            PDF_LIBRARY_PATTERN,
          ],
          paths: PURE_IMPORT_PATHS,
        },
      ],
    },
  },
  {
    files: ['src/engine/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ENGINE_RESTRICTED_GLOBALS,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PURE_ENGINE_PATTERN,
            RELATIVE_ADAPTER_PATTERN,
            PARSER_LIBRARY_SUBPATHS,
            PDF_LIBRARY_PATTERN,
          ],
          paths: [...ENGINE_DATA_TYPES_ONLY, ...PARSER_LIBRARY_PATHS],
        },
      ],
    },
  },
  {
    files: ['src/engine/materialize.ts'],
    rules: {
      'no-restricted-globals': ENGINE_RESTRICTED_GLOBALS,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PURE_ENGINE_MATERIALIZE_PATTERN,
            RELATIVE_ADAPTER_PATTERN,
            PARSER_LIBRARY_SUBPATHS,
            PDF_LIBRARY_PATTERN,
          ],
          paths: [
            ...ENGINE_DATA_TYPES_ONLY,
            { name: '@/import', message: PURE_ENGINE_MESSAGE },
            { name: '@/import/model', allowTypeImports: true, message: PURE_ENGINE_MESSAGE },
            ...PARSER_LIBRARY_PATHS,
          ],
        },
      ],
    },
  },
  {
    files: ['src/engine/client.ts'],
    rules: {
      'no-restricted-globals': ENGINE_RESTRICTED_GLOBALS,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PURE_ENGINE_PATTERN,
            RELATIVE_ADAPTER_PATTERN,
            PARSER_LIBRARY_SUBPATHS,
            {
              group: ['./*', '!./protocol'],
              allowTypeImports: true,
              message:
                'client.ts statically imports only ./protocol; it loads ./materialize and ./in-thread with import().',
            },
            PDF_LIBRARY_PATTERN,
          ],
          paths: [...ENGINE_DATA_TYPES_ONLY, ...PARSER_LIBRARY_PATHS],
        },
      ],
    },
  },
  {
    files: [
      'src/features/schedule/gantt/draw2d.ts',
      'src/features/schedule/gantt/renderer.ts',
      'src/features/schedule/gantt/timescale.ts',
      'src/features/schedule/gantt/links.ts',
      'src/features/schedule/gantt/hit-test.ts',
      // Release 2 spec §5.4 and S3: the analytics charts draw through Draw2D on screen and in the PDF.
      'src/features/analytics/charts/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ADAPTER_PATTERN,
            {
              group: ['@/import', '@/import/*'],
              message: 'Only hooks use the import parser, through @/import/client.',
            },
            ENGINE_HOOKS_ONLY_PATTERN,
            PARSER_LIBRARY_SUBPATHS,
            {
              group: ['react', 'react/*', 'react-dom', 'react-dom/*', '@/hooks', '@/hooks/*'],
              message: PURE_GANTT_MESSAGE,
            },
            PDF_LIBRARY_PATTERN,
            PDF_MODULES_PATTERN,
          ],
          paths: PARSER_LIBRARY_PATHS,
        },
      ],
    },
  },
  // Spec D47: component and feature tests may import the import/engine clients and fixtures while
  // keeping the data-layer adapter boundary.
  {
    files: ['src/**/*.test.{ts,tsx}'],
    ignores: ['src/data/**', 'src/import/**', 'src/engine/**', 'src/test/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [ADAPTER_PATTERN] }],
    },
  },
]);

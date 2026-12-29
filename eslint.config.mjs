import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import boundaries from 'eslint-plugin-boundaries'

/**
 * Architecture rules (docs/architecture.md §2). Two mechanisms:
 *  - eslint-plugin-boundaries: who may import whom among our own files;
 *  - no-restricted-imports: framework/infra packages banned from the domain,
 *    and the privileged DB connection banned outside jobs/scripts/internal API.
 */

const FRAMEWORK_AND_INFRA = [
  { name: 'next', message: 'domain é TypeScript puro (ADR-0001).' },
  { name: 'react', message: 'domain é TypeScript puro (ADR-0001).' },
  { name: 'zod', message: 'Validação de entrada fica em application (schemas).' },
  { name: 'drizzle-orm', message: 'Persistência fica em infrastructure.' },
  { name: 'postgres', message: 'Persistência fica em infrastructure.' },
]
const FRAMEWORK_AND_INFRA_PATTERNS = [
  {
    group: ['next/*', 'react/*', 'react-dom', 'react-dom/*'],
    message: 'domain é TypeScript puro.',
  },
  {
    group: ['drizzle-orm/*', '@supabase/*'],
    message: 'Persistência e auth ficam em infrastructure.',
  },
  {
    group: [
      '@/shared/db',
      '@/shared/db/*',
      '@/shared/auth',
      '@/shared/auth/*',
      '@/shared/config/*',
    ],
    message: 'domain não conhece banco, sessão nem ambiente.',
  },
]

const SERVICE_DB = {
  group: ['@/shared/db/service', '**/shared/db/service'],
  message:
    'Conexão privilegiada (ignora RLS): só em app/api/internal, scripts e modules/*/infrastructure/jobs (ADR-0003).',
}

const ADMIN_AUTH = {
  group: ['@/shared/auth/admin-client', '**/shared/auth/admin-client'],
  message:
    'Cliente Auth admin (chave secreta): só em modules/identity/infrastructure/admin-invitations, scripts e jobs.',
}

export default defineConfig([
  ...nextVitals,
  ...nextTs,

  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'referencias/**',
    'supabase/**',
  ]),

  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': ['error', { allow: ['error'] }],
    },
  },

  // Layer boundaries among our own files.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { typescript: { alwaysTryTypes: true } },
      'boundaries/include': ['src/**/*'],
      'boundaries/elements': [
        {
          type: 'domain',
          partialMatch: false,
          pattern: 'src/modules/*/domain/**',
          capture: ['module'],
        },
        {
          type: 'application',
          partialMatch: false,
          pattern: 'src/modules/*/application/**',
          capture: ['module'],
        },
        {
          type: 'jobs',
          partialMatch: false,
          pattern: 'src/modules/*/infrastructure/jobs/**',
          capture: ['module'],
        },
        {
          type: 'infrastructure',
          partialMatch: false,
          pattern: 'src/modules/*/infrastructure/**',
          capture: ['module'],
        },
        {
          type: 'module-ui',
          partialMatch: false,
          pattern: 'src/modules/*/ui/**',
          capture: ['module'],
        },
        {
          type: 'module-index',
          partialMatch: false,
          pattern: 'src/modules/*',
          capture: ['module'],
        },
        { type: 'shared-pure', partialMatch: false, pattern: 'src/shared/{errors,time}/**' },
        { type: 'shared', partialMatch: false, pattern: 'src/shared/**' },
        { type: 'app', partialMatch: false, pattern: 'src' },
        { type: 'app', partialMatch: false, pattern: 'src/app/**' },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            // Inside one module.
            {
              from: { element: { type: 'domain' } },
              allow: {
                to: [
                  {
                    element: {
                      type: 'domain',
                      captured: { module: '{{ from.element.captured.module }}' },
                    },
                  },
                  { element: { type: 'shared-pure' } },
                ],
              },
            },
            {
              from: { element: { type: 'application' } },
              allow: {
                to: [
                  {
                    element: {
                      types: ['domain', 'application'],
                      captured: { module: '{{ from.element.captured.module }}' },
                    },
                  },
                  { element: { type: 'shared-pure' } },
                  { element: { type: 'module-index' } },
                ],
              },
            },
            {
              from: { element: { types: ['infrastructure', 'jobs'] } },
              allow: {
                to: [
                  {
                    element: {
                      types: ['domain', 'application', 'infrastructure', 'jobs'],
                      captured: { module: '{{ from.element.captured.module }}' },
                    },
                  },
                  { element: { types: ['shared', 'shared-pure', 'module-index'] } },
                ],
              },
            },
            {
              from: { element: { type: 'module-ui' } },
              allow: {
                to: [
                  {
                    element: {
                      types: ['domain', 'module-ui'],
                      captured: { module: '{{ from.element.captured.module }}' },
                    },
                  },
                  { element: { types: ['shared', 'shared-pure', 'module-index'] } },
                ],
              },
            },
            {
              // The composition root of a module wires its own layers.
              from: { element: { type: 'module-index' } },
              allow: {
                to: [
                  { element: { captured: { module: '{{ from.element.captured.module }}' } } },
                  { element: { types: ['shared', 'shared-pure', 'module-index'] } },
                ],
              },
            },
            // Adapters reach modules only through their public index.
            {
              from: { element: { type: 'app' } },
              allow: {
                to: { element: { types: ['app', 'module-index', 'shared', 'shared-pure'] } },
              },
            },
            {
              from: { element: { types: ['shared', 'shared-pure'] } },
              allow: { to: { element: { types: ['shared', 'shared-pure'] } } },
            },
          ],
        },
      ],
    },
  },

  // Domain: no framework, persistence or validation libraries.
  {
    files: [
      'src/modules/*/domain/**/*.{ts,tsx}',
      'src/shared/errors/**/*.ts',
      'src/shared/time/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: FRAMEWORK_AND_INFRA, patterns: FRAMEWORK_AND_INFRA_PATTERNS },
      ],
    },
  },

  // Privileged connection and Auth admin client: banned everywhere ...
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/modules/*/domain/**', 'src/shared/errors/**', 'src/shared/time/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [SERVICE_DB, ADMIN_AUTH] }] },
  },
  // The invite adapter needs the Auth admin API, never the privileged DB.
  {
    files: [
      'src/modules/identity/infrastructure/admin-invitations.ts',
      'src/shared/auth/admin-client.ts',
    ],
    rules: { 'no-restricted-imports': ['error', { patterns: [SERVICE_DB] }] },
  },
  // ... except where it belongs.
  {
    files: [
      'src/app/api/internal/**/*.ts',
      'src/modules/*/infrastructure/jobs/**/*.ts',
      'src/shared/db/service.ts',
      'scripts/**/*.ts',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },

  // The logger is the only place that writes to stdout.
  { files: ['src/shared/logger/logger.ts'], rules: { 'no-console': 'off' } },

  // Tests and scripts may log and use the console.
  {
    files: ['tests/**/*.ts', 'scripts/**/*.{ts,mjs}', '**/*.test.{ts,tsx}', '**/*.int.test.ts'],
    rules: { 'no-console': 'off' },
  },
])

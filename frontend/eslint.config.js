import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Frontières entre couches (clean architecture par feature) :
 *   presentation → application → domain ← infrastructure
 * Implémentées avec no-restricted-imports, une configuration par couche.
 */
const crossFeature = {
  group: ['@/features/*/*'],
  message: 'Une feature ne s\'importe que via son index.ts (@/features/<nom>).',
};
const noApp = { group: ['@/app', '@/app/*'], message: 'Les features ne dépendent jamais du composition root.' };
const noMocks = { group: ['@/mocks', '@/mocks/*'], message: 'Seule la couche infrastructure (mock-*.repository) accède aux mocks.' };
const noInfra = {
  group: ['**/infrastructure/*', '**/infrastructure', '@/core/infrastructure/*'],
  message: 'Cette couche ne dépend pas de l\'infrastructure.',
};
const noPresentation = { group: ['**/presentation/*', '@/core/presentation/*'], message: 'Dépendance vers la présentation interdite.' };
const noApplication = { group: ['**/application/*', '@/core/application/*'], message: 'Le domaine ne dépend pas de l\'application.' };
const noFrameworks = ['react', 'react-dom', 'axios', 'zustand', '@tanstack/react-query', 'react-router-dom'];

const restrict = (patterns, paths = []) => ['error', { patterns, paths: paths.map((name) => ({ name, message: `${name} interdit dans cette couche.` })) }];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.strict],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'dangerouslySetInnerHTML est interdit.' },
      ],
    },
  },
  {
    files: ['src/features/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': restrict([crossFeature, noApp, noMocks]) },
  },
  {
    files: ['src/features/*/domain/**/*.ts', 'src/core/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': restrict([crossFeature, noApp, noMocks, noInfra, noPresentation, noApplication], noFrameworks),
    },
  },
  {
    files: ['src/features/*/application/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': restrict([crossFeature, noApp, noMocks, noPresentation], ['axios']) },
  },
  {
    files: ['src/features/*/presentation/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': restrict([crossFeature, noApp, noMocks, noInfra], ['axios']) },
  },
  {
    files: ['src/features/*/infrastructure/**/*.ts'],
    rules: { 'no-restricted-imports': restrict([crossFeature, noApp, noPresentation]) },
  },
  {
    files: ['src/core/presentation/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': restrict([{ group: ['@/features/*', '@/app/*'], message: 'Le design system est indépendant des features.' }], ['axios']) },
  },
);

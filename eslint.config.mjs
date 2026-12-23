// DEV TOOLING ONLY (not used by `next build`). Run: npm run lint:hooks
// Enforces React's rules of hooks across src/ — catches "hook after early return" (BUG-109).
// The stub plugin below only lets existing `// eslint-disable-next-line @next/next/...`
// comments resolve; it enables no extra rules.
import tseslint from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';

const nextStub = { rules: { 'no-img-element': { create: () => ({}) } } };

export default [
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': hooks, '@typescript-eslint': tseslint.plugin, '@next/next': nextStub },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: { 'react-hooks/rules-of-hooks': 'error' },
  },
];

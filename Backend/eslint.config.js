const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'uploads/', 'coverage/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: globals.node },
    rules: {
      // Express recognises an error handler by its four parameters, used or not
      'no-unused-vars': ['error', { argsIgnorePattern: '^(_|req$|res$|next$)', ignoreRestSiblings: true }],
      'no-duplicate-imports': 'error',
    },
  },
  { files: ['tests/**/*.js'], languageOptions: { globals: globals.jest } },
];

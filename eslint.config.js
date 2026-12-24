const js = require('@eslint/js')
const stylistic = require('@stylistic/eslint-plugin')
const globals = require('globals')

module.exports = [
  js.configs.recommended,
  stylistic.configs.customize({
    arrowParens: false,
    braceStyle: '1tbs',
    indent: 2,
    quotes: 'single',
    semi: false,
  }),
  {
    languageOptions: {
      sourceType: 'commonjs',
      globals: globals.node,
    },
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {
      globals: globals.mocha,
    },
  },
]

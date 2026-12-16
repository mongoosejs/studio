'use strict';

const { defineConfig } = require('eslint/config');

const rules = {
  // Errors: probable bugs
  semi: 'error',
  'no-throw-literal': 'error',
  'quote-props': ['error', 'as-needed'],
  'no-dupe-keys': 'error',
  'no-const-assign': 'error',
  'no-undef': 'error',
  'no-unreachable': 'error',

  // Warnings: style and readability concerns
  indent: ['warn', 2, { SwitchCase: 1, VariableDeclarator: 2 }],
  quotes: ['warn', 'single'],
  'comma-dangle': ['warn', 'never'],
  'object-curly-spacing': ['warn', 'always'],
  'prefer-const': 'warn',
  'no-extra-semi': 'warn',
  'comma-spacing': ['warn', { before: false, after: true }],
  'comma-style': 'warn',
  'keyword-spacing': 'warn',
  'no-whitespace-before-property': 'warn',
  'no-multi-spaces': 'warn',
  'func-call-spacing': 'warn',
  'key-spacing': ['warn', { beforeColon: false, afterColon: true }],
  'space-before-blocks': 'warn',
  'space-before-function-paren': ['warn', 'never'],
  'space-infix-ops': 'warn',
  'space-unary-ops': 'error',
  'no-var': 'warn'
};

module.exports = defineConfig([
  {
    ignores: ['frontend/public/*', 'frontend/public/**']
  },
  {
    files: ['backend/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        fetch: true,
        URL: true,
        TextDecoder: true,
        setTimeout: true,
        process: true,
        console: true,
        __dirname: true
      }
    },
    rules
  },
  {
    files: ['frontend/src/**/*.js', 'frontend/src/*.js', 'frontend/index.js'],
    languageOptions: {
      globals: {
        Prism: true,
        window: true,
        document: true,
        console: true,
        Vue: true,
        VueRouter: true,
        CodeMirror: true,
        Chart: true,
        URLSearchParams: true,
        URL: true,
        fetch: true,
        __dirname: true,
        process: true,
        clearTimeout: true,
        setTimeout: true,
        navigator: true,
        TextDecoder: true,
        AbortController: true,
        clearTimeout: true,
        requestAnimationFrame: true,
        localStorage: true,
        getComputedStyle: true,
        CustomEvent: true,
        setInterval: true,
        clearInterval: true
      },
      sourceType: 'commonjs'
    },
    rules
  },
  {
    files: ['test/**/*.js', 'seed/**/*.js', 'scripts/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        fetch: true,
        URL: true,
        Response: true,
        TextEncoder: true,
        setTimeout: true,
        process: true,
        console: true,
        __dirname: true
      }
    },
    rules
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {
      globals: {
        describe: true,
        it: true,
        before: true,
        beforeEach: true,
        after: true,
        afterEach: true
      }
    }
  },
  {
    // Set by test/frontend/setup.js
    files: ['test/frontend/**/*.js'],
    languageOptions: {
      globals: {
        window: true,
        appInstance: true
      }
    }
  }
]);

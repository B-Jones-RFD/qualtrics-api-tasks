---
'@b-jones-rfd/qualtrics-api-tasks': major
---

**3.0: ESM only, Node.js 22.12 or later**

- **ESM only.** The package ships one ES module build (`dist/index.js`, `dist/index.d.ts`) and no CommonJS build. CommonJS projects on Node.js 22.12 or later can still `require()` it.
- **Node.js 22.12 or later.** `engines.node` is `>=22.12.0`; CI tests 22.12.0 and the latest 22, 24 and 26.
- **TypeScript.** The published declarations are checked against the oldest TypeScript release from the last two years.
- The API is unchanged: every export, option and result type is the same as in 2.0.

**Breaking changes**

- Node.js 20 and Node.js 22 before 22.12 are no longer supported. Upgrade Node.js to 22.12 or later.
- There is no CommonJS build. `import` works as before. In a CommonJS project, `require('@b-jones-rfd/qualtrics-api-tasks')` keeps working on Node.js 22.12 or later, where Node loads ES modules from `require()`. Tooling that resolved the `require` condition or the `module` field directly now gets the ES module from the `default` condition.

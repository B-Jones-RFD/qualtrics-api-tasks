---
'@b-jones-rfd/qualtrics-api-tasks': patch
---

Documentation

- **Every exported type and option is documented.** Editor hover and the generated reference now describe each option and response field, with its default.
- **Action factories link to their connection member** and to the Qualtrics reference for their endpoint. `createQualtricsConnection` has an example.
- **The README follows the package layout.** It adds requirements (Node.js 22.12, TypeScript, Qualtrics API v3), a connection options table, a `FailureCode` table and action tables, and links to the generated API reference for full option detail. The examples use `createQualtricsConnection`.

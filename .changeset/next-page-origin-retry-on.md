---
'@b-jones-rfd/qualtrics-api-tasks': patch
---

Security and reliability fixes

- **Requests never leave the datacenter host.** A `nextPage` link whose path started with `//` (for example `https://ca1.qualtrics.com//other.example/…`) passed the host check, but the request went to the other host with the connection's credentials. The transport now refuses any request whose origin is not `https://<datacenterId>.qualtrics.com`, and the action returns a `Failure` without calling `fetch`. This affected `getNextDistributionsPage`, `getNextLibraryMessagesPage` and the `iterate…` and `listAll…` actions built on them.
- **A `retryOn` that throws no longer makes an action reject.** Retrying stops, and the action resolves to the failure `retryOn` was called with.

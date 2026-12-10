# Security Policy

This package sends Qualtrics API tokens and OAuth client credentials over the
network on your behalf, so security reports are taken seriously.

## Supported versions

| Version | Supported           |
| ------- | ------------------- |
| 5.x     | Yes                 |
| 4.x     | Security fixes only |
| < 4.0   | No                  |

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Use GitHub's private vulnerability reporting:
<https://github.com/B-Jones-RFD/qualtrics-api-tasks/security/advisories/new>.

Include what you found, how to reproduce it, and the version affected. You
should hear back within a week. If the report is confirmed, a fix will be
released as a patch and a GitHub Security Advisory published once it is
available.

## Scope notes

- Credentials (`apiToken`, per-call `bearerToken`, OAuth client id/secret) are
  held in memory for the lifetime of a connection and sent only to
  `https://<datacenterId>.qualtrics.com`.
- Every request goes over HTTPS using Node's built-in `fetch`; TLS verification
  is never disabled by this package.
- A request whose URL would leave `https://<datacenterId>.qualtrics.com` is
  refused before it is sent. That covers a `nextPage` link on another host, one
  carrying user info, and a path that resolves to another origin.
- The package sets its own authentication headers and takes no headers from
  the caller.
- Error messages returned in a `Failure` may include the Qualtrics error text
  but never echo credentials: a refused `bearerToken`, `clientId`,
  `clientSecret` or `scope` is described by its type only.

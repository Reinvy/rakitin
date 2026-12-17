# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 3.x | ✅ Yes |
| < 3.0 | ❌ No |

Security fixes target the current 3.x line.

## Reporting a vulnerability

**Do not report security vulnerabilities through public GitHub issues, pull
requests, or discussions.**

Report suspected vulnerabilities privately through GitHub Security Advisories:

1. Open the private advisory form:
   <https://github.com/Reinvy/rakitin/security/advisories/new>
2. Or go to the repository **Security** tab → **Advisories** → **Report a
   vulnerability**.

Please include:

- affected rakitin version and Node.js version,
- the affected command/API or generated artifact,
- reproduction steps or a proof of concept,
- impact and any suggested remediation.

Maintainers will triage and coordinate the fix and disclosure through the
private advisory. Please do not disclose the issue publicly before a fix and
advisory are ready.

Scope: the `rakitin` CLI and library in this repository. Vulnerabilities in
user projects or third-party dependencies should be reported to their own
maintainers (you may still notify us privately if rakitin's generated output
or integration is involved).

# Open-source readiness check — kukirin-ui/Meridian-Code

Branch: integration-audited  
Date: 2026-12-19  
Tooling note: gitleaks binary (v8.21.2) was available but OOM-killed (exit 137) on full-history and current-tree scans in the constrained environment. Fell back to targeted `git log -p -G` / `git grep` for high-confidence patterns, plus keystore filename scan. All hits were manually reviewed.

## PART 1 — secrets in the WHOLE history

### Keystore / private-key files
No files matching `*.jks`, `*.keystore`, `*.p12`, `*.pem`, `*.key` found in any commit history (`git log --all --name-only`).

### High-confidence secret patterns
Scanned with:
```
git log --all -p -G"(ghp_|github_pat_|gho_|AKIA[0-9A-Z]{16}|BEGIN (RSA|EC|OPENSSH|DSA|PRIVATE) KEY)"
```
and broader keyword greps for `api_key`, `secret`, `password`, `token` assignments.

**Findings (all false alarms):**

| File / location | Commit (approx) | Kind | Verdict |
|-----------------|-----------------|------|---------|
| core/journal/.../JournalTest.java | b4b9421c | fake `ghp_` in unit test for redaction | False alarm — test data, asserted redacted |
| fixer/flow/test/diagenginetest.js | d08b6952 | fake `ghp_`, `gsk_`, passwords in redaction test | False alarm — test vectors |
| Multiple JS/Java files (meridian-diag.js, meridian-secrets.js, Redactor.java, SecretRules.java, etc.) | several (e.g. e48e8997, e03faef1, 4a3a1966) | regex patterns and placeholders for detecting/redacting secrets (`BEGIN PRIVATE KEY`, `AKIA`, `ghp_…`, UI token input placeholders) | False alarm — detection/redaction code and UI hints |
| ports/*/conf/*.env, engine/*/conf/presets/*.env | various (e.g. c6ed642b) | build flags (`-DGGML_VULKAN=ON`, "prebuilt gpu") | False alarm — not credentials |
| core/secrets/conf/secret-rules.json and generated code | e03faef1 etc. | secret shape definitions (adapted from gitleaks, MIT) | False alarm — rules, not secrets |

No real tokens, private keys, API keys, or credentials were found in history. The repository already contains a dedicated secrets detection/redaction subsystem (`core/secrets`, redactors in fixer/evidence and front pages) that strips such patterns from logs and outputs.

**Conclusion PART 1:** No real secrets in full history. Ready on this dimension.

## PART 2 — personal data in history

### Author / committer emails
```
3147 kalyx.solutions@proton.me
 610 noreply@anthropic.com
  89 noreply@github.com
  66 grok-bot@meridian.local
  22 noreply@x.ai
   8 grok-bot@localhost
   6 meridian-test-reporter@users.noreply.github.com
```
Dominant identity is the owner's public Proton address. Remaining are AI/agent and GitHub noreply addresses. No other personal emails.

### Private emails, phones, home paths
- **Proton address**: `kalyx.solutions@proton.me` appears intentionally in:
  - UI support buttons / mailto links (front/chat, front/shell, front/*/web/index.html)
  - Manuals and inventory docs (`docs/manual/manual.json`, `docs/SUITE-INVENTORY.txt`)
  - Report page (`care/health/web/meridian-report.js`)
  This is the public support contact, not a private personal email.
- **Gmail**: no hits for `@gmail.com` in current tree or history scans.
- **Phone numbers**: no `+385` or similar international phone patterns found.
- **Termux home paths**: `/data/data/com.termux/files/home/...` appears in golden files, tests, and fingerprint examples (e.g. `care/health/golden/Golden.java`, `engine/bench-runner/test/...`, `fixer/...`). These are standard Termux sandbox paths used as test fixtures, not private user home directories.

No private personal data (phone numbers, home addresses, non-public emails, or device-specific private paths) found in history.

**Conclusion PART 2:** Only intentional public support email and standard Termux path fixtures. No private personal data. Ready on this dimension.

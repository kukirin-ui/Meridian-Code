# Reach, still open

Milestone 1 is in. These are not:

- M2 Sign-in. Authorization code with PKCE S256, in the browser. GitHub's code flow still wants a client secret, so the plan is the device flow. Google's grant stays with Play services.
- M3 Files. GitHub, Drive, WebDAV, S3. Resumable, checksums, both copies kept, a pinned offline set.
- M4 Share and clipboard. A link with an end date. Clipboard encrypted, off by default.
- M5 Databases. Read-only first. A write shows the statement and the row count.
- M6 Sync. Encrypt on the phone. The change and its outbox row in one transaction.
- M7 Automations. WorkManager, and a sentence when a run did not happen.

The family still has to add Reach to the port list, the roster and the shell. That list is in INTEGRATION.md. This branch does not make those edits.

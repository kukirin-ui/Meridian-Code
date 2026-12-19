# Career Library: rules

## Its own

1. A package is rejected unless its profession, competencies, and source references validate.
   Checked by: `node tools/check/test_stations.js library/career`.
2. Competency IDs are stable and unique within a package; every prerequisite resolves.
   Checked by: `careertest.js`.
3. Cyclic prerequisite graphs are refused.
   Checked by: `careertest.js`.
4. A source URL must use HTTPS or HTTP; unknown or unsupported sources are not fabricated.
   Checked by: `careertest.js`.
5. Only source-backed verified/corroborated records may be submitted as SOURCE; all other claim states remain UNVERIFIED.
   Checked by: `careertest.js`.
6. Meridian publication uses `MeridianMind.put`; no direct database, duplicate search engine, trust ledger, or model-port access is permitted.
   Checked by: `careertest.js`.
7. Standalone validation and export must work when Meridian is absent.
   Checked by: `careertest.js`.

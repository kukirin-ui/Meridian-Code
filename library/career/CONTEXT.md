# Career Library

A portable, evidence-backed profession and competency catalog with an optional Meridian Mind adapter.

- Kind: script · state: built · after: - · web after: mind
- Public content is portable Markdown/JSON; Meridian is an optional host.
- This station validates profession packages and competency graphs, exports portable JSON packages, renders compact knowledge records, and publishes sourced skills through the existing `MeridianMind.put` contract. The initial catalog contains five starter dossiers (Android Developer, Web Designer, Software Developer, Media Programmer, and Android Platform / On-device AI Engineer) with 21 competencies. Source-backed claims include dated official references and concise supporting sections; claims without adequate evidence remain provisional and publish as UNVERIFIED.
- It does not own a database, search index, model router, source fetcher, trust ledger, or assessment authority.

## Package contract

A package contains a profession identity, version, competencies, and source records. Competencies have stable IDs, learning outcomes, prerequisites, evidence requirements, and a claim status. All references must resolve before publication.

## Meridian integration

The shared Parallel page loads this station after `MeridianMind`. Coder, Media, and Fixer consume its `context(query, limit)` result as supplementary professional guidance; their existing task-specific knowledge and diagnostic evidence remain primary.

The adapter writes one `skill` record at a time through `MeridianMind.put`. It never writes directly to SQLite and never promotes trust beyond the existing Mind policy. Verified source-backed content is submitted as SOURCE; provisional, disputed, inferred, outdated, or unknown material remains UNVERIFIED. Without Meridian, validation and JSON package export remain fully usable.

## Consumers

Coder, Media, and Fixer continue to use their existing knowledge retrieval and repair paths. Career skill records become available through the shared Mind knowledge store; this station does not introduce parallel retrieval or model orchestration.

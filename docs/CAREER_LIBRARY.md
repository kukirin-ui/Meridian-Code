# Meridian Career Library — integration contract

## Purpose

The Career Library is a standalone-first, source-traceable catalog of professions, competencies, prerequisites, workflows, standards, projects, and evidence requirements. It must remain useful without Meridian.

## Current implementation

The initial Meridian station is `library/career`. It validates package identity, source references, competency IDs, prerequisite references, and cycles; exports portable JSON; maps competencies to existing Mind `skill` records through `MeridianMind.put`; and retrieves profession-specific context through `MeridianMind.query`. It does not create another database or retrieval engine.

## Trust boundary

A competency marked `verified` or `corroborated` with at least one referenced source is submitted as `SOURCE`. Other claim states are submitted as `UNVERIFIED`. Mind remains authoritative and applies its existing trust policy. A source being present does not prove that the source supports every sentence; human/source review is still required.

## Consumers

Coder, Media, and Fixer already use Meridian's knowledge infrastructure. Published career competencies enter the shared Mind knowledge store and can be retrieved through existing knowledge flows. The initial change deliberately avoids editing those three engines until end-to-end retrieval tests establish which exact context adapters are used in each flow.

## Standalone format

A portable package is JSON/Markdown and must not require Android, Core, a model, or a cloud service. The validation API is deterministic and has no network access. Source fetching and source-content verification are separate responsibilities.

## Known limitations

- Publication writes one Mind record at a time; if a later write fails, earlier writes remain. The result reports the partial count and failed competency.
- The initial validator checks reference integrity and graph cycles; it does not independently fetch URLs or verify that excerpts support claims.
- The first station exposes a JavaScript API; UI integration and a full profession catalog are follow-up work.
- No assessment result confers legal authorization or a regulated qualification.

## Verification

Run `node tools/check/test_stations.js library/career`. Then run the repository-wide station and integration checks. A successful station test is not a full Android/device validation.

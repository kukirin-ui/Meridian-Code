# Meridian Career Library — Master Edition

**Edition:** Master 1.0  
**Status:** Standalone-first architecture with an initial Meridian adapter  
**Owner:** Alen Požun  
**Implementation branch:** `feat/career-library-master`

## 1. Product definition

Meridian Career Library (MCL) is an evidence-backed professional knowledge architecture. It describes professions as structured systems of work: responsibilities, outcomes, knowledge domains, competencies, tools, standards, workflows, quality criteria, failure modes, practical projects, and evidence of competence.

MCL is not a job board, generic course catalog, chatbot, or certificate generator. Reading a module is not proof of competence. Completing a project is not automatically a professional qualification. Regulated work still requires the licences, supervision, and authorization applicable in the relevant jurisdiction.

The library must work independently as versioned Markdown and JSON. Meridian is an optional host and consumer.

## 2. Core principles

1. **Standalone first.** Canonical content must remain readable and useful without Android, Core, a model, a database, or a cloud account.
2. **Evidence before authority.** Important claims retain source identifiers, source locations, review status, and known limitations.
3. **Profession-specific depth.** A shared framework must not flatten the differences between software, design, engineering, trades, health, media, and other occupations.
4. **Knowledge is not competence.** Understanding, practical execution, quality, evidence, and legal authorization are separate concepts.
5. **One owner per capability.** Meridian integration reuses existing Mind, retrieval, learning, trust, and model-routing owners.
6. **No invented completeness.** Coverage and evidence are measured separately; unknowns remain visible.
7. **Versioned knowledge.** Every profession, source, standard, and module carries version/review metadata.

## 3. Profession taxonomy

Initial occupational families:

- Software and IT
- Design and Digital Media
- Data and Artificial Intelligence
- Cybersecurity
- Engineering
- Construction and Skilled Trades
- Business and Operations
- Finance and Administration
- Science and Research
- Media and Communication
- Health and Care
- Education and Training
- Logistics and Transport
- Hospitality and Services

A profession has a stable machine identifier independent of its translated display name. Example identifiers:

- `SOFTWARE.DEVELOPER`
- `SOFTWARE.ANDROID_DEVELOPER`
- `DIGITAL.WEB_DESIGNER`
- `MEDIA.MEDIA_PROGRAMMER`
- `DATA.DATA_ANALYST`

Specializations are linked to a profession when they share the same occupational identity and competency base. A specialization becomes a separate profession only when the work boundary or requirements materially differ.

## 4. Profession dossier

Each profession dossier should contain:

1. Identity, scope, boundaries, and related occupations.
2. Work outcomes, responsibilities, stakeholders, and deliverables.
3. Foundational, core, applied, advanced, and specialist knowledge domains.
4. A competency map with prerequisites and observable behaviours.
5. Tools, technologies, materials, and alternatives.
6. Standards, regulations, issuing bodies, jurisdiction, and effective dates.
7. End-to-end professional workflows, decision points, inputs, and outputs.
8. Quality criteria: correctness, reliability, safety, accessibility, maintainability, performance, usability, and compliance where relevant.
9. Troubleshooting: symptoms, possible causes, diagnostic checks, safe actions, verification, and escalation.
10. Practical projects mapped to competencies and acceptance criteria.
11. Professional practice: ethics, communication, documentation, collaboration, and risk.
12. Career progression and specialist/leadership pathways.
13. Sources, claim-level evidence, conflicts, and unresolved questions.
14. Review date, version history, owner, and next review.

## 5. Competency model

A competency is a stable, reusable statement of professional capability. It should define:

- stable ID and title;
- profession and domain;
- description and observable behaviour;
- prerequisites;
- knowledge and practical actions;
- quality criteria;
- assessment method;
- evidence requirements;
- source IDs;
- level and claim status;
- review history.

Suggested internal levels:

| Level | Meaning |
|---|---|
| L0 | Unfamiliar |
| L1 | Foundation; guided work |
| L2 | Applied; common tasks independently |
| L3 | Professional; reliable delivery under normal constraints |
| L4 | Advanced; complex work and review of others |
| L5 | Expert; deep specialist judgment and contribution |

These are MCL's internal descriptors, not universal qualifications.

Competencies form a directed prerequisite graph. Every prerequisite must resolve, duplicate IDs are rejected, and cycles are invalid. Shared competencies should be defined once and referenced from multiple profession dossiers.

## 6. Sources and claim status

Prefer primary sources: regulators, legislation, standards bodies, official specifications, official platform/tool documentation, peer-reviewed research, and recognized professional bodies. Secondary sources are useful but must be identified as such.

Each source should record a stable ID, title, publisher, type, URL or document identifier, edition/version, publication date when known, access date, jurisdiction where applicable, supported claims, and limitations.

Claim statuses:

- `verified`
- `corroborated`
- `provisional`
- `disputed`
- `inferred`
- `outdated`
- `unknown`

Two URLs are not automatically two independent sources. Common origin, shared authorship, and citation copying must be considered. AI-generated material remains draft material until checked. An AI must never invent a citation, publication date, source excerpt, or regulatory requirement.

## 7. Practice and evidence

A practical project maps a bounded brief to named competencies. It includes prerequisites, constraints, tools, deliverables, acceptance criteria, a rubric, evidence format, reviewer requirements, and limitations.

Evidence may include source code and tests, design artefacts, technical drawings, reproducible calculations, working prototypes, inspection records, reviewed reports, supervised-practice records, or independently verifiable qualifications.

Assessment states:

- `not_assessed`
- `in_progress`
- `submitted`
- `reviewed`
- `passed`
- `needs_revision`
- `expired`
- `revoked`

A pass applies only to the stated competency, evidence, and criteria. It does not certify the entire profession or confer legal authorization.

## 8. Meridian integration

### 8.1 Existing owners to reuse

| Existing owner | MCL responsibility |
|---|---|
| `library/mind` | Shared knowledge records and the existing Mind query/put contract |
| `library/learn-gate` | Existing source and content gate for learned material |
| `library/episodes` | Evidence-backed work episodes and outcomes |
| `library/learn-export` | Existing eligible training export |
| `kernel/trust` and `core/ledger` | Trust policy and auditable trust decisions |
| `engine/search-index` | Existing vector search where applicable |
| `engine/router` | Existing model routing; MCL never selects a port |
| `fetch/*` | Existing network-facing source and document workflows |

MCL must not create a second database, FTS/BM25 engine, vector index, model router, source-fetching service, or trust ledger.

### 8.2 Initial adapter

The first station is `library/career`. It validates package identity, source references, competency IDs, prerequisite references, and graph cycles. It maps competencies to existing Mind `skill` records through `MeridianMind.put`, and retrieves career records through `MeridianMind.query`.

It never writes directly to SQLite. It never raises trust above the existing Mind policy. It can validate and export without Meridian being present.

Publication is currently one record at a time. A failure reports the number already published and the failed competency; it is not an atomic multi-record transaction. This limitation must remain explicit until a transaction-capable owner contract is designed.

### 8.3 Coder, Media, and Fixer

The Parallel page loads Career Library after Mind. The following workflows receive a small, source-status-preserving professional context supplement:

- **Coder:** profession-specific competencies can inform project work and implementation choices. Existing reproduction, project checks, permission prompts, and review remain authoritative.
- **Media:** competencies can inform media pipeline, format, quality, and delivery decisions. Existing renderer and code sandbox checks remain authoritative.
- **Fixer:** competencies can provide additional professional guidance. Reproduction, diagnostic checks, evidence, and the repair ladder remain authoritative.

Career guidance must never override actual error output, test results, device evidence, security checks, or user confirmation. If Career Library or Mind is unavailable, the original workflows continue.

## 9. Standalone repository layout

Recommended portable layout:

```text
meridian-career-library/
  README.md
  MASTER.md
  schema/
  catalog/
    families/
    professions/
    specializations/
  professions/
    <profession>/
      PROFESSION.md
      competencies/
      workflows/
      tools/
      standards/
      projects/
      assessments/
      references/
  shared/
    foundations/
    quality/
    security/
    communication/
  sources/
    bibliography.yaml
    registry/
    review-records/
  assessments/
    rubrics/
    evidence-types/
  adapters/
    meridian/
    static-site/
    export/
  tools/
    validate/
    audit/
    build/
  tests/
```

The current Meridian implementation may use its own station-constrained paths. The portable package layout must not be forced into the Android station directory layout.

## 10. Validation requirements

Automated checks must verify stable IDs, schema validity, unique identifiers, resolved internal links, resolved source IDs, resolved prerequisites, acyclic competency graphs, supported URL schemes, and required dossier fields.

Evidence checks must separately report source reachability, claim support, source independence, conflicts, superseded standards, and review freshness. A structurally complete dossier may still be weakly evidenced.

Human review is required for regulated and safety-critical content, legal/jurisdictional claims, disputed standards, and consequential assessments. AI review is assistance, not professional or regulatory approval.

## 11. Implementation roadmap

### Phase 0 — Contract
Finalize schemas, IDs, source policy, claim states, validation, and package versioning.

### Phase 1 — Reference professions
Build deep dossiers for Web Designer, Software Developer, Android Developer, and Media Programmer. These are test professions, not the limit of the catalog.

### Phase 2 — Shared competency graph
Identify cross-profession foundations, prerequisites, specialization paths, and shared competencies.

### Phase 3 — Projects and evidence
Add practical projects, acceptance criteria, rubrics, evidence records, reviewer workflow, and regulated-profession safeguards.

### Phase 4 — Catalog expansion
Add profession families with source review and visible coverage/freshness reports.

### Phase 5 — Meridian integration
Audit current Mind schemas and API contracts, add import reports and regression tests, then expand user-facing integration only after end-to-end checks.

## 12. Definition of done

An initial public release requires versioned schemas, stable IDs, source traceability, visible unknowns, reviewed reference dossiers, competency-linked projects, separation of public knowledge from private user evidence, automated integrity/coverage reports, standalone usability, and an honest integration status report.

## 13. Current branch status

Implemented on `feat/career-library-master`:

- `library/career` validation and optional Mind adapter;
- prerequisite and source-reference checks;
- cycle detection;
- source-status-preserving career context retrieval;
- Parallel asset/page wiring;
- supplementary context hooks in Coder, Media, and Fixer;
- station ownership and documentation updates;
- four starter profession packages (Android Developer, Web Designer, Software Developer, Media Programmer; 12 provisional competencies);\n- a station test covering package validation, graph checks, trust mapping, Mind context, catalog integrity, and engine wiring.

Not yet proven:

- local execution of the station test;
- repository-wide `check.py`, station, Java, and integration tests;
- physical Android/WebView behaviour;
- full source-content verification;
- complete profession catalog and assessment workflow;
- atomic multi-record publication.

GitHub Actions currently reports `startup_failure` for the branch because the hosted workflow did not start. This is neither a code-test failure nor a passing test result. Run the repository checks in the owner's Termux/Debian environment before merge.

## 14. Product rule

> Build professional knowledge once. Keep its sources visible. Reuse it across professions and systems. Never confuse information with demonstrated competence.

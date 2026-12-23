# Engine Router composition audit — 2026-12-17

## Finding

The \`engine.*\` bridge dispatcher was registered inside \`engine/router/EngineApi.install()\`, which imported \`FamilyDataProvider\` and made Router responsible for binding itself into Core's provider. The Core composition root invoked that install method, but the provider registration ownership was still embedded in the reusable Router module. This contradicted \`docs/OWNERSHIP.md\`'s declared owner boundary and added an unnecessary \`bus/ports\` dependency to Router.

## Repair

- Moved \`FamilyDataProvider.extend("engine.", (ctx, method, x, caller) -> EngineApi.handle(method, x))\` into \`CoreApp.wire\`, under the existing named \`step\` so wiring failures are recorded in Core's \`WIRE_ERRORS\`.
- Split warm-up into \`EngineApi.warm()\`; the Router handler no longer imports or registers with Core's provider.
- Made \`EngineApi.handle\` public for the Core composition root.
- Added an atomic warm-up gate so repeated composition attempts cannot start duplicate warm-up threads; failures clear the gate for a later retry.
- Removed \`bus/ports\` from Router's \`after\` dependencies; Core already owns that dependency.
- Updated the composition contract test and Router docs.

## Verified call chain

Page consumers call \`engine.speed\`, \`engine.fit\`, \`engine.memory\`, \`engine.tokens\`, \`engine.learn\`, \`engine.pulse\` and \`engine.pack\`. Core registers the \`engine.\` prefix once with \`FamilyDataProvider\`; the handler delegates each operation to \`Ask.answer\`; \`Ask\` forwards to the actual owner implementations. No owner implementation was duplicated or changed.

## Validation boundary

- Composition regression test now checks the Core registration, provider-independent Router handler, all seven Ask routes, Core station dependencies and all three page-facing consumers.
- JavaScript test sources are syntax-checked; the full station runner and Android build remain blocked by the repository's current Actions startup failure and lack of a current local checkout/Gradle toolchain.
- No device behavior is claimed.

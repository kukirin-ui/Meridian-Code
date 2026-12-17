# Shared-function ownership and handoff

Shared code must have one authoritative owner and a documented contract.

## Before changing a shared function
1. Find every declaration and caller across all apps/stations.
2. Identify the owner station and the public port/bridge contract.
3. Determine whether the change is backward-compatible.
4. Add or update tests for the owner and at least one consumer contract.
5. Update the station context/rules and generated registries when required.

## Handoff format
Record:
- function / method / port name;
- owning station and source path;
- all known callers;
- exact defect or missing behavior;
- expected contract and regression test;
- which agent owns the repair;
- whether the current PR blocks on that repair.

Do not duplicate a shared function inside another app. Do not edit another station's implementation without coordinating its owner. A frontend workaround is not proof that the native bridge or service is correct.

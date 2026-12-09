# Constitution

The Meridian Constitution: the rules every app, learner and model in the suite obeys.

- Kind: rule · state: built · after: kernel/json, kernel/proof, library/mind
- conf/constitution.json: the only place the rules are written; Core's build copies it into Core (assets), read-only at
  run time. A change is a new version of the file in a new Core.
- Constitution.java: version, SHA-256, which actions are consequential (C4), permit(suspended, action, proof): the owner's
  Suspend autonomy refuses all (C5); a consequential action needs all eight proof parts (kernel/proof). Without the file,
  the actions the code knows as consequential stay consequential.
- ProofStore.java: the Proof Engine's records in Core's Mind database (table proof): propose (permitted, proposal,
  refused) and verify (only the proposer, only a permitted proof).
- src/android ConstitutionApi: the switch (kept by Core), mind.proof and mind.verify, and every refusal, permit and
  verification as a Trust Ledger record naming the rule; a verification moves the proposer's arm for that action here.

From Clean-Meridian: docs/constitution.json, Core's mind/Constitution.java and the Mind's proof part.

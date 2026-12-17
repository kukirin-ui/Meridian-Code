# Constitution: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).

## Its own

1. Nothing changes the rules while Core runs; the file ships inside Core.  
   Checked by: ConstitutionTest (theShippedConstitutionReads); the app build copies conf/constitution.json.
2. Suspended refuses every autonomous action (C5); a consequential action without its full proof stays a proposal (C4).  
   Checked by: ConstitutionTest (gate, proofsInTheMindDatabase).
3. Only the proposer verifies its proof, and only a permitted one.  
   Checked by: ConstitutionTest (proofsInTheMindDatabase).

4. Proposal and verification records share the Ledger database writer; a suspended action is always refused, even if its proof is incomplete.
   Checked by: ConstitutionTest (proofAndVerificationUseTheSameLedgerWriter, proofsInTheMindDatabase).

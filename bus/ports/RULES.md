# Ports: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder: conf/, data/, log/ here.  
   Checked by: tools/check/check.py.

## Its own

1. A port exists only when conf/ports.json declares it; Ports.java and meridian-bus.js are never edited by hand.  
   Checked by: tools/gen/genports.py --check (run by tools/check/check.py).
2. Only the owner publishes a tlm or prm port; any family app sends to a cmd port and logs to an evr port; only the owner
   clears its cmd port.  
   Checked by: PortRulesTest (onlyTheOwnerPublishes, perAppPortsBelongToThatApp, cmdAndEvr).
3. A value that does not match its port's schema, or is over maxBytes, is refused with the reason.  
   Checked by: PortRulesTest (schema tests, phoneReadingAsCoreWritesIt).

4. Apps must resolve logical model roles from the generated server/job topology, not copy a port number or confuse a Chat role with a router job of the same name.  
   Checked by: Chat's `portcontracttest.js` and `chatkittest.js`.

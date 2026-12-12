# Ports: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder: conf/, data/, log/ here.  
   Checked by: tools/check.py.

## Its own

1. A port exists only when conf/ports.json declares it; Ports.java and meridian-bus.js are never edited by hand.  
   Checked by: tools/genports.py --check (run by tools/check.py).
2. Only the owner publishes a tlm or prm port; any family app sends to a cmd port and logs to an evr port; only the owner
   clears its cmd port.  
   Checked by: PortRulesTest (onlyTheOwnerPublishes, perAppPortsBelongToThatApp, cmdAndEvr).
3. A value that does not match its port's schema, or is over maxBytes, is refused with the reason.  
   Checked by: PortRulesTest (schema tests, phoneReadingAsCoreWritesIt).
4. A page asks a model through Core by job name only (web/meridian-ask.js: never a port, a URL or a model file); Core's error, an empty answer, a stop and a timeout are said, never a success.  
   Checked by: node tools/test_stations.js bus/ports (asktest.js)

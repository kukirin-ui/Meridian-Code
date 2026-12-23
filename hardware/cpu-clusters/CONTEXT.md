# Cpu clusters

every reading of the phone, read once in Core and given to the apps (Gaming shows them): cpu clusters.

- Kind: service · state: built · after: kernel/json
- conf/soc-presets.json: what was measured or published for a chip, with its sources. The optimizer finds the chip in it
  (native/tune, phone.rs); web/soc-presets.js is the page's copy for the build presets.

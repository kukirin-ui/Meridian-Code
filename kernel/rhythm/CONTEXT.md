# Rhythm

The phone's week learned in 168 hourly bins of use and charging; the rest window for upkeep.

- Kind: rule · state: built · after: -
  It only updates 168 hourly numbers and names a quiet window. It keeps no file, no socket and nothing of the phone, so nothing here can break.

## The code

Taken from Core's Kernel.java (Rhythm (lines 270-312)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- bin = keep*bin + (1-keep)*observed (keep 0.8); quiet = (1 - use)*(0.4 + 0.6*charge); window 2-6 h, score = mean quiet * (1 + 0.04*len)

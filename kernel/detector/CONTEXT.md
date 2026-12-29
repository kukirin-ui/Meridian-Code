# Detector

Has a metric moved: EWMA baseline plus two-sided CUSUM; ignores spikes, signals a sustained shift once.

- Kind: rule · state: built · after: -
  It only updates a mean and a sum and says up or down. It keeps no file, no socket and nothing of the phone, so nothing here can break.

## The code

Taken from Core's Kernel.java (Detector (lines 140-173)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- z = (x - mean) / sd; up = max(0, up + z - k); down = max(0, down - z - k); signal when > h (k 0.5, h 5, warmup 20)
- mean += alpha*d; var = (1-alpha)*(var + alpha*d^2) (alpha 0.05)

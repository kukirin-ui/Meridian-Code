# Health

Survival Mode: ONLINE, DEGRADED, STORAGE_CRITICAL or RECOVERY from what Core can check, and which writes each allows.

- Kind: rule · state: built · after: none

## The code

Taken from Core's Kernel.java (State, Health (lines 412-442)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- storage floor = max(512 MB, total/33); STORAGE_CRITICAL allows writes up to 16 KB

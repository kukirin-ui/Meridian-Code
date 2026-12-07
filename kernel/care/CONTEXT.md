# Care

Whether upkeep runs now: urgency times benefit against cost scaled by the phone's load.

- Kind: rule · state: built · after: bandit

## The code

Taken from Core's Kernel.java (Care (lines 316-337)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- score = urgency*benefit*(0.5 + armMean) - cost*(0.25 + 1.5*load)
- load = 0.12*thermal + 0.35 screen + 0.25 battery power + 0.3 under 30%, 1 with a game or thermal >= 3

# Bandit

Which action to try: one Beta-Bernoulli arm per action and context, with forgetting; Thompson sampling chooses, the mean ranks.

- Kind: rule · state: built · after: -
  It only updates arm counts and draws a sample. It keeps no file, no socket and nothing of the phone, so nothing here can break.

## The code

Taken from Core's Kernel.java (Arm, gamma (Marsaglia-Tsang), Ranker (lines 61-136)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- update: alpha = lambda*alpha + r, beta = lambda*beta + (1-r), floor 1e-3
- mean = alpha / (alpha + beta); sample = X/(X+Y), X ~ Gamma(alpha), Y ~ Gamma(beta)

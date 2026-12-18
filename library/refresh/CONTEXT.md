# Refresh

Core's knowledge: refresh.

- Kind: service · state: planned · after: -


Refresh progress is committed only when every required Mind put/retire operation succeeds. Partial writes keep the version due for retry on the next Core start; failed retirements remain in the tracked ID set. Secret-refused content is never stored, while previously stored safe cards remain tracked for later retirement.

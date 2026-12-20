# Refresh

Core's knowledge: refresh.

- Kind: service · state: built · after: kernel/json, core/secrets, library/mind, bus/ports, care/survival, care/maintenance, care/pulse, hardware/memory-guard


Refresh progress is committed only when every required Mind put/retire operation succeeds. Partial writes keep the version due for retry on the next Core start; failed retirements remain in the tracked ID set. Secret-refused content is never stored, while previously stored safe cards remain tracked for later retirement.

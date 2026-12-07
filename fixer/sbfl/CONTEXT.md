# Spectrum fault localization

Which line is suspicious from the runs that pass and fail through it (Ochiai), and the error's locations reweighed by it.

- Kind: rule · state: built · after: kernel/jscompat

## From

apps/parallel/web/meridian-struct.js; apps/parallel/web/meridian-repair.js (ochiai; applyOchiai); rewritten in Java; ochiai held by StructSameAsOldTest.

## The math

- Ochiai = failed(line) / sqrt(totalFailed * (failed(line) + passed(line))), 4 places
- new weight = w * (1 + Ochiai)

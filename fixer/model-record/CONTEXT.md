# Model record

How each model did on fixes, per line, so the right lines are asked for a task.

- Kind: store · state: built · after: model-repair, kernel/jscompat, kernel/json

## The code

src/main/java/meridian/fixer/modelrecord, tested in src/test/java (CI: gradle test).

    ModelRecord.record(outcome)          attempts, Sandbox passes and failures, changes; reliability (p + 1) / (n + 2),
                                         measured from 5 attempts; at most 64 rows, the oldest go
    ModelRecord.rows()                   most reliable first
    ModelRecord.complexity(...)          files, lines, a long error, a build: low, medium, high
    ModelRecord.recommend(task, lines)   the fixer always, the helper for a task that is not small, the judge for a big
                                         one; the ladder's order never changes
    toJson / fromJson                    plain values, kept in the station's data/; the clock is given

Only the Sandbox's verdict is a pass. The records are advice, never proof, and never a card.

## Held to the old answers

golden.js runs the old records with a clock that ticks one second a call: 400 outcomes, six tasks, three line set-ups.
RecordSameAsOldTest gives exactly the same rows, order, kept state, sizes and advice.

    node golden.js <clean-meridian>/apps/parallel/web src/test/resources

## Where it was before

- apps/parallel/web/meridian-diag-fix.js (modelProfile, metricRead, metricWrite, modelName, modelKey, recordModelOutcome, calibrationRow, calibration, taskComplexity, recommendModels)

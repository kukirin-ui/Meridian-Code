# fixer: where it goes

30 stations are currently marked built in the generated inventory (ORDER and docs/INVENTORY.md). This is an inventory count, not a claim that every station has been independently audited or signed off. Each station's TASK.md and RULES.md define its local contract; ORDER gives the dependency order.

The next work is evidence-led: finish the source, test, script, dependency and integration audit; reconcile documented behavior with executable behavior; then record any remaining gaps here. Do not treat "built" as proof of runtime correctness or phone validation.

## Next

- Diagnose ranks a NameError in the user's own script below Termux shared-storage access. Seen by Self-Test (fixed error
  "NameError: name undefined_total is not defined" after `python3 total.py`): the top diagnosis was "Termux
  shared-storage access ($HOME/storage)" at 20 %, the script itself only "also consistent" at 13 %. A NameError in the
  user's script must rank above Termux shared-storage: the error names a line of the user's code, not the phone.

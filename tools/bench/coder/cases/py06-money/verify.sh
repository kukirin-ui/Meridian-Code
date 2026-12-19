#!/bin/sh
# the hidden judge of py06-money: run from inside the project copy; exit 0 = resolved
python3 -c "from money import fmt; assert fmt(1050) == '\$10.50'; assert fmt(1000) == '\$10.00'; assert fmt(1234) == '\$12.34'; assert fmt(5) == '\$0.05'; assert fmt(0) == '\$0.00'"

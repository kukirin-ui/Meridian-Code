#!/bin/sh
# the hidden judge of sh04-greet: run from inside the project copy; exit 0 = resolved
[ "$(sh greet.sh)" = 'Hello, world!' ] && [ "$(sh greet.sh Ana)" = 'Hello, Ana!' ]

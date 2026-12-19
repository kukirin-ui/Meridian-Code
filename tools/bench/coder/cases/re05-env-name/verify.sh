#!/bin/sh
# the hidden judge of re05-env-name: run from inside the project copy; exit 0 = resolved
[ "$(sh start.sh 9123)" = 'listening on 9123' ] && [ "$(sh start.sh 8081)" = 'listening on 8081' ]

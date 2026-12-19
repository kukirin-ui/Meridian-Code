#!/bin/sh
# the hidden judge of js01-adult: run from inside the project copy; exit 0 = resolved
node -e "const {isAdult} = require('./age.js'); if (!(isAdult(18) === true && isAdult(17) === false && isAdult(40) === true)) process.exit(1)"

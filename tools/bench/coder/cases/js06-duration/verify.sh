#!/bin/sh
# the hidden judge of js06-duration: run from inside the project copy; exit 0 = resolved
node -e "const {duration: d} = require('./duration.js'); if (d(65) !== '1:05' || d(600) !== '10:00' || d(0) !== '0:00' || d(59) !== '0:59') process.exit(1)"

#!/bin/sh
# the hidden judge of js02-range: run from inside the project copy; exit 0 = resolved
node -e "const {range} = require('./range.js'); const s = JSON.stringify; if (s(range(1, 3)) !== '[1,2,3]' || s(range(5, 5)) !== '[5]' || s(range(2, 1)) !== '[]') process.exit(1)"

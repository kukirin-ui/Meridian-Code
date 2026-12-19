#!/bin/sh
# the hidden judge of js03-max: run from inside the project copy; exit 0 = resolved
node -e "const {max} = require('./max.js'); if (max([]) !== null || max([3, 9, 2]) !== 9 || max([-5, -2]) !== -2) process.exit(1)"

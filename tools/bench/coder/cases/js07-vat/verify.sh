#!/bin/sh
# the hidden judge of js07-vat: run from inside the project copy; exit 0 = resolved
node -e "const {total} = require('./cart.js'); const near = (a, b) => Math.abs(a - b) < 1e-9; if (!near(total(100, 'DE'), 119) || !near(total(50, 'HR'), 62.5) || total(10, 'US') !== 10) process.exit(1)"

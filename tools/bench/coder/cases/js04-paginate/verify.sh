#!/bin/sh
# the hidden judge of js04-paginate: run from inside the project copy; exit 0 = resolved
node -e "const {paginate} = require('./paginate.js'); const l = Array.from({length: 25}, (_, i) => i + 1); const a = paginate(l), b = paginate(l, {page: 3}), c = paginate(l, {size: 5}); if (a.length !== 10 || a[0] !== 1 || b.join() !== '21,22,23,24,25' || c.join() !== '1,2,3,4,5') process.exit(1)"

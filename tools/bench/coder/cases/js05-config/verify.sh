#!/bin/sh
# the hidden judge of js05-config: run from inside the project copy; exit 0 = resolved
node -e "const {parseConfig: p} = require('./config.js'); const s = JSON.stringify; if (s(p('{\"a\":1}')) !== '{\"a\":1}' || s(p('{oops')) !== '{}' || s(p('')) !== '{}') process.exit(1)"

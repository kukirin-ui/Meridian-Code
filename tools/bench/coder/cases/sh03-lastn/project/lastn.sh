#!/bin/sh
# lastn.sh N FILE: the last N lines of FILE
n=$1
tail -n $((n - 1)) "$2"

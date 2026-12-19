#!/bin/sh
# ext.sh NAME: prints the file name's extension
name=$(basename "$1")
echo "${name##*.}"

#!/bin/sh
# the hidden judge of py05-port: run from inside the project copy; exit 0 = resolved
python3 -c "from net import port; assert port('80') == 80; assert port('abc') is None; assert port('') is None; assert port('70000') is None; assert port('0') is None; assert port('65535') == 65535"

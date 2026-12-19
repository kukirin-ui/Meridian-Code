#!/bin/sh
# the hidden judge of py10-leap: run from inside the project copy; exit 0 = resolved
python3 -c "from calendar_tools import is_leap, days_in_year; assert not is_leap(1900); assert is_leap(2000); assert is_leap(2024); assert not is_leap(2023); assert days_in_year(1900) == 365"

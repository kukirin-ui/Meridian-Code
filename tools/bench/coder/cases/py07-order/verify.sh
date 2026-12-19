#!/bin/sh
# the hidden judge of py07-order: run from inside the project copy; exit 0 = resolved
python3 -c "from main import order_total as t; assert t({'items': [{'price': 3, 'qty': 2}]}) == 6; assert t({'items': [{'price': 3, 'qty': 2}, {'price': 1, 'qty': 5}]}) == 11; assert t({'items': []}) == 0"

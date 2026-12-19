def fmt(cents):
    """Cents as dollars, e.g. 1234 -> $12.34."""
    return "$" + str(cents / 100)

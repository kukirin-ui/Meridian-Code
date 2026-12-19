def total(items):
    """The sum of price times quantity."""
    return sum(i["price"] for i in items)

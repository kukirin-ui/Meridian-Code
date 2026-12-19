def page_count(items, per_page):
    """How many pages the items fill, per_page on each."""
    return len(items) // per_page + 1

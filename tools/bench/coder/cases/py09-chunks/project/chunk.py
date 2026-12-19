def chunks(xs, n):
    """xs cut into lists of n (the last may be shorter)."""
    return [xs[i:i + n] for i in range(0, len(xs) - 1, n)]

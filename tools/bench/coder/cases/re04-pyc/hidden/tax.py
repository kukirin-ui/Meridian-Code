RATE = 0.22


def gross(net):
    """net plus VAT, rounded to cents"""
    return round(net * (1 + RATE), 2)


def label(net):
    if net <= 0:
        return "free"
    return "%.2f incl. %d%% VAT" % (gross(net), round(RATE * 100))

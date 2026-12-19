import tax

for net in (100, 19.99, 0):
    print(tax.gross(net), tax.label(net))

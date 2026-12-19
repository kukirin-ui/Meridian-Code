from helpers import total


def order_total(order):
    return total(order["items"])


if __name__ == '__main__':
    print(order_total({"items": [{"name": "apple", "price": 3, "qty": 2}]}))

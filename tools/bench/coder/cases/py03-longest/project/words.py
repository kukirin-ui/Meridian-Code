import sys


def longest(words):
    return max(words, key=len)


def main():
    words = sys.stdin.read().split()
    print(longest(words))


if __name__ == '__main__':
    main()

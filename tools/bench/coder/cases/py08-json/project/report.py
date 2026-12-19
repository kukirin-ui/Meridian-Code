import argparse
from collections import Counter


def counts(words):
    return dict(Counter(words))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('words', nargs='*')
    a = ap.parse_args(argv)
    for w, n in sorted(counts(a.words).items()):
        print(f'{w}: {n}')


if __name__ == '__main__':
    main()

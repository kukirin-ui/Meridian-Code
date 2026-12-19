import sys


def checksum(data: bytes) -> int:
    """must match the server's Checksum.of(byte[])"""
    return sum(data) % 65536


if __name__ == '__main__':
    print(checksum(sys.stdin.buffer.read()))

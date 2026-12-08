#!/usr/bin/env python3
"""Creates the Meridian family signing key on the phone (Termux). Run once:

    python3 tools/new-family-key.py            -> ~/meridian-keys/meridian-family.p12
    MF_KEY=/path/key.p12 python3 tools/new-family-key.py

RSA 4096, a self-signed certificate valid 30 years, in a PKCS#12 file with the password you type (asked twice).
Every Meridian app is signed with this one key (tools/sign-chat.sh, and the other apps' signers), so the apps trust each
other. It never overwrites an existing key: a lost or replaced key means no app signed with it can ever be updated.
The key and its password stay on the phone. Keep a copy of the .p12 somewhere safe off the phone.
Needs: pkg install python python-cryptography
"""
import datetime, getpass, os, sys
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

PATH = os.environ.get("MF_KEY", os.path.expanduser("~/meridian-keys/meridian-family.p12"))


def main():
    if os.path.exists(PATH):
        sys.exit("A key is already there: " + PATH + "\nNothing changed. (A new key would make every app signed with this one impossible to update.)")
    pw = os.environ.get("MF_KEY_PASS") or getpass.getpass("New key password (8 or more characters): ")
    if len(pw) < 8:
        sys.exit("The password needs 8 or more characters. Nothing created.")
    if not os.environ.get("MF_KEY_PASS") and getpass.getpass("Again: ") != pw:
        sys.exit("The two passwords differ. Nothing created.")
    key = rsa.generate_private_key(public_exponent=65537, key_size=4096)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Meridian Family"), x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Meridian")])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=365 * 30))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .sign(key, hashes.SHA256()))
    blob = pkcs12.serialize_key_and_certificates(b"family", key, cert, None, serialization.BestAvailableEncryption(pw.encode()))
    os.makedirs(os.path.dirname(PATH), mode=0o700, exist_ok=True)
    fd = os.open(PATH, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(blob)
    k, c, _ = pkcs12.load_key_and_certificates(open(PATH, "rb").read(), pw.encode())
    assert c.fingerprint(hashes.SHA256()) == cert.fingerprint(hashes.SHA256())
    print("Created", PATH)
    print("SHA-256", cert.fingerprint(hashes.SHA256()).hex(":").upper())
    print("Keep a copy of this file off the phone. Without it no Meridian app can be updated.")


if __name__ == "__main__":
    main()

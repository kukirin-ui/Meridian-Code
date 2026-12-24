"""An APK that carries the family's certificate but is signed with another key is not the family's.   python3 tools/check/test_apksign.py"""
import datetime, os, sys, tempfile, unittest, zipfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
try:
    import apksign
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID
except ImportError as e:
    print("skipped: apksign needs python-cryptography (%s)" % e); sys.exit(0)


def pair():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "test")]); day = datetime.datetime(2026, 1, 1)
    return key, x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(1) \
        .not_valid_before(day).not_valid_after(day + datetime.timedelta(days=9999)).sign(key, hashes.SHA256())


class Signer(unittest.TestCase):
    def apk(self, key, cert):
        path = os.path.join(tempfile.mkdtemp(), "a.apk")
        with zipfile.ZipFile(path, "w") as z: z.writestr("AndroidManifest.xml", b"x" * 100)
        apksign.sign_v2(path, key, cert); return path

    def test_the_familys_own_passes(self):
        key, cert = pair(); self.assertEqual(apksign.verify_v2(self.apk(key, cert)), cert)

    def test_a_borrowed_certificate_does_not(self):
        with self.assertRaises(AssertionError) as e: apksign.verify_v2(self.apk(pair()[0], pair()[1]))
        self.assertIn("not the signer's", str(e.exception))


unittest.main()

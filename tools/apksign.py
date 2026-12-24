#!/usr/bin/env python3
"""Meridian Family APK rebuild without apktool:
   1. copy the base APK, replace files under assets/ from a folder,
   2. set versionCode / versionName in the binary AndroidManifest.xml (in place),
   3. drop the old signature, align (4 bytes, .so 16384), sign with APK Signature Scheme v2,
   4. verify the v2 signature.
Usage: apkbuild.py <base.apk> <assets-root-or-> <out.apk> <versionCode> <versionName> <key.pem|keystore.p12> [password]
The assets root is a folder whose files mirror the APK paths (assets/www/index.html ...). Use - for no replacement."""
import sys, os, zipfile, struct, hashlib, io, zlib
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa, ec
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography import x509

# ------------------------------------------------------------------ binary manifest
def patch_manifest(data, vcode, vname):
    b = bytearray(data)
    assert struct.unpack_from('<HH', b, 0)[0] == 0x0003, 'not AXML'
    # string pool
    sp = 8
    t, hs, size = struct.unpack_from('<HHI', b, sp)
    assert t == 0x0001
    scount, stycount, flags, sstart, ystart = struct.unpack_from('<IIIII', b, sp + 8)
    utf8 = bool(flags & (1 << 8))
    offs = [struct.unpack_from('<I', b, sp + hs + 4 * i)[0] for i in range(scount)]
    base = sp + sstart
    def getstr(i):
        o = base + offs[i]
        if utf8:
            n = b[o]; o += 2 if n & 0x80 else 1
            n2 = b[o]
            if n2 & 0x80: n2 = ((n2 & 0x7f) << 8) | b[o + 1]; o += 2
            else: o += 1
            return o, n2, bytes(b[o:o + n2]).decode('utf-8', 'replace')
        n = struct.unpack_from('<H', b, o)[0]; o += 2
        return o, n, bytes(b[o:o + 2 * n]).decode('utf-16le', 'replace')
    # resource id map
    p = sp + size
    resids = []
    if struct.unpack_from('<H', b, p)[0] == 0x0180:
        rs = struct.unpack_from('<I', b, p + 4)[0]
        resids = [struct.unpack_from('<I', b, p + 8 + 4 * i)[0] for i in range((rs - 8) // 4)]
        p += rs
    VCODE, VNAME = 0x0101021b, 0x0101021c
    done = {'code': False, 'name': False}
    while p < len(b):
        t, hs, size = struct.unpack_from('<HHI', b, p)
        if t == 0x0102:  # start element
            name = struct.unpack_from('<i', b, p + 20)[0]
            if getstr(name)[2] == 'manifest':
                astart, asize, acount = struct.unpack_from('<HHH', b, p + 24)
                a0 = p + 16 + astart
                for i in range(acount):
                    ap = a0 + i * asize
                    ns, an, rawv, vsize, res0, dtype, dval = struct.unpack_from('<iiiHBBI', b, ap)
                    rid = resids[an] if 0 <= an < len(resids) else 0
                    if rid == VCODE:
                        struct.pack_into('<I', b, ap + 16, vcode); done['code'] = True
                    if rid == VNAME:
                        si = rawv if rawv >= 0 else dval
                        o, n, old = getstr(si)
                        assert len(vname) == len(old), 'versionName length must stay %d (was %r)' % (len(old), old)
                        enc = vname.encode('utf-8' if utf8 else 'utf-16le')
                        b[o:o + len(enc)] = enc; done['name'] = True
                break
        p += size
    assert done['code'] and done['name'], done
    return bytes(b)

# ------------------------------------------------------------------ zip with alignment
def write_aligned(entries, out):
    """entries: list of (ZipInfo-like dict, data). Stored entries are aligned with padding in the extra field."""
    buf = io.BytesIO(); cd = []
    for name, data, method, dt, attr in entries:
        crc = zlib.crc32(data) & 0xffffffff
        if method == 8:
            co = zlib.compressobj(9, zlib.DEFLATED, -15); comp = co.compress(data) + co.flush()
        else:
            comp = data
        nb = name.encode('utf-8')
        off = buf.tell()
        extra = b''
        if method == 0:
            align = 16384 if name.endswith('.so') else 4
            pos = off + 30 + len(nb)
            pad = (-pos) % align
            extra = b'\x00' * pad
        dosdate = ((dt[0] - 1980) << 9) | (dt[1] << 5) | dt[2]; dostime = (dt[3] << 11) | (dt[4] << 5) | (dt[5] // 2)
        buf.write(struct.pack('<IHHHHHIIIHH', 0x04034b50, 20, 0x0800, method, dostime, dosdate, crc, len(comp), len(data), len(nb), len(extra)) + nb + extra + comp)
        cd.append(struct.pack('<IHHHHHHIIIHHHHHII', 0x02014b50, 20, 20, 0x0800, method, dostime, dosdate, crc, len(comp), len(data), len(nb), 0, 0, 0, 0, attr, off) + nb)
    cdoff = buf.tell(); cdb = b''.join(cd)
    buf.write(cdb)
    buf.write(struct.pack('<IHHHHIIH', 0x06054b50, 0, 0, len(cd), len(cd), len(cdb), cdoff, 0))
    open(out, 'wb').write(buf.getvalue())

# ------------------------------------------------------------------ APK Signature Scheme v2
def lp(x): return struct.pack('<I', len(x)) + x
def chunks_digest(sections, h=hashlib.sha256):
    ds = []
    for sec in sections:
        for i in range(0, len(sec), 1 << 20):
            c = sec[i:i + (1 << 20)]
            ds.append(h(b'\xa5' + struct.pack('<I', len(c)) + c).digest())
    return h(b'\x5a' + struct.pack('<I', len(ds)) + b''.join(ds)).digest()
ALGOS = {0x0101: ('pss', hashes.SHA256, hashlib.sha256), 0x0102: ('pss', hashes.SHA512, hashlib.sha512),
         0x0103: ('pkcs1', hashes.SHA256, hashlib.sha256), 0x0104: ('pkcs1', hashes.SHA512, hashlib.sha512),
         0x0201: ('ec', hashes.SHA256, hashlib.sha256), 0x0202: ('ec', hashes.SHA512, hashlib.sha512)}
def check_sig(pk, algo, sig, data):
    kind, H, _ = ALGOS[algo]
    if kind == 'pss': pk.verify(sig, data, padding.PSS(mgf=padding.MGF1(H()), salt_length=H.digest_size), H())
    elif kind == 'pkcs1': pk.verify(sig, data, padding.PKCS1v15(), H())
    else: pk.verify(sig, data, ec.ECDSA(H()))
def split_apk(apk):
    eocd = apk.rfind(b'PK\x05\x06')
    cdsize, cdoff = struct.unpack_from('<II', apk, eocd + 12)
    return eocd, cdoff, cdsize
def sign_v2(path, key, cert):
    apk = open(path, 'rb').read()
    eocd, cdoff, cdsize = split_apk(apk)
    entries, cdir, eo = apk[:cdoff], apk[cdoff:cdoff + cdsize], bytearray(apk[eocd:])
    if isinstance(key, rsa.RSAPrivateKey): algo = 0x0103
    else: algo = 0x0201
    dig = chunks_digest([entries, cdir, bytes(eo)])
    certder = cert.public_bytes(serialization.Encoding.DER)
    signed = lp(lp(struct.pack('<I', algo) + lp(dig))) + lp(lp(certder)) + lp(b'')
    if algo == 0x0103: sig = key.sign(signed, padding.PKCS1v15(), hashes.SHA256())
    else: sig = key.sign(signed, ec.ECDSA(hashes.SHA256()))
    pub = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    signer = lp(signed) + lp(lp(struct.pack('<I', algo) + lp(sig))) + lp(pub)
    v2 = lp(lp(signer))
    pair = struct.pack('<Q', len(v2) + 4) + struct.pack('<I', 0x7109871a) + v2
    size = len(pair) + 8 + 16
    block = struct.pack('<Q', size) + pair + struct.pack('<Q', size) + b'APK Sig Block 42'
    struct.pack_into('<I', eo, 16, cdoff + len(block))
    open(path, 'wb').write(entries + block + cdir + bytes(eo))
def verify_v2(path):
    apk = open(path, 'rb').read()
    eocd, cdoff, cdsize = split_apk(apk)
    assert apk[cdoff - 16:cdoff] == b'APK Sig Block 42', 'no signing block'
    size = struct.unpack_from('<Q', apk, cdoff - 24)[0]
    bstart = cdoff - size - 8
    p = bstart + 8; v2 = None
    while p < cdoff - 24:
        ln, pid = struct.unpack_from('<QI', apk, p)
        if pid == 0x7109871a: v2 = apk[p + 12:p + 8 + ln]
        p += 8 + ln
    assert v2, 'no v2 block'
    def rd(b, o): n = struct.unpack_from('<I', b, o)[0]; return b[o + 4:o + 4 + n], o + 4 + n
    signers, _ = rd(v2, 0); signer, end = rd(signers, 0)
    assert end == len(signers), 'more than one signer'
    signed, o = rd(signer, 0); sigs, o = rd(signer, o); pub, o = rd(signer, o)
    digs, so = rd(signed, 0); certs, so = rd(signed, so)
    pk = serialization.load_der_public_key(pub)
    dmap = {}; o2 = 0
    while o2 < len(digs):
        d1, o2 = rd(digs, o2); dmap[struct.unpack_from('<I', d1, 0)[0]] = rd(d1, 4)[0]
    o2 = 0; ok = False
    eo = bytearray(apk[eocd:]); struct.pack_into('<I', eo, 16, bstart)
    while o2 < len(sigs):
        s1, o2 = rd(sigs, o2); algo = struct.unpack_from('<I', s1, 0)[0]
        if algo not in ALGOS: continue
        check_sig(pk, algo, rd(s1, 4)[0], signed)
        calc = chunks_digest([apk[:bstart], apk[cdoff:cdoff + cdsize], bytes(eo)], ALGOS[algo][2])
        assert calc == dmap[algo], 'content digest mismatch'
        ok = True
    assert ok, 'no supported signature'
    c1, _ = rd(certs, 0); cert = x509.load_der_x509_certificate(c1)
    # Android refuses such an APK (APK Signature Scheme v2, verification step 5); here it passed as the family's with anybody's key
    spki = cert.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    assert spki == pub, "the certificate is not the signer's"
    return cert

def load_key(path, pw):
    raw = open(path, 'rb').read()
    if path.endswith(('.p12', '.pfx', '.keystore', '.jks')):
        k, c, _ = pkcs12.load_key_and_certificates(raw, pw.encode() if pw else None)
        return k, c
    k = serialization.load_pem_private_key(raw, pw.encode() if pw else None)
    c = x509.load_pem_x509_certificate(open(path[:-4] + '.crt', 'rb').read())
    return k, c

def main():
    base, root, out, vcode, vname, keyp = sys.argv[1:7]
    pw = sys.argv[7] if len(sys.argv) > 7 else os.environ.get('KS_PASS', '')
    zi = zipfile.ZipFile(base)
    repl = {}
    if root != '-':
        for dp, _, fs in os.walk(root):
            for f in fs:
                full = os.path.join(dp, f); rel = os.path.relpath(full, root).replace(os.sep, '/')
                repl[rel] = open(full, 'rb').read()
    names = set(zi.namelist()); ents = []; changed = added = 0
    for it in zi.infolist():
        n = it.filename
        if n.startswith('META-INF/') and (n.endswith(('.SF', '.RSA', '.EC', '.DSA')) or n == 'META-INF/MANIFEST.MF'): continue
        data = zi.read(n)
        if n in repl:
            if repl[n] != data: changed += 1
            data = repl.pop(n)
        if n == 'AndroidManifest.xml': data = patch_manifest(data, int(vcode), vname)
        ents.append((n, data, it.compress_type, it.date_time, it.external_attr))
    for n, data in sorted(repl.items()):
        ents.append((n, data, 8, (2026, 11, 6, 0, 0, 0), 0o644 << 16)); added += 1
    write_aligned(ents, out)
    k, c = load_key(keyp, pw)
    sign_v2(out, k, c)
    cert = verify_v2(out)
    zipfile.ZipFile(out).testzip()
    print('built', out, 'changed', changed, 'added', added, 'signed by', cert.subject.rfc4514_string(),
          'sha256', cert.fingerprint(hashes.SHA256()).hex(':').upper()[:23] + '…')

if __name__ == '__main__':
    main()

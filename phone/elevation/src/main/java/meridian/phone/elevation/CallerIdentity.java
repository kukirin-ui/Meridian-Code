package meridian.phone.elevation;

/**
 * Resolves the Binder caller to one unambiguous package identity.
 *
 * A UID can own multiple packages (for example through sharedUserId). Choosing
 * packagesForUid()[0] is not an identity check: ordering is not a security
 * contract and can accidentally authorize the wrong package for typed ops.
 * The elevation boundary therefore fails closed unless Android reports
 * exactly one package for the caller UID.
 */
public final class CallerIdentity {
    private CallerIdentity() { }

    public static String requireUniquePackage(String[] packages, int uid) {
        if (packages == null || packages.length != 1
                || packages[0] == null || packages[0].trim().isEmpty()) {
            throw new SecurityException("ambiguous package identity for uid:" + uid);
        }
        return packages[0];
    }
}

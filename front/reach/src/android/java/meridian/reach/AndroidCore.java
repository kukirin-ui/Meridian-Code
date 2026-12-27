package meridian.reach;

import android.content.ContentProviderClient;
import android.content.ContentResolver;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;

/** Core's provider, then the stand-in. Each call has its own deadline. A dying provider does not take Reach with it. */
public final class AndroidCore implements CoreBus {
    private final Context ctx;
    private final ContentResolver cr;

    public AndroidCore(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.cr = this.ctx.getContentResolver();
    }

    @Override public boolean installed() {
        try { ctx.getPackageManager().getPackageInfo(Name.CORE_PKG, 0); return true; }
        catch (PackageManager.NameNotFoundException e) { return false; }
    }

    @Override public boolean up() {
        if (!installed()) return false;
        Hit hit = call("get", "port.prm.suite", bundle("k", "v"));
        return hit.answered && hit.err == null;
    }

    @Override public String read(String port) {
        Hit hit = call("get", "port." + port, bundle("k", "v"));
        if (!hit.answered || hit.err != null) return null;
        return PortGate.unwrap(hit.value);
    }

    @Override public String publish(String port, String json) {
        Hit hit = call("pub", "port." + port, bundle("v", json));
        if (!hit.answered) return "Core is not answering.";
        return hit.err;
    }

    @Override public String post(long id, String method, String namespace, String value) {
        Hit hit = call(method, namespace, bundle("v", value));
        if (!hit.answered) return "Core is not answering.";
        return hit.err;
    }

    /** The order lives in ProviderOrder. An unstable client so a dying Core is a miss, not a crash. */
    private Hit call(final String method, final String ns, final Bundle extra) {
        ProviderOrder.Answer answer = ProviderOrder.choose(
            new ProviderOrder.Call() { public ProviderOrder.Answer ask() { return asAnswer(once(Name.CORE_URI, method, ns, extra)); } },
            new ProviderOrder.Call() { public ProviderOrder.Answer ask() { return asAnswer(once(Name.STANDBY_URI, method, ns, extra)); } },
            ProviderOrder.EACH_MS);
        return new Hit(answer.answered, answer.err, answer.value);
    }

    private static ProviderOrder.Answer asAnswer(Hit hit) {
        return new ProviderOrder.Answer(hit.answered, hit.err, hit.value, "");
    }

    private Hit once(String uri, String method, String ns, Bundle extra) {
        ContentProviderClient client = null;
        try {
            client = cr.acquireUnstableContentProviderClient(Uri.parse(uri));
            if (client == null) return Hit.none();
            Bundle out = client.call(method, ns, extra);
            if (out == null) return Hit.none();
            return new Hit(true, out.getString("err"), out.getString("v"));
        } catch (Exception e) { return Hit.none(); }
        finally { if (client != null) client.close(); }
    }

    private static Bundle bundle(String k, String v) { Bundle b = new Bundle(); b.putString(k, v); return b; }

    private static final class Hit {
        final boolean answered; final String err, value;
        Hit(boolean answered, String err, String value) { this.answered = answered; this.err = err; this.value = value; }
        static Hit none() { return new Hit(false, null, null); }
    }
}

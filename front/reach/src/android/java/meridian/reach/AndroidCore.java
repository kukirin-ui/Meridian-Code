package meridian.reach;

import android.content.ContentResolver;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;

/** Core's provider, or fake-core when that is what is installed. A dead process is "away", not "missing". */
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
        try {
            Bundle out = cr.call(Uri.parse(Name.CORE_URI), "get", "port.prm.suite", bundle("k", "v"));
            return out != null && !out.containsKey("err");
        } catch (Exception e) { return false; }
    }

    @Override public String read(String port) {
        try {
            Bundle out = cr.call(Uri.parse(Name.CORE_URI), "get", "port." + port, bundle("k", "v"));
            if (out == null || out.containsKey("err")) return null;
            return PortGate.unwrap(out.getString("v"));
        } catch (Exception e) { return null; }
    }

    @Override public String publish(String port, String json) {
        try {
            Bundle out = cr.call(Uri.parse(Name.CORE_URI), "pub", "port." + port, bundle("v", json));
            if (out == null) return "Core did not answer.";
            return out.getString("err");
        } catch (Exception e) { return "Core is not answering."; }
    }

    @Override public String deliver(String op, String payload) {
        try {
            Bundle out = cr.call(Uri.parse(Name.CORE_URI), "log", "port.evr.log", bundle("v", "{\"what\":\"" + esc(op) + "\",\"level\":\"info\"}"));
            if (out == null) return "Core did not answer.";
            return out.getString("err");
        } catch (Exception e) { return "Core is not answering."; }
    }

    private static Bundle bundle(String k, String v) { Bundle b = new Bundle(); b.putString(k, v); return b; }
    private static String esc(String s) { return s == null ? "" : s.replace("\\", "\\\\").replace("\"", ""); }
}

package meridian.front.chat;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.BrainLink;
import com.meridian.shell.Deck;
import com.meridian.shell.MainActivity;
import com.meridian.port.Net;
import java.util.HashMap;
import java.util.Map;
import meridian.agent.turn.AgentBridge;
import meridian.agent.turn.AgentExecutor;
import meridian.agent.turn.AgentPhone;
import meridian.cloud.complete.ChatClient;
import meridian.core.secrets.SecretStore;
import meridian.core.secrets.Secrets;
import meridian.engine.modelstore.HfBridge;
import meridian.front.shell.ShellApp;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import meridian.phone.files.FilesBridge;
import meridian.phone.netswitch.Vpn;
import meridian.voice.ears.Ears;

/** What Chat adds to the shared shell: its Deck and the bridges only Chat's page calls. */
public final class ChatShell implements ShellApp {
    public static final ShellApp APP = new ChatShell();

    /** Each Activity owns its own bridges; an old screen must never close a newer screen's bridge. */
    static final class Session {
        final FilesBridge files;
        final Ears ears;
        final ChatShare share;
        final Deck deck;
        Session(FilesBridge files, Ears ears, ChatShare share, Deck deck) {
            this.files = files;
            this.ears = ears;
            this.share = share;
            this.deck = deck;
        }
    }
    final Map<Activity, Session> sessions = new HashMap<Activity, Session>();

    Session session(Activity act) {
        synchronized (sessions) { return sessions.get(act); }
    }

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        Secrets keys = SecretStore.open(act);
        FilesBridge files = new FilesBridge(act, m.page, m.termux);
        Ears ears = new Ears(act, web);
        AgentPhone phone = new AgentPhone(act);
        ChatClient client = new ChatClient(keys, () -> Vpn.active(act), url -> Net.allowed(act, url), Net::local);
        AgentBridge agent = new AgentBridge(act, m.page, new AgentExecutor(phone, client::completeWithTools, client::complete, null));
        Deck deck = new Deck(act, web, m.termux, files, new AppsBridge(act), new DeviceBridge(act, web), keys, new HfBridge(act, m.page, keys, () -> Vpn.active(act), url -> Net.allowed(act, url)), ears, agent);
        web.addJavascriptInterface(deck, "MeridianPhone");
        web.addJavascriptInterface(new BrainLink(act), "MeridianBrain");
        ChatShare share = new ChatShare(act, m.page, files);
        web.addJavascriptInterface(share, "MeridianShare");
        synchronized (sessions) { sessions.put(act, new Session(files, ears, share, deck)); }
        AgentPhone.host = act;
    }

    public void resume(Activity act, WebView web) {
        AgentPhone.host = act;
        Session s = session(act);
        if (s != null) s.ears.resumed();
    }

    public void pause(Activity act, WebView web) {
        if (AgentPhone.host == act) AgentPhone.host = null;
        Session s = session(act);
        if (s != null) { s.ears.paused(); s.deck.confirm().clear(); }
    }

    public void destroy(Activity act, WebView web) {
        if (AgentPhone.host == act) AgentPhone.host = null;
        Session s;
        synchronized (sessions) { s = sessions.remove(act); }
        if (s == null) return;
        s.ears.destroyed();
        s.deck.close();
        s.files.close();
    }

    public void activityResult(Activity act, int request, int result, Intent data) {
        Session s = session(act);
        if (s != null) s.files.result(request, result, data);
    }

    public void permissions(Activity act, int request, String[] perms, int[] grants) {
        Session s = session(act);
        if (s != null && request == Ears.PERMISSION_REQUEST) s.ears.permissionResult();
    }

    /** a share that reaches Chat while it is open (MainActivity already set it as the intent) */
    public void newIntent(Activity act, Intent intent) {
        Session s = session(act);
        if (s != null) s.share.deliver();
    }
}

package meridian.front.chat;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.BrainLink;
import com.meridian.shell.Deck;
import com.meridian.shell.MainActivity;
import com.meridian.port.Net;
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
    FilesBridge files;
    Ears ears;
    ChatShare share;
    Deck deck;

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        Secrets keys = SecretStore.open(act);
        files = new FilesBridge(act, m.page, m.termux);
        ears = new Ears(act, web);
        AgentPhone phone = new AgentPhone(act);
        ChatClient client = new ChatClient(keys, () -> Vpn.active(act), url -> Net.allowed(act, url), Net::local);
        AgentBridge agent = new AgentBridge(act, m.page, new AgentExecutor(phone, client::completeWithTools, client::complete, null));
        deck = new Deck(act, web, m.termux, files, new AppsBridge(act), new DeviceBridge(act, web), keys, new HfBridge(act, m.page, keys, () -> Vpn.active(act), url -> Net.allowed(act, url)), ears, agent);
        web.addJavascriptInterface(deck, "MeridianPhone");
        web.addJavascriptInterface(new BrainLink(act), "MeridianBrain");
        share = new ChatShare(act, m.page, files);
        web.addJavascriptInterface(share, "MeridianShare");
        AgentPhone.host = act;
    }

    public void resume(Activity act, WebView web) { AgentPhone.host = act; if (ears != null) ears.resumed(); }
    public void pause(Activity act, WebView web) { AgentPhone.host = null; if (ears != null) ears.paused(); if (deck != null) deck.confirm().clear(); }
    public void destroy(Activity act, WebView web) { AgentPhone.host = null; if (ears != null) ears.destroyed(); if (deck != null) deck.close(); if (files != null) files.close(); }
    public void activityResult(Activity act, int request, int result, Intent data) { if (files != null) files.result(request, result, data); }
    public void permissions(Activity act, int request, String[] perms, int[] grants) { if (ears != null && request == Ears.PERMISSION_REQUEST) ears.permissionResult(); }
    /** a share that reaches Chat while it is open (MainActivity already set it as the intent) */
    public void newIntent(Activity act, Intent intent) { if (share != null) share.deliver(); }
}

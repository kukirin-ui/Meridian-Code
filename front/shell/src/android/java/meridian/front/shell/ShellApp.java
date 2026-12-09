package meridian.front.shell;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;

/**
 * What one family app adds to the shared shell (front/shell's MainActivity). Chat, Gaming, Parallel and NullCloud each
 * have one. The activity finds it by name; an app's APK contains only its own, so the others are simply absent.
 */
public interface ShellApp {
    void attach(Activity act, WebView web);
    void resume(Activity act, WebView web);
    void pause(Activity act, WebView web);
    void destroy(Activity act, WebView web);
    void activityResult(Activity act, int request, int result, Intent data);
    void permissions(Activity act, int request, String[] perms, int[] grants);

    /** A new intent on the screen already open. NullCloud delivers a share; the other apps ignore it. */
    default void newIntent(Activity act, Intent intent) {}
}

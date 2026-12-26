package meridian.front.shell;

import android.app.Activity;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;

/**
 * Shows where a program touches the app: a bright point with two rings running out, and the line of a swipe. An agent the
 * owner let in (peer/online) or Self-Test taps without a finger on the glass, so without this nobody watching sees what was
 * pressed. A real finger has a device of its own (OwnFinger tells them apart the same way) and draws nothing. It is drawn
 * over the page and takes no touch away from it; no permission is needed, because each app draws only on itself.
 */
public final class TouchPulse extends Drawable {
    private static final long LASTS = 1500;
    private static TouchPulse now;
    private final View over;
    private final float dp;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private float x, y;
    private long at;
    private boolean down, moved;

    private TouchPulse(View over) { this.over = over; dp = over.getResources().getDisplayMetrics().density; paint.setStrokeCap(Paint.Cap.ROUND); paint.setStrokeJoin(Paint.Join.ROUND); }

    /** every touch of the window passes here first (Activity.dispatchTouchEvent) */
    public static void see(Activity a, MotionEvent e) {
        if (a == null || e == null || e.getDeviceId() >= 0) return;
        View v = a.getWindow().getDecorView();
        if (now == null || now.over != v) {
            if (e.getActionMasked() != MotionEvent.ACTION_DOWN) return;
            if (now != null) now.over.getOverlay().remove(now);
            now = new TouchPulse(v); now.setBounds(0, 0, v.getWidth(), v.getHeight()); v.getOverlay().add(now);
        }
        now.take(e);
    }

    private void take(MotionEvent e) {
        x = e.getX(); y = e.getY(); at = SystemClock.uptimeMillis();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: path.reset(); path.moveTo(x, y); down = true; moved = false; break;
            case MotionEvent.ACTION_MOVE: path.lineTo(x, y); moved = true; break;
            default: down = false;
        }
        over.postInvalidateOnAnimation();
    }

    /** 0 when it has just been touched, 1 when it is gone; it stays while the touch is held */
    static float age(long since, boolean down) { return down ? Math.min(0.35f, since / (float) LASTS) : Math.min(1f, Math.max(0f, since / (float) LASTS)); }

    @Override public void draw(Canvas c) {
        float t = age(SystemClock.uptimeMillis() - at, down);
        if (t >= 1f) { over.post(new Runnable() { public void run() { if (now == TouchPulse.this && age(SystemClock.uptimeMillis() - at, down) >= 1f) { over.getOverlay().remove(now); now = null; } } }); return; }
        int left = Math.round(255 * (1f - t));
        paint.setStyle(Paint.Style.STROKE);
        if (moved) { paint.setStrokeWidth(5 * dp); paint.setColor(0x4fd1ff | (left * 2 / 3) << 24); c.drawPath(path, paint); }
        for (int i = 0; i < 2; i++) {
            float r = t - i * 0.18f; if (r < 0) continue;
            paint.setStrokeWidth((3.5f - 2f * r) * dp); paint.setColor((i == 0 ? 0x4fd1ff : 0x8b6cff) | left << 24);
            c.drawCircle(x, y, (14 + 46 * r) * dp, paint);
        }
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0x4fd1ff | (left / 3) << 24); c.drawCircle(x, y, 14 * dp, paint);
        paint.setColor(0xffffff | left << 24); c.drawCircle(x, y, 5 * dp, paint);
        over.postInvalidateOnAnimation();
    }

    @Override public void setAlpha(int a) { }
    @Override public void setColorFilter(ColorFilter f) { }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}

package by.tomashevich.apkinstaller;

import android.app.*;
import android.content.*;
import android.os.*;

/** Только для Live Updates. Обновляет короткое поле, пока экран включён. */
public final class LessonTicker extends Service {
    static LessonTicker active;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private NotificationManager manager;
    private LessonLive.Snapshot current;
    private boolean started;
    private final Runnable tick = this::update;
    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { update(); }
    };

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        manager = getSystemService(NotificationManager.class);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        registerReceiver(screen, filter, Context.RECEIVER_NOT_EXPORTED);
        active = this;
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        active = this;
        apply(LessonLive.read(this, manager));
        return START_NOT_STICKY;
    }

    void apply(LessonLive.Snapshot snapshot) {
        current = snapshot;
        if (snapshot == null || !snapshot.promote) {
            stop();
            LessonLive.standard(manager, snapshot);
        } else update();
    }

    private void update() {
        handler.removeCallbacks(tick);
        if (current == null) return;
        long now = System.currentTimeMillis();
        if (now >= current.clock.change) {
            apply(LessonLive.read(this, manager));
            return;
        }
        boolean awake = getSystemService(PowerManager.class).isInteractive();
        Notification notification = current.notification(awake);
        try {
            if (!started) {
                startForeground(LessonLive.ID, notification);
                started = true;
                LessonLive.standard(manager, null);
            } else manager.notify(LessonLive.ID, notification);
        } catch (IllegalStateException | SecurityException denied) {
            LessonLive.standard(manager, current);
            stop();
            return;
        }
        long next = awake ? current.clock.nextTick(now) : current.clock.change;
        handler.postDelayed(tick, Math.max(1, next - System.currentTimeMillis()));
    }

    private void stop() {
        current = null;
        handler.removeCallbacks(tick);
        active = null;
        started = false;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy() {
        if (active == this) active = null;
        handler.removeCallbacks(tick);
        unregisterReceiver(screen);
        super.onDestroy();
    }
}

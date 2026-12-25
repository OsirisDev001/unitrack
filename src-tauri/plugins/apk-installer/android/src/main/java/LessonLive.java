package by.tomashevich.apkinstaller;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import org.json.*;

// Система ведёт обратный отсчёт. Приложение просыпается только при смене этапа.
public final class LessonLive extends BroadcastReceiver {
    private static final String CHANNEL = "lesson_timer";
    private static final int ID = 40720;
    private static final long LEAD = 15 * 60_000L;

    @Override public void onReceive(Context c, Intent intent) {
        refresh(c);
        if (intent.getAction() != null) LessonWidget.refresh(c);
    }

    static void openSettings(Context c) {
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + c.getPackageName()));
        if (Build.VERSION.SDK_INT >= 26) {
            String action = Build.VERSION.SDK_INT >= 36
                ? Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS
                : Settings.ACTION_APP_NOTIFICATION_SETTINGS;
            try {
                c.startActivity(new Intent(action).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName()));
                return;
            } catch (ActivityNotFoundException ignored) {
                // На некоторых прошивках отдельного экрана нет.
            }
        }
        c.startActivity(details);
    }

    static synchronized void refresh(Context c) {
        SharedPreferences prefs = Phone.prefs(c);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent tick = PendingIntent.getBroadcast(c, ID, new Intent(c, LessonLive.class),
            PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(tick);
        if (!prefs.getBoolean("live", false) || !nm.areNotificationsEnabled()) {
            nm.cancel(CHANNEL, ID);
            return;
        }
        long now = System.currentTimeMillis();
        JSONArray lessons;
        try {
            lessons = new JSONObject(prefs.getString("lesson", "{}")).optJSONArray("lessons");
        } catch (JSONException e) {
            lessons = null;
        }
        // В кэше виджета пары по времени, экзамены на несколько пар уже объединены.
        for (int i = 0; lessons != null && i < lessons.length(); i++) {
            JSONObject lesson = lessons.optJSONObject(i);
            if (lesson == null) continue;
            long start = lesson.optLong("start"), end = lesson.optLong("end");
            long next = nextChange(now, start, end);
            if (next == 0) continue;
            // Не запрашиваем специальное разрешение на точные будильники.
            if (Build.VERSION.SDK_INT < 31) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, tick);
            } else {
                alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, tick);
            }
            if (next < start) break;
            show(c, nm, lesson, next == end, next);
            return;
        }
        nm.cancel(CHANNEL, ID);
    }

    static long nextChange(long now, long start, long end) {
        if (start <= 0 || start >= end || now >= end) return 0;
        if (now < start - LEAD) return start - LEAD;
        return now < start ? start : end;
    }

    @SuppressWarnings("deprecation")
    private static void show(Context c, NotificationManager nm, JSONObject lesson,
                             boolean current, long target) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Таймер пары",
                NotificationManager.IMPORTANCE_LOW);
            channel.setSound(null, null);
            nm.createNotificationChannel(channel);
            b = new Notification.Builder(c, CHANNEL).setTimeoutAfter(Math.max(1, target - System.currentTimeMillis()));
        } else {
            b = new Notification.Builder(c).setPriority(Notification.PRIORITY_LOW);
        }
        Intent open = new Intent("by.tomashevich.unitrack.schedule")
            .setClassName(c, "by.tomashevich.unitrack.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        b.setContentIntent(PendingIntent.getActivity(c, ID, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        String place = lesson.optString("place");
        String detail = lesson.optString("time") + (place.isEmpty() ? "" : " · " + place);
        String title = (current ? "До конца" : "До начала") + " · " + lesson.optString("title");
        b.setSmallIcon(R.drawable.ic_stat_unitrack).setContentTitle(title).setContentText(detail)
            .setWhen(target).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
            .setOnlyAlertOnce(true).setOngoing(true).setVisibility(Notification.VISIBILITY_PRIVATE);
        if (Build.VERSION.SDK_INT >= 36 && nm.canPostPromotedNotifications()) {
            // Ключ AndroidX NotificationCompat. Именованная константа появилась в SDK 36.1.
            b.getExtras().putBoolean("android.requestPromotedOngoing", true);
            String room = lesson.optString("room").trim();
            if (!current && room.matches("[0-9][0-9А-Яа-яA-Za-z-]{0,4}")) {
                b.setShortCriticalText("№" + room);
            }
        }
        try {
            nm.notify(CHANNEL, ID, b.build());
        } catch (SecurityException ignored) {
            // Пользователь мог отозвать разрешение между проверкой и публикацией.
            nm.cancel(CHANNEL, ID);
        }
    }
}

package by.tomashevich.apkinstaller;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import org.json.*;

public final class LessonLive extends BroadcastReceiver {
    private static final String CHANNEL = "lesson_timer";
    static final int ID = 40720;
    private static final long LEAD = LessonClock.LEAD;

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

    // Все события, включая изменения из WebView, сериализуются на основном потоке.
    static void refresh(Context context) {
        Context c = context.getApplicationContext();
        if (android.os.Looper.myLooper() != android.os.Looper.getMainLooper()) {
            new android.os.Handler(c.getMainLooper()).post(() -> refresh(c));
            return;
        }
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        Snapshot snapshot = read(c, nm);
        if (LessonTicker.active != null) {
            LessonTicker.active.apply(snapshot);
            return;
        }
        if (snapshot != null && snapshot.promote) {
            try {
                c.startForegroundService(new Intent(c, LessonTicker.class));
                return;
            } catch (IllegalStateException | SecurityException denied) {
                // Android может запретить старт из фона после неточного будильника.
            }
        }
        standard(nm, snapshot);
    }

    static void standard(NotificationManager nm, Snapshot snapshot) {
        if (snapshot == null) nm.cancel(CHANNEL, ID);
        else try {
            nm.notify(CHANNEL, ID, snapshot.notification(false));
        } catch (SecurityException denied) {
            nm.cancel(CHANNEL, ID);
        }
    }

    static Snapshot read(Context c, NotificationManager nm) {
        SharedPreferences prefs = Phone.prefs(c);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent tick = PendingIntent.getBroadcast(c, ID, new Intent(c, LessonLive.class),
            PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(tick);
        if (!prefs.getBoolean("live", false) || !nm.areNotificationsEnabled()) return null;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = nm.getNotificationChannel(CHANNEL);
            if (channel == null) {
                channel = new NotificationChannel(CHANNEL, "Таймер пары", NotificationManager.IMPORTANCE_LOW);
                channel.setSound(null, null);
                nm.createNotificationChannel(channel);
            } else if (channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return null;
        }
        JSONArray lessons;
        try {
            lessons = new JSONObject(prefs.getString("lesson", "{}")).optJSONArray("lessons");
        } catch (JSONException e) { return null; }
        long now = System.currentTimeMillis();
        for (int i = 0; lessons != null && i < lessons.length(); i++) {
            JSONObject lesson = lessons.optJSONObject(i);
            if (lesson == null) continue;
            long start = lesson.optLong("start"), end = lesson.optLong("end");
            if (start <= 0 || start >= end || now >= end) continue;
            if (now < start - LEAD) {
                schedule(alarms, start - LEAD, tick);
                return null;
            }
            JSONObject next = lessons.optJSONObject(i + 1);
            String room = lesson.optString("room").trim();
            LessonClock clock = now < start
                ? LessonClock.before(now, start, room, lesson.optLong("previousEnd"), lesson.optString("previousRoom").trim())
                : LessonClock.during(now, start, end, lesson.optLong("breakStart"), lesson.optLong("breakEnd"),
                    room, next == null ? 0 : next.optLong("start"), next == null ? "" : next.optString("room").trim());
            schedule(alarms, clock.change, tick);
            return new Snapshot(c, lesson, clock, Build.VERSION.SDK_INT >= 36 && nm.canPostPromotedNotifications());
        }
        return null;
    }

    private static void schedule(AlarmManager alarms, long when, PendingIntent tick) {
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, tick);
                return;
            } catch (SecurityException revoked) { /* Разрешение могло измениться. */ }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, tick);
    }

    static final class Snapshot {
        final LessonClock clock;
        final boolean promote;
        final Notification.Builder builder;

        @SuppressWarnings("deprecation")
        Snapshot(Context c, JSONObject lesson, LessonClock clock, boolean promote) {
            this.clock = clock;
            this.promote = promote;
            builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c).setPriority(Notification.PRIORITY_LOW);
            Intent open = new Intent("by.tomashevich.unitrack.schedule")
                .setClassName(c, "by.tomashevich.unitrack.MainActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            String place = lesson.optString("place");
            String detail = lesson.optString("time") + (place.isEmpty() ? "" : " · " + place);
            int icon;
            switch (clock.phase) {
                case BEFORE: icon = R.drawable.lesson_pin; detail = "До начала · " + detail; break;
                case BETWEEN: icon = R.drawable.lesson_cup; detail = "Следующая пара · " + detail; break;
                case BREAK: icon = R.drawable.lesson_cup; detail = "Перерыв · " + detail; break;
                case FINAL:
                    icon = R.drawable.lesson_sand;
                    if (!clock.room.isEmpty()) detail = "Далее ауд. " + clock.room + " · " + detail;
                    break;
                default: icon = R.drawable.lesson_timer;
            }
            builder.setContentIntent(PendingIntent.getActivity(c, ID, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setSmallIcon(icon).setContentTitle(lesson.optString("title")).setContentText(detail)
                .setWhen(clock.target).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
                .setOnlyAlertOnce(true).setOngoing(true).setVisibility(Notification.VISIBILITY_PRIVATE);
        }

        Notification notification(boolean ticking) {
            long now = System.currentTimeMillis();
            if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(Math.max(1, clock.target - now));
            if (promote && Build.VERSION.SDK_INT >= 36) {
                builder.getExtras().putBoolean("android.requestPromotedOngoing", true);
                builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
                builder.setShortCriticalText(ticking ? clock.label(now)
                    : "до " + new java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(clock.target));
            }
            return builder.build();
        }
    }
}

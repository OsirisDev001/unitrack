package by.tomashevich.apkinstaller;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.*;
import org.json.*;

public final class GradeJob extends JobService {
    private static final String CHANNEL = "grades";
    private static final int JOB = 40719;
    private static native String poll(String dir);
    private volatile JobParameters running;

    static void schedule(Context c, boolean on) {
        JobScheduler scheduler = c.getSystemService(JobScheduler.class);
        if (!on) {
            scheduler.cancel(JOB);
            c.getSystemService(NotificationManager.class).cancel(CHANNEL, JOB);
        } else if (scheduler.getPendingJob(JOB) == null) {
            JobInfo job = new JobInfo.Builder(JOB, new ComponentName(c, GradeJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L).setPersisted(true).build();
            if (scheduler.schedule(job) != JobScheduler.RESULT_SUCCESS)
                throw new IllegalStateException("Android не разрешил фоновую проверку");
        }
    }

    @Override public boolean onStartJob(JobParameters args) {
        SharedPreferences prefs = Phone.prefs(this);
        String dir = prefs.getString("dir", null);
        if (!prefs.getBoolean("notify", false) || dir == null) return false;
        running = args;
        new Thread(() -> {
            try {
                Phone.init(this);
                String result = poll(dir);
                if (running == args && result != null) show(this, new JSONArray(result));
            } catch (Exception | LinkageError ignored) {
                // Не публикуем ошибку как оценку. Планировщик выполнит следующую проверку.
            } finally {
                new Handler(Looper.getMainLooper()).post(() -> {
                    if (running == args) {
                        running = null;
                        jobFinished(args, false);
                    }
                });
            }
        }, "UniTrack-grades").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters args) {
        running = null;
        return false;
    }

    @SuppressWarnings("deprecation")
    static void show(Context c, JSONArray events) throws JSONException {
        if (!Phone.prefs(c).getBoolean("notify",false) || events.length() == 0) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (!nm.areNotificationsEnabled()) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Оценки",NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(c, CHANNEL);
        } else b = new Notification.Builder(c);
        Intent open = new Intent("by.tomashevich.unitrack.grades")
            .setClassName(c, "by.tomashevich.unitrack.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        b.setContentIntent(PendingIntent.getActivity(c, JOB, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        Notification.InboxStyle inbox = new Notification.InboxStyle();
        String title = "", line = "";
        for (int i=0; i<events.length(); i++) {
            JSONObject e = events.getJSONObject(i);
            String kind = e.optString("kind");
            String section = "getProgress".equals(e.optString("source"))
                ? (kind.isEmpty() ? "Сессия" : kind) : "Работа за семестр";
            String text = e.optString("subject") + " · " + (e.isNull("old") ? "" : e.optString("old") + " → ") + e.optString("grade");
            if (i==0) { title=section; line=text; }
            inbox.addLine(section + " · " + text);
        }
        if (events.length()>1) title = "Новые оценки · " + events.length();
        nm.notify(CHANNEL, JOB, b.setSmallIcon(R.drawable.ic_stat_unitrack)
            .setContentTitle(title).setContentText(line).setStyle(inbox)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build());
    }
}

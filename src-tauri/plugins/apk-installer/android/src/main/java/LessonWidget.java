package by.tomashevich.apkinstaller;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Locale;
import org.json.*;

public final class LessonWidget extends AppWidgetProvider {
    private static PendingIntent tick(Context c) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, LessonWidget.class).setAction("unitrack.REFRESH"), PendingIntent.FLAG_IMMUTABLE);
    }
    @Override public void onReceive(Context c, Intent i) {
        if ("unitrack.REFRESH".equals(i.getAction())) refresh(c);
        else super.onReceive(c, i);
    }
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) { refresh(c); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager manager, int id, android.os.Bundle options) {
        refresh(c);
    }
    @Override public void onDisabled(Context c) { c.getSystemService(AlarmManager.class).cancel(tick(c)); }

    static void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        int[] ids = manager.getAppWidgetIds(new ComponentName(c, LessonWidget.class));
        if (ids.length == 0) return;
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.unitrack_lesson);
        JSONObject data;
        try { data = new JSONObject(Phone.prefs(c).getString("lesson", "{}")); }
        catch (JSONException e) { data = new JSONObject(); }
        JSONArray lessons = data.optJSONArray("lessons");
        long now = System.currentTimeMillis();
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        alarms.cancel(tick(c));
        String title = lessons == null ? "Открой UniTrack" : "Нет ближайших пар";
        String time = "UniTrack", place = "Обновить расписание ›";
        int first = -1;
        for (int i=0; lessons!=null && i<lessons.length(); i++) {
            JSONObject l = lessons.optJSONObject(i);
            if (l==null || l.optLong("end")<=now) continue;
            first = i;
            long start = l.optLong("start");
            boolean current = start<=now;
            time = (current ? "Сейчас" : new SimpleDateFormat("EEE, d MMM",Locale.forLanguageTag("ru")).format(start))
                + "  ·  " + l.optString("time");
            title = l.optString("title");
            place = l.optString("place");
            alarms.set(AlarmManager.RTC, current ? l.optLong("end") : start, tick(c));
            break;
        }
        Bitmap bg = Bitmap.createBitmap(320,140,Bitmap.Config.ARGB_8888);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(data.optInt("bg",0xff1b1823));
        new Canvas(bg).drawRoundRect(0,0,320,140,22,22,paint);
        v.setImageViewBitmap(R.id.lesson_bg,bg);
        v.setTextViewText(R.id.lesson_time,time);
        v.setTextColor(R.id.lesson_time,data.optInt("accent",0xffc7b3ff));
        v.setTextViewText(R.id.lesson_title,title);
        v.setTextColor(R.id.lesson_title,data.optInt("text",0xfffaf7ff));
        v.setTextViewText(R.id.lesson_place,place);
        v.setTextColor(R.id.lesson_place,data.optInt("muted",0xffb1aabd));
        Intent open = new Intent("by.tomashevich.unitrack.schedule")
            .setClassName(c, "by.tomashevich.unitrack.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.lesson_open, PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
        // Каждый экземпляр виджета может иметь свою высоту.
        for (int id : ids) {
            int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT);
            int rows = Math.min(7, (height - 135) / 30);
            @SuppressWarnings("deprecation")
            RemoteViews widget = android.os.Build.VERSION.SDK_INT >= 28 ? new RemoteViews(v) : v.clone();
            widget.removeAllViews(R.id.lesson_rest);
            if (first >= 0 && rows > 0) {
                SimpleDateFormat day = new SimpleDateFormat("yyyyMMdd", Locale.ROOT);
                String date = day.format(lessons.optJSONObject(first).optLong("start"));
                for (int i = first + 1; i < lessons.length() && rows > 0; i++) {
                    JSONObject next = lessons.optJSONObject(i);
                    if (next == null) continue;
                    if (!date.equals(day.format(next.optLong("start")))) break;
                    RemoteViews row = new RemoteViews(c.getPackageName(), R.layout.unitrack_next);
                    String room = next.optString("room");
                    String start = next.optString("time").split("–", 2)[0];
                    row.setTextViewText(R.id.lesson_next, start + (room.isEmpty() ? "" : " · " + room)
                        + "   " + next.optString("title"));
                    row.setTextColor(R.id.lesson_next, data.optInt("text",0xfffaf7ff));
                    widget.addView(R.id.lesson_rest, row);
                    rows--;
                }
            }
            manager.updateAppWidget(id, widget);
        }
    }
}

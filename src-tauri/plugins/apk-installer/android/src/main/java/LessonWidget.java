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
        for (int i=0; lessons!=null && i<lessons.length(); i++) {
            JSONObject l = lessons.optJSONObject(i);
            if (l==null || l.optLong("end")<=now) continue;
            long start = l.optLong("start");
            boolean current = start<=now;
            time = (current ? "Сейчас" : new SimpleDateFormat("EEE, d MMM",new Locale("ru")).format(start))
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
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open!=null) v.setOnClickPendingIntent(R.id.lesson_open, PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
        manager.updateAppWidget(ids,v);
    }
}

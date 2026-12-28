package by.tomashevich.apkinstaller;

import android.content.*;
import android.net.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public final class Phone {
    private static volatile Context context;
    private static native void attach(boolean direct);

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("unitrack_phone", Context.MODE_PRIVATE);
    }

    static void init(Context c) {
        context = c.getApplicationContext();
        System.loadLibrary("unitrack_lib");
        attach(prefs(c).getBoolean("direct", false));
    }

    public static void apply(Context c, String action, String data, String dir) throws Exception {
        SharedPreferences p = prefs(c);
        switch (action) {
            case "setup":
                JSONObject options = new JSONObject(data);
                boolean on = options.optBoolean("notify");
                GradeJob.schedule(c, on);
                p.edit().putBoolean("live", options.optBoolean("live"))
                    .putBoolean("direct", options.optBoolean("direct"))
                    .putBoolean("notify", on).putString("dir", dir).apply();
                init(c);
                LessonLive.refresh(c);
                break;
            case "alarmSettings":
                if (android.os.Build.VERSION.SDK_INT >= 31) {
                    c.startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + c.getPackageName())));
                }
                break;
            case "liveSettings":
                LessonLive.openSettings(c);
                break;
            case "changes":
                GradeJob.show(c, new JSONArray(data));
                break;
            case "widget":
                p.edit().putString("lesson", data).apply();
                LessonLive.refresh(c);
                LessonWidget.refresh(c);
                break;
            case "clear":
                p.edit().putBoolean("live", false).remove("lesson").remove("dir").putBoolean("notify", false).apply();
                GradeJob.schedule(c, false);
                LessonLive.refresh(c);
                LessonWidget.refresh(c);
                break;
        }
    }

    // Не меняем сеть процесса. DNS и HTTPS только для конкретного запроса ГрГУ.
    @SuppressWarnings("deprecation")
    private static Network network() throws IOException {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        Network active = manager.getActiveNetwork();
        Network candidate = null;
        for (Network n : manager.getAllNetworks()) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(n);
            if (caps == null || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
                    || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) continue;
            if (n.equals(active)) return n;
            if (candidate == null || caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) candidate = n;
        }
        if (candidate == null) throw new IOException("No network");
        return candidate;
    }

    // JNI вызывает этот метод в блокирующем пуле Rust. Переходы и cookies обрабатывает Rust.
    public static String request(String address, String form, String cookie) {
        HttpsURLConnection conn = null;
        try {
            URL url = java.net.URI.create(address).toURL();
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || !("edu.grsu.by".equals(host)
                    || "idp.grsu.by".equals(host) || "api.grsu.by".equals(host))) return "";
            conn = (HttpsURLConnection) network().openConnection(url);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(30000);
            conn.setUseCaches(false);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (UniTrack)");
            if (!cookie.isEmpty()) conn.setRequestProperty("Cookie", cookie);
            if (!form.isEmpty()) {
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type","application/x-www-form-urlencoded");
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(form.getBytes(StandardCharsets.UTF_8));
                }
            }
            int code = conn.getResponseCode();
            JSONArray cookies = new JSONArray();
            for (int i=1; conn.getHeaderFieldKey(i)!=null; i++) {
                if ("Set-Cookie".equalsIgnoreCase(conn.getHeaderFieldKey(i))) cookies.put(conn.getHeaderField(i));
            }
            JSONObject reply = new JSONObject().put("code",code).put("cookies",cookies)
                .put("location",conn.getHeaderField("Location"));
            if (code >= 200 && code < 300) {
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream buf = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192];
                    int n;
                    while ((n = in.read(chunk)) != -1) {
                        if (buf.size() + n > 16 * 1024 * 1024) return "";
                        buf.write(chunk, 0, n);
                    }
                    reply.put("body", buf.toString("UTF-8"));
                }
            }
            return reply.toString();
        } catch (Exception e) {
            return "";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}

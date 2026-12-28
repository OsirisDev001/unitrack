package by.tomashevich.apkinstaller

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.webkit.WebView
import android.provider.Settings
import androidx.activity.result.ActivityResult
import androidx.core.content.FileProvider
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

/** Свой класс, чтобы не конфликтовать с FileProvider самого Tauri. */
class UpdateFileProvider : FileProvider()

@InvokeArg
class InstallArgs {
    lateinit var path: String
}

@InvokeArg
class IconArgs {
    lateinit var name: String
}

private val ICONS = listOf("orbit", "ribbon", "track")

@InvokeArg
class PhoneArgs {
    lateinit var action: String
    lateinit var data: String
    lateinit var dir: String
}

@TauriPlugin
class ApkInstallerPlugin(private val activity: Activity) : Plugin(activity) {
    private var browser: WebView? = null
    private var pending = destination(activity.intent)
    private var ready = false

    private fun destination(intent: Intent?): String? {
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        return when (intent.action) {
            "by.tomashevich.unitrack.schedule" -> "schedule"
            "by.tomashevich.unitrack.task" -> "task"
            "by.tomashevich.unitrack.room" -> "room"
            "by.tomashevich.unitrack.grades" -> "grades"
            else -> null
        }
    }

    override fun load(webView: WebView) {
        browser = webView
        deliver()
    }

    override fun onNewIntent(intent: Intent) {
        pending = destination(intent) ?: return
        deliver()
    }

    // В WebView попадают только четыре фиксированных значения из destination().
    private fun deliver() {
        val route = pending ?: return
        val view = browser ?: return
        if (!ready) return
        pending = null
        view.post { view.evaluateJavascript("window.dispatchEvent(new CustomEvent('unitrack-open',{detail:'$route'}))", null) }
    }

    @Command
    fun phone(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(PhoneArgs::class.java)
            if (args.action == "ready") {
                activity.runOnUiThread {
                    if (Build.VERSION.SDK_INT >= 31) {
                        browser?.evaluateJavascript("window.dispatchEvent(new Event('unitrack-alarms'))", null)
                    }
                    ready = true
                    deliver()
                }
            } else Phone.apply(activity, args.action, args.data, args.dir)
            invoke.resolve()
        } catch (ex: Exception) {
            invoke.reject(ex.message ?: "Не удалось обновить настройки Android")
        }
    }

    @Command
    fun install(invoke: Invoke) {
        openInstaller(invoke, true)
    }

    // На некоторых устройствах системные настройки возвращают RESULT_CANCELED даже
    // после выдачи разрешения. Проверяем его заново, когда приложение на экране.
    @ActivityCallback
    @Suppress("UNUSED_PARAMETER")
    fun afterInstallPermission(invoke: Invoke, result: ActivityResult) {
        activity.window.decorView.post { openInstaller(invoke, false) }
    }

    private fun openInstaller(invoke: Invoke, askPermission: Boolean) {
        try {
            val file = File(invoke.parseArgs(InstallArgs::class.java).path).canonicalFile
            val updates = File(activity.cacheDir, "updates").canonicalFile
            if (file.parentFile != updates || file.name != "UniTrack-update.apk" || !file.isFile) {
                invoke.reject("Файл обновления не найден. Повтори загрузку.")
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !activity.packageManager.canRequestPackageInstalls()
            ) {
                if (!askPermission) {
                    invoke.reject("NEED_PERMISSION")
                    return
                }
                val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.packageName))
                startActivityForResult(invoke, settings, "afterInstallPermission")
                return
            }
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".updates", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                clipData = ClipData.newRawUri("UniTrack", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            try {
                activity.startActivity(intent)
            } catch (_: ActivityNotFoundException) {
                // На части прошивок установщик не зарегистрирован для ACTION_VIEW.
                @Suppress("DEPRECATION")
                val fallback = Intent(Intent.ACTION_INSTALL_PACKAGE, uri).apply {
                    clipData = intent.clipData
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(fallback)
            }
            invoke.resolve()
        } catch (_: ActivityNotFoundException) {
            invoke.reject("Android не нашёл системное окно установки. Проверь настройки установки приложений.")
        } catch (_: SecurityException) {
            invoke.reject("Android запретил установку. Проверь ограничения устройства и разрешение для UniTrack.")
        } catch (ex: Exception) {
            invoke.reject(ex.message ?: "Не удалось открыть установку")
        }
    }

    /** Иконка на рабочем столе: включаем нужный ярлык, остальные выключаем. */
    @Command
    fun setIcon(invoke: Invoke) {
        try {
            val name = invoke.parseArgs(IconArgs::class.java).name
            if (name !in ICONS) {
                invoke.reject("Нет такой иконки")
                return
            }
            val pm = activity.packageManager
            val alias = { n: String -> ComponentName(activity.packageName, "by.tomashevich.unitrack.Icon" + n.replaceFirstChar { it.uppercase() }) }
            // Сначала включаем новую, потом выключаем остальные — чтобы ярлык не пропадал совсем.
            pm.setComponentEnabledSetting(alias(name), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
            for (n in ICONS) if (n != name) {
                pm.setComponentEnabledSetting(alias(n), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
            }
            invoke.resolve()
        } catch (ex: Exception) {
            invoke.reject(ex.message ?: "Не удалось сменить иконку")
        }
    }
}

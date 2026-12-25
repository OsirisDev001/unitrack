//! Мост к системному планировщику и к отдельному HTTPS-соединению Android.
use jni::{
    objects::{GlobalRef, JClass, JString, JValue},
    sys::{jboolean, jstring},
    JNIEnv, JavaVM,
};
use reqwest::{
    cookie::{CookieStore, Jar},
    Request,
};
use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, OnceLock,
};

static BRIDGE: OnceLock<(JavaVM, GlobalRef)> = OnceLock::new();
static DIRECT: AtomicBool = AtomicBool::new(false);
pub fn direct() -> bool {
    DIRECT.load(Ordering::Acquire)
}

#[no_mangle]
pub extern "system" fn Java_by_tomashevich_apkinstaller_Phone_attach(
    env: JNIEnv,
    class: JClass,
    enabled: jboolean,
) {
    if let (Ok(vm), Ok(reference)) = (env.get_java_vm(), env.new_global_ref(class)) {
        let _ = BRIDGE.set((vm, reference));
        DIRECT.store(enabled != 0, Ordering::Release);
    }
}

#[derive(Deserialize)]
struct Reply {
    code: u16,
    body: Option<String>,
    location: Option<String>,
    cookies: Vec<String>,
}

fn request(url: &str, form: &str, cookies: &str) -> Result<String, jni::errors::Error> {
    let (vm, class) = BRIDGE.get().ok_or(jni::errors::Error::NullPtr("Phone"))?;
    let mut env = vm.attach_current_thread()?;
    env.with_local_frame(12, |env| {
        let args = [
            env.new_string(url)?,
            env.new_string(form)?,
            env.new_string(cookies)?,
        ];
        let class: &JClass = class.as_obj().into();
        let reply = env
            .call_static_method(
                class,
                "request",
                "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;",
                &[
                    JValue::Object(&args[0]),
                    JValue::Object(&args[1]),
                    JValue::Object(&args[2]),
                ],
            )?
            .l()?;
        let reply = JString::from(reply);
        let text: String = env.get_string(&reply)?.into();
        Ok(text)
    })
}

// Здесь только GET и POST с application/x-www-form-urlencoded. Переходы контролируем в Rust.
pub fn send(req: Request, jar: Arc<Jar>) -> Result<(reqwest::Url, String), String> {
    let mut url = req.url().clone();
    let mut form = match req.body() {
        Some(body) => std::str::from_utf8(body.as_bytes().ok_or("Некорректное тело запроса")?)
            .map_err(|_| "Некорректная форма")?,
        None => "",
    };
    for _ in 0..10 {
        if !super::grsu::trusted(&url) {
            return Err("Переход за пределы ГрГУ запрещён".into());
        }
        let cookie = jar.cookies(&url);
        let text = request(
            url.as_str(),
            form,
            cookie.as_ref().and_then(|c| c.to_str().ok()).unwrap_or(""),
        )
        .map_err(|_| "Не удалось обратиться к сети Android")?;
        let reply: Reply = serde_json::from_str(&text).map_err(|_| {
            "Прямое соединение недоступно. Проверь разрешения VPN или выключи прямое подключение."
        })?;
        for c in reply.cookies {
            jar.add_cookie_str(&c, &url);
        }
        match reply.code {
            200..=299 => return Ok((url, reply.body.unwrap_or_default())),
            301 | 302 | 303 | 307 | 308 => {
                let next = url
                    .join(&reply.location.ok_or("Нет адреса перенаправления")?)
                    .map_err(|_| "Неизвестный адрес")?;
                if reply.code <= 303 {
                    form = "";
                }
                if !form.is_empty() && next.origin() != url.origin() {
                    return Err("Отправка формы на другой сервер запрещена".into());
                }
                url = next;
            }
            status => return Err(format!("ГрГУ ответил кодом {status}")),
        }
    }
    Err("Слишком много перенаправлений".into())
}

#[no_mangle]
pub extern "system" fn Java_by_tomashevich_apkinstaller_GradeJob_poll(
    mut env: JNIEnv,
    _class: JClass,
    path: JString,
) -> jstring {
    let out = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let dir: String = env.get_string(&path).ok()?.into();
        let state = super::shared_state(dir.into());
        let events = tauri::async_runtime::block_on(async {
            let mut events = vec![];
            for source in super::grades::SOURCES {
                if let Ok((_, updates)) = super::fetch_method(&state, source).await {
                    events.extend(updates);
                }
            }
            events
        });
        let result = serde_json::to_string(&events).ok()?;
        Some(env.new_string(result).ok()?.into_raw())
    }));
    out.ok().flatten().unwrap_or(std::ptr::null_mut())
}

pub fn phone(
    app: &tauri::AppHandle,
    action: &str,
    data: serde_json::Value,
    dir: &std::path::Path,
) -> Result<(), String> {
    use tauri_plugin_apk_installer::ApkInstallerExt;
    app.apk_installer()
        .phone(action, &data.to_string(), &dir.to_string_lossy())
}

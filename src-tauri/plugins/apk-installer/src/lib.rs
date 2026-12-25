//! Установка скачанного APK: на Android показывает системное окно «Установить».

use std::path::Path;

use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

/// После возврата из настроек Android по-прежнему запрещает установку APK.
pub const NEED_PERMISSION: &str = "NEED_PERMISSION";

pub struct ApkInstaller<R: Runtime> {
    #[cfg(target_os = "android")]
    handle: tauri::plugin::PluginHandle<R>,
    #[cfg(not(target_os = "android"))]
    _marker: std::marker::PhantomData<fn() -> R>,
}

impl<R: Runtime> ApkInstaller<R> {
    pub async fn install(&self, path: &Path) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            self.handle
                .run_mobile_plugin_async::<serde_json::Value>(
                    "install",
                    serde_json::json!({ "path": path.to_string_lossy() }),
                )
                .await
                .map(|_| ())
                .map_err(|e| e.to_string())
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = path;
            Err("Установка APK есть только на Android".into())
        }
    }
}

impl<R: Runtime> ApkInstaller<R> {
    #[cfg(target_os = "android")]
    pub fn phone(&self, action: &str, data: &str, dir: &str) -> Result<(), String> {
        self.handle.run_mobile_plugin::<serde_json::Value>("phone", serde_json::json!({
            "action": action, "data": data, "dir": dir
        })).map(|_| ()).map_err(|e| e.to_string())
    }

    /// Сменить иконку приложения на рабочем столе (Android).
    pub fn set_icon(&self, name: &str) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            self.handle
                .run_mobile_plugin::<serde_json::Value>("setIcon", serde_json::json!({ "name": name }))
                .map(|_| ())
                .map_err(|e| e.to_string())
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = name;
            Err("Только на Android".into())
        }
    }
}

pub trait ApkInstallerExt<R: Runtime> {
    fn apk_installer(&self) -> &ApkInstaller<R>;
}

impl<R: Runtime, T: Manager<R>> ApkInstallerExt<R> for T {
    fn apk_installer(&self) -> &ApkInstaller<R> {
        self.state::<ApkInstaller<R>>().inner()
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("apk-installer")
        .setup(|app, _api| {
            #[cfg(target_os = "android")]
            let handle = _api.register_android_plugin("by.tomashevich.apkinstaller", "ApkInstallerPlugin")?;
            app.manage(ApkInstaller::<R> {
                #[cfg(target_os = "android")]
                handle,
                #[cfg(not(target_os = "android"))]
                _marker: std::marker::PhantomData,
            });
            Ok(())
        })
        .build()
}

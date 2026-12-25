//! Запросы ГрГУ. Выбор сети применяется только к этим трём доменам.
use reqwest::{cookie::Jar, Client, RequestBuilder, Url};
use std::{sync::Arc, time::Duration};

#[derive(Clone)]
pub struct Portal {
    pub http: Client,
    #[cfg(target_os = "android")]
    jar: Arc<Jar>,
}

impl Portal {
    pub fn new() -> Self {
        let jar = Arc::new(Jar::default());
        let http = Client::builder()
            .cookie_provider(jar.clone())
            .connect_timeout(Duration::from_secs(12))
            .timeout(Duration::from_secs(30))
            .pool_idle_timeout(Duration::from_secs(10))
            .user_agent("Mozilla/5.0 (UniTrack)")
            .redirect(reqwest::redirect::Policy::custom(|a| {
                if a.previous().len() >= 10 || !trusted(a.url()) {
                    a.stop()
                } else {
                    a.follow()
                }
            }))
            .build()
            .expect("не удалось создать HTTP-клиент");
        Self {
            http,
            #[cfg(target_os = "android")]
            jar,
        }
    }

    pub async fn send(&self, builder: RequestBuilder) -> Result<(Url, String), String> {
        let req = builder.build().map_err(crate::net_err)?;
        #[cfg(target_os = "android")]
        if crate::android::direct() {
            let jar = self.jar.clone();
            return tokio::task::spawn_blocking(move || crate::android::send(req, jar))
                .await
                .map_err(|_| "Не удалось выбрать сеть")?;
        }
        let response = self.http.execute(req).await.map_err(crate::net_err)?;
        let url = response.url().clone();
        if !response.status().is_success() {
            return Err(format!(
                "{} ответил кодом {}",
                url.host_str().unwrap_or("ГрГУ"),
                response.status()
            ));
        }
        Ok((url, response.text().await.map_err(crate::net_err)?))
    }
}

pub fn trusted(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && matches!(
            url.host_str(),
            Some("edu.grsu.by" | "idp.grsu.by" | "api.grsu.by")
        )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_grsu_https_uses_the_selected_network() {
        let allowed = |address: &str| trusted(&Url::parse(address).unwrap());
        for host in ["edu.grsu.by", "idp.grsu.by", "api.grsu.by"] {
            assert!(allowed(&format!("https://{host}/")));
        }
        for address in [
            "https://github.com/OsirisDev001/unitrack",
            "http://edu.grsu.by/",
            "https://api.grsu.by.example.org/",
            "https://edu.grsu.by:1234/",
            "https://idp.grsu.by@example.org/",
        ] {
            assert!(!allowed(address));
        }
    }
}

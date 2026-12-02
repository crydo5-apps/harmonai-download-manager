use reqwest::Client;
use std::net::IpAddr;
use url::Url;

#[derive(Debug, thiserror::Error)]
pub enum NetworkError {
    #[error("invalid URL: {0}")]
    InvalidUrl(String),
    #[error("blocked unsafe or private host: {0}")]
    BlockedHost(String),
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
}

pub fn validate_public_url(raw: &str) -> Result<Url, NetworkError> {
    let parsed = Url::parse(raw.trim()).map_err(|e| NetworkError::InvalidUrl(e.to_string()))?;
    match parsed.scheme() {
        "http" | "https" => {}
        other => return Err(NetworkError::InvalidUrl(format!("unsupported scheme: {other}"))),
    }

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(NetworkError::InvalidUrl("embedded credentials are blocked".into()));
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| NetworkError::InvalidUrl("missing host".into()))?
        .to_lowercase();

    if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
        return Err(NetworkError::BlockedHost(host));
    }

    if let Ok(ip) = host.parse::<IpAddr>() {
        let blocked = match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback() || v4.is_private() || v4.is_link_local() || v4.is_unspecified()
            }
            IpAddr::V6(v6) => v6.is_loopback() || v6.is_unspecified(),
        };
        if blocked {
            return Err(NetworkError::BlockedHost(host));
        }
    }

    Ok(parsed)
}

pub fn build_http_client(user_agent: &str, timeout_ms: u64) -> Result<Client, NetworkError> {
    Ok(Client::builder()
        .user_agent(user_agent)
        .timeout(std::time::Duration::from_millis(timeout_ms))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 10 {
                attempt.stop()
            } else if validate_public_url(attempt.url().as_str()).is_err() {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }))
        .build()?)
}

use anyhow::{ensure, Result};
use reqwest::{Client, Method, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Step {
    pub method: String,
    pub path: String,
    pub headers: BTreeMap<String, String>,
    pub body: String,
    pub status: Option<u16>,
    pub contains: String,
    pub budget: Option<u64>,
    pub pointer: String,
    pub equals: Option<Value>,
    pub extract: String,
    pub header: String,
    pub header_value: String,
    pub required: Vec<String>,
}
pub fn url(origin: &str, path: &str) -> Result<Url> {
    ensure!(
        path.starts_with('/')
            && !path.starts_with("//")
            && !path.contains(['\\', '#'])
            && path.len() <= 2048,
        "Enter a relative path starting with /"
    );
    let url = Url::parse(&format!("{origin}{path}"))?;
    ensure!(
        url.origin().ascii_serialization() == origin,
        "Target mismatch"
    );
    Ok(url)
}
pub fn validate(origin: &str, steps: &[Step], approved_write: bool) -> Result<()> {
    ensure!((1..=12).contains(&steps.len()), "Use 1 to 12 steps");
    for s in steps {
        url(origin, &s.path)?;
        ensure!(
            matches!(s.method.as_str(), "GET" | "HEAD")
                || (approved_write
                    && matches!(s.method.as_str(), "POST" | "PUT" | "PATCH" | "DELETE")),
            "Confirm state-changing requests"
        );
        ensure!(
            s.body.len() <= 131072 && s.headers.len() <= 32,
            "Request too large"
        );
        for k in s.headers.keys() {
            ensure!(
                !matches!(
                    k.to_ascii_lowercase().as_str(),
                    "host"
                        | "transfer-encoding"
                        | "content-length"
                        | "upgrade"
                        | "connection"
                        | "proxy-authorization"
                ),
                "Restricted header"
            );
        }
    }
    Ok(())
}

async fn send(
    client: &Client,
    origin: &str,
    s: &Step,
    previous: &str,
) -> Result<(Value, Value, String)> {
    let target = url(origin, &s.path.replace("{{previous}}", previous))?;
    let mut req = client.request(Method::from_bytes(s.method.as_bytes())?, target);
    for (key, value) in &s.headers {
        req = req.header(key, value.replace("{{previous}}", previous));
    }
    if !s.body.is_empty() {
        req = req.body(s.body.replace("{{previous}}", previous))
    }
    let start = Instant::now();
    let mut res = req.send().await.map_err(|e| e.without_url())?;
    let status = res.status();
    let mut bytes = vec![];
    while let Some(chunk) = res.chunk().await.map_err(|e| e.without_url())? {
        ensure!(
            bytes.len() + chunk.len() <= 524288,
            "Response exceeds 512 KiB"
        );
        bytes.extend_from_slice(&chunk)
    }
    let ms = start.elapsed().as_millis() as u64;
    let body = String::from_utf8_lossy(&bytes);
    let doc = serde_json::from_slice::<Value>(&bytes).ok();
    let field = doc.as_ref().and_then(|v| v.pointer(&s.pointer));
    let next = doc
        .as_ref()
        .and_then(|v| v.pointer(&s.extract))
        .filter(|v| !v.is_null() && !v.is_object() && !v.is_array());
    let mut checks = BTreeMap::new();
    checks.insert(
        "status",
        s.status
            .map_or(status.is_success(), |v| status.as_u16() == v),
    );
    if let Some(budget) = s.budget {
        checks.insert("latency", ms <= budget);
    }
    if !s.contains.is_empty() {
        checks.insert("body", body.contains(&s.contains));
    }
    if !s.pointer.is_empty() {
        checks.insert(
            "json",
            field.is_some()
                && s.equals
                    .as_ref()
                    .is_none_or(|expected| Some(expected) == field),
        );
    }
    if !s.extract.is_empty() {
        checks.insert("extraction", next.is_some());
    }
    if !s.header.is_empty() {
        checks.insert(
            "header",
            res.headers()
                .get(&s.header)
                .is_some_and(|v| v == s.header_value.as_str()),
        );
    }
    if !s.required.is_empty() {
        checks.insert(
            "required fields",
            s.required
                .iter()
                .all(|k| doc.as_ref().and_then(|v| v.get(k)).is_some()),
        );
    }
    let headers: BTreeMap<_, _> = res
        .headers()
        .iter()
        .filter(|(k, _)| {
            matches!(
                k.as_str(),
                "content-length"
                    | "content-type"
                    | "cache-control"
                    | "date"
                    | "content-encoding"
                    | "last-modified"
            )
        })
        .map(|(k, v)| (k.as_str(), v.to_str().unwrap_or("")))
        .collect();
    let summary = json!({"passed":checks.values().all(|v|*v),"method":s.method,"status":status.as_u16(),"ms":ms,"bytes":bytes.len(),"checks":checks,"expectedStatus":s.status,"budget":s.budget});
    let next = if s.extract.is_empty() {
        String::new()
    } else {
        next.map(|v| {
            v.as_str()
                .map(String::from)
                .unwrap_or_else(|| v.to_string())
        })
        .unwrap_or_default()
    };
    Ok((summary, json!({"headers":headers,"body":body}), next))
}
pub async fn execute(origin: &str, steps: &[Step], approved_write: bool) -> Result<(Value, Value)> {
    validate(origin, steps, approved_write)?;
    let client = Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(5))
        .build()?;
    let mut results = vec![];
    let mut live = vec![];
    let mut previous = String::new();
    for (i, step) in steps.iter().enumerate() {
        if i > 0 {
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
        match send(&client, origin, step, &previous).await {
            Ok((result, detail, next)) => {
                previous = next;
                live.push(detail);
                results.push(result);
            }
            Err(err) => {
                results.push(json!({"passed":false,"method":step.method,"error":err.to_string()}));
            }
        }
        if results.last().unwrap()["passed"] != true {
            break;
        }
    }
    Ok((
        json!({"passed":results.iter().all(|r|r["passed"]==true),"steps":results}),
        json!(live),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn real_response() -> Result<()> {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let server = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let origin = format!("http://{}", server.local_addr()?);
        tokio::spawn(async move {
            for expected in ["/one", "/two"] {
                let (mut socket, _) = server.accept().await.unwrap();
                let mut buf = [0; 1024];
                let n = socket.read(&mut buf).await.unwrap();
                assert!(String::from_utf8_lossy(&buf[..n]).contains(expected));
                socket.write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\nSet-Cookie: secret\r\n\r\n{\"id\":\"two\"}").await.unwrap();
            }
        });
        let mut step = Step {
            method: "GET".into(),
            path: "/one".into(),
            extract: "/id".into(),
            ..Default::default()
        };
        let first = step.clone();
        step.path = "/{{previous}}".into();
        step.status = Some(404);
        let (summary, details) = execute(&origin, &[first, step], false).await?;
        assert_eq!(summary["steps"][0]["passed"], true);
        assert_eq!(summary["steps"][1]["status"], 200);
        assert_eq!(summary["passed"], false);
        assert!(!details.to_string().contains("secret"));
        assert!(!summary.to_string().contains("two"));
        for path in ["//example.org", "/\\evil", "https://example.org"] {
            assert!(url(&origin, path).is_err())
        }
        Ok(())
    }
}

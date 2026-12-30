use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::{process::Stdio, sync::Mutex, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::Notify,
};

pub fn validate(kind: &str, cfg: &Value) -> Result<()> {
    let origin = cfg["origin"].as_str().unwrap_or_default();
    ensure!(
        crate::store::origin(origin)? == origin,
        "Invalid worker target"
    );
    crate::http::url(origin, cfg["path"].as_str().unwrap_or_default())?;
    ensure!(cfg.to_string().len() <= 16384, "Scenario too large");
    if kind == "Locust" {
        for (key, min, max) in [
            ("duration", 2, 30),
            ("users", 1, 5),
            ("spawn", 1, 5),
            ("think", 100, 5000),
            ("budget", 1, 30000),
        ] {
            ensure!(
                cfg[key].as_u64().is_some_and(|n| (min..=max).contains(&n)),
                "{key} must be {min} to {max}"
            );
        }
        ensure!(
            matches!(
                cfg["profile"].as_str(),
                Some("Load" | "Stress" | "Spike" | "Soak" | "Capacity")
            ),
            "Invalid profile"
        )
    } else {
        ensure!(
            kind == "Playwright"
                && matches!(
                    cfg["browser"].as_str(),
                    Some("chromium" | "webkit" | "firefox")
                ),
            "Unknown engine"
        );
        let list = cfg["actions"]
            .as_array()
            .context("Expected an array of actions")?;
        ensure!(list.len() <= 12, "Use at most 12 actions");
        for action in list {
            ensure!(
                matches!(action["type"].as_str(), Some("fill" | "click" | "visible"))
                    && action["selector"].is_string()
                    && (action["type"] != "fill" || action["value"].is_string()),
                "Invalid browser step"
            )
        }
    }
    Ok(())
}
fn python() -> std::ffi::OsString {
    std::env::var_os("PULSEBENCH_PYTHON")
        .unwrap_or_else(|| if cfg!(windows) { "python" } else { "python3" }.into())
}
pub async fn run(
    kind: &str,
    cfg: &Value,
    progress: &Mutex<Value>,
    cancel: &Notify,
) -> Result<Value> {
    validate(kind, cfg)?;
    let script = if kind == "Locust" {
        include_str!("../../workers/load.py")
    } else {
        include_str!("../../workers/browser.py")
    };
    let stop = cancel.notified();
    let mut child = Command::new(python())
        .args(["-I", "-c", script])
        .kill_on_drop(true)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .context(
            "Python missing. Set PULSEBENCH_PYTHON to your virtual environment interpreter.",
        )?;
    let mut input = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let read = async {
        input.write_all(cfg.to_string().as_bytes()).await?;
        drop(input);
        let mut final_row = None;
        while let Some(line) = lines.next_line().await? {
            let row: Value = serde_json::from_str(&line)?;
            if row["passed"].is_boolean() {
                final_row = Some(row)
            } else {
                *progress.lock().unwrap() = row;
            }
        }
        ensure!(
            child.wait().await?.success(),
            "{kind} exited unexpectedly. Check requirements.txt and installed browser binaries."
        );
        final_row.context("Worker returned no result")
    };
    let msg = tokio::select! {
    result=read=>return result,
    _=stop=>"Cancelled",
    _=tokio::time::sleep(Duration::from_secs(45))=>"Worker timed out"
    };
    child.kill().await?;
    Ok(json!({"passed":false,"error":msg}))
}

pub async fn check() -> Result<Value> {
    let script = r#"
from importlib.metadata import version, PackageNotFoundError
import json,sys,shutil
from pathlib import Path
out={"Python":sys.version.split()[0]}
for key in ('locust','playwright'):
    try:
        out[key]=version(key)
    except PackageNotFoundError:
        out[key]='Missing'
for key in ('node','semgrep','gitleaks','trivy','zap.sh'):
    out[key]='Found on PATH' if shutil.which(key) else 'Not found on PATH'
if out['playwright']!='Missing':
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        for name in ('chromium','webkit','firefox'):
            path=Path(getattr(pw,name).executable_path)
            out[name]='Installed' if path.exists() else 'Full browser missing'
print(json.dumps(out))
"#;
    let output = tokio::time::timeout(
        Duration::from_secs(10),
        Command::new(python())
            .args(["-I", "-c", script])
            .kill_on_drop(true)
            .output(),
    )
    .await??;
    ensure!(
        output.status.success(),
        "Check your Python environment and requirements.txt"
    );
    Ok(serde_json::from_slice(&output.stdout)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn limits() {
        let mut cfg = json!({"origin":"http://127.0.0.1","path":"/","users":2,"duration":3,"think":500,"spawn":1,"budget":500,"profile":"Load"});
        assert!(validate("Locust", &cfg).is_ok());
        cfg["users"] = json!(6);
        assert!(validate("Locust", &cfg).is_err());
    }
    #[tokio::test]
    async fn cancellation() -> Result<()> {
        let cfg = json!({"origin":"http://127.0.0.1:1","path":"/","users":1,"duration":10,"think":500,"spawn":1,"budget":500,"profile":"Load"});
        let cancel = Notify::new();
        let progress = Mutex::new(Value::Null);
        let (result, _) = tokio::join!(run("Locust", &cfg, &progress, &cancel), async {
            tokio::time::sleep(Duration::from_millis(50)).await;
            cancel.notify_waiters();
        });
        assert_eq!(result?["error"], "Cancelled");
        Ok(())
    }
}

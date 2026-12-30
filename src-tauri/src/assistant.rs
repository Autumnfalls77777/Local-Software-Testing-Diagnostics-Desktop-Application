// Strict projection. Never include user text, paths, headers, or response fields.
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::time::Duration;

fn project(evidence: &Value, elapsed: i64, passed: bool) -> String {
    let mut metrics = json!({"elapsedMs":elapsed,"passed":passed});
    for key in [
        "requests",
        "failures",
        "p50",
        "p95",
        "p99",
        "rps",
        "errorPercent",
        "consoleErrors",
        "failed",
        "blocked",
    ] {
        if evidence[key].is_number() {
            metrics[key] = evidence[key].clone()
        }
    }
    if let Some(steps) = evidence["steps"].as_array() {
        metrics["steps"]=Value::Array(steps.iter().map(|s|json!({"status":s["status"].as_u64(),"latencyMs":s["ms"].as_u64(),"passed":s["passed"].as_bool()})).collect())
    }
    format!("Explain these local software test metrics briefly. Distinguish observations from hypotheses. Suggest a regression check. No commands. {metrics}")
}
pub async fn review(db: &sqlx::SqlitePool, args: &Value) -> Result<Value> {
    let (evidence, elapsed, passed): (String, i64, bool) =
        sqlx::query_as("SELECT evidence,elapsed,passed FROM runs WHERE id=?")
            .bind(args["run"].as_i64())
            .fetch_one(db)
            .await?;
    let prompt = project(&serde_json::from_str(&evidence)?, elapsed, passed);
    if args["approved"] != true {
        return Ok(json!(prompt));
    }
    ensure!(args["preview"] == prompt, "Refresh the preview");
    let model = args["model"].as_str().unwrap_or_default();
    ensure!(
        !model.is_empty()
            && model.len() < 100
            && !model.to_lowercase().contains("cloud")
            && model
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-._:".contains(c)),
        "Choose an installed local model"
    );
    let response = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .timeout(Duration::from_secs(60))
        .build()?
        .post("http://127.0.0.1:11434/api/generate")
        .json(&json!({"prompt":prompt,"model":model,"stream":false,"options":{"num_predict":400}}))
        .send()
        .await
        .context("Cannot reach Ollama on this machine")?
        .error_for_status()?
        .json::<Value>()
        .await?;
    Ok(json!(response["response"]
        .as_str()
        .context("Missing model response")?))
}
#[test]
fn excludes_free_text() {
    let text = project(
        &json!({"body":"secret","steps":[{"ms":5,"status":"secret","headers":"secret"}],"rps":"secret"}),
        42,
        false,
    );
    assert!(!text.contains("secret"));
    assert!(text.contains("42"));
}

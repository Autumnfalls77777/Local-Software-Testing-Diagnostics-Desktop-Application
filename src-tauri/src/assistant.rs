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
#[derive(Default)]
pub struct SessionKey(std::sync::Mutex<Option<String>>);
impl SessionKey {
    pub fn configure(&self, args: &Value) -> Result<Value> {
        let mut key = self.0.lock().unwrap();
        if let Some(value) = args.get("key") {
            if value.is_null() {
                *key = None;
            } else {
                let token = value.as_str().unwrap_or_default().trim();
                ensure!(
                    (10..=1024).contains(&token.len())
                        && token.bytes().all(|b| b.is_ascii_graphic()),
                    "Enter a valid OpenAI API key without spaces"
                );
                *key = Some(token.to_owned());
            }
        }
        Ok(json!(key.is_some()))
    }
}

fn cloud_text(response: &Value) -> Result<&str> {
    response["output"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|item| item["type"] == "message")
        .flat_map(|item| item["content"].as_array().into_iter().flatten())
        .find(|part| part["type"] == "output_text")
        .and_then(|part| part["text"].as_str())
        .context("OpenAI returned no text. Check the model or try again.")
}

pub async fn review(db: &sqlx::SqlitePool, args: &Value, key: &SessionKey) -> Result<Value> {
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
    let cloud = match args["provider"].as_str().unwrap_or("Ollama") {
        "OpenAI" => true,
        "Ollama" => false,
        _ => anyhow::bail!("Unknown AI provider"),
    };
    let model = args["model"].as_str().unwrap_or_default();
    ensure!(
        !model.is_empty()
            && model.len() < 100
            && (cloud || !model.to_lowercase().contains("cloud"))
            && model
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-._:".contains(c)),
        "Enter a valid model ID for the selected provider"
    );
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .timeout(Duration::from_secs(60))
        .build()?;
    if cloud {
        let token = key
            .0
            .lock()
            .unwrap()
            .clone()
            .context("Add your OpenAI API key in Settings for this session")?;
        let response = client
            .post("https://api.openai.com/v1/responses")
            .bearer_auth(token)
            .json(&json!({"model":model,"input":prompt,"store":false,"max_output_tokens":1600}))
            .send()
            .await
            .context("Cannot reach OpenAI")?;
        match response.status().as_u16() {
            200..=299 => (),
            401 | 403 => anyhow::bail!("OpenAI rejected the key or model access. Check Settings."),
            429 => anyhow::bail!("OpenAI rate limit or quota reached."),
            code => anyhow::bail!("OpenAI returned HTTP {code}. Check your model ID and account."),
        }
        let body = response
            .json::<Value>()
            .await
            .context("Invalid OpenAI response")?;
        return Ok(json!(cloud_text(&body)?));
    }
    let response = client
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

#[test]
fn credentials_are_write_only_and_removable() {
    let key = SessionKey::default();
    assert_eq!(key.configure(&json!({})).unwrap(), false);
    assert_eq!(
        key.configure(&json!({"key":"dummy-credential"})).unwrap(),
        true
    );
    assert!(key.configure(&json!({"key":"invalid input"})).is_err());
    assert_eq!(key.configure(&json!({})).unwrap(), true);
    assert_eq!(key.configure(&json!({"key":null})).unwrap(), false);
}
#[test]
fn cloud_message_only() {
    let body = json!({"output":[{"type":"reasoning"},{"type":"message","content":[{"type":"output_text","text":"Summary"}]}]});
    assert_eq!(cloud_text(&body).unwrap(), "Summary");
    assert!(cloud_text(&json!({"output":[]})).is_err());
}

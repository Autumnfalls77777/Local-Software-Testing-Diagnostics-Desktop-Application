use crate::store::Run;
use anyhow::{bail, Result};
use serde_json::{json, Value};
use std::io::Write;

pub fn render(format: &str, runs: &[Run], findings: &Value) -> Result<String> {
    let mut text = String::new();
    match format{
"json"=>return Ok(serde_json::to_string_pretty(&json!({"runs":runs,"findings":findings}))?),
"csv"=>text.push_str("id,started_unix,engine,passed,duration_ms\n"),
"xml"=>text.push_str(&format!("<testsuite name=\"Pulsebench\" tests=\"{}\" failures=\"{}\">",runs.len(),runs.iter().filter(|r|!r.passed).count())),
"html"=>text.push_str("<!DOCTYPE html><meta charset=utf-8><title>Pulsebench report</title><style>body{font:15px system-ui;max-width:900px;margin:auto;padding:40px;color:#182329}article{border-top:1px solid #ddd;break-inside:avoid}pre{white-space:pre-wrap;overflow-wrap:anywhere}meter{width:100%}</style><h1>Pulsebench / Local test report</h1><p>Latest 200 executions. Durations include worker startup. Live bodies, screenshots and request secrets excluded. Print to save as PDF.</p>"),
_=>bail!("Unknown report format")
}
    let max = runs.iter().map(|r| r.elapsed).max().unwrap_or(1).max(1);
    for r in runs {
        let (id, ms, passed) = (r.id, r.elapsed, r.passed);
        let kind = match r.kind.as_str() {
            "HTTP" => "HTTP",
            "Locust" => "Locust",
            "Playwright" => "Playwright",
            _ => "Other",
        };
        match format{
"csv"=>text.push_str(&format!("{id},{},{kind},{passed},{ms}\n",r.started)),
"xml"=>text.push_str(&format!("<testcase classname=\"{kind}\" name=\"run-{id}\" time=\"{}\">{}</testcase>",ms as f64/1000.,if passed{""}else{"<failure message=\"Check failed\"/>"})),
_=>text.push_str(&format!("<article><h2>#{id} · {kind} · {} · {ms} ms</h2><meter min=0 max={max} value={ms}></meter><pre>{}</pre></article>",if passed{"Pass"}else{"Fail"},escape(&serde_json::to_string_pretty(r)?)))
}
    }
    if format == "xml" {
        text.push_str("</testsuite>")
    }
    if format == "html" {
        text.push_str(&format!(
            "<h2>Findings</h2><pre>{}</pre>",
            escape(&serde_json::to_string_pretty(findings)?)
        ))
    }
    Ok(text)
}
fn escape(v: &str) -> String {
    v.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}
pub fn save(dir: &std::path::Path, format: &str, runs: &[Run], findings: &Value) -> Result<String> {
    let text = render(format, runs, findings)?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?
        .as_millis();
    let path = dir.join(format!("pulsebench-{stamp}.{format}"));
    let mut file = std::fs::File::create_new(&path)?;
    file.write_all(text.as_bytes())?;
    Ok(path.display().to_string())
}
#[test]
fn safe_formats() {
    assert!(!render("html", &[], &json!("<script>"))
        .unwrap()
        .contains("<script>"));
    assert!(render("xml", &[], &json!([]))
        .unwrap()
        .ends_with("</testsuite>"));
    assert!(render("../", &[], &json!([])).is_err());
}

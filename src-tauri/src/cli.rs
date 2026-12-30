use crate::{handle, store, Workspace};
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::io::BufRead;

#[tokio::main]
pub async fn start(mode: String) -> Result<bool> {
    let path = std::env::args_os()
        .nth(2)
        .context("Supply a SQLite database path")?;
    let path = std::path::PathBuf::from(path);
    let db = store::open(&path).await?;
    let workspace = Workspace::new(db, path.canonicalize()?.parent().unwrap().into());
    let mut passed = true;
    for line in std::io::stdin().lock().lines() {
        let input: Value = serde_json::from_str(&line?)?;
        let op = input["op"].as_str().context("Provide op")?;
        ensure!(
            mode == "--stdio" || op == "execute",
            "--run requires execute"
        );
        match handle(&workspace, op, input["args"].clone()).await {
            Ok(mut value) => {
                if matches!(op, "execute" | "worker") {
                    passed &= value["run"]["passed"] == true;
                    if mode == "--run" {
                        value = json!({"run":value["run"]});
                    }
                }
                println!("{}", json!({"result":value}));
            }
            Err(e) => {
                if mode == "--run" {
                    return Err(e);
                }
                println!("{}", json!({"error":e.to_string()}));
            }
        }
        if mode == "--run" {
            return Ok(passed);
        }
    }
    ensure!(mode != "--run", "Expected a JSON request on stdin");
    Ok(passed)
}

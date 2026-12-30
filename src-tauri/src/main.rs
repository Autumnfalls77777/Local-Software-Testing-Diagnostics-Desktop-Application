#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod cli;
mod http;
mod reports;
mod store;
mod worker;
use anyhow::{ensure, Result};
use serde_json::{json, Value};
use sqlx::SqlitePool;
use std::{sync::Mutex, time::Instant};
use store::{Project, Run};
use tauri::Manager;

struct Workspace {
    dir: std::path::PathBuf,
    db: SqlitePool,
    slot: tokio::sync::Mutex<()>,
    progress: Mutex<Value>,
    stop: tokio::sync::Notify,
    machine: Mutex<sysinfo::System>,
}

async fn handle(w: &Workspace, op: &str, a: Value) -> Result<Value> {
    let db = &w.db;
    let id = a["id"].as_i64().unwrap_or(0);
    match op {
        "list" | "report" => {
            let issues:Vec<(i64,i64,String,String,String,String)>=sqlx::query_as("SELECT f.id,coalesce(f.run,0),f.title,f.severity,f.status,f.notes FROM issues f WHERE f.project=? ORDER BY f.id DESC").bind(id).fetch_all(db).await?;
            let findings:Vec<Value>=issues.into_iter().map(|(id,run,title,severity,status,notes)|json!({"id":id,"run":run,"title":title,"severity":severity,"status":status,"notes":notes})).collect();
            let projects: Vec<Project> =
                sqlx::query_as("SELECT * FROM projects ORDER BY archived,name")
                    .fetch_all(db)
                    .await?;
            let runs: Vec<Run> =
                sqlx::query_as("SELECT * FROM runs WHERE project=? ORDER BY id DESC LIMIT 200")
                    .bind(id)
                    .fetch_all(db)
                    .await?;
            if op == "report" {
                return Ok(json!(reports::save(
                    &w.dir,
                    a["format"].as_str().unwrap_or_default(),
                    &runs,
                    &json!(findings)
                )?));
            }
            let suites: Vec<(String, String)> =
                sqlx::query_as("SELECT name,config FROM suites WHERE project=? ORDER BY name")
                    .bind(id)
                    .fetch_all(db)
                    .await?;
            Ok(json!({"projects":projects,"runs":runs,"suites":suites,"findings":findings}))
        }
        "machine" => {
            let mut sys = w.machine.lock().unwrap();
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            Ok(
                json!({"cpu":sys.global_cpu_usage(),"used":sys.used_memory(),"total":sys.total_memory(),"os":sysinfo::System::long_os_version(),"cores":sys.cpus().len()}),
            )
        }
        "progress" => Ok(w.progress.lock().unwrap().clone()),
        "stop" => {
            w.stop.notify_waiters();
            Ok(Value::Null)
        }
        _ => {
            let _guard = w
                .slot
                .try_lock()
                .map_err(|_| anyhow::anyhow!("Stop the current run first"))?;
            match op {
                "save" => Ok(json!(
                    store::save(
                        db,
                        serde_json::from_value(a["project"].clone())?,
                        a["approved"] == true
                    )
                    .await?
                )),
                "delete" => {
                    sqlx::query("DELETE FROM projects WHERE id=?")
                        .bind(id)
                        .execute(db)
                        .await?;
                    Ok(Value::Null)
                }
                "issues" => {
                    let p = store::active(db, id).await?;
                    let run = a["run"].as_i64().unwrap_or_default();
                    let rows = a["issues"]
                        .as_array()
                        .ok_or_else(|| anyhow::anyhow!("Supply findings"))?;
                    ensure!(
                        !rows.is_empty() && rows.len() <= 500,
                        "Import 1–500 findings"
                    );
                    let mut tx = db.begin().await?;
                    if run != 0 {
                        sqlx::query("SELECT id FROM runs WHERE project=? AND id=?")
                            .bind(p.id)
                            .bind(run)
                            .fetch_one(&mut *tx)
                            .await?;
                    }
                    for row in rows {
                        let title = row["title"].as_str().unwrap_or_default().trim();
                        ensure!(
                            !title.is_empty() && title.len() < 512,
                            "Provide a concise title"
                        );
                        sqlx::query("INSERT OR IGNORE INTO issues(project,run,title,severity,notes) VALUES(?,?,?,?,?)").bind(id).bind((run!=0).then_some(run)).bind(title).bind(row["severity"].as_str().unwrap_or("Unknown")).bind(row["notes"].as_str().unwrap_or_default()).execute(&mut *tx).await?;
                    }
                    tx.commit().await?;
                    Ok(Value::Null)
                }
                "triage" => {
                    sqlx::query("UPDATE issues SET status=?,notes=? WHERE id=? AND project=?")
                        .bind(a["status"].as_str())
                        .bind(a["notes"].as_str())
                        .bind(a["finding"].as_i64())
                        .bind(id)
                        .execute(db)
                        .await?;
                    Ok(Value::Null)
                }
                "suite" => {
                    store::active(db, id).await?;
                    let name = a["name"].as_str().unwrap_or_default().trim();
                    ensure!(
                        !name.is_empty() && a["config"].to_string().len() < 65536,
                        "Use a name and a profile under 64 KiB"
                    );
                    let steps: Vec<http::Step> = serde_json::from_value(a["config"].clone())?;
                    ensure!(
                        steps.iter().all(|s| s.headers.keys().all(|h| matches!(
                            h.to_ascii_lowercase().as_str(),
                            "accept" | "content-type"
                        )) && !s.path.contains('?')),
                        "Remove private headers and query strings before saving"
                    );
                    sqlx::query("INSERT INTO suites(project,name,config) VALUES(?,?,?) ON CONFLICT(project,name) DO UPDATE SET config=excluded.config").bind(id).bind(name).bind(a["config"].to_string()).execute(db).await?;
                    Ok(Value::Null)
                }
                "remove" => {
                    sqlx::query("DELETE FROM suites WHERE project=? AND name=?")
                        .bind(id)
                        .bind(a["name"].as_str())
                        .execute(db)
                        .await?;
                    Ok(Value::Null)
                }
                "worker" => {
                    let p = store::active(db, id).await?;
                    let cfg = &a["config"];
                    ensure!(
                        cfg["origin"] == p.origin && a["confirmed"] == true,
                        "Approve the current target"
                    );
                    let kind = a["kind"].as_str().unwrap_or_default();
                    worker::validate(kind, cfg)?;
                    *w.progress.lock().unwrap() = Value::Null;
                    let start = Instant::now();
                    let mut summary = worker::run(kind, cfg, &w.progress, &w.stop)
                        .await
                        .unwrap_or_else(|e| json!({"passed":false,"error":e.to_string()}));
                    let image = summary.as_object_mut().and_then(|v| v.remove("image"));
                    let run = store::record(
                        db,
                        &p,
                        kind,
                        cfg["path"].as_str().unwrap(),
                        start.elapsed().as_millis() as i64,
                        &summary,
                    )
                    .await?;
                    Ok(json!({"run":run,"image":image}))
                }
                "execute" => {
                    let cancel = w.stop.notified();
                    let p = store::active(db, id).await?;
                    ensure!(a["origin"] == p.origin, "Target changed, refresh workspace");
                    let steps: Vec<http::Step> = serde_json::from_value(a["steps"].clone())?;
                    http::validate(&p.origin, &steps, a["write"] == true)?;
                    let start = Instant::now();
                    let (summary, detail) = tokio::select! {
                    r=http::execute(&p.origin,&steps,a["write"]==true)=>r?,
                    _=cancel=>(json!({"passed":false,"error":"Cancelled"}),Value::Null)
                    };
                    let run = store::record(
                        db,
                        &p,
                        "HTTP",
                        &steps[0].path,
                        start.elapsed().as_millis() as i64,
                        &summary,
                    )
                    .await?;
                    Ok(json!({"run":run,"detail":detail}))
                }
                _ => anyhow::bail!("Unknown operation"),
            }
        }
    }
}

#[tauri::command]
async fn dispatch(
    state: tauri::State<'_, Workspace>,
    op: String,
    args: Value,
) -> Result<Value, String> {
    handle(&state, &op, args).await.map_err(|e| e.to_string())
}
impl Workspace {
    fn new(db: SqlitePool, dir: std::path::PathBuf) -> Self {
        let mut sys = sysinfo::System::new();
        sys.refresh_cpu_usage();
        Self {
            db,
            dir,
            slot: Default::default(),
            progress: Default::default(),
            stop: Default::default(),
            machine: Mutex::new(sys),
        }
    }
}
fn main() {
    if let Some(mode) = std::env::args()
        .nth(1)
        .filter(|v| matches!(v.as_str(), "--run" | "--stdio"))
    {
        std::process::exit(match cli::start(mode) {
            Ok(true) => 0,
            Ok(false) => 1,
            Err(e) => {
                eprintln!("{e}");
                2
            }
        })
    }
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = tauri::async_runtime::block_on(store::open(&dir.join("pulse.sqlite")))?;
            app.manage(Workspace::new(db, dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![dispatch])
        .run(tauri::generate_context!())
        .expect("Failed to start Pulsebench");
}

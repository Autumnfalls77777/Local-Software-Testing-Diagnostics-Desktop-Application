use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};
use sqlx::{
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
    FromRow, SqlitePool,
};
use std::path::Path;

#[derive(Serialize, Deserialize, FromRow, Clone, Debug)]
pub struct Project {
    pub id: i64,
    pub name: String,
    pub origin: String,
    pub environment: String,
    pub archived: bool,
}
#[derive(Serialize, FromRow)]
pub struct Run {
    pub id: i64,
    pub project: i64,
    pub origin: String,
    pub environment: String,
    pub started: i64,
    pub kind: String,
    pub path: String,
    pub passed: bool,
    pub elapsed: i64,
    pub evidence: String,
}

pub async fn open(path: &Path) -> Result<SqlitePool> {
    let db = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(
            SqliteConnectOptions::new()
                .filename(path)
                .foreign_keys(true)
                .create_if_missing(true),
        )
        .await?;
    sqlx::migrate!().run(&db).await?;
    Ok(db)
}
pub fn origin(input: &str) -> Result<String> {
    let mut url = reqwest::Url::parse(input)?;
    ensure!(
        matches!(url.scheme(), "http" | "https")
            && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
            && url.username().is_empty()
            && url.password().is_none()
            && url.path() == "/"
            && url.query().is_none()
            && url.fragment().is_none(),
        "Use a local origin such as http://127.0.0.1:8080 without paths or credentials"
    );
    url.set_host(Some("127.0.0.1"))?;
    Ok(url.origin().ascii_serialization())
}
pub async fn save(db: &SqlitePool, p: Project, approved: bool) -> Result<i64> {
    ensure!(approved, "Confirm target authorization");
    let target = origin(&p.origin)?;
    ensure!(
        !p.name.trim().is_empty() && !p.environment.trim().is_empty(),
        "Name and environment required"
    );
    if p.id == 0 {
        Ok(
            sqlx::query("INSERT INTO projects(name,origin,environment) VALUES(?,?,?)")
                .bind(p.name.trim())
                .bind(target)
                .bind(p.environment.trim())
                .execute(db)
                .await?
                .last_insert_rowid(),
        )
    } else {
        ensure!(sqlx::query("UPDATE projects SET name=?,origin=?,environment=?,archived=?,approved_at=unixepoch() WHERE id=?").bind(p.name.trim()).bind(target).bind(p.environment.trim()).bind(p.archived).bind(p.id).execute(db).await?.rows_affected()==1,"Unknown project");
        Ok(p.id)
    }
}
pub async fn active(db: &SqlitePool, id: i64) -> Result<Project> {
    let p: Project = sqlx::query_as("SELECT * FROM projects WHERE id=? AND archived=0")
        .bind(id)
        .fetch_one(db)
        .await?;
    ensure!(origin(&p.origin)? == p.origin, "Reapprove origin");
    Ok(p)
}
pub async fn record(
    db: &SqlitePool,
    p: &Project,
    kind: &str,
    path: &str,
    elapsed: i64,
    evidence: &serde_json::Value,
) -> Result<Run> {
    Ok(sqlx::query_as("INSERT INTO runs(project,origin,environment,kind,path,passed,elapsed,evidence) VALUES(?,?,?,?,?,?,?,?) RETURNING *").bind(p.id).bind(&p.origin).bind(&p.environment).bind(kind).bind(path.split('?').next().unwrap_or_default()).bind(evidence["passed"]==true).bind(elapsed).bind(evidence.to_string()).fetch_one(db).await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn permissions_and_cascade() -> Result<()> {
        let db = open(Path::new(":memory:")).await?;
        for bad in [
            "https://example.org",
            "file:///tmp",
            "http://localhost@other",
            "http://127.0.0.1?key=x",
        ] {
            assert!(origin(bad).is_err())
        }
        let mut p = Project {
            id: 0,
            name: "test".into(),
            origin: "http://localhost:8080".into(),
            environment: "local".into(),
            archived: false,
        };
        assert!(save(&db, p.clone(), false).await.is_err());
        p.id = save(&db, p.clone(), true).await?;
        assert_eq!(active(&db, p.id).await?.origin, "http://127.0.0.1:8080");
        record(
            &db,
            &p,
            "HTTP",
            "/test",
            1,
            &serde_json::json!({"passed":true}),
        )
        .await?;
        p.archived = true;
        save(&db, p, true).await?;
        assert!(active(&db, 1).await.is_err());
        sqlx::query("DELETE FROM projects").execute(&db).await?;
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM runs")
                .fetch_one(&db)
                .await?,
            0
        );
        Ok(())
    }
}

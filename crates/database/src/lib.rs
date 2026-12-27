//! Pool initialization, deployment guard and transaction-local RLS context.
use sqlx::{PgPool, Postgres, Transaction};
use std::env::var;
use uuid::Uuid;

pub type Tx = Transaction<'static, Postgres>;
pub struct Pools {
    pub api: PgPool,
    pub jobs: PgPool,
}

// SQLx embeds migration contents at compile time. Keep the path relative to this crate.
static MIGRATIONS: sqlx::migrate::Migrator = sqlx::migrate!("../../migrations");

pub async fn migrate() -> anyhow::Result<PgPool> {
    let db = sqlx::postgres::PgPoolOptions::new()
        .max_connections(1)
        .connect(&var("DATABASE_URL")?)
        .await?;
    MIGRATIONS.run(&db).await?;
    let environment = var("APP_ENV")?;
    sqlx::query("INSERT INTO runtime_environment(name) VALUES($1) ON CONFLICT DO NOTHING")
        .bind(&environment)
        .execute(&db)
        .await?;
    let deployment: String = sqlx::query_scalar("SELECT name FROM runtime_environment")
        .fetch_one(&db)
        .await?;
    anyhow::ensure!(
        environment == deployment,
        "This database belongs to a different environment"
    );
    Ok(db)
}

pub async fn connect() -> anyhow::Result<Pools> {
    if var("MIGRATIONS_EXTERNAL").as_deref() != Ok("true") {
        migrate().await?.close().await;
    }
    let jobs = pool("JOBS_DATABASE_URL", "SET ROLE inframesh_jobs", 3).await?;

    let api = pool(
        "API_DATABASE_URL",
        "SET ROLE inframesh_api",
        var("DATABASE_MAX_CONNECTIONS")?.parse()?,
    )
    .await?;
    let deployment: String = sqlx::query_scalar("SELECT name FROM runtime_environment")
        .fetch_one(&api)
        .await?;
    anyhow::ensure!(
        deployment == var("APP_ENV")?,
        "Runtime database environment mismatch"
    );
    Ok(Pools { api, jobs })
}
async fn pool(key: &str, role: &'static str, size: u32) -> anyhow::Result<PgPool> {
    let url = match var(key) {
        Ok(url) => url,
        Err(_) if matches!(var("APP_ENV")?.as_str(), "development" | "testing") => {
            var("DATABASE_URL")?
        }
        Err(e) => return Err(e.into()),
    };
    Ok(sqlx::postgres::PgPoolOptions::new()
        .max_connections(size)
        .after_connect(move |conn, _| {
            Box::pin(async move {
                sqlx::query(role).execute(conn).await?;
                Ok(())
            })
        })
        .connect(&url)
        .await?)
}

/// The caller must authenticate the actor. A missing membership rolls back the scope.
pub async fn membership(
    db: &PgPool,
    uid: Uuid,
    id: Uuid,
) -> Result<Option<(Tx, String)>, sqlx::Error> {
    let mut tx = db.begin().await?;
    sqlx::query("SELECT set_config('inframesh.org',$1,true),set_config('inframesh.actor',$2,true)")
        .bind(id.to_string())
        .bind(uid.to_string())
        .execute(&mut *tx)
        .await?;
    let role: Option<String> = sqlx::query_scalar(
        "SELECT role::text FROM memberships WHERE org_id=$1 AND user_id=$2 FOR SHARE",
    )
    .bind(id)
    .bind(uid)
    .fetch_optional(&mut *tx)
    .await?;
    Ok(role.map(|role| (tx, role)))
}

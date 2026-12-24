//! Transactional link emails and leased SMTP delivery.
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    transport::smtp::authentication::Credentials as SmtpAuth,
};
use sqlx::{PgPool, Postgres, Transaction};
use std::env::var;
use uuid::Uuid;

pub fn valid_recipient(address: &str) -> bool {
    address.parse::<lettre::Address>().is_ok()
}
pub enum LinkKind {
    Verify,
    Invite,
    Reset,
}
pub async fn enqueue(
    tx: &mut Transaction<'_, Postgres>,
    web: &str,
    email: &str,
    kind: LinkKind,
    code: &str,
) -> Result<(), sqlx::Error> {
    let (kind, subject) = match kind {
        LinkKind::Verify => ("verify", "Welcome to InfraMesh. Verify your email"),
        LinkKind::Invite => ("invite", "Join an InfraMesh organization"),
        LinkKind::Reset => ("reset", "Reset your InfraMesh password within 15 minutes"),
    };
    let body = format!(
        "{subject}\n\n{}/#{}={}\n\nIf you did not expect this email, ignore it.",
        web.trim_end_matches('/'),
        kind,
        code
    );
    sqlx::query("INSERT INTO mail_queue(recipient,subject,body) VALUES($1,$2,$3)")
        .bind(email)
        .bind(subject)
        .bind(body)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

pub fn start(db: PgPool) -> anyhow::Result<()> {
    let host = var("SMTP_HOST")?;
    let mut builder = if var("SMTP_TLS")? == "true" {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&host)?
    } else {
        anyhow::ensure!(
            matches!(var("APP_ENV")?.as_str(), "development" | "testing"),
            "SMTP TLS required"
        );
        AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(host)
    };
    if let Ok(name) = var("SMTP_USER") {
        builder = builder.credentials(SmtpAuth::new(name, var("SMTP_PASSWORD")?))
    }
    let smtp = builder.port(var("SMTP_PORT")?.parse()?).build();
    let from: lettre::message::Mailbox = var("SMTP_FROM")?.parse()?;

    tokio::spawn(async move {
        loop {
            let result = deliver(&db, &smtp, &from).await;
            if result.is_err() {
                eprintln!("Mail queue unavailable")
            }
            if !matches!(result, Ok(true)) {
                tokio::time::sleep(std::time::Duration::from_secs(2)).await
            }
        }
    });
    Ok(())
}
const MAX_ATTEMPTS: i32 = 10;

async fn deliver(
    db: &PgPool,
    smtp: &AsyncSmtpTransport<Tokio1Executor>,
    from: &lettre::message::Mailbox,
) -> anyhow::Result<bool> {
    // Finish claiming the lease before connecting to SMTP.
    let row: Option<(i64, Uuid, String, String, String, i32)> = sqlx::query_as(
        "UPDATE mail_queue SET lease=gen_random_uuid(), due=now()+interval '5 minutes'
         WHERE id=(SELECT id FROM mail_queue WHERE failed_at IS NULL AND due<=now()
                   ORDER BY due,id LIMIT 1 FOR UPDATE SKIP LOCKED)
         RETURNING id,lease,recipient,subject,body,attempts",
    )
    .fetch_optional(db)
    .await?;
    let Some((id, lease, to, subject, body, attempts)) = row else {
        return Ok(false);
    };
    let msg = Message::builder()
        .from(from.clone())
        .to(to.parse()?)
        .subject(subject)
        .body(body)?;
    match smtp.send(msg).await {
        Ok(_) => {
            sqlx::query("DELETE FROM mail_queue WHERE id=$1 AND lease=$2")
                .bind(id)
                .bind(lease)
                .execute(db)
                .await?;
        }
        Err(_) => {
            let next_attempts = attempts + 1;
            let error = "SMTP delivery failed";
            if next_attempts >= MAX_ATTEMPTS {
                eprintln!("Mail message {id} moved to failed state after {next_attempts} attempts");
                sqlx::query(
                    "UPDATE mail_queue SET attempts=$3, lease=NULL, failed_at=now(), last_error=$4
                     WHERE id=$1 AND lease=$2",
                )
                .bind(id)
                .bind(lease)
                .bind(next_attempts)
                .bind(error)
                .execute(db)
                .await?;
            } else {
                eprintln!("SMTP delivery failed for message {id} (attempt {next_attempts})");
                sqlx::query(
                    "UPDATE mail_queue SET attempts=$3, lease=NULL, last_error=$4,
                     due=now() + make_interval(mins => least($3, 60))
                     WHERE id=$1 AND lease=$2",
                )
                .bind(id)
                .bind(lease)
                .bind(next_attempts)
                .bind(error)
                .execute(db)
                .await?;
            }
        }
    }
    Ok(true)
}

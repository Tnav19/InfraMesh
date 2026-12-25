//! Bounded deployment inputs and read-only independent review checks.
use super::*;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Workload {
    pub artifact: String,
    pub network: u8,
    pub port: u16,
    pub replicas: u8,
    pub database: String,
    pub backup_days: u8,
}

impl Workload {
    pub fn validate(&self) -> bool {
        let Some((image, sha)) = self.artifact.split_once("@sha256:") else {
            return false;
        };
        (3..=180).contains(&image.len())
            && image.contains('/')
            && !image.contains("..")
            && !image.starts_with('/')
            && image
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"./-_".contains(&b))
            && sha.len() == 64
            && sha
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
            && (1024..=65535).contains(&self.port)
            && (1..=20).contains(&self.replicas)
            && matches!(self.database.as_str(), "none" | "postgres")
            && (7..=35).contains(&self.backup_days)
    }
    pub fn estimate(&self, base: i64) -> i64 {
        base * i64::from(self.replicas) + if self.database == "postgres" { 4500 } else { 0 }
    }
    pub fn review(&self, cents: i64) -> Value {
        json!({"network":{"vpc":format!("10.{}.0.0/16",self.network),"subnets":[format!("10.{}.1.0/24",self.network),format!("10.{}.2.0/24",self.network)],"internal_port":self.port},
 "security":{"immutable_image":true,"public_ingress":false,"encrypted_storage":true,"backup_days":self.backup_days},
 "finops":{"monthly_estimate_cents":cents,"replicas":self.replicas}})
    }
}

pub async fn history(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
) -> Api {
    let (mut tx, _) = access(&a, &h, org, MEMBER).await?;
    let versions:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('id',o.id,'action',o.action,'status',o.status,'created_at',o.created_at,'plan',o.plan,'evidence',e.summary) FROM cloud_operations o LEFT JOIN release_evidence e ON e.operation_id=o.id WHERE o.org_id=$1 AND o.resource_id=$2 AND o.plan->>'kind' IN ('container','function') ORDER BY o.created_at DESC LIMIT 100").bind(org).bind(id).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!(versions)))
}

#[test]
fn deployment_bounds() {
    let mut w = Workload {
        artifact: format!("registry.example/demo@sha256:{}", "a".repeat(64)),
        network: 20,
        port: 8080,
        replicas: 2,
        database: "postgres".into(),
        backup_days: 7,
    };
    assert!(w.validate());
    assert_eq!(w.estimate(3200), 10900);
    w.replicas = 0;
    assert!(!w.validate());
    w.replicas = 1;
    w.artifact = "demo:latest".into();
    assert!(!w.validate());
}

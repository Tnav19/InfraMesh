use super::*;

#[derive(Deserialize, Serialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
enum Change {
    Budget {
        project_id: Option<Uuid>,
        cents: i64,
        threshold: i32,
    },
    Stop {
        connection_id: Uuid,
        region: String,
        resource_id: String,
    },
    Start {
        connection_id: Uuid,
        region: String,
        resource_id: String,
    },
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Proposal {
    change: Change,
    reason: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Decision {
    decision: String,
    note: String,
}

pub async fn propose(
    State(a): State<App>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(q): Json<Proposal>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, role) = access(&a, &h, id, MEMBER).await?;
    let mut payload = json!(&q.change);
    let kind = match &q.change {
        Change::Budget {
            project_id,
            cents,
            threshold,
        } => {
            if !finance(&role) {
                return Err(DENIED);
            }
            if !(1..=1000000000000).contains(cents) || !(1..=100).contains(threshold) {
                return Err(Error(400, "Invalid monthly limit or threshold"));
            }
            if let Some(pid) = project_id {
                let name: String = sqlx::query_scalar(
                    "SELECT name FROM projects WHERE org_id=$1 AND id=$2 FOR SHARE",
                )
                .bind(id)
                .bind(pid)
                .fetch_one(&mut *tx)
                .await?;
                payload["project"] = json!(name);
            }
            "budget"
        }
        Change::Start { .. } | Change::Stop { .. } => {
            if !inframesh_core::WRITE.contains(&role.as_ref()) {
                return Err(DENIED);
            }
            if matches!(q.change, Change::Start { .. }) {
                "start"
            } else {
                "stop"
            }
        }
    };
    let baseline: Option<Value> = sqlx::query_scalar("SELECT request_baseline($1,$2,$3)")
        .bind(id)
        .bind(kind)
        .bind(&payload)
        .fetch_one(&mut *tx)
        .await?;
    payload["before"] = baseline.ok_or(Error(
        409,
        "Target missing, unavailable or already in the requested state",
    ))?;
    let request:Uuid=sqlx::query_scalar("INSERT INTO change_requests(org_id,requester,action,proposal,reason) VALUES($1,$2,$3,$4,$5) RETURNING id").bind(id).bind(uid).bind(kind).bind(payload).bind(check(&q.reason,500)?).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":request,"status":"pending"})))
}

pub async fn review(
    State(a): State<App>,
    h: HeaderMap,
    Path((org, id)): Path<(Uuid, Uuid)>,
    Json(q): Json<Decision>,
) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, role) = access(&a, &h, org, MEMBER).await?;
    let (requester,status,kind,active):(Uuid,String,String,bool)=sqlx::query_as("SELECT requester,status,action,expires_at>now() FROM change_requests WHERE org_id=$1 AND id=$2 FOR UPDATE").bind(org).bind(id).fetch_one(&mut *tx).await?;
    let next = match q.decision.as_str() {
        "cancel" if requester == uid => "cancelled",
        "approve" | "reject" if requester != uid && MANAGE.contains(&role.as_str()) => {
            if q.decision == "approve" {
                "approved"
            } else {
                "rejected"
            }
        }
        _ => return Err(DENIED),
    };
    if status != "pending" || !active {
        return Err(Error(409, "This request is no longer pending"));
    }
    if next == "approved" {
        let allowed: bool = sqlx::query_scalar("SELECT permitted_request($1,$2,$3)")
            .bind(requester)
            .bind(org)
            .bind(kind)
            .fetch_one(&mut *tx)
            .await?;
        if !allowed {
            return Err(Error(409, "Requester no longer has permission"));
        }
    }
    sqlx::query("UPDATE change_requests SET reviewer=$1,status=$2,decision_note=$3,decided_at=now() WHERE org_id=$4 AND id=$5").bind((next!="cancelled").then_some(uid)).bind(next).bind(check(&q.note,500)?).bind(org).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"status":next})))
}

pub async fn approvals(State(a): State<App>, h: HeaderMap, Path(id): Path<Uuid>) -> Api {
    let uid = user(&a, &h).await?;
    let (mut tx, role) = access(&a, &h, id, MEMBER).await?;
    let items:Vec<Value>=sqlx::query_scalar(r#"SELECT to_jsonb(r)||jsonb_build_object('author',u.name,'decided_by',v.name,'mine',requester=$2)
 FROM change_requests r JOIN users u ON u.id=requester LEFT JOIN users v ON v.id=reviewer
 WHERE r.org_id=$1 AND ($3 OR (requester=$2 AND (action!='budget' OR $4)))
 ORDER BY (status IN ('pending','approved')) DESC,created_at DESC LIMIT 100"#).bind(id).bind(uid).bind(MANAGE.contains(&role.as_str())).bind(finance(&role)).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!(items)))
}
pub async fn log(State(a): State<App>, h: HeaderMap, Path(id): Path<Uuid>) -> Api {
    let (mut tx, _) = access(&a, &h, id, MANAGE).await?;
    let items:Vec<Value>=sqlx::query_scalar("SELECT to_jsonb(e)||jsonb_build_object('name',u.name) FROM agent_audit e LEFT JOIN users u ON u.id=e.actor WHERE e.org_id=$1 ORDER BY e.id DESC LIMIT 150").bind(id).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!(items)))
}

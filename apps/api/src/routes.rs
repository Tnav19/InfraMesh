use super::*;
pub(super) fn router(state: App) -> Router {
    let api = Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/verify", post(verify))
        .route("/auth/resend", post(resend))
        .route("/auth/refresh", post(refresh))
        .route("/auth/logout", post(logout))
        .route("/users/me", get(me))
        .route("/organizations", get(orgs).post(create_org))
        .route("/orgs/{id}/finops", get(finops::dashboard))
        .route(
            "/orgs/{id}/agents/chat",
            post(agents::chat)
                .get(agents::history)
                .delete(agents::clear),
        )
        .route(
            "/orgs/{id}/approvals",
            get(agents::approvals).post(agents::propose),
        )
        .route("/orgs/{id}/approvals/{request}", patch(agents::review))
        .route("/orgs/{id}/audit-logs", get(agents::log))
        .route("/orgs/{id}/budgets", post(finops::budget))
        .route(
            "/orgs/{id}/budgets/{budget}",
            axum::routing::delete(finops::delete_budget),
        )
        .route("/orgs/{id}/allocations/{account}", patch(finops::allocate))
        .route("/orgs/{id}/reports", patch(finops::subscribe))
        .route("/orgs/{id}/connections/aws", post(cloud::create))
        .route("/orgs/{id}/connections/mock", post(cloud::mock))
        .route(
            "/orgs/{id}/connections/{link}",
            axum::routing::delete(cloud::unlink),
        )
        .route("/orgs/{id}/connections/azure", post(cloud::azure))
        .route("/orgs/{id}/connections/gcp", post(cloud::gcp))
        .route("/orgs/{id}/cloud-accounts", get(cloud::accounts))
        .route(
            "/orgs/{id}/cloud-accounts/{account}",
            axum::routing::delete(cloud::disconnect),
        )
        .route("/orgs/{id}/sync", post(cloud::sync))
        .route("/orgs/{id}/resources", get(cloud::resources))
        .route("/orgs/{id}/costs", get(cloud::costs))
        .route("/orgs/{id}", patch(rename).delete(delete_org))
        .route("/orgs/{id}/members", get(members))
        .route("/orgs/{id}/directory", get(directory::directory))
        .route(
            "/orgs/{id}/members/{user}",
            patch(change_role).delete(remove),
        )
        .route("/orgs/{id}/invitations", post(invite).delete(revoke))
        .route("/invitations/accept", post(accept))
        .route("/orgs/{id}/projects", get(projects).post(create_project))
        .route(
            "/orgs/{id}/projects/{project}",
            get(project).patch(edit_project).delete(delete_project),
        )
        .layer(middleware::from_fn(guard))
        .with_state(state);
    Router::new()
        .route(
            "/health",
            get(|| async { Json(json!({"status":"healthy","service":"inframesh-api"})) }),
        )
        .nest("/api/v1", api)
}

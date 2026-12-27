use super::*;
pub(super) fn router(state: App) -> Router {
    let api = Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/forgot", post(security::forgot))
        .route("/auth/reset", post(security::reset))
        .route("/auth/mfa", post(security::complete))
        .route("/auth/sso", get(oidc::available).post(oidc::start))
        .route("/auth/sso/exchange", post(oidc::exchange))
        .route("/users/me/security", get(security::overview))
        .route("/users/me/export", get(security::export_data))
        .route("/users/me/sso", axum::routing::delete(security::unlink_sso))
        .route("/users/me/password", post(security::change))
        .route("/users/me/mfa/enroll", post(security::enroll))
        .route("/users/me/mfa/enable", post(security::enable))
        .route("/users/me/mfa/disable", post(security::disable))
        .route(
            "/users/me/sessions/{session}",
            axum::routing::delete(security::revoke_session),
        )
        .route(
            "/users/me/sessions",
            axum::routing::delete(security::revoke_others),
        )
        .route("/auth/verify", post(verify))
        .route("/auth/resend", post(resend))
        .route("/auth/refresh", post(refresh))
        .route("/auth/logout", post(logout))
        .route("/users/me", get(me).delete(security::delete_account))
        .route("/organizations", get(orgs).post(create_org))
        .route("/orgs/{id}/finops", get(finops::dashboard))
        .route("/orgs/{id}/finops/export", get(finops::export_csv))
        .route("/orgs/{id}/billing", get(billing::overview))
        .route("/orgs/{id}/billing/checkout", post(billing::checkout))
        .route("/orgs/{id}/billing/portal", post(billing::portal))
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
        .route(
            "/orgs/{id}/onboarding/start",
            post(cloud::onboarding::start),
        )
        .route(
            "/orgs/{id}/onboarding/discover",
            post(cloud::onboarding::discover),
        )
        .route(
            "/orgs/{id}/onboarding/finish",
            post(cloud::onboarding::finish),
        )
        .route("/cloud/resource-types", get(cloud::control::types))
        .route(
            "/cloud/resource-types/{kind}/schema",
            get(cloud::control::schema),
        )
        .route("/orgs/{id}/control", get(cloud::control::dashboard))
        .route(
            "/orgs/{id}/resources/{resource}/releases",
            get(cloud::releases::history),
        )
        .route(
            "/orgs/{id}/cloud-accounts/{account}/imports",
            get(cloud::adoption::list).post(cloud::adoption::adopt),
        )
        .route(
            "/orgs/{id}/imports/{resource}",
            patch(cloud::adoption::accept).delete(cloud::adoption::release),
        )
        .route("/orgs/{id}/services", get(cloud::services::report))
        .route(
            "/orgs/{id}/resources/{resource}/services",
            post(cloud::services::request),
        )
        .route(
            "/orgs/{id}/resources/{resource}/events",
            post(cloud::services::ingest),
        )
        .route("/orgs/{id}/statements", post(cloud::reseller::draft))
        .route(
            "/orgs/{id}/statements/{statement}",
            patch(cloud::reseller::decide),
        )
        .route(
            "/orgs/{id}/operations-center",
            get(cloud::enterprise::overview),
        )
        .route(
            "/orgs/{id}/resources/{resource}/rule",
            patch(cloud::enterprise::save),
        )
        .route("/orgs/{id}/planner", post(cloud::enterprise::suggest))
        .route(
            "/orgs/{id}/cloud-accounts/{account}/access",
            patch(cloud::control::grant),
        )
        .route(
            "/orgs/{id}/resources",
            get(cloud::resources).post(cloud::control::create),
        )
        .route(
            "/orgs/{id}/resources/{resource}",
            get(cloud::control::get_resource)
                .patch(cloud::control::configure)
                .delete(cloud::control::delete),
        )
        .route(
            "/orgs/{id}/resources/{resource}/actions",
            post(cloud::control::action),
        )
        .route(
            "/orgs/{id}/resources/{resource}/metrics",
            get(cloud::control::metrics),
        )
        .route(
            "/orgs/{id}/resources/{resource}/logs",
            get(cloud::control::logs),
        )
        .route("/orgs/{id}/operations/stream", get(cloud::control::stream))
        .route(
            "/orgs/{id}/operations/{operation}",
            get(cloud::control::operation).patch(cloud::control::review),
        )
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
        .with_state(state.clone());
    let metrics = state.metrics.clone();
    Router::new()
        .route(
            "/health",
            get(|| async { Json(json!({"status":"healthy","service":"inframesh-api"})) }),
        )
        .route("/ready", get(observability::ready))
        .route("/metrics", get(observability::metrics))
        .route("/api/v1/billing/stripe/webhook", post(billing::webhook))
        .with_state(state)
        .nest("/api/v1", api)
        .layer(middleware::from_fn_with_state(
            metrics,
            observability::track,
        ))
}

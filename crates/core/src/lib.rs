//! Shared permission policy for HTTP handlers and Rig tool selection.
pub const MEMBER: &[&str] = &[
    "Owner",
    "Admin",
    "Cloud Engineer",
    "Security Analyst",
    "Viewer",
    "FinOps Analyst",
];
pub const MANAGE: &[&str] = &["Owner", "Admin"];
pub const WRITE: &[&str] = &["Owner", "Admin", "Cloud Engineer"];
pub const OWNER: &[&str] = &["Owner"];
pub const FIN: &[&str] = &["Owner", "Admin", "FinOps Analyst"];
pub fn finance(role: &str) -> bool {
    FIN.contains(&role)
}
pub fn can_assign(actor: &str, target: &str) -> bool {
    MANAGE.contains(&actor)
        && MEMBER.contains(&target)
        && target != "Owner"
        && (target != "Admin" || actor == "Owner")
}
#[test]
fn permission_matrix() {
    for role in MEMBER {
        assert_eq!(
            finance(role),
            MANAGE.contains(role) || *role == "FinOps Analyst"
        );
        assert_eq!(
            WRITE.contains(role),
            MANAGE.contains(role) || *role == "Cloud Engineer"
        );
        assert_eq!(can_assign(role, "Admin"), *role == "Owner");
        assert!(!can_assign(role, "Owner"));
    }
    assert!(!can_assign("Owner", "unknown"));
}

//! Access modes are independent grants. Governance does not imply execution.
pub fn allows(mode: &str, action: &str) -> bool {
    match mode {
        "operations" => matches!(action, "start" | "stop" | "restart"),
        "provisioning" => matches!(
            action,
            "create" | "release" | "configure" | "resize" | "delete" | "start" | "stop" | "restart"
        ),
        _ => false,
    }
}
pub fn fits(count: i64, spent: i64, limit: i32, cap: i64) -> bool {
    count <= limit as i64 && spent >= 0 && spent <= cap
}
#[test]
fn restricted() {
    assert!(!allows("read-only", "start"));
    assert!(!allows("operations", "delete"));
    assert!(!allows("governance", "create"));
    assert!(!fits(1, 500, 10, 499));
}

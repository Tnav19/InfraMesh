//! Only server-defined transitions can be submitted or reviewed.
pub fn allowed(state: &str, action: &str) -> bool {
    match action {
        "create" => state == "new",
        "release" => state == "available",
        "stop" | "restart" => state == "running",
        "start" | "resize" => state == "stopped",
        "configure" | "delete" => matches!(state, "running" | "stopped" | "available"),
        _ => false,
    }
}
pub fn decision(mine: bool, admin: bool, choice: &str) -> Option<&'static str> {
    match (mine, admin, choice) {
        (true, _, "cancel") => Some("cancelled"),
        (false, true, "approve") => Some("queued"),
        (false, true, "reject") => Some("rejected"),
        _ => None,
    }
}
#[test]
fn two_people() {
    assert_eq!(decision(true, true, "approve"), None);
    assert_eq!(decision(false, true, "approve"), Some("queued"));
    assert!(!allowed("running", "resize"));
}

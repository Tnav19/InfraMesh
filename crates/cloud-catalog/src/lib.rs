//! Profile and naming rules shared by preview and submission.
use serde_json::Value;

pub fn label(s: &str) -> bool {
    (2..=48).contains(&s.len())
        && s.starts_with(|c: char| c.is_ascii_lowercase())
        && !s.ends_with('-')
        && s.bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}
pub fn estimate(profiles: &Value, provider: &str, profile: &str) -> Option<i64> {
    profiles.get(provider)?.get(profile)?.as_i64()
}
pub fn valid_tags(tags: &Value) -> bool {
    tags.as_object().is_some_and(|m| {
        m.len() <= 20
            && m.iter().all(|(k, v)| {
                label(k)
                    && v.as_str()
                        .is_some_and(|s| s.len() <= 100 && !s.chars().any(char::is_control))
            })
    })
}
#[test]
fn rejects_expressions() {
    assert!(!label("../resource"));
    assert!(label("app-1"));
    assert!(!valid_tags(&serde_json::json!({"key":42})));
}

//! Password and session primitives. The caller owns HTTP cookies and session revocation.
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use jsonwebtoken::{DecodingKey, EncodingKey, Header, Validation, decode, encode};
pub mod mfa;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

#[derive(Serialize, Deserialize, Clone)]
struct Claims {
    sub: Uuid,
    sid: Uuid,
    exp: i64,
}

pub fn token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}
pub fn digest(s: &str) -> Vec<u8> {
    Sha256::digest(s.as_bytes()).to_vec()
}

pub fn hash_password(password: &str) -> Result<String, argon2::password_hash::Error> {
    let salt = SaltString::encode_b64(Uuid::new_v4().as_bytes())?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
}
pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash).is_ok_and(|h| {
        Argon2::default()
            .verify_password(password.as_bytes(), &h)
            .is_ok()
    })
}
pub fn issue(key: &[u8], ttl: i64, sub: Uuid, sid: Uuid) -> jsonwebtoken::errors::Result<String> {
    let exp = jsonwebtoken::get_current_timestamp() as i64 + ttl;
    encode(
        &Header::default(),
        &Claims { sub, sid, exp },
        &EncodingKey::from_secret(key),
    )
}
pub fn session(key: &[u8], token: &str) -> jsonwebtoken::errors::Result<(Uuid, Uuid)> {
    let mut validation = Validation::default();
    validation.leeway = 0;
    let claims = decode::<Claims>(token, &DecodingKey::from_secret(key), &validation)?.claims;
    Ok((claims.sub, claims.sid))
}

/// Verify a Stripe `Stripe-Signature` header (`t=<ts>,v1=<hex>`) using HMAC-SHA256
/// and a 300-second replay tolerance window.
pub fn verify_stripe_signature(secret: &str, header: &str, body: &[u8], now_unix: i64) -> bool {
    use data_encoding::HEXLOWER;
    use ring::hmac;
    use subtle::ConstantTimeEq;

    let mut timestamp: Option<i64> = None;
    let mut signatures: Vec<&str> = Vec::new();
    for part in header.split(',') {
        let Some((k, v)) = part.trim().split_once('=') else {
            continue;
        };
        if k == "t" {
            timestamp = v.parse::<i64>().ok();
        } else if k == "v1" {
            signatures.push(v);
        }
    }
    let Some(ts) = timestamp else {
        return false;
    };
    if (now_unix - ts).abs() > 300 || signatures.is_empty() {
        return false;
    }
    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    let mut signed = Vec::with_capacity(body.len() + 32);
    signed.extend_from_slice(ts.to_string().as_bytes());
    signed.push(b'.');
    signed.extend_from_slice(body);
    let mac = hmac::sign(&key, &signed);
    let expected = mac.as_ref();
    signatures.into_iter().any(|hex| {
        HEXLOWER
            .decode(hex.as_bytes())
            .is_ok_and(|bytes| bytes.len() == expected.len() && bool::from(bytes.ct_eq(expected)))
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn session_is_bound_to_user_key_and_expiry() {
        let key = token();
        let other = token();
        let user = Uuid::new_v4();
        let sid = Uuid::new_v4();
        let jwt = issue(key.as_bytes(), 60, user, sid).unwrap();
        assert_eq!(session(key.as_bytes(), &jwt).unwrap(), (user, sid));
        assert!(session(other.as_bytes(), &jwt).is_err());
        let expired = issue(key.as_bytes(), -60, user, sid).unwrap();
        assert!(session(key.as_bytes(), &expired).is_err());
    }
    #[test]
    fn password_round_trip() {
        let password = token();
        let hash = hash_password(&password).unwrap();
        assert!(verify_password(&password, &hash));
        assert!(!verify_password("wrong", &hash));
        assert!(!verify_password(&password, "malformed"));
    }
    #[test]
    fn stripe_signature_checks_hmac_and_replay_window() {
        use data_encoding::HEXLOWER;
        use ring::hmac;

        let secret = "whsec_test_secret";
        let body = br#"{"id":"evt_1","type":"checkout.session.completed"}"#;
        let ts = 1_700_000_000i64;
        let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
        let mut msg = format!("{ts}.").into_bytes();
        msg.extend_from_slice(body);
        let sig = HEXLOWER.encode(hmac::sign(&key, &msg).as_ref());
        let header = format!("t={ts},v1={sig}");

        assert!(verify_stripe_signature(secret, &header, body, ts + 60));
        assert!(!verify_stripe_signature(secret, &header, body, ts + 301));
        assert!(!verify_stripe_signature("wrong", &header, body, ts));
        assert!(!verify_stripe_signature(secret, &header, b"{}", ts));
    }
}

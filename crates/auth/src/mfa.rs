//! TOTP (RFC 6238, SHA-1, 30 seconds, six digits). The caller persists the last accepted step.
use anyhow::{Result, anyhow, ensure};
use data_encoding::{BASE32_NOPAD, HEXLOWER};
use ring::{
    aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey},
    hmac,
    rand::{SecureRandom, SystemRandom},
};
use subtle::ConstantTimeEq;
use uuid::Uuid;

#[derive(Clone)]
pub struct Vault([u8; 32]);

fn random<const N: usize>() -> Result<[u8; N]> {
    let mut buf = [0; N];
    SystemRandom::new()
        .fill(&mut buf)
        .map_err(|_| anyhow!("randomness unavailable"))?;
    Ok(buf)
}

impl Vault {
    pub fn from_config(secret: &str) -> Result<Self> {
        let bytes = HEXLOWER.decode(secret.as_bytes())?;
        ensure!(
            bytes.len() == 32,
            "MFA_ENCRYPTION_KEY must be 64 lowercase hex digits"
        );
        Ok(Self(bytes.try_into().unwrap()))
    }
    pub fn development(key: &str) -> Self {
        Self(
            crate::digest(&format!("inframesh/dev/totp/{key}"))
                .try_into()
                .unwrap(),
        )
    }
    fn cipher(&self) -> LessSafeKey {
        LessSafeKey::new(UnboundKey::new(&AES_256_GCM, &self.0).expect("fixed length key"))
    }
    pub fn enroll(&self, user: Uuid) -> Result<(String, Vec<u8>)> {
        let mut seed = random::<20>()?.to_vec();
        let text = BASE32_NOPAD.encode(&seed);
        let nonce = random::<12>()?;
        self.cipher()
            .seal_in_place_append_tag(
                Nonce::assume_unique_for_key(nonce),
                Aad::from(user.as_bytes()),
                &mut seed,
            )
            .map_err(|_| anyhow!("MFA enrollment failed"))?;
        let mut sealed = nonce.to_vec();
        sealed.extend(seed);
        Ok((text, sealed))
    }
    pub fn verify(&self, user: Uuid, sealed: &[u8], input: &str, last: i64) -> Result<Option<i64>> {
        ensure!(sealed.len() == 48, "Malformed MFA data");
        let mut data = sealed[12..].to_vec();
        let secret = self
            .cipher()
            .open_in_place(
                Nonce::try_assume_unique_for_key(&sealed[..12]).unwrap(),
                Aad::from(user.as_bytes()),
                &mut data,
            )
            .map_err(|_| anyhow!("Cannot open MFA data"))?;
        let step = jsonwebtoken::get_current_timestamp() as i64 / 30;
        Ok((step - 1..=step + 1)
            .filter(|n| *n > last)
            .find(|n| bool::from(code(secret, *n).as_bytes().ct_eq(input.as_bytes()))))
    }
}

fn code(secret: &[u8], step: i64) -> String {
    let key = hmac::Key::new(hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY, secret);
    let mac = hmac::sign(&key, &step.to_be_bytes());
    let bytes = mac.as_ref();
    let i = (bytes[19] & 15) as usize;
    let value = u32::from_be_bytes(bytes[i..i + 4].try_into().unwrap()) & 0x7fff_ffff;
    format!("{:06}", value % 1_000_000)
}

#[test]
fn rfc_and_user_binding() {
    assert_eq!(code(b"12345678901234567890", 59 / 30), "287082");
    let v = Vault::development("test");
    let uid = Uuid::new_v4();
    let (s, b) = v.enroll(uid).unwrap();
    let c = code(
        &BASE32_NOPAD.decode(s.as_bytes()).unwrap(),
        jsonwebtoken::get_current_timestamp() as i64 / 30,
    );
    let step = v.verify(uid, &b, &c, -1).unwrap().unwrap();
    assert!(v.verify(uid, &b, &c, step).unwrap().is_none());
    assert!(v.verify(Uuid::new_v4(), &b, &c, -1).is_err());
}

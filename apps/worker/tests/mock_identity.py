"""Test-only OIDC token and JWKS fixture. No host ports or persisted signing keys."""
import base64
import hashlib
import json
import os
import time
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import parse_qs

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

assert os.environ["APP_ENV"] == "testing"
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
public = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
public.update(kid="fixture", alg="RS256", use="sig")


def encode(data):
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


class Handler(BaseHTTPRequestHandler):
    def send_json(self, data):
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        if self.path == "/keys":
            self.send_json({"keys": [public]})
        else:
            self.send_error(404)

    def do_POST(self):
        form = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
        nonce, challenge, scenario = form["code"][0].split(".")
        if (self.path != "/token" or form["client_id"] != ["inframesh-test"]
                or form["client_secret"] != [os.environ["FIXTURE_SECRET"]]
                or form["redirect_uri"] != ["http://localhost:3000/"]
                or challenge != encode(hashlib.sha256(form["code_verifier"][0].encode()).digest())):
            self.send_error(400)
            return
        now = int(time.time())
        identity = dict(iss="http://idp:8085", aud="inframesh-test", sub="test-person",
                        nonce=nonce, iat=now, exp=now+60)
        if scenario in ("nonce", "aud", "iss", "sub"):
            identity[scenario] = "invalid"
        if scenario == "expired":
            identity["exp"] = now-180
        self.send_json({"id_token": jwt.encode(identity, key, algorithm="RS256", headers={"kid":"fixture"})})


HTTPServer(("0.0.0.0", 8085), Handler).serve_forever()

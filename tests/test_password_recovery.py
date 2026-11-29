import os
import secrets
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend import main


NEW_PASSWORD = "SyntheticRecoveryPassword-2026"


@pytest.fixture
def recovery(monkeypatch):
    sent = []
    monkeypatch.setenv("RESEND_API_KEY", "test-only-key")
    monkeypatch.setenv("HV_OWNER_RECOVERY_EMAIL", "owner@example.test")
    monkeypatch.setenv("HV_RECOVERY_FROM", "sender@example.test")
    monkeypatch.setattr(main, "send_code", lambda *args: sent.append(args))
    with TestClient(main.app) as client:
        with main.engine.begin() as conn:
            owner = main.one(conn, "SELECT id,passhash FROM users WHERE username='owner'")
        try:
            yield client, sent
        finally:
            with main.engine.begin() as conn:
                conn.execute(text("DELETE FROM owner_recovery WHERE user_id=:id"), owner)
                conn.execute(text("DELETE FROM sessions WHERE user_id=:id"), owner)
                conn.execute(text("UPDATE users SET passhash=:passhash WHERE id=:id"), owner)


def request_code(client, account="owner"):
    return client.post("/api/password-recovery/request", json={"account": account})


def confirm(client, code, password=NEW_PASSWORD):
    return client.post("/api/password-recovery/confirm", json={"code": code, "new_password": password})


def login(client, password):
    return client.post("/api/login", json={"username": "owner", "password": password})


def test_recovery_changes_only_owner_password_and_revokes_sessions(recovery):
    client, sent = recovery
    old_password = os.environ["HV_ADMIN_PASSWORD"]
    old_session = login(client, old_password).json()["token"]
    headers = {"Authorization": f"Bearer {old_session}"}

    assert request_code(client, "employee").status_code == 422
    first = request_code(client)
    assert first.status_code == 202
    assert request_code(client).json() == first.json()
    [(key, sender, recipient, code)] = sent
    assert (key, sender, recipient) == ("test-only-key", "sender@example.test", "owner@example.test")
    with main.engine.connect() as conn:
        stored = main.one(conn, "SELECT token_hash FROM owner_recovery")
    assert stored["token_hash"] == main.hashlib.sha256(code.encode()).hexdigest()
    assert code not in first.text
    assert client.get("/api/me", headers=headers).status_code == 200
    assert confirm(client, secrets.token_urlsafe(32)).status_code == 400
    assert confirm(client, code, "short").status_code == 422
    assert confirm(client, code).status_code == 200
    assert confirm(client, code).status_code == 400
    assert client.get("/api/me", headers=headers).status_code == 401
    assert login(client, old_password).status_code == 401
    assert login(client, NEW_PASSWORD).status_code == 200
    assert request_code(client).status_code == 202
    assert len(sent) == 1


def test_expired_code_and_regular_password_change(recovery):
    client, sent = recovery
    assert request_code(client).status_code == 202
    with main.engine.begin() as conn:
        conn.execute(text("UPDATE owner_recovery SET expires=0"))
    assert confirm(client, sent[-1][-1]).status_code == 400
    assert request_code(client).status_code == 202
    assert len(sent) == 2

    old_password = os.environ["HV_ADMIN_PASSWORD"]
    session = login(client, old_password).json()["token"]
    assert client.post(
        "/api/me/password",
        headers={"Authorization": f"Bearer {session}"},
        json={"current_password": old_password, "new_password": NEW_PASSWORD},
    ).status_code == 200
    assert confirm(client, sent[-1][-1]).status_code == 400


def test_recovery_requires_configured_recipient(recovery, monkeypatch):
    client, sent = recovery
    monkeypatch.delenv("HV_OWNER_RECOVERY_EMAIL")
    assert request_code(client).status_code == 503
    assert sent == []


@pytest.mark.skipif(main.URL.startswith("sqlite"), reason="PostgreSQL row locking")
def test_concurrent_recovery_requests_and_consumption(recovery):
    client, sent = recovery
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert [r.status_code for r in pool.map(lambda _: request_code(client), range(2))] == [202, 202]
        assert len(sent) == 1
        code = sent[0][-1]
        results = list(pool.map(lambda _: confirm(client, code), range(2)))
    assert sorted(r.status_code for r in results) == [200, 400]


def test_resend_request_uses_configured_address_and_text_code(monkeypatch):
    import json
    from contextlib import nullcontext

    from backend import recovery_email

    code = secrets.token_urlsafe(32)

    class FakeOpener:
        def open(self, request, timeout):
            assert request.full_url == "https://api.resend.com/emails"
            assert request.get_method() == "POST"
            assert request.get_header("Authorization") == "Bearer test-key"
            assert timeout == 8
            payload = json.loads(request.data)
            assert payload["from"] == "sender@example.test"
            assert payload["to"] == ["owner@example.test"]
            assert code in payload["text"]
            return nullcontext()

    monkeypatch.setattr(recovery_email, "build_opener", lambda handler: FakeOpener())
    recovery_email.send_code("test-key", "sender@example.test", "owner@example.test", code)

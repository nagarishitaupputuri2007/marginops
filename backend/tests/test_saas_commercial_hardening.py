"""Integration tests for SaaS multi-tenant isolation, RBAC, cloud connectors, Stripe webhooks, and GitOps PRs."""
import hashlib
import hmac
import json
import time
import uuid
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.services.platform_state import PlatformStateService


def _register_and_login(client: TestClient, email: str, role: str, org_name: str):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword2026!",
            "full_name": "Test Operator",
            "role": role,
            "organization_name": org_name,
        },
    )
    assert reg.status_code == 201, reg.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword2026!"},
    )
    assert login.status_code == 200, login.text
    body = login.json()
    return body["access_token"], body["user"]["organization_id"]


def test_require_auth_flag_and_rbac_enforcement(monkeypatch):
    """When REQUIRE_AUTH=True, unauthenticated workspace requests return 401 and VIEWER mutations return 403."""
    with TestClient(app) as client:
        monkeypatch.setattr(settings, "REQUIRE_AUTH", True)
        unauth_res = client.get("/api/v1/costs/summary")
        assert unauth_res.status_code == 401

        viewer_email = f"viewer-{uuid.uuid4().hex[:6]}@alpha.io"
        viewer_tok, _ = _register_and_login(client, viewer_email, "FINANCE_VIEWER", "Alpha SaaS")
        viewer_headers = {"Authorization": f"Bearer {viewer_tok}"}

        # Read succeeds for viewer
        assert client.get("/api/v1/costs/summary", headers=viewer_headers).status_code == 200

        # Mutating routes reject FINANCE_VIEWER with 403
        budget_res = client.put(
            "/api/v1/costs/budget",
            json={"monthly_limit_usd": 9000.0},
            headers=viewer_headers,
        )
        assert budget_res.status_code == 403

        conn_res = client.post(
            "/api/v1/connectors",
            json={
                "provider": "AWS",
                "name": "Prod AWS",
                "account_identifier": "123456789012",
                "role_arn_or_dataset": "arn:aws:iam::123456789012:role/MarginOpsReadOnly",
            },
            headers=viewer_headers,
        )
        assert conn_res.status_code == 403

        invs = client.get("/api/v1/investigations", headers=viewer_headers).json()
        assert len(invs) > 0
        approve_res = client.post(
            f"/api/v1/investigations/{invs[0]['id']}/approve",
            json={"reviewer_email": viewer_email, "notes": "Viewer attempt"},
            headers=viewer_headers,
        )
        assert approve_res.status_code == 403


def test_multi_tenant_isolation_and_cloud_connector_quota():
    """Tenants have isolated budgets/connectors, starter caps at 1 connector (402), and webhook unlocks growth."""
    with TestClient(app) as client:
        tok_a, org_a = _register_and_login(
            client, f"admin-a-{uuid.uuid4().hex[:6]}@orga.io", "FINOPS_ADMIN", "Org Alpha"
        )
        tok_b, org_b = _register_and_login(
            client, f"admin-b-{uuid.uuid4().hex[:6]}@orgb.io", "FINOPS_ADMIN", "Org Beta"
        )
        assert org_a != org_b

        hdr_a = {"Authorization": f"Bearer {tok_a}"}
        hdr_b = {"Authorization": f"Bearer {tok_b}"}

        # Update Org A budget; Org B stays isolated at default 4500.0
        upd_a = client.put(
            "/api/v1/costs/budget",
            json={"monthly_limit_usd": 12500.0, "name": "Alpha Cap"},
            headers=hdr_a,
        )
        assert upd_a.status_code == 200
        bud_b = client.get("/api/v1/costs/budget", headers=hdr_b).json()
        assert bud_b["monthly_limit_usd"] == 4500.0

        # Invalid AWS IAM ARN returns 400
        bad_conn = client.post(
            "/api/v1/connectors",
            json={
                "provider": "AWS",
                "name": "Bad Role",
                "account_identifier": "123456789012",
                "role_arn_or_dataset": "not-an-iam-arn",
            },
            headers=hdr_a,
        )
        assert bad_conn.status_code == 400

        # Starter plan allows 1 cloud account
        c1 = client.post(
            "/api/v1/connectors",
            json={
                "provider": "AWS",
                "name": "Alpha AWS Prod",
                "account_identifier": "123456789012",
                "role_arn_or_dataset": "arn:aws:iam::123456789012:role/MarginOpsReadOnly",
            },
            headers=hdr_a,
        )
        assert c1.status_code == 201
        conn_id = c1.json()["id"]

        # 2nd connector on starter returns 402 Payment Required
        c2 = client.post(
            "/api/v1/connectors",
            json={
                "provider": "GCP",
                "name": "Alpha GCP Analytics",
                "account_identifier": "proj-alpha-finops",
                "role_arn_or_dataset": "proj-alpha-finops.billing_export",
            },
            headers=hdr_a,
        )
        assert c2.status_code == 402

        # Org B still has 0 connectors
        assert client.get("/api/v1/connectors", headers=hdr_b).json()["quota"]["used"] == 0

        # Upgrade Org A via Stripe-Signature webhook header
        webhook_payload = json.dumps(
            {
                "type": "checkout.session.completed",
                "data": {
                    "object": {
                        "id": "cs_stripe_test_123",
                        "plan_id": "growth",
                        "customer_email": "billing@orga.io",
                        "organization_id": org_a,
                    }
                },
            }
        ).encode("utf-8")
        ts = str(int(time.time()))
        v1 = hmac.new(
            settings.STRIPE_WEBHOOK_SECRET.encode("utf-8"),
            f"{ts}.{webhook_payload.decode('utf-8')}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        wh = client.post(
            "/api/v1/billing/webhook",
            content=webhook_payload,
            headers={"Stripe-Signature": f"t={ts},v1={v1}", "Content-Type": "application/json"},
        )
        assert wh.status_code == 200
        assert wh.json()["active_plan_id"] == "growth"

        # Now 2nd connector succeeds on Growth plan
        c2_ok = client.post(
            "/api/v1/connectors",
            json={
                "provider": "GCP",
                "name": "Alpha GCP Analytics",
                "account_identifier": "proj-alpha-finops",
                "role_arn_or_dataset": "proj-alpha-finops.billing_export",
            },
            headers=hdr_a,
        )
        assert c2_ok.status_code == 201

        # Trigger connector sync and verify ingested spend
        sync_res = client.post(f"/api/v1/connectors/{conn_id}/sync", headers=hdr_a)
        assert sync_res.status_code == 200
        assert sync_res.json()["synced_rows"] == 1


def test_gitops_pr_dispatch_and_strict_oauth_fail_closed(monkeypatch):
    """GitOps PR dispatch generates verifiable patch & ALLOW_DEMO_AUTH=False blocks unconfigured OAuth."""
    with TestClient(app) as client:
        invs = client.get("/api/v1/investigations").json()
        pr_res = client.post(f"/api/v1/investigations/{invs[0]['id']}/dispatch-pr")
        assert pr_res.status_code == 200
        pr_data = pr_res.json()
        assert pr_data["branch"].startswith("finops/remediate-")
        assert pr_data["patch_content"]
        assert pr_data["file_path"]

        monkeypatch.setattr(settings, "ALLOW_DEMO_AUTH", False)
        oauth_res = client.post(
            "/api/v1/auth/oauth/login",
            json={"provider": "google", "auth_code": "demo_google_auth_code"},
        )
        assert oauth_res.status_code == 501

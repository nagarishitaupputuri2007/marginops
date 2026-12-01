"""Automated tests covering MongoDB CRUD operations, external LLM/Slack adapters, and SaaS billing webhooks."""
import json
from fastapi.testclient import TestClient

from app.api.v1.endpoints.billing import compute_webhook_signature
from app.main import app


client = TestClient(app)


def test_mongo_telemetry_annotations_full_crud():
    """Verifies Create, Read, Update, and Delete lifecycle for telemetry annotations."""
    # Create
    create_res = client.post(
        "/api/v1/telemetry/annotations",
        json={
            "service_name": "AmazonEC2",
            "severity": "critical",
            "note": "Autoscaling ceiling bumped to mitigate poison-pill queue storm.",
            "author_email": "admin@acme.com",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    ann_id = created["id"]
    assert created["service_name"] == "AmazonEC2"
    assert created["resolved"] is False

    # Read / List
    list_res = client.get("/api/v1/telemetry/annotations", params={"service_name": "AmazonEC2"})
    assert list_res.status_code == 200
    items = list_res.json()
    assert any(item["id"] == ann_id for item in items)

    # Update
    update_res = client.patch(
        f"/api/v1/telemetry/annotations/{ann_id}",
        json={"resolved": True, "severity": "info"},
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["resolved"] is True
    assert updated["severity"] == "info"

    # Delete
    delete_res = client.delete(f"/api/v1/telemetry/annotations/{ann_id}")
    assert delete_res.status_code == 200
    assert delete_res.json()["deleted"] is True


def test_mongo_telemetry_aggregation_endpoint():
    """Verifies live telemetry aggregation pipeline execution endpoint."""
    res = client.get("/api/v1/telemetry/aggregation")
    assert res.status_code == 200
    data = res.json()
    assert "pipeline" in data
    assert len(data["pipeline"]) == 4
    assert "results" in data


def test_slack_webhook_alert_dry_run_formatting():
    """Verifies 3rd-party Slack Block Kit alert payload synthesis."""
    res = client.post(
        "/api/v1/telemetry/alerts/slack",
        json={
            "title": "Unusual AmazonBedrock Token Surge",
            "severity": "critical",
            "service_id": "AmazonBedrock",
            "cost_impact_usd": 2953.05,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] in ("dry_run", "live_webhook")
    assert len(body["payload"]["blocks"]) >= 2


def test_billing_checkout_and_hmac_webhook_verification():
    """Verifies commercial checkout session creation and HMAC-SHA256 webhook verification."""
    plans_res = client.get("/api/v1/billing/plans")
    assert plans_res.status_code == 200
    assert len(plans_res.json()) == 3

    checkout_res = client.post(
        "/api/v1/billing/checkout",
        json={"plan_id": "growth", "customer_email": "cfo@acme.com"},
    )
    assert checkout_res.status_code == 200
    session = checkout_res.json()
    assert session["amount_cents"] == 49900
    assert session["session_id"].startswith("cs_live_")

    # Reject forged / missing signature
    forged_payload = json.dumps({
        "type": "checkout.session.completed",
        "data": {"plan_id": "growth", "session_id": session["session_id"]},
    }).encode("utf-8")
    bad_webhook = client.post(
        "/api/v1/billing/webhook",
        content=forged_payload,
        headers={"X-MarginOps-Signature": "forged_signature", "Content-Type": "application/json"},
    )
    assert bad_webhook.status_code == 400

    # Accept valid HMAC-SHA256 signed webhook
    valid_sig = compute_webhook_signature(forged_payload)
    good_webhook = client.post(
        "/api/v1/billing/webhook",
        content=forged_payload,
        headers={"X-MarginOps-Signature": valid_sig, "Content-Type": "application/json"},
    )
    assert good_webhook.status_code == 200
    assert good_webhook.json()["active_plan_id"] == "growth"

    # Restore enterprise plan for consistent demo state
    restore_payload = json.dumps({
        "type": "checkout.session.completed",
        "data": {"plan_id": "enterprise", "session_id": "cs_seed_enterprise_2026"},
    }).encode("utf-8")
    client.post(
        "/api/v1/billing/webhook",
        content=restore_payload,
        headers={
            "X-MarginOps-Signature": compute_webhook_signature(restore_payload),
            "Content-Type": "application/json",
        },
    )

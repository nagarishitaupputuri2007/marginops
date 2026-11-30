"""Automated test suite verifying 3rd-party OAuth login and Scheduled Cron Jobs."""
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.workers.scheduler import cron_scheduler


def test_oauth_providers_list():
    """Verifies retrieval of federated OAuth identity providers (Google & GitHub)."""
    client = TestClient(app)
    response = client.get("/api/v1/auth/oauth/providers")
    assert response.status_code == 200
    providers = response.json()["providers"]
    ids = [p["id"] for p in providers]
    assert "google" in ids
    assert "github" in ids


def test_oauth_login_flow():
    """Verifies federated OAuth login and automated JIT provisioning of JWT token."""
    client = TestClient(app)
    response = client.post(
        "/api/v1/auth/oauth/login",
        json={"provider": "google", "auth_code": "oauth_test_auth_code_xyz123"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert "user" in data
    assert "google.corporate.com" in data["user"]["email"]


def test_oauth_unsupported_provider():
    """Verifies that an unsupported provider returns HTTP 400."""
    client = TestClient(app)
    response = client.post(
        "/api/v1/auth/oauth/login",
        json={"provider": "unsupported_provider", "auth_code": "code123"},
    )
    assert response.status_code == 400
    assert "Unsupported OAuth provider" in response.json()["detail"]


def test_scheduler_list_jobs():
    """Verifies enumeration of registered periodic FinOps cron tasks."""
    client = TestClient(app)
    response = client.get("/api/v1/scheduler/jobs")
    assert response.status_code == 200
    jobs = response.json()
    assert len(jobs) >= 3
    job_ids = [j["job_id"] for j in jobs]
    assert "midnight_reconciliation" in job_ids
    assert "hourly_anomaly_sweep" in job_ids
    assert "cache_prewarm_sweep" in job_ids


def test_scheduler_run_job_execution():
    """Verifies on-demand execution and telemetry recording of a scheduled cron job."""
    client = TestClient(app)
    response = client.post("/api/v1/scheduler/jobs/midnight_reconciliation/run")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["duration_ms"] >= 0.0
    assert "records_reconciled" in data["result"]

    # Verify that scheduler internal state tracked the run
    job = cron_scheduler.get_job("midnight_reconciliation")
    assert job is not None
    assert job.execution_count >= 1
    assert job.last_status == "success"

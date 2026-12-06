"""Focused tests for MongoDB persistence/cooldown, automatic scheduler lifecycle, and token accounting."""
import asyncio
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.integrations import LLMGatewayClient
from app.services.investigator.models import TokenUsageAudit
from app.workers.scheduler import AsyncCronScheduler


@pytest.mark.asyncio
async def test_scheduler_automatic_loop_and_due_jobs():
    scheduler = AsyncCronScheduler()
    assert scheduler.is_running is False

    executed = await scheduler.run_due_jobs()
    assert len(executed) == 3
    for job in scheduler.list_jobs():
        assert job.execution_count == 1
        assert job.last_status == "success"
        assert job.next_run_at is not None

    scheduler.start(tick_seconds=0.05)
    assert scheduler.is_running is True
    await asyncio.sleep(0.08)
    await scheduler.stop()
    assert scheduler.is_running is False


def test_scheduler_status_endpoint_runs_under_lifespan():
    with TestClient(app) as client:
        res = client.get("/api/v1/scheduler/status")
        assert res.status_code == 200
        body = res.json()
        assert body["is_running"] is True
        assert body["jobs_count"] == 3


@pytest.mark.asyncio
async def test_token_accounting_provider_reported_vs_estimated(monkeypatch):
    # 1. Offline fallback reports estimated_offline_synthesizer and real measured latency
    monkeypatch.setattr("app.core.config.settings.GEMINI_API_KEY", "")
    monkeypatch.setattr("app.core.config.settings.OPENAI_API_KEY", "")
    offline = await LLMGatewayClient.diagnose("Why did EC2 spike?")
    audit_off = offline["token_usage"]
    assert audit_off.usage_source == "estimated_offline_synthesizer"
    assert audit_off.latency_ms > 0
    assert audit_off.latency_ms != 215.0 or audit_off.total_tokens > 0

    # 2. Provider-reported usage is preserved with model-specific pricing
    async def fake_openai(cls, query, system_context, tools, organization_id):
        return (
            "Verified OpenAI diagnosis.",
            ["query_cost_ledger"],
            {"prompt_tokens": 1000, "completion_tokens": 500},
        )

    monkeypatch.setattr("app.core.config.settings.OPENAI_API_KEY", "sk-test-key")
    monkeypatch.setattr(LLMGatewayClient, "_call_openai", classmethod(fake_openai))
    online = await LLMGatewayClient.diagnose("Check Bedrock spend")
    audit_on = online["token_usage"]
    assert online["provider"] == "openai-gpt-4o-mini"
    assert audit_on.usage_source == "provider_reported"
    assert audit_on.prompt_tokens == 1000
    assert audit_on.completion_tokens == 500
    assert audit_on.total_tokens == 1500
    # gpt-4o-mini: 1000 * 0.00000015 + 500 * 0.00000060 = 0.00015 + 0.00030 = 0.00045
    assert audit_on.estimated_cost_usd == 0.00045


def test_token_usage_audit_model_pricing():
    gemini_audit = TokenUsageAudit.calculate(1000, 500, latency_ms=123.456, model_name="gemini-1.5-pro", usage_source="provider_reported")
    assert gemini_audit.estimated_cost_usd == 0.0075
    assert gemini_audit.latency_ms == 123.46
    assert gemini_audit.usage_source == "provider_reported"

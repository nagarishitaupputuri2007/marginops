"""Verification tests for function calling, X-Cache headers, SQL JOIN analytics, SSR report, and exports."""
import uuid
from fastapi.testclient import TestClient

from app.api import api_router, get_current_user, require_role
from app.main import app
from app.models import (
    MONGO_INDEX_NAMES,
    MongoTelemetryAnnotationService,
    TelemetryEventDocument,
    User,
)
from app.schemas import DatabaseOperationsService, TokenResponse, UserLoginRequest
from app.services.investigator.tools import BoundedInvestigationTools


client = TestClient(app)


def test_package_exports_integrity():
    """Verifies relational SQL, MongoDB, Auth, and API contracts are exported at package roots."""
    assert User.__tablename__ == "users"
    assert len(MONGO_INDEX_NAMES) >= 5
    assert TelemetryEventDocument is not None
    assert MongoTelemetryAnnotationService is not None
    assert DatabaseOperationsService is not None
    assert TokenResponse is not None
    assert UserLoginRequest is not None
    assert api_router is not None
    assert callable(get_current_user)
    assert callable(require_role)


def test_llm_function_calling_schemas_and_dispatch():
    """Verifies OpenAI/Gemini tool-calling JSON schemas and tenant-isolated execution."""
    schemas = BoundedInvestigationTools.get_openai_tool_definitions()
    names = [s["function"]["name"] for s in schemas]
    assert "query_cost_ledger" in names
    assert "query_telemetry_metrics" in names
    assert "inspect_resource_metadata" in names

    org_id = uuid.uuid4()
    tools = BoundedInvestigationTools(
        cost_records=[
            {
                "organization_id": org_id,
                "billing_date": "2026-08-28",
                "service_id": "AmazonEC2",
                "resource_id": "i-worker-1",
                "billing_amount": "125.50",
                "resource_tags": {"env": "prod"},
            }
        ]
    )

    ledger_res = tools.dispatch_tool_call("query_cost_ledger", {"service_id": "AmazonEC2"}, org_id)
    assert len(ledger_res["records"]) == 1
    assert ledger_res["records"][0]["billing_amount"] == 125.5

    meta_res = tools.dispatch_tool_call(
        "inspect_resource_metadata", {"resource_id": "i-worker-1"}, org_id
    )
    assert meta_res["found"] is True


def test_function_calling_api_endpoints():
    """Verifies GET /investigations/tools/schemas and tool trace on POST /investigations/chat."""
    res = client.get("/api/v1/investigations/tools/schemas")
    assert res.status_code == 200
    assert len(res.json()["tools"]) == 3

    chat_res = client.post(
        "/api/v1/investigations/chat",
        json={"query": "Inspect telemetry metrics and cost ledger for Bedrock spike"},
    )
    assert chat_res.status_code == 200
    body = chat_res.json()
    assert "tools_invoked" in body
    assert len(body["tools_invoked"]) >= 1


def test_costs_cache_headers_and_ledger_analytics():
    """Verifies Redis X-Cache headers and relational SQL JOIN analytics endpoint."""
    from app.core.redis_cache import _l1_cache
    _l1_cache.clear()

    miss_res = client.get("/api/v1/costs/summary")
    assert miss_res.status_code == 200
    assert miss_res.headers.get("x-cache") == "MISS"

    hit_res = client.get("/api/v1/costs/summary")
    assert hit_res.status_code == 200
    assert hit_res.headers.get("x-cache") == "HIT"

    join_res = client.get("/api/v1/costs/ledger-analytics")
    assert join_res.status_code == 200
    join_data = join_res.json()
    assert "INNER JOIN" in join_data["join_strategy"]
    assert join_data["rows_count"] > 0


def test_ssr_executive_report_and_masked_config():
    """Verifies Server-Side Rendered HTML report and non-leaking runtime config check."""
    ssr_res = client.get("/report")
    assert ssr_res.status_code == 200
    assert "text/html" in ssr_res.headers["content-type"]
    assert "Executive FinOps Audit Report (SSR)" in ssr_res.text

    api_ssr_res = client.get("/api/v1/report")
    assert api_ssr_res.status_code == 200
    assert "text/html" in api_ssr_res.headers["content-type"]

    cfg_res = client.get("/api/v1/health/config")
    assert cfg_res.status_code == 200
    cfg = cfg_res.json()
    assert cfg["jwt_secret_configured"] is True
    assert "marginops_enterprise_jwt" not in str(cfg)

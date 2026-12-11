"""Integration tests for DATABASE_URL normalization, restart persistence, and offline fallback."""
import io
import uuid
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.main import app
from app.models import (
    Base,
    BillingPaymentEvent,
    BillingSubscription,
    CostRecord,
    ImportBatch,
    InvestigationDecision,
    User,
)
from app.models.enums import UserRole
from app.services.cost_persistence import CostPersistenceService, DuplicateImportError
from app.services.platform_state import PlatformStateService


def _sqlite_engine(db_path):
    engine = create_engine(f"sqlite:///{db_path}")

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, _):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def test_database_url_normalization_for_render_and_ssl():
    s1 = Settings(DATABASE_URL="postgres://user:pass@dpg-123-a:5432/marginops")
    assert s1.async_postgres_url == "postgresql+asyncpg://user:pass@dpg-123-a:5432/marginops"

    s2 = Settings(DATABASE_URL="postgresql://user:pass@host.example.com:5432/db?sslmode=require")
    assert s2.async_postgres_url == "postgresql+asyncpg://user:pass@host.example.com:5432/db?ssl=require"


def test_billing_data_persists_and_survives_service_restart(tmp_path):
    db_file = tmp_path / "marginops_restart.db"
    engine = _sqlite_engine(db_file)
    # Include hex characters so SQLite's dynamic column affinity stores UUID as TEXT rather than REAL
    test_org_id = uuid.UUID("a1111111-2222-3333-4444-555555555555")
    try:
        # 1. Boot fresh PlatformStateService and seed baseline records into SQLite/SQLAlchemy
        state1 = PlatformStateService(organization_id=test_org_id)
        initial_count = len(state1.get_billing_records())
        assert initial_count > 1000

        with Session(engine) as session:
            synced = state1.sync_with_db_sync(session)
            assert synced is True
            assert state1._persisted_to_db is True

            # 2. Persist a newly uploaded CSV batch into the database
            extra_csv = (
                "billing_date,cloud_provider,account_id,service_id,service_name,"
                "resource_id,usage_type,usage_quantity,unit_of_measurement,currency,"
                "cost,billing_amount,workload_id,product_feature_id,is_credit,resource_tags\n"
                "2026-12-04,AWS,acct-prod-1,AmazonBedrock,Amazon Bedrock,"
                "arn:aws:bedrock:us-east-1:model/claude,TokenUsage,1500,tokens,USD,"
                "42.5000,42.5000,workload-copilot,feat-ai-copilot,false,{}\n"
            )
            extra_report = state1.ingestion_service.ingest_string(extra_csv)
            assert extra_report.valid_rows == 1
            persistence = CostPersistenceService()
            checksum = persistence.compute_file_hash(extra_csv)
            persistence.persist_ingestion_report_sync(
                session=session,
                organization_id=state1.organization_id,
                report=extra_report,
                source_filename="dec04_upload.csv",
                file_hash=checksum,
                allow_duplicate=False,
                product_feature_map=state1._feature_id_by_slug(),
            )
            session.commit()

            # Duplicate hash must be rejected
            with pytest.raises(DuplicateImportError):
                persistence.persist_ingestion_report_sync(
                    session=session,
                    organization_id=state1.organization_id,
                    report=extra_report,
                    source_filename="dec04_upload.csv",
                    file_hash=checksum,
                    allow_duplicate=False,
                    product_feature_map=state1._feature_id_by_slug(),
                )
            session.rollback()

        # 3. Simulate a full backend restart: brand-new PlatformStateService hydrated from DB
        state2 = PlatformStateService(organization_id=test_org_id)
        state2._ingestion_report = None  # Clear memory to prove DB hydration restores everything
        with Session(engine) as session2:
            assert state2.sync_with_db_sync(session2) is True

        restored_records = state2.get_billing_records()
        assert len(restored_records) == initial_count + 1
        assert state2.get_kpi_summary()["persisted_to_db"] is True
        assert state2.get_attribution_summary()["reconciliation_delta"] == "0.0000"
        assert any(r.resource_id == "arn:aws:bedrock:us-east-1:model/claude" for r in restored_records)
    finally:
        engine.dispose()


def test_upload_endpoint_reports_duplicate_and_graceful_fallback(monkeypatch):
    client = TestClient(app)
    summary = client.get("/api/v1/costs/summary")
    assert summary.status_code == 200
    assert "persisted_to_db" in summary.json()

    # Simulate DuplicateImportError from persistence layer -> HTTP 409 Conflict
    state = PlatformStateService.get_instance()

    async def raise_duplicate(*args, **kwargs):
        raise DuplicateImportError("Duplicate batch checksum detected")

    monkeypatch.setattr(state, "persist_uploaded_billing_file", raise_duplicate)
    csv_bytes = b"billing_date,cloud_provider,account_id,service_id,service_name,resource_id,usage_type,usage_quantity,unit_of_measurement,currency,cost,billing_amount,workload_id,product_feature_id,is_credit,resource_tags\n"
    res = client.post(
        "/api/v1/costs/upload",
        files={"file": ("dup.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert res.status_code == 409


def test_users_and_billing_subscription_survive_restart(tmp_path):
    db_file = tmp_path / "marginops_users_billing_restart.db"
    engine = _sqlite_engine(db_file)
    test_org_id = uuid.UUID("b1111111-2222-3333-4444-555555555555")
    try:
        state1 = PlatformStateService(organization_id=test_org_id)
        with Session(engine) as session:
            assert state1.sync_with_db_sync(session) is True

            state1.register_user_sync_db(
                session=session,
                email="cfo.persist@marginops.io",
                password="SecureFinOpsUser2026!",
                full_name="Priya Nair",
                role=UserRole.FINOPS_ADMIN,
            )
            sub_after = state1.update_subscription_sync_db(
                session=session,
                plan_id="growth",
                status="active",
                session_id="cs_live_persist_growth_01",
                amount_cents=49900,
                customer_email="cfo.persist@marginops.io",
            )
            assert sub_after["active_plan_id"] == "growth"
            assert sub_after["persisted_to_db"] is True
            session.commit()

            assert session.query(User).filter(User.email == "cfo.persist@marginops.io").count() == 1
            assert session.query(BillingSubscription).count() == 1
            assert session.query(BillingPaymentEvent).count() == 1

        # Simulate restart with fresh state instance
        state2 = PlatformStateService(organization_id=test_org_id)
        assert state2.get_user_by_email("cfo.persist@marginops.io") is None
        assert state2.get_subscription_state()["active_plan_id"] == "enterprise"

        with Session(engine) as session2:
            assert state2.sync_with_db_sync(session2) is True

        restored_user = state2.get_user_by_email("cfo.persist@marginops.io")
        assert restored_user is not None
        assert restored_user["full_name"] == "Priya Nair"
        assert restored_user["role"] == UserRole.FINOPS_ADMIN

        restored_sub = state2.get_subscription_state()
        assert restored_sub["active_plan_id"] == "growth"
        assert restored_sub["last_payment_session_id"] == "cs_live_persist_growth_01"
        assert restored_sub["persisted_to_db"] is True

        # 4. Persist an AI investigation approval decision and verify restart survival
        investigations1 = state2.get_investigations()
        assert investigations1
        target_inv = investigations1[0]
        with Session(engine) as session3:
            card = state2.decide_investigation_sync_db(
                session=session3,
                action="approve",
                investigation_id=target_inv.id,
                reviewer_email="cfo.persist@marginops.io",
                notes="Approved via PostgreSQL governance audit gate",
            )
            assert card is not None
            assert card.status.value == "approved"
            session3.commit()
            assert session3.query(InvestigationDecision).count() == 1

        state3 = PlatformStateService(organization_id=test_org_id)
        with Session(engine) as session4:
            assert state3.sync_with_db_sync(session4) is True

        restored_inv = next(
            inv
            for inv in state3.get_investigations()
            if inv.anomaly_title == target_inv.anomaly_title and inv.anomaly_type == target_inv.anomaly_type
        )
        assert restored_inv.status.value == "approved"
        assert restored_inv.approval_card is not None
        assert restored_inv.approval_card.status.value == "approved"
        assert restored_inv.approval_card.reviewed_by == "cfo.persist@marginops.io"
        assert restored_inv.approval_card.review_notes == "Approved via PostgreSQL governance audit gate"

        # 5. Persist updated monthly budget and verify Budget + ImportBatch survival across restart
        with Session(engine) as session5:
            updated_budget = state3.update_budget_sync_db(
                session=session5,
                monthly_limit_usd=Decimal("6250.00"),
                alert_threshold_percent=Decimal("85.00"),
                name="Q4 Production Budget Cap",
            )
            assert updated_budget["monthly_limit_usd"] == 6250.0
            assert updated_budget["persisted_to_db"] is True
            session5.commit()

        state4 = PlatformStateService(organization_id=test_org_id)
        with Session(engine) as session6:
            assert state4.sync_with_db_sync(session6) is True

        restored_budget = state4.get_budget_config()
        assert restored_budget["monthly_limit_usd"] == 6250.0
        assert restored_budget["alert_threshold_percent"] == 85.0
        assert restored_budget["name"] == "Q4 Production Budget Cap"
        assert restored_budget["persisted_to_db"] is True

        batches = state4.get_import_batches()
        assert len(batches) >= 1
        assert batches[0]["persisted_to_db"] is True
        assert len(batches[0]["file_hash"]) == 64
    finally:
        engine.dispose()

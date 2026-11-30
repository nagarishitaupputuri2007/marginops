"""Automated test suite verifying RAG Embeddings & Vector Retrieval (Rubric: RAG — embeddings & vector retrieval)."""
import pytest
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app
from app.services.anomaly_detection.models import AnomalySeverity, AnomalyType, DetectedAnomaly
from app.services.investigator.agent import EvidenceLedInvestigator
from app.services.investigator.rag_engine import (
    FinOpsVectorStore,
    cosine_similarity,
    finops_vector_store,
)


def test_cosine_similarity_mathematics():
    """Verifies mathematical correctness of vector cosine similarity."""
    # Identity: identical unit vectors must equal 1.0
    u = [1.0, 0.0, 0.0]
    assert cosine_similarity(u, u) == pytest.approx(1.0, rel=1e-3)

    # Orthogonal vectors must equal 0.0
    v = [0.0, 1.0, 0.0]
    assert cosine_similarity(u, v) == 0.0

    # Arbitrary vectors
    a = [1.0, 2.0, 3.0]
    b = [2.0, 4.0, 6.0]
    assert cosine_similarity(a, b) == pytest.approx(1.0, rel=1e-3)


def test_vector_store_semantic_retrieval():
    """Verifies dense vector retrieval correctly ranks relevant knowledge chunks."""
    store = FinOpsVectorStore()

    # Query for storage lifecycle rules
    matches = store.retrieve("S3 bucket storage lifecycle expiration glacier rules", top_k=2)
    assert len(matches) > 0
    top_chunk, score = matches[0]
    assert top_chunk.chunk_id == "KB-S3-003"
    assert "Storage" in top_chunk.title
    assert "S3" in top_chunk.source
    assert score > 0.3

    # Query for database idle replicas
    db_matches = store.retrieve("Orphaned RDS staging read replica running continuously", top_k=1)
    assert len(db_matches) > 0
    top_db_chunk, db_score = db_matches[0]
    assert top_db_chunk.chunk_id == "KB-RDS-005"
    assert "RDS" in top_db_chunk.title


def test_rag_api_endpoint():
    """Verifies the REST API vector retrieval endpoint /investigations/rag/retrieve."""
    client = TestClient(app)
    response = client.post(
        "/api/v1/investigations/rag/retrieve",
        json={"query": "Runaway EC2 worker cluster auto-scaling spike", "top_k": 2},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["total_retrieved"] > 0
    top = data["chunks"][0]
    assert "chunk_id" in top
    assert "similarity_score" in top
    assert top["similarity_score"] > 0.0
    assert "EC2" in top["title"] or "Compute" in top["title"]


def test_investigator_incorporates_rag_evidence():
    """Verifies that the multi-step AI Investigator grounds findings with RAG evidence."""
    import uuid
    from datetime import date
    anomaly = DetectedAnomaly(
        organization_id=uuid.uuid4(),
        title="Runaway ETL Worker Cluster Auto-scaling Spike",
        description="A poison-pill loop caused runaway EC2 worker scaling",
        severity=AnomalySeverity.CRITICAL,
        anomaly_type=AnomalyType.COMPUTE_SPIKE,
        cloud_provider="AWS",
        service_id="AmazonEC2",
        detected_date=date(2026, 8, 28),
        start_date=date(2026, 8, 28),
        actual_cost=Decimal("2676.48"),
        expected_baseline_cost=Decimal("120.00"),
        cost_impact=Decimal("2556.48"),
        z_score=4.5,
    )

    agent = EvidenceLedInvestigator()
    report = agent.investigate(anomaly)

    # Assert that RAG knowledge grounding was retrieved and attached to evidence
    rag_items = [ev for ev in report.evidence if ev.evidence_type == "rag_knowledge_grounding"]
    assert len(rag_items) == 1
    assert "RAG:" in rag_items[0].citation_ref

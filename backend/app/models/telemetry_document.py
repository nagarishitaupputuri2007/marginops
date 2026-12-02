"""MongoDB Document Schemas Modeling Embedding vs Referencing & Index Specs.

Architecture Notes:
- Embedded Documents: `TokenUsageEmbedded` and `ResourceTagEmbedded` are embedded inside
  `TelemetryEventDocument` for atomic single-read locality without $lookup joins.
- Referenced Relationships: `organization_id` and `product_feature_id` store normalized UUID
  references to PostgreSQL `organizations` and `product_features` tables.
"""
from datetime import datetime, timezone
from typing import Dict, List, Optional
from pydantic import BaseModel, Field

from app.core.mongo import TELEMETRY_COLLECTION, get_telemetry_index_models


class TokenUsageEmbedded(BaseModel):
    """Embedded sub-document capturing token metrics atomically inside each telemetry document."""
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    total_tokens: int = Field(default=0, ge=0)


class TelemetryEventDocument(BaseModel):
    """MongoDB document representation combining embedded metrics and relational references."""
    collection_name: str = TELEMETRY_COLLECTION
    event_id: str
    # Normalized Foreign References to PostgreSQL entities
    organization_id: str = Field(..., description="Referenced tenant UUID (SQL organizations.id)")
    product_feature_id: Optional[str] = Field(default=None, description="Referenced feature UUID (SQL product_features.id)")
    # Embedded Operational Sub-documents (1:1 read locality)
    tokens: Optional[TokenUsageEmbedded] = None
    attributes: Dict[str, str] = Field(default_factory=dict)
    event_type: str
    provider: Optional[str] = None
    ai_model: Optional[str] = None
    latency_ms: Optional[float] = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TelemetryAnnotationDocument(BaseModel):
    """MongoDB document schema for engineer incident annotations (`telemetry_annotations`)."""
    id: str
    organization_id: str
    service_name: str
    severity: str
    note: str
    author_email: str
    resolved: bool = False
    created_at: str
    updated_at: str


MONGO_INDEX_NAMES: List[str] = [idx.document.get("name", "") for idx in get_telemetry_index_models()]

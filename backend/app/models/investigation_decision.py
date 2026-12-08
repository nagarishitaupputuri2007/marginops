"""PostgreSQL persistence model for human governance decisions on AI investigations."""
import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Optional
from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.organization import Organization


class InvestigationDecision(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Stores durable human approval, rejection, or dismissal decisions across restarts."""

    __tablename__ = "investigation_decisions"
    __table_args__ = (
        UniqueConstraint(
            "organization_id",
            "anomaly_title",
            "anomaly_type",
            name="uq_investigation_decision_org_anomaly",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    anomaly_title: Mapped[str] = mapped_column(String(255), nullable=False)
    anomaly_type: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(50), nullable=False)
    reviewed_by: Mapped[str] = mapped_column(String(255), nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    review_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    audit_hash: Mapped[str] = mapped_column(String(128), nullable=False)

    organization: Mapped["Organization"] = relationship("Organization")

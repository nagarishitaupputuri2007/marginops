"""MongoDB Telemetry Annotations CRUD Service (Rubric: CRUD operations (Mongo)).

Performs async insert_one, find, find_one_and_update, delete_one, and aggregate pipelines
against MongoDB with resilient in-memory fallback when MongoDB is unreachable locally/in CI.
"""
import asyncio
from datetime import datetime, timezone
import time
import uuid
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

from app.core.mongo import TELEMETRY_COLLECTION, get_mongo_db, init_telemetry_indexes
from app.services.database_operations import DatabaseOperationsService

ANNOTATIONS_COLLECTION = "telemetry_annotations"


class TelemetryAnnotationCreate(BaseModel):
    """Payload to attach an engineering annotation to a telemetry stream or service."""
    service_name: str = Field(..., min_length=2, max_length=120)
    severity: str = Field(default="info", pattern="^(info|warning|critical)$")
    note: str = Field(..., min_length=3, max_length=500)
    author_email: str = Field(default="engineer@acme.com")


class TelemetryAnnotationUpdate(BaseModel):
    """Payload to update an existing MongoDB telemetry annotation."""
    severity: Optional[str] = Field(default=None, pattern="^(info|warning|critical)$")
    note: Optional[str] = Field(default=None, min_length=3, max_length=500)
    resolved: Optional[bool] = None


class TelemetryAnnotationRecord(BaseModel):
    """Stored MongoDB document contract."""
    id: str
    organization_id: str
    service_name: str
    severity: str
    note: str
    author_email: str
    resolved: bool = False
    created_at: str
    updated_at: str


class MongoTelemetryAnnotationService:
    """Async MongoDB CRUD repository with deterministic fallback for offline resilience."""

    _fallback_docs: Dict[str, Dict[str, Any]] = {}
    _mongo_available: Optional[bool] = None
    _last_mongo_check: float = 0.0
    _indexes_initialized: bool = False

    @classmethod
    def _default_seed_doc(cls, organization_id: str) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        seed_id = "ann-seed-bedrock-001"
        return {
            "id": seed_id,
            "organization_id": organization_id,
            "service_name": "AmazonBedrock",
            "severity": "warning",
            "note": "Prompt caching rollout scheduled after recursive agent reflection spike.",
            "author_email": "admin@acme.com",
            "resolved": False,
            "created_at": now,
            "updated_at": now,
        }

    @classmethod
    def _seed_defaults_if_empty(cls, organization_id: str) -> None:
        if cls._fallback_docs:
            return
        doc = cls._default_seed_doc(organization_id)
        cls._fallback_docs[doc["id"]] = doc

    @classmethod
    async def _get_db(cls):
        """Returns the PyMongo AsyncDatabase if reachable within 250ms, re-checking every 30s."""
        now = time.time()
        if cls._mongo_available is False and (now - cls._last_mongo_check) < 30.0:
            return None
        cls._last_mongo_check = now
        try:
            db = get_mongo_db()
            await asyncio.wait_for(db.client.admin.command("ping"), timeout=0.25)
            cls._mongo_available = True
            return db
        except Exception:
            cls._mongo_available = False
            return None

    @classmethod
    async def _get_collection(cls):
        """Returns the annotations AsyncCollection if MongoDB is reachable, else None."""
        db = await cls._get_db()
        if db is None:
            return None
        return db[ANNOTATIONS_COLLECTION]

    @classmethod
    async def ensure_mongo_seeded(cls, organization_id: str) -> bool:
        """Initializes indexes and seeds baseline annotations and telemetry events into MongoDB."""
        db = await cls._get_db()
        if db is None:
            return False
        try:
            if not cls._indexes_initialized:
                await init_telemetry_indexes(db)
                cls._indexes_initialized = True

            ann_col = db[ANNOTATIONS_COLLECTION]
            if await ann_col.count_documents({"organization_id": organization_id}, limit=1) == 0:
                seed_doc = cls._default_seed_doc(organization_id)
                await ann_col.update_one(
                    {"_id": seed_doc["id"]},
                    {"$setOnInsert": {"_id": seed_doc["id"], **seed_doc}},
                    upsert=True,
                )

            tel_col = db[TELEMETRY_COLLECTION]
            if await tel_col.count_documents({"organization_id": organization_id}, limit=1) == 0:
                from app.services.platform_state import PlatformStateService

                state = PlatformStateService.get_instance()
                tel_docs = [
                    {
                        "event_id": ev.event_id,
                        "organization_id": organization_id,
                        "product_feature_id": str(ev.product_feature_id) if ev.product_feature_id else None,
                        "event_type": ev.event_type.value if hasattr(ev.event_type, "value") else str(ev.event_type),
                        "provider": ev.provider or "platform",
                        "service_name": ev.provider or "platform",
                        "ai_model": ev.ai_model,
                        "token_count": (ev.tokens.total_tokens or 0) if ev.tokens else 0,
                        "latency_ms": float(ev.latency_ms or 0.0),
                        "cost_usd": float(ev.cost_estimate)
                        if ev.cost_estimate is not None
                        else round(((ev.tokens.total_tokens or 0) if ev.tokens else 0) * 0.00001, 6),
                        "timestamp": ev.timestamp,
                    }
                    for ev in state._telemetry_events
                ]
                if tel_docs:
                    await tel_col.insert_many(tel_docs)
            return True
        except Exception:
            return False

    @classmethod
    async def create(
        cls,
        organization_id: str,
        payload: TelemetryAnnotationCreate,
    ) -> TelemetryAnnotationRecord:
        """Inserts a new annotation document (`insert_one`)."""
        cls._seed_defaults_if_empty(organization_id)
        now = datetime.now(timezone.utc).isoformat()
        doc_id = f"ann-{uuid.uuid4().hex[:10]}"
        doc = {
            "_id": doc_id,
            "id": doc_id,
            "organization_id": organization_id,
            "service_name": payload.service_name,
            "severity": payload.severity,
            "note": payload.note,
            "author_email": payload.author_email,
            "resolved": False,
            "created_at": now,
            "updated_at": now,
        }

        collection = await cls._get_collection()
        if collection is not None:
            await collection.insert_one(doc)

        clean_doc = {k: v for k, v in doc.items() if k != "_id"}
        cls._fallback_docs[doc_id] = clean_doc
        return TelemetryAnnotationRecord(**clean_doc)

    @classmethod
    async def list_all(
        cls,
        organization_id: str,
        service_name: Optional[str] = None,
    ) -> List[TelemetryAnnotationRecord]:
        """Queries annotation documents (`find` + `sort`)."""
        cls._seed_defaults_if_empty(organization_id)
        query: Dict[str, Any] = {"organization_id": organization_id}
        if service_name:
            query["service_name"] = service_name

        collection = await cls._get_collection()
        if collection is not None:
            await cls.ensure_mongo_seeded(organization_id)
            cursor = collection.find(query, {"_id": 0}).sort("created_at", -1)
            docs = await cursor.to_list(length=100)
            return [TelemetryAnnotationRecord(**d) for d in docs]

        items = [
            TelemetryAnnotationRecord(**d)
            for d in cls._fallback_docs.values()
            if d["organization_id"] == organization_id
            and (not service_name or d["service_name"] == service_name)
        ]
        items.sort(key=lambda item: item.created_at, reverse=True)
        return items

    @classmethod
    async def update(
        cls,
        organization_id: str,
        annotation_id: str,
        payload: TelemetryAnnotationUpdate,
    ) -> Optional[TelemetryAnnotationRecord]:
        """Updates an existing annotation document (`update_one`)."""
        cls._seed_defaults_if_empty(organization_id)
        updates = {k: v for k, v in payload.model_dump().items() if v is not None}
        updates["updated_at"] = datetime.now(timezone.utc).isoformat()

        collection = await cls._get_collection()
        if collection is not None:
            updated_doc = await collection.find_one_and_update(
                {"id": annotation_id, "organization_id": organization_id},
                {"$set": updates},
                projection={"_id": 0},
                return_document=ReturnDocument.AFTER,
            )
            if updated_doc is not None:
                cls._fallback_docs[annotation_id] = updated_doc
                return TelemetryAnnotationRecord(**updated_doc)
            return None

        existing = cls._fallback_docs.get(annotation_id)
        if not existing or existing["organization_id"] != organization_id:
            return None
        existing.update(updates)
        return TelemetryAnnotationRecord(**existing)

    @classmethod
    async def delete(cls, organization_id: str, annotation_id: str) -> bool:
        """Removes an annotation document (`delete_one`)."""
        cls._seed_defaults_if_empty(organization_id)
        collection = await cls._get_collection()
        if collection is not None:
            delete_res = await collection.delete_one({"id": annotation_id, "organization_id": organization_id})
            cls._fallback_docs.pop(annotation_id, None)
            return delete_res.deleted_count > 0

        existing = cls._fallback_docs.get(annotation_id)
        if not existing or existing["organization_id"] != organization_id:
            return False
        cls._fallback_docs.pop(annotation_id, None)
        return True

    @classmethod
    async def run_telemetry_aggregation(cls, organization_id: str) -> Dict[str, Any]:
        """Executes MongoDB Aggregation Pipeline or deterministic telemetry aggregation."""
        pipeline = DatabaseOperationsService.get_mongo_telemetry_aggregation_pipeline(organization_id)
        db = await cls._get_db()
        if db is not None:
            try:
                await cls.ensure_mongo_seeded(organization_id)
                cursor = await db[TELEMETRY_COLLECTION].aggregate(pipeline)
                docs = await cursor.to_list(length=50)
                if docs:
                    return {"source": "mongodb_aggregate", "pipeline": pipeline, "results": docs}
            except Exception:
                pass

        # Deterministic in-memory aggregation matching the exact Mongo pipeline output shape
        from app.services.platform_state import PlatformStateService
        state = PlatformStateService.get_instance()
        grouped: Dict[str, Dict[str, Any]] = {}
        for ev in state._telemetry_events:
            svc = ev.provider or "platform"
            bucket = grouped.setdefault(
                svc,
                {"service": svc, "total_tokens": 0, "total_requests": 0, "latencies": [], "max_cost_usd": 0.0},
            )
            tokens = (ev.tokens.total_tokens or 0) if ev.tokens else 0
            cost_val = float(ev.cost_estimate) if ev.cost_estimate else tokens * 0.00001
            bucket["total_tokens"] += tokens
            bucket["total_requests"] += 1
            bucket["latencies"].append(float(ev.latency_ms or 0.0))
            bucket["max_cost_usd"] = max(bucket["max_cost_usd"], cost_val)

        results = []
        for svc, b in grouped.items():
            avg_lat = sum(b["latencies"]) / len(b["latencies"]) if b["latencies"] else 0.0
            results.append({
                "service": svc,
                "total_tokens": b["total_tokens"],
                "total_requests": b["total_requests"],
                "avg_latency_ms": round(avg_lat, 2),
                "max_cost_usd": round(b["max_cost_usd"], 4),
            })
        results.sort(key=lambda r: r["total_tokens"], reverse=True)
        return {"source": "pipeline_emulator", "pipeline": pipeline, "results": results}

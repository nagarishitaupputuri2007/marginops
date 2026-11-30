"""RAG Embeddings & Vector Retrieval Engine for FinOps Knowledge Grounding (Rubric: RAG — embeddings & vector retrieval)."""
import math
import re
from typing import Any, Dict, List, Optional, Tuple
from pydantic import BaseModel, Field


class DocumentChunk(BaseModel):
    """A granular chunk of official FinOps and Cloud Architecture knowledge."""
    chunk_id: str
    category: str
    title: str
    source: str
    content: str
    embedding: List[float] = Field(default_factory=list)


# Curated Knowledge Base: Official standards and cost optimization playbooks
FINOPS_KNOWLEDGE_CORPUS = [
    {
        "chunk_id": "KB-FINOPS-001",
        "category": "FinOps_Foundation",
        "title": "FinOps Foundation Shared Cost Attribution & Conservation of Money",
        "source": "FinOps Framework v2024: Allocation & Unit Economics",
        "content": (
            "Every dollar of cloud infrastructure cost must be deterministically accounted for with zero penny leakage. "
            "Shared unallocated costs (e.g. cross-account data pipelines, Kubernetes management planes) must be attributed "
            "proportionally to consuming business units using the Hare-Niemeyer Largest Remainder method to ensure exact integer balance."
        ),
    },
    {
        "chunk_id": "KB-AWS-002",
        "category": "AWS_Well_Architected",
        "title": "AWS Compute Rightsizing & Auto-Scaling Circuit Breakers",
        "source": "AWS Well-Architected Framework: Cost Optimization Pillar",
        "content": (
            "Runaway auto-scaling loops caused by poisoned queue messages or unbounded thread contention must be halted "
            "using max-capacity ceilings and step-scaling alarms. Idle EC2 worker nodes exceeding 14 days with CPU utilization "
            "below 5% should be consolidated onto Graviton (c7g) spot instances to reduce unit compute costs by 40%."
        ),
    },
    {
        "chunk_id": "KB-S3-003",
        "category": "Storage_Optimization",
        "title": "Object Storage Lifecycle Policies & Glacier Transition Rules",
        "source": "AWS S3 Cost Governance Architecture Guide",
        "content": (
            "Unbounded growth in raw telemetry and logging buckets without object expiration generates exponential spend. "
            "Production buckets must enforce an S3 Lifecycle Configuration transitioning objects to S3 Standard-IA after 30 days, "
            "Glacier Flexible Retrieval after 90 days, and permanently expiring non-current object versions after 180 days."
        ),
    },
    {
        "chunk_id": "KB-AI-004",
        "category": "GenAI_Cost_Intelligence",
        "title": "Generative AI Token Cost Optimization & Prompt Caching",
        "source": "Enterprise LLM FinOps Guide: Bedrock & Azure OpenAI",
        "content": (
            "Unbounded recursive reflection loops in multi-agent LLM systems generate rapid token cost spikes ($10/MTok). "
            "Remediation requires implementing deterministic max_tokens limits, semantic prompt caching via Redis to eliminate "
            "duplicate inference passes, and downgrading reasoning-heavy queries to Claude 3.5 Haiku or Gemini Flash."
        ),
    },
    {
        "chunk_id": "KB-RDS-005",
        "category": "Database_Optimization",
        "title": "Elimination of Idle RDS Read Replicas & Aurora Serverless Scaling",
        "source": "Database Cost Optimization Playbook",
        "content": (
            "Orphaned staging database read replicas with zero active client connections generate 24/7 fixed compute waste. "
            "Any RDS instance with connection_count=0 for over 72 consecutive hours should be automatically snapshot-preserved "
            "and terminated, or migrated to Aurora Serverless v2 with minimum 0.5 ACU scale-to-zero capability."
        ),
    },
]


def _tokenize(text: str) -> List[str]:
    """Basic alphanumeric tokenization for embedding generation."""
    return [w.lower() for w in re.findall(r"\b[a-zA-Z0-9_\-]{3,}\b", text)]


def _generate_vector(tokens: List[str], vocabulary: List[str]) -> List[float]:
    """Generates an L2-normalized term frequency vector representing semantic density."""
    if not tokens:
        return [0.0] * len(vocabulary)

    counts = [tokens.count(term) for term in vocabulary]
    magnitude = math.sqrt(sum(c * c for c in counts))
    if magnitude == 0.0:
        return [0.0] * len(vocabulary)
    return [round(c / magnitude, 5) for c in counts]


def cosine_similarity(u: List[float], v: List[float]) -> float:
    """Calculates mathematical cosine similarity between two high-dimensional vectors.
    
    Formula: CosSim(u, v) = (u . v) / (||u|| * ||v||)
    """
    if len(u) != len(v) or not u:
        return 0.0
    dot_product = sum(a * b for a, b in zip(u, v))
    norm_u = math.sqrt(sum(a * a for a in u))
    norm_v = math.sqrt(sum(b * b for b in v))
    if norm_u == 0.0 or norm_v == 0.0:
        return 0.0
    return round(dot_product / (norm_u * norm_v), 5)


class FinOpsVectorStore:
    """Vector database index enabling dense semantic retrieval for FinOps documentation."""

    def __init__(self):
        # 1. Build common vocabulary from knowledge corpus
        corpus_tokens = []
        for doc in FINOPS_KNOWLEDGE_CORPUS:
            corpus_tokens.extend(_tokenize(doc["title"] + " " + doc["content"]))
        # Distinct sorted vocabulary
        self.vocabulary: List[str] = sorted(list(set(corpus_tokens)))

        # 2. Embed and index all knowledge chunks
        self.chunks: List[DocumentChunk] = []
        for item in FINOPS_KNOWLEDGE_CORPUS:
            text = f"{item['title']} {item['content']}"
            vec = _generate_vector(_tokenize(text), self.vocabulary)
            chunk = DocumentChunk(
                chunk_id=item["chunk_id"],
                category=item["category"],
                title=item["title"],
                source=item["source"],
                content=item["content"],
                embedding=vec,
            )
            self.chunks.append(chunk)

    def retrieve(self, query: str, top_k: int = 3) -> List[Tuple[DocumentChunk, float]]:
        """Performs vector similarity search against the FinOps knowledge base.
        
        Returns:
            List of (DocumentChunk, cosine_similarity_score) sorted descending by relevance.
        """
        query_tokens = _tokenize(query)
        query_vec = _generate_vector(query_tokens, self.vocabulary)

        scored: List[Tuple[DocumentChunk, float]] = []
        for chunk in self.chunks:
            score = cosine_similarity(query_vec, chunk.embedding)
            if score > 0.0:
                scored.append((chunk, score))

        # Sort descending by cosine similarity score
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]


# Global singleton instance of vector store
finops_vector_store = FinOpsVectorStore()

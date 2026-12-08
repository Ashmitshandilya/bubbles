"""
Pydantic response schemas for all API endpoints.
These define the actual response structures returned by the backend.
All responses follow the pattern: {"status": "success", "<data_key>": <data>}
"""

from typing import Optional, List, Dict, Any, Literal
from pydantic import BaseModel, Field


# ============================================================================
# BASE RESPONSE WRAPPER
# ============================================================================

class SuccessResponse(BaseModel):
    """Standard success response wrapper."""
    status: Literal["success"] = "success"


# ============================================================================
# HEALTH EVENTS & EXTRACTION
# ============================================================================


# ============================================================================
# WEEKLY INSIGHTS
# ============================================================================

class InsightItem(BaseModel):
    id: Optional[str] = None  # stable, URL-safe: GET /insights/{id} resolves it
    confidence_label: Optional[str] = None  # "low" | "medium" | "high", the same word the Patterns page shows
    title: str
    description: str
    category: str
    confidence: float
    supporting_events: List[str] = Field(default_factory=list)
    actionable: bool = False
    suggested_action: Optional[str] = None


class WeeklyInsightsData(BaseModel):
    generated_at: str
    period: Dict[str, Any]
    data_quality: Dict[str, Any]
    insights: List[InsightItem] = Field(default_factory=list)
    trend: Optional[Dict[str, Any]] = None  # builder emits {period_days, event_count, top_signals...}
    disclaimer: str


class WeeklyInsightsResponse(SuccessResponse):
    insights: WeeklyInsightsData


# ============================================================================
# NUTRITION INTELLIGENCE
# ============================================================================


# ============================================================================
# CYCLE INTELLIGENCE
# ============================================================================


# ============================================================================
# INTELLIGENCE OVERVIEW (combines nutrition + cycle)
# ============================================================================


# ============================================================================
# HEALTH STATE ENGINE
# ============================================================================

class DeviationDetail(BaseModel):
    current: Optional[float] = None
    baseline: Optional[float] = None
    delta: Optional[float] = None
    percent: Optional[float] = None


class Deviations(BaseModel):
    """Keys mirror health_state_engine metrics (previously mismatched and silently dropped)."""
    sleep_hours: Optional[DeviationDetail] = None
    water_ml: Optional[DeviationDetail] = None
    activity_minutes: Optional[DeviationDetail] = None
    weight_kg: Optional[DeviationDetail] = None
    mood: Optional[DeviationDetail] = None


# Event counts keyed by event_type (sleep, hydration, mood, ...) in the window.
SignalCounts = Dict[str, int]


class DataGaps(BaseModel):
    """List of metric names that have no logged data in the current window."""
    gaps: List[str] = Field(default_factory=list)


class CorrelationItem(BaseModel):
    """A temporal correlation between two event subjects."""
    kind: str
    a: Dict[str, str]
    b: Dict[str, str]
    pair_count: int
    window_days: int
    strength: float
    interpretation: str
    id: Optional[str] = None
    confidence_label: Optional[str] = None
    source_event_ids: List[str] = Field(default_factory=list)


class Correlations(BaseModel):
    """List of temporal correlations detected in the event stream."""
    items: List[CorrelationItem] = Field(default_factory=list)


class HealthStateData(BaseModel):
    window_days: int
    event_count: int
    signal_counts: SignalCounts
    baseline: Dict[str, Any]
    deviations: Deviations
    data_gaps: DataGaps
    correlations: Correlations
    status: str
    interpretation: str


# ============================================================================
# LIVING SIGNAL MAP
# ============================================================================

class LivingSignalItem(BaseModel):
    kind: str
    label: str
    direction: Optional[str] = None
    confidence: str = "moderate"
    evidence: str = ""


class LivingSignalMapData(BaseModel):
    status: str
    observed_signal_count: int
    baseline_change_count: int
    data_gap_count: int
    signals: List[LivingSignalItem] = Field(default_factory=list)
    data_gaps: List[str] = Field(default_factory=list)
    coverage: str = "observed"
    interpretation_policy: str


class LivingSignalMapResponse(SuccessResponse):
    window_days: int
    map: LivingSignalMapData


# ============================================================================
# DAILY COMPANION
# ============================================================================

class FocusItem(BaseModel):
    area: str
    reason: str
    priority: int
    kind: str = "check_in"


class CompanionData(BaseModel):
    generated_at: str
    headline: str
    state_status: str
    focus: List[FocusItem] = Field(default_factory=list)
    learning_signals: int = 0  # number of memory candidates Bubbles is still learning about
    data_gaps: List[str] = Field(default_factory=list)
    safety_note: Optional[str] = None
    disclaimer: str


class DailyCompanionResponse(SuccessResponse):
    companion: CompanionData
    state: Optional[HealthStateData] = None


# ============================================================================
# LEARNING ENGINE / INTELLIGENCE BRIEF
# ============================================================================

class MemoryCandidate(BaseModel):
    key: str
    value: str
    confidence: float
    tier: Literal["L1", "L2", "L3", "L4"] = "L2"
    evidence_count: int = 1


class LearningAnalysis(BaseModel):
    patterns: List[str] = Field(default_factory=list)
    anomalies: List[str] = Field(default_factory=list)
    trends: List[str] = Field(default_factory=list)


class IntelligenceBriefData(BaseModel):
    generated_at: str
    window_days: Optional[int] = None
    event_count: int = 0
    analysis: Optional[LearningAnalysis] = None
    memory_candidates: List[MemoryCandidate] = Field(default_factory=list)
    uncertainty: float = 0.0
    state: Optional[HealthStateData] = None
    learning: Optional[Dict[str, Any]] = None
    companion: Optional[Dict[str, Any]] = None
    actions: Optional[List[Dict[str, Any]]] = None


class IntelligenceBriefResponse(SuccessResponse):
    brief: IntelligenceBriefData


# ============================================================================
# CHAT / AI RESPONSE
# ============================================================================


# ============================================================================
# CHAT HISTORY
# ============================================================================


# ============================================================================
# AI TELEMETRY
# ============================================================================


# ============================================================================
# MEMORY ENDPOINTS
# ============================================================================


# ============================================================================
# RAG / SEMANTIC SEARCH
# ============================================================================


# ============================================================================
# HEALTH / SYSTEM ENDPOINTS
# ============================================================================

class HealthCheckResponse(BaseModel):
    status: Literal["healthy", "degraded", "unhealthy"] = "healthy"
    version: str
    timestamp: str
    services: Dict[str, str] = Field(default_factory=dict)
    # True while the live database denies the backend some tables: Bubbles keeps working in compatibility mode.
    compat_mode: bool = False
    denied_tables: List[str] = Field(default_factory=list)


# ============================================================================
# ERROR RESPONSES (for OpenAPI documentation)
# ============================================================================



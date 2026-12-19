"""
ArthaDesk FastAPI Post-Trade Behavioral ML Microservice
"""

from __future__ import annotations

import hmac
import math
import os
from typing import Any, Dict, List, Optional, Union

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from model import (
    DISCLAIMER_TEXT,
    FEATURE_NAMES,
    ensure_model_loaded,
    predict_tilt_behavior,
    retrain_model,
)

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "https://arthadesk.vercel.app",
    "https://arthadesk.in",
    "https://arthadesk.com",
]


def _parse_allowed_origins() -> List[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return DEFAULT_ALLOWED_ORIGINS
    items = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return items or DEFAULT_ALLOWED_ORIGINS


app = FastAPI(
    title="ArthaDesk Behavioral ML Service",
    version="1.0.0",
    description="Post-trade behavioral tilt & mistake analytics (non-advisory).",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class TiltFeaturesInput(BaseModel):
    loss_streak: float = Field(0.0, ge=0.0, le=50.0)
    minutes_since_last_loss: float = Field(180.0, ge=0.0, le=10080.0)
    lot_size_ratio: float = Field(1.0, ge=0.0, le=20.0)
    daily_max_loss_used_pct: float = Field(0.0, ge=0.0, le=1000.0)
    trades_today_ratio: float = Field(0.0, ge=0.0, le=20.0)
    hour_ist: float = Field(11.0, ge=0.0, le=24.0)

    @field_validator("*", mode="after")
    @classmethod
    def _ensure_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Feature values must be finite numbers.")
        return value


class PredictRequest(BaseModel):
    features: TiltFeaturesInput
    recent_trade_vectors: Optional[List[Union[List[float], TiltFeaturesInput]]] = None

    @field_validator("recent_trade_vectors", mode="before")
    @classmethod
    def _normalize_recent_vectors(cls, value: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, list):
            raise ValueError("recent_trade_vectors must be a list of 6-float vectors or feature objects.")

        normalized: List[TiltFeaturesInput] = []
        for idx, item in enumerate(value):
            if isinstance(item, (list, tuple)):
                if len(item) != len(FEATURE_NAMES):
                    raise ValueError(
                        f"recent_trade_vectors[{idx}] must have exactly {len(FEATURE_NAMES)} values."
                    )
                mapped: Dict[str, Any] = {}
                for name, raw_num in zip(FEATURE_NAMES, item):
                    if isinstance(raw_num, bool):
                        raise ValueError(f"recent_trade_vectors[{idx}] contains invalid boolean for {name}.")
                    mapped[name] = raw_num
                normalized.append(TiltFeaturesInput(**mapped))
            elif isinstance(item, (dict, TiltFeaturesInput)):
                normalized.append(
                    item if isinstance(item, TiltFeaturesInput) else TiltFeaturesInput(**item)
                )
            else:
                raise ValueError(
                    f"recent_trade_vectors[{idx}] must be a 6-number list or TiltFeaturesInput object."
                )
        return normalized


class RetrainRow(TiltFeaturesInput):
    label: int = Field(..., ge=0, le=1)


class RetrainRequest(BaseModel):
    version_tag: str = Field("retrained-v1", min_length=1, max_length=64)
    rows: List[RetrainRow]


@app.on_event("startup")
def _startup_load_model() -> None:
    ensure_model_loaded()


@app.get("/health")
def health() -> Dict[str, Any]:
    bundle = ensure_model_loaded()
    return {
        "ok": True,
        "service": "arthadesk-ml-service",
        "model_version": str(bundle.get("version", "bootstrap-v1")),
        "disclaimer": DISCLAIMER_TEXT,
    }


@app.post("/ml/predict")
def predict(req: PredictRequest) -> Dict[str, Any]:
    feat_dict = req.features.model_dump()
    recent = (
        [
            item.model_dump() if isinstance(item, TiltFeaturesInput) else item
            for item in req.recent_trade_vectors
        ]
        if req.recent_trade_vectors
        else None
    )
    return predict_tilt_behavior(feat_dict, recent)


@app.post("/ml/retrain")
def retrain(
    req: RetrainRequest,
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
) -> Dict[str, Any]:
    expected_key = os.getenv("ML_ADMIN_KEY", "").strip()
    if not expected_key:
        raise HTTPException(
            status_code=503,
            detail="ML_ADMIN_KEY is not configured on the server.",
        )
    if not x_admin_key or not hmac.compare_digest(x_admin_key.strip(), expected_key):
        raise HTTPException(status_code=401, detail="Invalid X-Admin-Key.")

    try:
        rows = [row.model_dump() for row in req.rows]
        return retrain_model(rows, version_tag=req.version_tag)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

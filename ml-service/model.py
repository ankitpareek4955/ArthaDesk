"""
ArthaDesk Behavioral Post-Trade ML Model
Strictly non-advisory post-trade behavioral analytics & mistake auto-tagging.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

DISCLAIMER_TEXT = (
    "Post-trade behavioral risk analytics only. Not SEBI-registered investment "
    "advice, buy/sell signals, or price predictions."
)

FEATURE_NAMES: List[str] = [
    "loss_streak",
    "minutes_since_last_loss",
    "lot_size_ratio",
    "daily_max_loss_used_pct",
    "trades_today_ratio",
    "hour_ist",
]

FEATURE_LABELS: Dict[str, str] = {
    "loss_streak": "Consecutive Loss Streak",
    "minutes_since_last_loss": "Cooldown Since Last Loss (min)",
    "lot_size_ratio": "Lot Sizing vs Usual",
    "daily_max_loss_used_pct": "Daily Max Loss Utilized (%)",
    "trades_today_ratio": "Trades Today vs Cap Ratio",
    "hour_ist": "Session Hour (IST)",
}

MODEL_DIR = Path(__file__).resolve().parent / "models"
MODEL_PATH = MODEL_DIR / "tilt_model.joblib"


def _vectorize(features: Union[Dict[str, float], Sequence[float]]) -> np.ndarray:
    if isinstance(features, (list, tuple)):
        if len(features) != len(FEATURE_NAMES):
            raise ValueError(f"Expected {len(FEATURE_NAMES)} feature values, got {len(features)}.")
        return np.array([[float(v) for v in features]], dtype=np.float64)
    return np.array(
        [[float(features.get(name, 0.0)) for name in FEATURE_NAMES]],
        dtype=np.float64,
    )


def _generate_bootstrap_dataset(n_samples: int = 360) -> Tuple[np.ndarray, np.ndarray]:
    """Deterministic synthetic Indian F&O behavioral dataset for initial startup."""
    rng = np.random.default_rng(42)

    loss_streak = rng.integers(0, 6, size=n_samples).astype(np.float64)
    minutes_since_last_loss = rng.uniform(2.0, 240.0, size=n_samples)
    lot_size_ratio = np.clip(rng.normal(1.15, 0.55, size=n_samples), 0.25, 4.0)
    daily_max_loss_used_pct = rng.uniform(0.0, 145.0, size=n_samples)
    trades_today_ratio = rng.uniform(0.1, 2.0, size=n_samples)
    hour_ist = rng.uniform(9.25, 15.4, size=n_samples)

    # Underlying tilt propensity score (strictly behavioral, zero price/market signals)
    logit = (
        -3.1
        + 0.78 * loss_streak
        - 0.014 * minutes_since_last_loss
        + 1.35 * np.maximum(0.0, lot_size_ratio - 1.0)
        + 0.022 * daily_max_loss_used_pct
        + 1.45 * np.maximum(0.0, trades_today_ratio - 0.85)
        + 0.18 * np.maximum(0.0, hour_ist - 14.0)
    )
    probs = 1.0 / (1.0 + np.exp(-logit))
    y = (probs >= 0.5).astype(np.int64)

    X = np.column_stack(
        [
            loss_streak,
            minutes_since_last_loss,
            lot_size_ratio,
            daily_max_loss_used_pct,
            trades_today_ratio,
            hour_ist,
        ]
    )
    return X, y


def _build_pipeline() -> Pipeline:
    return Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, random_state=42)),
        ]
    )


def ensure_model_loaded() -> Dict[str, Any]:
    """Load persisted joblib bundle or generate deterministic bootstrap-v1 model."""
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    if MODEL_PATH.exists():
        bundle = joblib.load(MODEL_PATH)
        if (
            isinstance(bundle, dict)
            and "pipeline" in bundle
            and "version" in bundle
        ):
            return bundle

    X_boot, y_boot = _generate_bootstrap_dataset()
    pipeline = _build_pipeline()
    pipeline.fit(X_boot, y_boot)
    bundle = {
        "pipeline": pipeline,
        "version": "bootstrap-v1",
    }
    joblib.dump(bundle, MODEL_PATH)
    return bundle


_ACTIVE_BUNDLE: Dict[str, Any] = ensure_model_loaded()


def _pick_auto_mistake_tag(
    features: Dict[str, float],
    is_anomaly: bool,
    tilt_probability: float,
) -> str:
    trades_ratio = float(features.get("trades_today_ratio", 0.0))
    lot_ratio = float(features.get("lot_size_ratio", 1.0))
    loss_streak = float(features.get("loss_streak", 0.0))
    mins_since_loss = float(features.get("minutes_since_last_loss", 120.0))
    daily_loss_pct = float(features.get("daily_max_loss_used_pct", 0.0))

    if trades_ratio > 1.0:
        return "Overtrading"
    if lot_ratio >= 1.5 and (loss_streak >= 1 or daily_loss_pct >= 50.0):
        return "Revenge Sizing"
    if mins_since_loss <= 15.0 and loss_streak >= 1:
        return "FOMO Entry"
    if is_anomaly:
        return "Outlier Execution"
    if tilt_probability >= 0.65:
        return "Overtrading" if trades_ratio >= 0.85 else "Revenge Sizing"
    return "Clean Execution"


def predict_tilt_behavior(
    features: Dict[str, float],
    recent_trade_vectors: Optional[List[Union[Dict[str, float], Sequence[float]]]] = None,
) -> Dict[str, Any]:
    global _ACTIVE_BUNDLE
    pipeline: Pipeline = _ACTIVE_BUNDLE["pipeline"]
    model_version: str = str(_ACTIVE_BUNDLE.get("version", "bootstrap-v1"))

    x_vec = _vectorize(features)
    tilt_prob = float(pipeline.predict_proba(x_vec)[0][1])
    tilt_prob = max(0.0, min(1.0, round(tilt_prob, 4)))

    if tilt_prob >= 0.65:
        risk_level = "High"
    elif tilt_prob >= 0.35:
        risk_level = "Moderate"
    else:
        risk_level = "Low"

    # Optional IsolationForest behavioral anomaly check when >= 15 recent vectors provided
    is_anomaly = False
    anomaly_evaluated = False
    if recent_trade_vectors and len(recent_trade_vectors) >= 15:
        hist_matrix = np.vstack([_vectorize(row) for row in recent_trade_vectors])
        iso = IsolationForest(contamination=0.15, random_state=42)
        iso.fit(hist_matrix)
        is_anomaly = int(iso.predict(x_vec)[0]) == -1
        anomaly_evaluated = True

    # Top 3 standardized drivers from LogisticRegression coefficients * standardized feature
    scaler: StandardScaler = pipeline.named_steps["scaler"]
    clf: LogisticRegression = pipeline.named_steps["clf"]
    x_scaled = scaler.transform(x_vec)[0]
    coefs = clf.coef_[0]

    contributions: List[Tuple[str, float, float]] = []
    for idx, name in enumerate(FEATURE_NAMES):
        impact = float(x_scaled[idx] * coefs[idx])
        contributions.append((name, impact, float(features.get(name, 0.0))))

    contributions.sort(key=lambda item: abs(item[1]), reverse=True)
    top_drivers = [
        {
            "feature": name,
            "label": FEATURE_LABELS.get(name, name),
            "value": round(val, 2),
            "impact": round(imp, 4),
            "direction": "increases_risk" if imp >= 0 else "reduces_risk",
        }
        for name, imp, val in contributions[:3]
    ]

    auto_mistake_tag = _pick_auto_mistake_tag(features, is_anomaly, tilt_prob)

    return {
        "tilt_probability": tilt_prob,
        "risk_level": risk_level,
        "auto_mistake_tag": auto_mistake_tag,
        "is_behavioral_anomaly": is_anomaly,
        "anomaly_evaluated": anomaly_evaluated,
        "top_drivers": top_drivers,
        "model_version": model_version,
        "disclaimer": DISCLAIMER_TEXT,
    }


def retrain_model(
    rows: List[Dict[str, Any]],
    version_tag: str = "retrained-v1",
) -> Dict[str, Any]:
    global _ACTIVE_BUNDLE

    if len(rows) < 40:
        raise ValueError(
            f"Retraining requires at least 40 labeled rows (received {len(rows)})."
        )

    X_list: List[np.ndarray] = []
    y_list: List[int] = []

    for r in rows:
        label = int(r["label"])
        if label not in (0, 1):
            raise ValueError("Every row label must be 0 or 1.")
        X_list.append(_vectorize(r)[0])
        y_list.append(label)

    X = np.array(X_list, dtype=np.float64)
    y = np.array(y_list, dtype=np.int64)

    n_pos = int(np.sum(y == 1))
    n_neg = int(np.sum(y == 0))
    if n_pos < 5 or n_neg < 5:
        raise ValueError(
            f"Retraining requires at least 5 samples per class (got class0={n_neg}, class1={n_pos})."
        )

    X_train, X_val, y_train, y_val = train_test_split(
        X, y, test_size=0.25, random_state=42, stratify=y
    )

    eval_pipe = _build_pipeline()
    eval_pipe.fit(X_train, y_train)
    val_preds = eval_pipe.predict(X_val)
    val_probs = eval_pipe.predict_proba(X_val)[:, 1]
    acc = float(accuracy_score(y_val, val_preds))
    auc = float(roc_auc_score(y_val, val_probs))

    # Fit production pipeline on all validated samples
    final_pipe = _build_pipeline()
    final_pipe.fit(X, y)

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    clean_version = version_tag.strip() or "retrained-v1"
    bundle = {
        "pipeline": final_pipe,
        "version": clean_version,
    }
    joblib.dump(bundle, MODEL_PATH)
    _ACTIVE_BUNDLE = bundle

    return {
        "ok": True,
        "model_version": clean_version,
        "samples_total": len(rows),
        "accuracy": round(acc, 4),
        "roc_auc": round(auc, 4),
        "disclaimer": DISCLAIMER_TEXT,
    }

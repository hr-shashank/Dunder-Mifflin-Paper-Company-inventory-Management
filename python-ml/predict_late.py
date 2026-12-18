import json
import math
import sys

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

FEATURES = ("routeDistanceKm", "quantity", "plannedLeadHours")
MIN_CLASS_SAMPLES = 5
MAX_RECORDS = 5000


def validate_features(value):
    if not isinstance(value, dict) or set(value) != set(FEATURES):
        raise ValueError(f"features must contain exactly: {', '.join(FEATURES)}")

    values = []
    bounds = {
        "routeDistanceKm": (0, 40000),
        "quantity": (0.01, 1_000_000_000),
        "plannedLeadHours": (0.01, 87600)
    }
    for name in FEATURES:
        feature = value[name]
        if isinstance(feature, bool) or not isinstance(feature, (int, float)):
            raise ValueError(f"{name} must be a number")
        if not math.isfinite(feature):
            raise ValueError(f"{name} must be finite")
        minimum, maximum = bounds[name]
        if not minimum <= feature <= maximum:
            raise ValueError(f"{name} is outside the supported range")
        values.append(float(feature))
    return values


def validate_payload(payload):
    if not isinstance(payload, dict) or set(payload) != {"training", "shipments"}:
        raise ValueError("payload must contain training and shipments")

    training = payload["training"]
    shipments = payload["shipments"]
    if not isinstance(training, list) or not isinstance(shipments, list):
        raise ValueError("training and shipments must be lists")
    if len(training) > MAX_RECORDS or len(shipments) > MAX_RECORDS:
        raise ValueError("record limit exceeded")

    training_features = []
    labels = []
    for record in training:
        if not isinstance(record, dict) or set(record) != {"features", "late"}:
            raise ValueError("each training record must contain features and late")
        if not isinstance(record["late"], bool):
            raise ValueError("training labels must be boolean")
        training_features.append(validate_features(record["features"]))
        labels.append(int(record["late"]))

    current_features = []
    shipment_ids = []
    for record in shipments:
        if not isinstance(record, dict) or set(record) != {"shipmentId", "features"}:
            raise ValueError("each shipment must contain shipmentId and features")
        if not isinstance(record["shipmentId"], str) or not record["shipmentId"]:
            raise ValueError("shipmentId must be a non-empty string")
        shipment_ids.append(record["shipmentId"])
        current_features.append(validate_features(record["features"]))

    return training_features, labels, shipment_ids, current_features


def predict(payload):
    training_features, labels, shipment_ids, current_features = validate_payload(payload)
    class_counts = {str(label): labels.count(label) for label in (0, 1)}
    if min(class_counts.values()) < MIN_CLASS_SAMPLES:
        return {
            "status": "insufficient_data",
            "reason": f"Need at least {MIN_CLASS_SAMPLES} on-time and {MIN_CLASS_SAMPLES} late completed shipments.",
            "trainingSamples": len(labels),
            "classCounts": class_counts,
            "predictions": []
        }
    if not current_features:
        return {
            "status": "validated",
            "trainingSamples": len(labels),
            "classCounts": class_counts,
            "validation": None,
            "predictions": []
        }

    features = np.asarray(training_features, dtype=float)
    target = np.asarray(labels, dtype=int)
    folds = min(5, min(class_counts.values()))
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000, random_state=42))
    validation_probabilities = cross_val_predict(
        model,
        features,
        target,
        cv=StratifiedKFold(n_splits=folds, shuffle=True, random_state=42),
        method="predict_proba"
    )[:, 1]
    validation = {
        "folds": folds,
        "accuracy": round(float(accuracy_score(target, validation_probabilities >= 0.5)), 4),
        "rocAuc": round(float(roc_auc_score(target, validation_probabilities)), 4),
        "brierScore": round(float(brier_score_loss(target, validation_probabilities)), 4)
    }
    if validation["rocAuc"] < 0.55:
        return {
            "status": "validation_failed",
            "reason": "Cross-validation did not show sufficient separation to use late-delivery predictions.",
            "trainingSamples": len(labels),
            "classCounts": class_counts,
            "validation": validation,
            "predictions": []
        }

    model.fit(features, target)
    probabilities = model.predict_proba(np.asarray(current_features, dtype=float))[:, 1]
    return {
        "status": "validated",
        "trainingSamples": len(labels),
        "classCounts": class_counts,
        "validation": validation,
        "predictions": [
            {"shipmentId": shipment_id, "lateProbability": round(float(probability), 4)}
            for shipment_id, probability in zip(shipment_ids, probabilities)
        ]
    }


def main():
    try:
        payload = json.load(sys.stdin)
        result = predict(payload)
        print(json.dumps(result, allow_nan=False))
    except (ValueError, json.JSONDecodeError) as error:
        print(json.dumps({"status": "invalid_input", "reason": str(error)}))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

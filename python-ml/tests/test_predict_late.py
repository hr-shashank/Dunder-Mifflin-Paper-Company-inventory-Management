import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from predict_late import predict, validate_features


def features(distance, quantity, lead_hours):
    return {
        "routeDistanceKm": distance,
        "quantity": quantity,
        "plannedLeadHours": lead_hours
    }


class LatePredictionTests(unittest.TestCase):
    def test_requires_both_labeled_outcomes_before_training(self):
        result = predict({
            "training": [
                {"features": features(20, 100, 72), "late": False}
                for _ in range(12)
            ],
            "shipments": [{"shipmentId": "S-1", "features": features(50, 200, 48)}]
        })

        self.assertEqual(result["status"], "insufficient_data")
        self.assertEqual(result["predictions"], [])

    def test_cross_validates_and_predicts_when_real_labeled_classes_are_sufficient(self):
        training = []
        for index in range(30):
            late = index >= 15
            training.append({
                "features": features(
                    900 if late else 100,
                    400 if late else 100,
                    24 if late else 120
                ),
                "late": late
            })

        result = predict({
            "training": training,
            "shipments": [{"shipmentId": "S-2", "features": features(900, 400, 24)}]
        })

        self.assertEqual(result["status"], "validated")
        self.assertEqual(result["validation"]["folds"], 5)
        self.assertEqual(result["predictions"][0]["shipmentId"], "S-2")
        self.assertGreater(result["predictions"][0]["lateProbability"], 0.5)

    def test_rejects_non_finite_features(self):
        with self.assertRaises(ValueError):
            validate_features(features(float("nan"), 100, 72))


if __name__ == "__main__":
    unittest.main()

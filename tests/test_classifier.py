from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from app import create_app
from classifier import (
    RAW_BYTES,
    WEIGHTS,
    extract_features,
    model_metadata,
    predict,
)


ROOT = Path(__file__).resolve().parents[1]


def load_bundled_samples():
    text = (ROOT / "static" / "samples.js").read_text(encoding="utf-8")
    payload = text.split("window.MNIST_SAMPLES =", 1)[1].strip().removesuffix(";")
    return json.loads(payload)


def test_weight_expansion_uses_int64_and_wraps():
    assert len(RAW_BYTES) == 57
    assert WEIGHTS.shape == (10, 57)
    assert WEIGHTS.dtype == np.int64
    stats = model_metadata()["weightStats"]
    assert stats == {"negative": 262, "positive": 270, "zero": 38}
    # 64**11 is a multiple of 2**64, so that whole column wraps to zero.
    assert RAW_BYTES.index(b"@") == 54
    assert np.all(WEIGHTS[:, 54] == 0)


def test_feature_shape_and_zero_image():
    features = extract_features(np.zeros((28, 28), dtype=float))
    assert features.shape == (57,)
    assert features.dtype == np.float64
    assert np.array_equal(features, np.zeros(57))


def test_validation_rejects_wrong_shape_and_range():
    with pytest.raises(ValueError, match="784 values"):
        extract_features(np.zeros((20, 20)))
    with pytest.raises(ValueError, match="0..1"):
        extract_features(np.full((28, 28), 255.0))
    with pytest.raises(ValueError, match="NaN"):
        extract_features(np.full((28, 28), np.nan))


@pytest.mark.parametrize("sample", load_bundled_samples(), ids=lambda s: f"digit-{s['digit']}")
def test_all_bundled_mnist_samples_are_classified_correctly(sample):
    pixels = np.asarray(sample["pixels"], dtype=np.float64).reshape(28, 28) / 255.0
    result = predict(pixels)
    assert result["prediction"] == sample["digit"]
    assert len(result["scores"]) == 10
    assert len(result["features"]) == 57
    assert 0.0 < result["separation"] <= 1.0
    assert result["scores"][result["prediction"]] == min(result["scores"])


def test_http_api_and_index():
    app = create_app()
    client = app.test_client()

    response = client.get("/")
    assert response.status_code == 200
    assert "手写识别实验台" in response.get_data(as_text=True)

    health = client.get("/api/health").get_json()
    assert health == {"ok": True, "model": "tiny-mnist-57", "dtype": "int64"}

    meta = client.get("/api/model").get_json()
    assert meta["rawLength"] == 57
    assert meta["weightShape"] == [10, 57]
    assert len(meta["weightSigns"]) == 10

    sample = load_bundled_samples()[-1]
    pixels = [value / 255.0 for value in sample["pixels"]]
    result = client.post("/api/predict", json={"pixels": pixels})
    assert result.status_code == 200
    assert result.get_json()["prediction"] == sample["digit"]


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({}, "pixels array"),
        ({"pixels": [0] * 783}, "exactly 784"),
        ({"pixels": [2] * 784}, "0..1"),
    ],
)
def test_http_api_validation(payload, message):
    client = create_app().test_client()
    response = client.post("/api/predict", json=payload)
    assert response.status_code == 400
    assert message in response.get_json()["error"]


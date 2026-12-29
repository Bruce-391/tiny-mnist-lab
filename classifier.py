"""The 57-byte MNIST classifier, expressed as ordinary NumPy operations.

The original one-liner relies on two NumPy behaviours that deserve to be
explicit here:

* ``c_[11:21]`` uses the platform default integer.  On the author's 64-bit
  runtime that is ``int64``.  Windows NumPy instead defaults to ``int32``, so
  the weights are constructed with an explicit ``int64`` below.
* The large integer powers intentionally wrap around modulo 2**64.  Those
  signed residues are the model's weights.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import numpy as np


RAW_BYTES = (
    b"+0GZe1hI-YUmra./_J&UyWxx=xq3f"
    b"+2_e|#p&fw&0 &SsG-R.b%]Ho@9P"
)
EXPONENTS = np.arange(11, 21, dtype=np.int64)


def _build_weights() -> np.ndarray:
    """Expand the 57 seed bytes into the 10 x 57 int64 weight matrix."""
    bases = np.array([*RAW_BYTES], dtype=np.int64)
    return bases ** EXPONENTS[:, None]


WEIGHTS = _build_weights()


def validate_image(image: Any) -> np.ndarray:
    """Return a validated, contiguous 28 x 28 float64 MNIST image."""
    array = np.asarray(image, dtype=np.float64)
    if array.shape == (784,):
        array = array.reshape(28, 28)
    if array.shape != (28, 28):
        raise ValueError("X must contain either 784 values or a 28x28 matrix")
    if not np.isfinite(array).all():
        raise ValueError("X contains NaN or infinite values")
    if array.min() < -1e-9 or array.max() > 1.000001:
        raise ValueError("X values must be normalised to the range 0..1")
    return np.ascontiguousarray(np.clip(array, 0.0, 1.0), dtype=np.float64)


def extract_features(image: np.ndarray) -> np.ndarray:
    """Run X * gradient(gradient(X)) -> irfftn -> first 57 flattened values."""
    x = validate_image(image)
    d = np.gradient
    mixed = np.fft.irfftn(x * d(d(x))).T[:, :3]
    return np.asarray(mixed.flat[:57], dtype=np.float64).copy()


@lru_cache(maxsize=1)
def model_metadata() -> dict[str, Any]:
    """Serializable facts used by the visual inspector."""
    negative = int(np.count_nonzero(WEIGHTS < 0))
    positive = int(np.count_nonzero(WEIGHTS > 0))
    zero = int(np.count_nonzero(WEIGHTS == 0))
    return {
        "recipe": "p = argmin(W @ f)",
        "raw": RAW_BYTES.decode("ascii"),
        "rawLength": len(RAW_BYTES),
        "byteValues": [int(value) for value in RAW_BYTES],
        "exponents": [int(value) for value in EXPONENTS],
        "weightShape": list(WEIGHTS.shape),
        "weightStats": {"negative": negative, "positive": positive, "zero": zero},
        "weightSigns": np.sign(WEIGHTS).astype(int).tolist(),
        "featureCount": 57,
        "digitCount": 10,
        "dtype": "int64",
    }


def predict(image: Any) -> dict[str, Any]:
    """Classify one normalised MNIST image and return inspectable internals."""
    features = extract_features(image)
    scores = np.asarray(WEIGHTS, dtype=np.float64) @ features
    order = np.argsort(scores)
    prediction = int(order[0])

    # The raw scores are huge wrapped integers dotted with small floats.  They
    # have no probabilistic meaning.  For charts, centre them and divide by the
    # largest magnitude; the ordering (and therefore argmin) is unchanged.
    centred = scores - np.mean(scores)
    scale = float(np.max(np.abs(centred)))
    if scale == 0.0:
        relative = np.zeros_like(scores)
    else:
        relative = centred / scale

    score_range = float(np.max(scores) - np.min(scores))
    separation = (
        float((scores[order[1]] - scores[order[0]]) / score_range)
        if score_range > 0.0
        else 0.0
    )

    # Feature bars are only a visual aid; expose their shared range too.
    feature_scale = float(np.max(np.abs(features)))
    normalised_features = (
        features / feature_scale if feature_scale > 0.0 else np.zeros_like(features)
    )

    return {
        "prediction": prediction,
        "runnerUp": int(order[1]),
        "scores": [float(value) for value in scores],
        "relativeScores": [float(value) for value in relative],
        "separation": separation,
        "features": [float(value) for value in features],
        "normalisedFeatures": [float(value) for value in normalised_features],
        "winner": prediction,
        "minScore": float(scores[order[0]]),
        "maxScore": float(scores[order[-1]]),
    }


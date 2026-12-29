"""Local web server for the 57-byte MNIST classifier demo."""

from __future__ import annotations

import os
import threading
import webbrowser

from flask import Flask, jsonify, render_template, request

from classifier import model_metadata, predict


def create_app() -> Flask:
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 128 * 1024
    app.json.ensure_ascii = False

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "model": "tiny-mnist-57", "dtype": "int64"})

    @app.get("/api/model")
    def model():
        return jsonify(model_metadata())

    @app.post("/api/predict")
    def run_prediction():
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict) or "pixels" not in payload:
            return jsonify({"error": "Request body must be JSON containing a pixels array."}), 400

        pixels = payload["pixels"]
        if not isinstance(pixels, list) or len(pixels) != 784:
            return jsonify({"error": "pixels must be an array of exactly 784 numbers."}), 400

        try:
            result = predict(pixels)
        except (TypeError, ValueError) as exc:
            return jsonify({"error": str(exc)}), 400
        return jsonify(result)

    return app


app = create_app()


def _open_browser(url: str) -> None:
    try:
        webbrowser.open(url)
    except Exception:
        # Opening a browser is a convenience; the server remains usable if it fails.
        pass


if __name__ == "__main__":
    host = os.environ.get("TINY_MNIST_HOST", "127.0.0.1")
    port = int(os.environ.get("TINY_MNIST_PORT", "5057"))
    url = f"http://{host}:{port}"
    if os.environ.get("TINY_MNIST_NO_BROWSER") != "1":
        threading.Timer(0.8, _open_browser, args=(url,)).start()
    print(f"\n  57-byte MNIST Lab is running at {url}\n")
    app.run(host=host, port=port, debug=False, use_reloader=False)


(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const INK = "#17131f";
  const DEMO_ORDER = [8, 7, 5, 6, 2, 3, 0, 1, 4, 9];

  const drawCanvas = $("drawCanvas");
  const drawCtx = drawCanvas.getContext("2d", { willReadFrequently: true });
  const pixelCanvas = $("pixelCanvas");
  const pixelCtx = pixelCanvas.getContext("2d");
  const featureCanvas = $("featureChart");
  const weightCanvas = $("weightCanvas");
  const canvasWrap = $("canvasWrap");
  const scoreChart = $("scoreChart");
  const sampleButtons = $("sampleButtons");
  const demoButton = $("demoButton");

  const samples = Array.isArray(window.MNIST_SAMPLES) ? window.MNIST_SAMPLES : [];
  const samplesByDigit = new Map(samples.map((sample) => [sample.digit, sample]));

  const state = {
    mode: "empty", // empty | sample | drawing
    activeSample: null,
    brush: 36,
    strokeActive: false,
    lastPoint: null,
    snapshots: [],
    liveTimer: null,
    requestId: 0,
    demoActive: false,
    demoTimer: null,
    demoIndex: 0,
    codeTab: "compact",
    metaLoaded: false,
    hasPrediction: false,
  };

  const scoreCols = [];

  function setServiceStatus(text, online = true) {
    $("serviceStatus").textContent = text;
    const pill = document.querySelector(".runtime-pill i");
    if (pill) {
      pill.style.background = online ? "#45b968" : "#f1a43a";
      pill.style.boxShadow = online
        ? "0 0 0 3px rgba(69,185,104,.14)"
        : "0 0 0 3px rgba(241,164,58,.16)";
    }
  }

  function scientific(value) {
    if (!Number.isFinite(value)) return "—";
    if (value === 0) return "0";
    return value.toExponential(2).replace("e+", "e");
  }

  function resetMainCanvas() {
    drawCtx.save();
    drawCtx.setTransform(1, 0, 0, 1, 0, 0);
    drawCtx.globalCompositeOperation = "source-over";
    drawCtx.fillStyle = "#ffffff";
    drawCtx.fillRect(0, 0, drawCanvas.width, drawCanvas.height);
    drawCtx.restore();
    state.snapshots = [];
    updateUndoButton();
  }

  function updateUndoButton() {
    $("undoBtn").disabled = state.snapshots.length === 0 || state.strokeActive;
  }

  function setCanvasHint(visible) {
    canvasWrap.classList.toggle("has-ink", !visible);
  }

  function setInputNote(text) {
    const note = $("inputModeNote");
    note.replaceChildren();
    const dot = document.createElement("span");
    note.append(dot, document.createTextNode(text));
  }

  function clearPixelCanvas() {
    pixelCtx.fillStyle = "#ffffff";
    pixelCtx.fillRect(0, 0, pixelCanvas.width, pixelCanvas.height);
    pixelCanvas.setAttribute("aria-label", "空白的手写像素输入");
  }

  function createScoreColumns() {
    scoreChart.replaceChildren();
    for (let digit = 0; digit < 10; digit += 1) {
      const col = document.createElement("div");
      col.className = "score-col";
      col.dataset.digit = String(digit);
      col.title = `数字 ${digit}：等待输入`;

      const zone = document.createElement("div");
      zone.className = "score-zone";
      const bar = document.createElement("div");
      bar.className = "score-bar is-empty";
      bar.style.height = "4px";
      zone.append(bar);

      const label = document.createElement("div");
      label.className = "score-digit";
      const labelText = document.createElement("span");
      labelText.textContent = String(digit);
      label.append(labelText);

      col.append(zone, label);
      scoreChart.append(col);
      scoreCols.push({ col, bar });
    }
  }

  function resetScoreChart() {
    for (let digit = 0; digit < scoreCols.length; digit += 1) {
      const { col, bar } = scoreCols[digit];
      col.classList.remove("is-winner");
      col.title = `数字 ${digit}：等待输入`;
      bar.className = "score-bar is-empty";
      bar.style.height = "4px";
    }
  }

  function clearFeatureChart() {
    const ctx = featureCanvas.getContext("2d");
    ctx.clearRect(0, 0, featureCanvas.width, featureCanvas.height);
    $("featureEmpty").classList.remove("is-hidden");
  }

  function drawFeatureChart(values) {
    if (!Array.isArray(values) || values.length !== 57) {
      clearFeatureChart();
      return;
    }
    $("featureEmpty").classList.add("is-hidden");
    const ctx = featureCanvas.getContext("2d");
    const w = featureCanvas.width;
    const h = featureCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const padX = 24;
    const top = 20;
    const bottom = 28;
    const mid = (h - top - bottom) / 2 + top;
    const maxBar = (h - top - bottom) * 0.44;
    const plotW = w - padX * 2;
    const step = plotW / values.length;
    const barW = Math.max(4, step * 0.58);

    ctx.save();
    ctx.strokeStyle = "rgba(24, 20, 31, 0.24)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(padX - 8, mid + 0.5);
    ctx.lineTo(w - padX + 8, mid + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    for (let i = 0; i < values.length; i += 1) {
      const value = Math.max(-1, Math.min(1, values[i] || 0));
      const height = Math.max(1.5, Math.abs(value) * maxBar);
      const x = padX + i * step + (step - barW) / 2;
      const y = value >= 0 ? mid - height : mid;

      const gradient = ctx.createLinearGradient(0, mid - maxBar, 0, mid + maxBar);
      gradient.addColorStop(0, "#7d2fe0");
      gradient.addColorStop(0.49, "#b179f5");
      gradient.addColorStop(0.51, "#6b98ee");
      gradient.addColorStop(1, "#2457c5");
      ctx.fillStyle = gradient;
      ctx.globalAlpha = value === 0 ? 0.25 : 0.9;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, height, Math.min(3, barW / 2));
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = "#8d8693";
    ctx.font = '600 10px "Cascadia Code", Consolas, monospace';
    ctx.textBaseline = "top";
    ctx.fillText("f[0]", padX, h - 18);
    ctx.textAlign = "right";
    ctx.fillText("f[56]", w - padX, h - 18);
    ctx.textAlign = "left";
    ctx.fillText("+max", padX, 4);
    ctx.restore();
  }

  function updateScoreChart(result) {
    const relative = result.relativeScores;
    const raw = result.scores;
    for (let digit = 0; digit < scoreCols.length; digit += 1) {
      const { col, bar } = scoreCols[digit];
      const value = Number(relative[digit] || 0);
      const height = Math.max(3, Math.min(43, Math.abs(value) * 43));
      const winner = digit === result.prediction;
      col.classList.toggle("is-winner", winner);
      col.title = `数字 ${digit}：原始得分 ${scientific(raw[digit])}${winner ? "（最低，获胜）" : ""}`;
      bar.className = `score-bar ${value >= 0 ? "is-positive" : "is-negative"}${winner ? " is-winner" : ""}`;
      bar.style.height = `${height}%`;
    }
  }

  function clearPredictionVisuals() {
    state.hasPrediction = false;
    $("predictionDigit").textContent = "—";
    $("predictionDigit").classList.add("is-blank");
    $("predictionCaption").textContent = "等待笔画或选择一个样本";
    $("separationValue").textContent = "—";
    $("runnerUpValue").textContent = "—";
    $("resultStatus").textContent = "每个类别都计算 57 个特征的点积，最低者获胜。";
    resetScoreChart();
    clearFeatureChart();
  }

  function renderPrediction(result) {
    state.hasPrediction = true;
    const digit = Number(result.prediction);
    const runnerUp = Number(result.runnerUp);
    const separation = Math.max(0, Math.min(1, Number(result.separation) || 0));
    const digitEl = $("predictionDigit");

    digitEl.textContent = String(digit);
    digitEl.classList.remove("is-blank", "pop");
    // Restart the pop animation on every new answer.
    void digitEl.offsetWidth;
    digitEl.classList.add("pop");

    $("predictionCaption").textContent = `模型预测：数字 ${digit}`;
    $("separationValue").textContent = `${(separation * 100).toFixed(1)}%`;
    $("runnerUpValue").textContent = `数字 ${runnerUp}`;
    $("resultStatus").textContent =
      `W @ f 的最小项是 ${digit}；它比第二低的 ${runnerUp} 少 ${(separation * 100).toFixed(1)}% 的分数跨度。`;

    updateScoreChart(result);
    drawFeatureChart(result.normalisedFeatures || result.features);
    drawCanvas.setAttribute(
      "aria-label",
      `手写数字画布；当前输入被识别为 ${digit}。可用鼠标或触控继续修改。`,
    );
  }

  async function requestPrediction(pixels) {
    const requestId = ++state.requestId;
    $("resultStatus").textContent = "正在计算 57 个特征的 10 个点积…";

    try {
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixels }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || `HTTP ${response.status}`);
      }
      if (requestId !== state.requestId) return;
      renderPrediction(payload);
    } catch (error) {
      if (requestId !== state.requestId) return;
      state.hasPrediction = false;
      $("predictionDigit").textContent = "!";
      $("predictionDigit").classList.add("is-blank");
      $("predictionCaption").textContent = "分类服务暂时没有响应";
      $("resultStatus").textContent = "请确认 python app.py 仍在运行，然后重新绘制或选择样本。";
      setServiceStatus("本地服务离线", false);
      console.error("Prediction failed:", error);
    }
  }

  function renderPixelsAsDisplay(pixels, targetCtx, width, height, smooth = false) {
    const off = document.createElement("canvas");
    off.width = 28;
    off.height = 28;
    const offCtx = off.getContext("2d");
    const image = offCtx.createImageData(28, 28);
    for (let i = 0; i < 784; i += 1) {
      const displayValue = Math.round(255 - 255 * Number(pixels[i] || 0));
      const offset = i * 4;
      image.data[offset] = displayValue;
      image.data[offset + 1] = displayValue;
      image.data[offset + 2] = displayValue;
      image.data[offset + 3] = 255;
    }
    offCtx.putImageData(image, 0, 0);
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = smooth;
    targetCtx.imageSmoothingQuality = "high";
    targetCtx.clearRect(0, 0, width, height);
    targetCtx.drawImage(off, 0, 0, width, height);
    targetCtx.restore();
  }

  function renderPixelPreview(pixels) {
    renderPixelsAsDisplay(pixels, pixelCtx, pixelCanvas.width, pixelCanvas.height, false);
    const inkPixels = pixels.reduce((count, value) => count + (value > 0.08 ? 1 : 0), 0);
    pixelCanvas.setAttribute(
      "aria-label",
      `规范化后的 28 乘 28 输入，其中 ${inkPixels} 个像素大于 0.08`,
    );
  }

  function drawSampleOnMain(pixels) {
    renderPixelsAsDisplay(pixels, drawCtx, drawCanvas.width, drawCanvas.height, true);
  }

  function updateActiveSample(digit) {
    sampleButtons.querySelectorAll(".sample-chip").forEach((button) => {
      button.classList.toggle("is-active", Number(button.dataset.digit) === digit);
    });
  }

  async function selectSample(digit, options = {}) {
    const sample = samplesByDigit.get(Number(digit));
    if (!sample) return;
    if (options.manual) stopDemo();

    state.mode = "sample";
    state.activeSample = Number(digit);
    state.snapshots = [];
    updateUndoButton();
    drawSampleOnMain(sample.pixels);
    setCanvasHint(false);
    renderPixelPreview(sample.pixels);
    updateActiveSample(Number(digit));
    setInputNote(`当前为 MNIST 测试样本 #${sample.testIndex} · 标签 ${digit}；直接在画布书写即可替换`);
    drawCanvas.setAttribute("aria-label", `显示 MNIST 测试样本数字 ${digit}；可直接在画布上重新书写`);

    if (options.fromDemo) {
      canvasWrap.animate(
        [
          { transform: "scale(.992)", opacity: 0.72 },
          { transform: "scale(1)", opacity: 1 },
        ],
        { duration: 330, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
    await requestPrediction(sample.pixels.map((value) => value / 255));
  }

  /**
   * Convert black-on-white drawing strokes to MNIST's bright-on-dark convention:
   * crop ink, preserve aspect ratio inside a 20x20 box, centre the ink, invert,
   * and downsample into a 28x28 float array in [0, 1].
   */
  function preprocessDrawing() {
    const width = drawCanvas.width;
    const height = drawCanvas.height;
    const source = drawCtx.getImageData(0, 0, width, height);
    const inverted = new ImageData(width, height);
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let anyInk = false;

    for (let i = 0; i < source.data.length; i += 4) {
      const r = source.data[i];
      const g = source.data[i + 1];
      const b = source.data[i + 2];
      const luminance = Math.round((r * 77 + g * 150 + b * 29) / 256);
      const ink = Math.max(0, Math.min(255, 255 - luminance));
      inverted.data[i] = ink;
      inverted.data[i + 1] = ink;
      inverted.data[i + 2] = ink;
      inverted.data[i + 3] = 255;

      if (ink > 14) {
        const pixelIndex = i / 4;
        const x = pixelIndex % width;
        const y = Math.floor(pixelIndex / width);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        anyInk = true;
      }
    }

    if (!anyInk || maxX < minX || maxY < minY) return null;

    const pad = 3;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(width - 1, maxX + pad);
    maxY = Math.min(height - 1, maxY + pad);
    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;

    const invertedCanvas = document.createElement("canvas");
    invertedCanvas.width = width;
    invertedCanvas.height = height;
    invertedCanvas.getContext("2d").putImageData(inverted, 0, 0);

    const reduced = document.createElement("canvas");
    reduced.width = 28;
    reduced.height = 28;
    const reducedCtx = reduced.getContext("2d", { willReadFrequently: true });
    const scale = 20 / Math.max(boxW, boxH);
    const drawW = boxW * scale;
    const drawH = boxH * scale;
    let drawX = (28 - drawW) / 2;
    let drawY = (28 - drawH) / 2;

    const paint = () => {
      reducedCtx.save();
      reducedCtx.fillStyle = "#000";
      reducedCtx.fillRect(0, 0, 28, 28);
      reducedCtx.imageSmoothingEnabled = true;
      reducedCtx.imageSmoothingQuality = "high";
      reducedCtx.drawImage(
        invertedCanvas,
        minX,
        minY,
        boxW,
        boxH,
        drawX,
        drawY,
        drawW,
        drawH,
      );
      reducedCtx.restore();
    };

    paint();

    // A second pass moves the centre of ink mass to the centre of the 28x28 grid.
    const firstPass = reducedCtx.getImageData(0, 0, 28, 28).data;
    let mass = 0;
    let momentX = 0;
    let momentY = 0;
    for (let y = 0; y < 28; y += 1) {
      for (let x = 0; x < 28; x += 1) {
        const weight = firstPass[(y * 28 + x) * 4] / 255;
        mass += weight;
        momentX += (x + 0.5) * weight;
        momentY += (y + 0.5) * weight;
      }
    }
    if (mass > 0) {
      drawX += 14 - momentX / mass;
      drawY += 14 - momentY / mass;
      paint();
    }

    const finalData = reducedCtx.getImageData(0, 0, 28, 28).data;
    const pixels = new Array(784);
    for (let i = 0; i < 784; i += 1) {
      pixels[i] = finalData[i * 4] / 255;
    }
    return pixels;
  }

  function cancelPendingLiveUpdate() {
    if (state.liveTimer !== null) {
      clearTimeout(state.liveTimer);
      state.liveTimer = null;
    }
  }

  function queueLiveUpdate(delay = 65) {
    if (state.liveTimer !== null) return;
    state.liveTimer = window.setTimeout(() => {
      state.liveTimer = null;
      runDrawingUpdate();
    }, delay);
  }

  async function runDrawingUpdate() {
    if (state.mode !== "drawing") return;
    const pixels = preprocessDrawing();
    if (!pixels) {
      state.requestId += 1;
      clearPredictionVisuals();
      clearPixelCanvas();
      setCanvasHint(true);
      setInputNote("等待笔画 · 在画布上书写 0–9");
      return;
    }
    renderPixelPreview(pixels);
    setCanvasHint(false);
    setInputNote("手写输入 · 已自动裁切、居中、缩放并反相");
    await requestPrediction(pixels);
  }

  function pointerPosition(event) {
    const rect = drawCanvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * drawCanvas.width) / rect.width,
      y: ((event.clientY - rect.top) * drawCanvas.height) / rect.height,
    };
  }

  function saveSnapshot() {
    state.snapshots.push(drawCtx.getImageData(0, 0, drawCanvas.width, drawCanvas.height));
    if (state.snapshots.length > 20) state.snapshots.shift();
  }

  function beginStroke(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    stopDemo();
    cancelPendingLiveUpdate();

    if (state.mode === "sample") {
      state.requestId += 1;
      resetMainCanvas();
      clearPredictionVisuals();
      clearPixelCanvas();
      updateActiveSample(null);
    }

    state.mode = "drawing";
    state.activeSample = null;
    state.strokeActive = true;
    saveSnapshot();
    updateUndoButton();
    drawCtx.strokeStyle = INK;
    drawCtx.fillStyle = INK;
    drawCtx.lineWidth = state.brush;
    drawCtx.lineCap = "round";
    drawCtx.lineJoin = "round";

    const point = pointerPosition(event);
    state.lastPoint = point;
    drawCtx.beginPath();
    drawCtx.arc(point.x, point.y, state.brush / 2, 0, Math.PI * 2);
    drawCtx.fill();
    setCanvasHint(false);
    setInputNote("正在手写 · 松开后更新预测");

    try {
      drawCanvas.setPointerCapture(event.pointerId);
    } catch (_) {
      // Pointer capture is unavailable in a few older embedded webviews.
    }
    queueLiveUpdate(90);
  }

  function moveStroke(event) {
    if (!state.strokeActive) return;
    event.preventDefault();
    const point = pointerPosition(event);
    if (!state.lastPoint) {
      state.lastPoint = point;
      return;
    }
    drawCtx.strokeStyle = INK;
    drawCtx.lineWidth = state.brush;
    drawCtx.lineCap = "round";
    drawCtx.lineJoin = "round";
    drawCtx.beginPath();
    drawCtx.moveTo(state.lastPoint.x, state.lastPoint.y);
    drawCtx.lineTo(point.x, point.y);
    drawCtx.stroke();
    state.lastPoint = point;
    queueLiveUpdate(65);
  }

  function endStroke(event) {
    if (!state.strokeActive) return;
    if (event) event.preventDefault();
    state.strokeActive = false;
    state.lastPoint = null;
    try {
      if (event && drawCanvas.hasPointerCapture(event.pointerId)) {
        drawCanvas.releasePointerCapture(event.pointerId);
      }
    } catch (_) {
      // Ignore pointer capture cleanup failures.
    }
    updateUndoButton();
    cancelPendingLiveUpdate();
    queueLiveUpdate(0);
  }

  function clearAll() {
    stopDemo();
    cancelPendingLiveUpdate();
    state.requestId += 1;
    state.mode = "empty";
    state.activeSample = null;
    state.strokeActive = false;
    state.lastPoint = null;
    resetMainCanvas();
    setCanvasHint(true);
    updateActiveSample(null);
    clearPixelCanvas();
    clearPredictionVisuals();
    setInputNote("等待笔画 · 在画布上书写 0–9");
    drawCanvas.setAttribute("aria-label", "空白的手写数字画布，请用鼠标或触控绘制 0 到 9 的数字");
  }

  function undoStroke() {
    if (state.strokeActive || state.snapshots.length === 0) return;
    stopDemo();
    cancelPendingLiveUpdate();
    const previous = state.snapshots.pop();
    drawCtx.putImageData(previous, 0, 0);
    state.mode = "drawing";
    state.activeSample = null;
    updateActiveSample(null);
    updateUndoButton();

    const pixels = preprocessDrawing();
    if (!pixels) {
      state.requestId += 1;
      state.mode = "empty";
      setCanvasHint(true);
      clearPixelCanvas();
      clearPredictionVisuals();
      setInputNote("已撤销 · 画布为空");
    } else {
      runDrawingUpdate();
    }
  }

  function updateDemoButton() {
    demoButton.setAttribute("aria-pressed", String(state.demoActive));
    $("demoButtonLabel").textContent = state.demoActive ? "停止演示" : "自动演示";
    $("demoButtonHint").textContent = state.demoActive ? "正在轮播 · 点击停止" : "像视频一样轮播";
    const icon = demoButton.querySelector(".demo-icon");
    icon.innerHTML = state.demoActive
      ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 5h3v10H6V5Zm5 0h3v10h-3V5Z"/></svg>'
      : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4.5 8 5.5-8 5.5v-11Z"/></svg>';
  }

  function startDemo() {
    if (!samples.length) return;
    if (state.demoActive) stopDemo();
    state.demoActive = true;
    const currentIndex = DEMO_ORDER.indexOf(state.activeSample);
    state.demoIndex = currentIndex >= 0 ? currentIndex : 0;
    updateDemoButton();
    selectSample(DEMO_ORDER[state.demoIndex], { fromDemo: true });
    state.demoTimer = window.setInterval(() => {
      state.demoIndex = (state.demoIndex + 1) % DEMO_ORDER.length;
      selectSample(DEMO_ORDER[state.demoIndex], { fromDemo: true });
    }, 1550);
  }

  function stopDemo() {
    if (state.demoTimer !== null) {
      clearInterval(state.demoTimer);
      state.demoTimer = null;
    }
    if (state.demoActive) {
      state.demoActive = false;
      updateDemoButton();
    }
  }

  function populateSamples() {
    sampleButtons.replaceChildren();
    const ordered = [...samples].sort((a, b) => a.digit - b.digit);
    for (const sample of ordered) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sample-chip";
      button.dataset.digit = String(sample.digit);
      button.title = `载入 MNIST 测试样本 #${sample.testIndex}（数字 ${sample.digit}）`;
      button.setAttribute("aria-label", `选择数字 ${sample.digit} 的 MNIST 测试样本`);

      const thumb = document.createElement("canvas");
      thumb.width = 28;
      thumb.height = 28;
      thumb.setAttribute("aria-hidden", "true");
      renderPixelsAsDisplay(
        sample.pixels.map((value) => value / 255),
        thumb.getContext("2d"),
        28,
        28,
        false,
      );

      const label = document.createElement("span");
      label.textContent = String(sample.digit);
      button.append(thumb, label);
      button.addEventListener("click", () => selectSample(sample.digit, { manual: true }));
      sampleButtons.append(button);
    }
  }

  function drawWeightMatrix(meta) {
    if (!meta || !Array.isArray(meta.weightSigns)) return;
    const ctx = weightCanvas.getContext("2d");
    const w = weightCanvas.width;
    const h = weightCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const rows = meta.weightShape[0];
    const cols = meta.weightShape[1];
    const gapX = 2;
    const cellW = (w - gapX * (cols - 1)) / cols;
    const rowStep = h / rows;
    const cellH = Math.min(9, rowStep - 4);
    const offsetY = (rowStep - cellH) / 2;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const sign = meta.weightSigns[r][c];
        ctx.fillStyle = sign < 0 ? "#9f5cff" : sign > 0 ? "#f2a83a" : "#4b4453";
        ctx.beginPath();
        ctx.roundRect(c * (cellW + gapX), r * rowStep + offsetY, cellW, cellH, 1.7);
        ctx.fill();
      }
    }
  }

  async function loadModel() {
    try {
      const response = await fetch("/api/model");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const meta = await response.json();
      state.metaLoaded = true;
      setServiceStatus("模型在线 · 95.11% t10k", true);
      drawWeightMatrix(meta);
      $("weightNegative").textContent = String(meta.weightStats.negative);
      $("weightPositive").textContent = String(meta.weightStats.positive);
      $("weightZero").textContent = String(meta.weightStats.zero);
    } catch (error) {
      setServiceStatus("模型信息加载失败", false);
      console.error("Model metadata failed:", error);
    }
  }

  function selectCodeTab(tab) {
    state.codeTab = tab;
    const compact = tab === "compact";
    $("tabCompact").classList.toggle("is-active", compact);
    $("tabReadable").classList.toggle("is-active", !compact);
    $("tabCompact").setAttribute("aria-selected", String(compact));
    $("tabReadable").setAttribute("aria-selected", String(!compact));
    $("compactCode").hidden = !compact;
    $("readableCode").hidden = compact;
    $("compactCode").classList.toggle("is-active", compact);
    $("readableCode").classList.toggle("is-active", !compact);
  }

  async function copyCurrentCode() {
    const panel = state.codeTab === "compact" ? $("compactCode") : $("readableCode");
    const text = panel.textContent;
    const button = $("copyCodeBtn");
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement("textarea");
        helper.value = text;
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.append(helper);
        helper.select();
        document.execCommand("copy");
        helper.remove();
      }
      button.textContent = "已复制 ✓";
    } catch (_) {
      button.textContent = "复制失败";
    }
    window.setTimeout(() => {
      button.textContent = "复制当前代码";
    }, 1500);
  }

  function bindEvents() {
    drawCanvas.addEventListener("pointerdown", beginStroke, { passive: false });
    drawCanvas.addEventListener("pointermove", moveStroke, { passive: false });
    drawCanvas.addEventListener("pointerup", endStroke, { passive: false });
    drawCanvas.addEventListener("pointercancel", endStroke, { passive: false });
    drawCanvas.addEventListener("lostpointercapture", () => {
      if (state.strokeActive) endStroke(null);
    });

    $("clearBtn").addEventListener("click", clearAll);
    $("undoBtn").addEventListener("click", undoStroke);
    $("brushSize").addEventListener("input", (event) => {
      state.brush = Number(event.target.value);
      $("brushValue").textContent = String(state.brush);
    });

    demoButton.addEventListener("click", () => {
      if (state.demoActive) stopDemo();
      else startDemo();
    });

    $("heroDemoBtn").addEventListener("click", () => {
      $("lab").scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => {
        if (!state.demoActive) startDemo();
      }, 420);
    });

    document.querySelectorAll("[data-code-tab]").forEach((button) => {
      button.addEventListener("click", () => selectCodeTab(button.dataset.codeTab));
    });
    $("copyCodeBtn").addEventListener("click", copyCurrentCode);

    window.addEventListener("keydown", (event) => {
      const tag = (event.target && event.target.tagName) || "";
      const editing = tag === "INPUT" || tag === "TEXTAREA";
      if (!editing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoStroke();
      }
      if (!editing && event.key === "Escape" && state.mode !== "empty") {
        event.preventDefault();
        clearAll();
      }
    });
  }

  function init() {
    resetMainCanvas();
    setCanvasHint(true);
    clearPixelCanvas();
    createScoreColumns();
    resetScoreChart();
    clearFeatureChart();
    populateSamples();
    bindEvents();
    updateDemoButton();
    loadModel();

    // Start with the same 8 seen at the beginning of the author's video.
    window.setTimeout(() => {
      if (state.mode === "empty") selectSample(8);
    }, 90);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

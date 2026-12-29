# 57 Bytes · Tiny MNIST Lab

> 在浏览器里写一个数字，实时看见 154 字节模型如何用 57 个字符和 NumPy 选出答案。

## 项目简介

**57 Bytes · Tiny MNIST Lab** 是一个面向教学与展示的交互式网页项目。它复刻了 Miles Cranmer 的 154 字节手写数字分类器：用户只需在画布上写一个 0–9 的数字，页面就会实时展示规范化后的 28×28 输入、57 维差分—傅里叶特征、10 个类别的相对得分和最终预测结果。

项目使用轻量的 Flask + NumPy 实现，无需训练或额外模型文件。页面还提供真实 MNIST 测试样本、自动轮播演示、权重矩阵可视化、源码对照和 `int64` 溢出说明，让一个极端的代码压缩作品变得可操作、可观察、可理解。

原始帖子：<https://x.com/MilesCranmer/status/2137236204248764563>

项目仓库：<https://github.com/Bruce-391/tiny-mnist-lab>

## 运行

项目只依赖 base 环境中已有的 Flask 和 NumPy。在项目目录执行：

```powershell
python app.py
```

服务默认监听 <http://127.0.0.1:5057>，并会自动打开默认浏览器。也可以双击 `run.bat`。若不想自动打开浏览器：

```powershell
$env:TINY_MNIST_NO_BROWSER="1"
python app.py
```

如需重新安装依赖：

```powershell
python -m pip install -r requirements.txt
```

## 页面功能

- **手写画布**：支持鼠标、触控、笔刷粗细、撤销（`Ctrl+Z`）与清空（`Esc`）。
- **MNIST 预处理**：自动裁切笔画、等比缩放至 20×20、按墨迹质心居中到 28×28，并把界面上的黑字白底反相为模型需要的亮字暗底。
- **实时推理**：每次指尖抬起后调用本地 `/api/predict`，显示紫色预测数字。
- **可视化拆解**：10 类相对得分、57 维特征、`10×57` 权重矩阵符号图及彩色源代码。
- **真实测试样本**：可点击 0–9 十个来自标准 MNIST `t10k` 且分类正确的样本；“自动演示”会按演示视频的节奏轮播。

## 模型复刻

预测公式为：

```text
p = argmin(W @ f)
f = irfftn(X * gradient(gradient(X))).T[:, :3].flat[:57]
W[d, k] = int64(c[k] ** (11 + d))
```

`c` 是嵌入的 57 字节 ASCII 常量。幂运算在 64 位有符号整数中按 `2**64` 回绕，得到 570 个正负混合的权重。**这个溢出是模型的一部分**：在 Windows 上 `c_[11:21]` 默认是 `int32`，直接运行原始表达式会得到另一套权重；因此 `classifier.py` 显式使用了 `np.int64`。

用标准 MNIST 的 10,000 张测试图独立验证，准确率为 **9511 / 10000 = 95.11%**。视频里的“最低分柱状图”在页面中显示为以均值为零线的相对得分；这些柱高不是概率，只用于比较大小。

## 项目结构

```text
tiny-mnist-lab/
├── app.py                 # Flask 路由与本地启动入口
├── classifier.py          # int64 权重、特征提取、验证与预测
├── templates/index.html   # 页面结构
├── static/
│   ├── styles.css         # 响应式视觉与动画
│   ├── app.js             # 绘图、预处理、API 交互与图表
│   └── samples.js         # 十个标准 MNIST 测试样本
├── tests/test_classifier.py
├── requirements.txt
└── run.bat
```

## 测试

```powershell
python -m pytest -q
```

测试覆盖 `int64` 回绕、特征形状、输入校验、十个内置测试样本以及 HTTP API。


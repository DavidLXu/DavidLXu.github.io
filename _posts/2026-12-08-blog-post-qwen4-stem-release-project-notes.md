---
title: "[Project Notes] Qwen4-35B-A3B STEM Release: Consumer-GPU MoE Tuning, Mid-Layer LoRA, and Visual Code Proxy"
date: 2026-12-08
permalink: /posts/2026/12/qwen4-stem-release-project-notes/
excerpt: "An engineering teardown of changgunbao/Qwen4_35B_A3B_STEM_Release: single-CCD0 3D V-Cache llama.cpp tuning (78.19 tok/s on a 12 GB RTX 5070 Ti), a 0.99 MiB vision-safe mid-layer On-Policy RFT LoRA, and a transparent OpenAI-compatible STEM proxy featuring 22 ms dynamic LoRA hot-switching, Plan Omega 6x visual crop verification with symmetry checks, and Route 7.1 Red-Blue-Judge repair."
tags:
  - Project Notes
  - Local LLM
  - llama.cpp
  - Qwen4
  - MoE
  - Speculative Decoding
  - LoRA
  - Multimodal Reasoning
  - STEM
  - Inference Optimization
---

<div data-lang="en" markdown="1">

## Overview

Running a 35.7 GB multimodal Mixture-of-Experts model (**Qwen4-35B-A3B**, `UD-Q4_K_XL`) on a **12 GB VRAM consumer laptop** (RTX 5070 Ti Laptop GPU + AMD Ryzen 9 9955HX3D + 64 GB DDR5) usually forces a painful compromise: either accept sluggish hybrid CPU/GPU offloading, drop to 2-bit quantization and watch reasoning collapse, or wire up brittle tool-calling loops that break local chat templates. **[Qwen4_35B_A3B_STEM_Release](https://github.com/changgunbao/Qwen4_35B_A3B_STEM_Release)** (Apache-2.0; LoRA weights on [Hugging Face](https://huggingface.co/changgunbao/Qwen4-35B-A3B-STEM-LoRA)) attacks this problem vertically across four layers—CPU/GPU inference topology, ultra-lightweight LoRA layer placement, a transparent OpenAI-compatible verification proxy, and deterministic STEM benchmark harnesses.

The result is an opinionated, battle-tested local STEM stack that lifts raw hybrid-offload decode throughput from **65.49 to 78.19 tok/s (+19.4%)** inside 11.0 GB VRAM, keeps **50/50** on a five-problem zero-leakage local holdout while trimming total wall time by **14.2%** (**-23.6%** on the text/code pair), and reaches **15/15** on the repo's **Hell-Bench v2** suite on a Colab G4 (96 GB Blackwell) when paired with its Route 7.1 Red-Blue-Judge protocol. Just as valuable as the final launcher is the repository's `TECHNICAL_REPORT.md`, which logs four generations of LoRA failures and fixes alongside 12 concrete debugging postmortems.

## Repository layout and runtime architecture

The codebase separates production serving, evaluation, tests, and cloud-to-local training scripts cleanly:

- `src/launch_champion.py` (wrapped by `launch_champion_5070ti.bat` and `launch_champion.sh`): starts `llama-server` on `:8090` with the tuned affinity, MoE cache, DFlash2 drafter, and optional `v4` LoRA, then attaches the Plan Ω proxy on `:8091` (plus a `--portable` flag that drops hardware-specific flags and `--dry-run` for inspection).
- `src/qwen4_planA_proxy.py` (~1,730 lines): the core transparent OpenAI-compatible gateway (`/v1/chat/completions`, SSE and non-streaming parity) implementing tool-protocol stripping, per-request dynamic LoRA hot-switching, Plan Ω visual code interpretation, Python verification, and Route 7.1 adversarial repair.
- `src/qwen4_dsh_router.py`: an optional hot-swap process manager on `:8091` that switches `:8090` between a STEM `llama-server` (routed via the proxy on `:8092`) and an uncensored creative-writing model (`qwen4-35b-a3b-heretic`) with zero STEM prompt injection.
- `training_scripts/`: four Colab G4 BF16 training scripts (`g4_phase5` through `g4_phase8`, covering LoRA `v1`–`v4`) plus local RTX 5070 Ti reproduction scripts.
- `benchmarks/` & `tests/`: `Hell-Bench v1` and `Hell-Bench v2` (15 frontier math, algorithmic performance, and 300-DPI engineering-diagram problems with `verify_v2_suite.py`), public historical logs, and CPU-only mocked-upstream regression tests (`tests/test_proxy.py`, `tests/test_release_entrypoints.py`).

```mermaid
flowchart TD
    A["Client Request -> Proxy :8091 (/v1/chat/completions)"] --> B["Acquire Global Request Lock & Check image_url / input_image"]
    B --> C["22 ms Dynamic LoRA Hot-Switch (POST :8090/lora-adapters): vis=0.0 / txt=0.5"]
    C --> D["Payload Prep: Strip OpenAI tools, Trim Margins, 0.04s CV Pre-Locator, 0-1000 Outer Ruler, Domain Hints"]
    D --> E["Turn 1: Native Chat Inference on llama-server :8090 (UD-Q4_K_XL + DFlash2 n=4 + CCD0 Affinity)"]
    E --> F{"Extracted ```python Block or /deep?"}
    F -- "No" --> Z["Return / Finish Stream"]
    F -- "Yes" --> G["Local Python Sandbox (np.trapz shim, Unicode minus fix, optional save_crop 6x + Symmetry Check)"]
    G --> H{"Produced 6x Crops?"}
    H -- "Yes (Plan Omega)" --> I["Turn 2: Send 6x Ticked Crops + Pixel V-Flip Cross-Correlation Verdict (max 12,288 tok)"]
    I --> J{"Code Block in Turn 2 or /deep?"}
    J -- "Normal" --> K["Turn 3: Final Conservation Python Check -> Low-Effort Text Review"]
    J -- "/deep" --> M
    H -- "No" --> L{"Trigger FAIL/MISMATCH/AssertionError or /deep?"}
    L -- "No (Fast Pass)" --> N["Turn 2: Text-Only Verification (Strip Images, low effort, 1,536/3,072 tok)"]
    L -- "Yes (Skip Turn 2)" --> M["Route 7.1 Red-Blue-Judge: Stateless Red Attack -> Sandbox -> Blue Repair"]
    K --> Z
    N --> Z
    M --> Z
```

## Four key engineering ideas from the implementation

### 1. Hardware affinity and why 2-bit quantization backfires under `-cmoe`

On a 12 GB GPU hosting a 35.7 GB `UD-Q4_K_XL` MoE checkpoint via `-cmoe`, hot experts sit in a 4,096 MiB VRAM cache while cold experts dequantize live on the CPU over DDR5. On the dual-CCD **Ryzen 9 9955HX3D** (where only CCD0 owns the 96 MB 3D V-Cache), naïve 16-thread pinning across both CCDs (`--cpu-mask 0x55555555 -t 16 --poll 100`) caused cross-CCD Infinity Fabric contention that cut decode speed in half to **~31 tok/s**. Restricting decode threads to CCD0's 8 physical cores while keeping 16 threads for prompt prefill (`-t 8 -tb 16 --cpu-mask 0x00005555 --cpu-strict 1 --moe-cache-mib 4096`) lifted decode throughput from **65.49 to 78.19 tok/s**, paired with `DFlash2-Q8_0` block speculative decoding (`--spec-draft-n-max 4` locally; `n=6` on Colab G4 reaches **357.31 tok/s** single-stream and **814.31 tok/s** at `-np 8`).

Equally instructive is the repo's three-tier quantization ablation comparing `UD-Q4_K_XL` (35.7 GB), `UD-Q2_K_XL` (25.8 GB), and `UD-IQ2_XXS` (21.8 GB) on a 10-problem engineering suite (`bench_10`). Counterintuitively, both 2-bit variants ran **20.9%–24.9% slower** in total wall time (**2,954.8 s** and **3,053.0 s** vs. **2,444.0 s** for Q4) while dropping accuracy (**94–95/100** vs. **100/100**; and **4/7** vs. **6/7** on Hell-Bench v1). Three effects compounded: higher AVX-512 dequantization instruction density for 2-bit/IQ2 lookup tables on CPU-offloaded experts, a drop in `DFlash2-Q8_0` speculative acceptance from **37%–51% down to 28%–40%** due to main-model logit drift, and **+13.7% to +15.1%** extra hesitant reasoning tokens.

### 2. Vision-safe mid-layer LoRA (`v4`, 0.99 MiB) and shallow-layer protection

Inspecting the exported GGUF tensors and `hf_device_map` in `training_scripts/g4_phase8_stem_rft_v4_midlayer_mm_final.py` confirmed that `Qwen4-35B-A3B` is a **40-layer hybrid Mamba/DeltaNet + periodic Full-Attention** model whose full-attention blocks sit every four layers (`blk.3, 7, 11, 15, 19, 23, 27, 31, 35, 39`). Across four On-Policy RFT iterations (`v1` → `v4`), the author uncovered a sharp multimodal failure mode:

- `v1` (`r=16`, `blk.3/7/11`, 9 short verified trajectories, ~7 steps) kept **50/50** locally and sped up text/code by 16.6%.
- `v2` (same shallow layers, 25 trajectories, ~21 steps—3× the text gradient steps) improved cloud text (`8/12`) yet collapsed locally to **34/50** (`01_M1_axial` misread a single- vs. double-sided notch by 2×, reproducing the *exact same geometric error* caused by `UD-IQ2_XXS` 2-bit quantization noise).
- `v3` (`r=16`, `blk.3..19`, 40 tensors) overshot norms so badly that scaling it down to `0.5` outperformed `1.0` (`7/12` vs. `6/12`).
- **`v4` (`0.99 MiB`, `r=8`, `α=16`, dropout `0.10`, weight decay `0.05`, cosine `1.5e-5`, 2 epochs)** hard-freezes layers `0..10`—leaving the shallow vision-fusion full-attention blocks (`blk.3` and `blk.7`) untouched right after `mmproj-BF16` patch injection—and trains only mid-deep attention blocks (`blk.11 / 15 / 19`, 24 tensors) on an interleaved **22-sample, 3-domain zero-leakage dataset** (12 shortest `Hell-Bench v2` trajectories + 7 held-out engineering problems + 3 `Hell-Bench v1` anchors).

Two subtle training workarounds in `g4_phase8_stem_rft_v4_midlayer_mm_final.py` are also worth noting: `bitsandbytes` 4-bit OOMed at 95 GiB because it failed to quantize Qwen4's fused 3D MoE expert tensors, and `trl.SFTTrainer` broke on `qwen4_moe` compression masks—so the script uses raw BF16 with `device_map="auto"` (required so Mamba's `causal_conv1d` stays on CUDA), dynamically reads GPU-resident layer indices from `hf_device_map`, filters them by `layer >= freeze_until`, and runs a compact 25-line native PyTorch `AdamW` assistant-only loss loop before converting to F16 GGUF.

### 3. Per-request 22 ms LoRA hot-switching and Plan Ω Visual Code Interpreter

Even with `v4` freezing shallow layers, mounting it directly at `scale=0.5` still lost points on one chemical-engineering scan (`06_C1`). The pragmatic fix in `src/qwen4_planA_proxy.py` is **per-request dynamic adapter scaling**: before forwarding `/v1/chat/completions`, `_sync_dynamic_lora_scale` checks whether the payload contains `image_url` or `input_image` and calls `llama-server`'s `POST /lora-adapters` (~22 ms, zero restart) to set **`scale=0.0` on vision requests** (zero multimodal drift) and **`scale=0.5` on text/code requests** (full RFT speedup). This also dodges a Windows CLI parsing bug where `--lora-scaled D:\...\v4.gguf:0.5` collides with the drive-letter colon (`:`): `launch_champion.py` loads `--lora <path>` cleanly and lets the proxy control scaling over HTTP.

Beyond LoRA routing, `src/qwen4_planA_proxy.py` wraps `llama-server` with an unusually inventive set of non-weight STEM reliability tricks:

- **Strip OpenAI `tools` protocol:** The proxy deletes `tools`, `tool_choice`, and `parallel_tool_calls` up front so local Qwen4 stays in its fast native chat distribution, prompting it instead to emit standard fenced ````python` blocks.
- **0.04 s deterministic CV pre-locator + 0–1000 outer ruler (`add_margin_ruler_data_url`):** Before Turn 1, incoming diagrams have outer white margins auto-trimmed (free effective ViT resolution boost), pass through a NumPy row-density detector (`pre_analyze_diagram_cv`) that flags multi-problem tall scans and locates horizontal shaft/beam bands, and receive a 44 px outer frame labeled with red X and blue Y `0–1000` ticks without occluding any pixels.
- **Plan Ω 6× crops + automatic pixel-symmetry cross-correlation (`OMEGA_SANDBOX_PRELUDE`):** On ambiguous diagrams, the model calls pre-injected `save_crop(name, x1, y1, x2, y2, scale=6)` (up to 4 crops, capped at 560 px, Lanczos upscaled with blue `0%–100%` coordinate ticks). On script exit (`atexit`), `_auto_compare_saved_crops` centers each crop's ink mass into a 48×48 patch and computes shift-tolerant normalized cross-correlation (`±8 px`) between similar-sized crops in both normal (`corr_same`) and vertically flipped (`corr_vflip`) orientations—printing an objective `SAME` vs. `OPPOSITE / V-FLIPPED` verdict directly into stdout to defeat VLM arrow-direction hallucinations. If a model typo causes a `SyntaxError` inside a crop script, `exec_run_omega_python` regex-salvages valid `save_crop(...)` calls and reruns them automatically.
- **Frictionless Python verification:** Every sandbox run injects a NumPy 2.0 `np.trapz -> np.trapezoid` compatibility shim, replaces Unicode minus signs (`−`, `–`), appends `[perf_timing]` when execution exceeds 1,500 ms, and strips heavy image payloads during pure-text follow-up turns (`reasoning_effort="low"`, `max_tokens=1536/3072`) so verification never wastes tens of seconds re-prefilling images.

### 4. Bounded Route 7.1 Red-Blue-Judge and `/deep` mode

When sandbox verification prints explicit failure signals (`FAIL`, `MISMATCH`, `WRONG_ANSWER`, or `AssertionError`—deliberately excluding plain `Traceback` to avoid false escalations on minor script typos) or when the user prefixes a prompt with `/deep`, the proxy skips the routine Turn 2 verification and escalates directly to **Route 7.1 Red-Blue-Judge** (`run_red_team_adversarial`). A stateless **Red-Teamer** (`max_tokens=2560`, `temp=0.35`) attacks the initial solution without conversation bias and writes an independent brute-force or state-evolution counterexample script; the local sandbox executes it as an objective oracle; and a **Blue Repair** pass (`max_tokens=4096`, `temp=0.20`) rebuilds the final answer strictly from sandbox evidence. On Colab G4, this protocol pushed **Hell-Bench v2** from **10/15** (no-tool Pass@1) to **15/15**.

## Implementation nuances, limitations, and caveats

Reading the code alongside the docs highlights several important boundaries to keep in mind before adopting or extending the stack:

- **Single-user serialization for dynamic LoRA:** Because `llama-server`'s `/lora-adapters` scale is global to the backend, `qwen4_planA_proxy.py` holds `_LORA_REQUEST_LOCK` across the entire multi-turn chat request whenever `QWEN4_LORA_AUTO=1`. That matches `-np 1` on a personal laptop, while preventing concurrent mixed text/vision traffic against one backend.
- **Execution trust boundary:** By default, model-generated Python executes under the gateway user's account privileges. The repo includes opt-in hardening knobs (`QWEN4_PY_EXEC=0`, `QWEN4_PY_ISOLATED=1`, `QWEN4_PY_MEMORY_MIB`, Linux `unshare` `QWEN4_PY_NO_NETWORK=1`, strict `CORS_ORIGIN`), yet full isolation still requires an OS sandbox or container.
- **Domain-specific prompt heuristics and small local benchmark size:** Several system hints, pitfall checks (`切槽/拉压`, `离心泵/柏努利`, `conv/卷积`), and local Markdown KB hooks (`retrieve_local_kb`) are tailored specifically to Chinese engineering-exam scans and algorithm-speedup benchmarks. Likewise, the local zero-leakage holdout contains **5 problems** (and `v4` trains on **22 trajectories**, with raw external scans and training trajectories excluded from the public repository).
- **Launcher vs. router divergence:** `src/launch_champion.py` is the actual entrypoint that mounts `qwen4_stem_rft_v4.gguf` with `QWEN4_LORA_AUTO=1` (`vis=0.0`, `txt=0.5`). By contrast, `src/qwen4_dsh_router.py` spawns its STEM `llama-server` without `--lora` and sets `QWEN4_LORA_AUTO=0`, so anyone wanting both dual-model hot-swapping and `v4` dynamic LoRA scaling needs to wire those flags into the router.
- **Strict hardware/build coupling:** The headline 78.19 tok/s profile depends on a recent `llama-server` build with Qwen4 multimodal support, DFlash2, and `--moe-cache-mib` (tested on build `13004`), plus the exact CCD0 core layout of an X3D processor (`--portable` drops these optimizations for other machines).

## Practical takeaways

1. **Test quantization end to end with your draft model and CPU topology.** On hybrid-offloaded MoE setups with speculative decoding, smaller 2-bit weights can easily lose on *both* latency and accuracy once CPU dequantization, draft-model logit mismatch, and longer hesitant reasoning chains are counted together.
2. **Respect shallow cross-modal attention layers when fine-tuning VLMs on text.** In hybrid Mamba/Full-Attention VLMs, freezing early layers (`0..10`) protects visual-geometry binding—and when zero visual drift is non-negotiable, per-request `scale=0.0 / 0.5` hot-switching over `llama-server`'s `/lora-adapters` endpoint gives clean modality separation inside a single loaded model.
3. **Deterministic 50-line CV + Python helpers beat pure prompt engineering on engineering diagrams.** Auto-trimming white borders, adding non-occluding `0–1000` rulers, and running an automatic vertical-flip pixel correlation check on cropped arrows convert fuzzy VLM perception guesses into crisp numerical evidence.
4. **Skip OpenAI tool-calling schemas when local models loop, and use stateless Red-Blue escalation sparingly.** Eliciting plain fenced Python blocks keeps local reasoning models in-distribution, while reserving stateless adversarial counterexample checks strictly for explicit oracle failures or `/deep` keeps median latency low.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 概览

在 **12 GB 显存的消费级笔记本**（RTX 5070 Ti Laptop + AMD Ryzen 9 9955HX3D + 64 GB DDR5）上部署 35.7 GB 的多模态 MoE 模型（**Qwen4-35B-A3B**, `UD-Q4_K_XL`），往往会陷入三重两难：GPU+CPU 混合卸载太慢、强压 2-bit 量化导致数理推理崩盘，或是接入标准函数调用协议后局部死循环。**[Qwen4_35B_A3B_STEM_Release](https://github.com/changgunbao/Qwen4_35B_A3B_STEM_Release)**（Apache-2.0，LoRA 权重发布于 [Hugging Face](https://huggingface.co/changgunbao/Qwen4-35B-A3B-STEM-LoRA)）从底层硬件亲和性、中层“护眼”极轻量化 LoRA、透明代理网关到评测基准做了一整套垂直打穿的工程优化。

在本地 RTX 5070 Ti 上，该方案将混合卸载纯解码速度从 **65.49 tok/s 提升至 78.19 tok/s（+19.4%）**（显存仅占 11.0 GB）；在 5 道零泄漏本地留出题（3 道工科考研扫描图 + 2 道数学/性能题）上保持 **50/50 满分**的同时，总耗时缩短 **14.2%**（纯文本/代码两题缩短 **23.6%**）；在云端 Colab G4（96 GB Blackwell）配合 Route 7.1 红蓝对抗后，在自建 **Hell-Bench v2** 上从无工具基线的 `10/15` 推至 **`15/15` 满贯**。同样极具阅读价值的是仓库中的 `TECHNICAL_REPORT.md`，完整复盘了四代 LoRA 的失败与演化以及 12 个真实踩坑日志。

## 仓库结构与运行时架构

整个仓库把生产推理、评测基准、回归测试与云端/本地脚本切分得非常清晰：

- `src/launch_champion.py`（配套 Windows `launch_champion_5070ti.bat` 与 Linux/macOS `launch_champion.sh`）：在 `:8090` 拉起完成亲和性、MoE 缓存、DFlash2 与可选 `v4` LoRA 配置的 `llama-server`，并在 `:8091` 启动 Plan Ω 代理；提供 `--portable`（移除特定硬件调优）与 `--dry-run`（仅打印启动命令）。
- `src/qwen4_planA_proxy.py`（约 1,730 行）：核心透明 OpenAI 兼容网关（`/v1/chat/completions`，同时覆盖流式 SSE 与非流式路径），负责剥离工具调用协议、按请求动态热切 LoRA、Plan Ω 视觉代码解释器、本地 Python 沙箱校验及 Route 7.1 红蓝对抗修复。
- `src/qwen4_dsh_router.py`：可选的多模式进程热切路由器（监听 `:8091`），按请求模型名在 `:8090` 动态拉起 STEM 引擎（经 `:8092` 代理）或无审查写作模型（`qwen4-35b-a3b-heretic`，零 STEM 提示词注入）。
- `training_scripts/`：包含 Colab G4 BF16 训练四代 LoRA 的脚本（`g4_phase5`–`g4_phase8`）及本地 5070 Ti 复现脚本。
- `benchmarks/` 与 `tests/`：内置 `Hell-Bench v1` 与 `Hell-Bench v2`（15 道数理、算法性能与 300-DPI 工程识图难题及确定性判分器 `verify_v2_suite.py`）、公开实验日志，以及纯 CPU 模拟上游的单元测试套件（`tests/test_proxy.py`、`tests/test_release_entrypoints.py`）。

```mermaid
flowchart TD
    A["客户端请求 -> 代理网关 :8091 (/v1/chat/completions)"] --> B["获取全局请求锁并检测 image_url / input_image"]
    B --> C["22 ms 动态 LoRA 热切 (POST :8090/lora-adapters)：有图 0.0 / 纯文 0.5"]
    C --> D["请求预处理：剥离 tools 协议、自动切白边、0.04s CV 预定位、0-1000 外框标尺、避坑提示"]
    D --> E["Turn 1：llama-server :8090 原生对话推理（UD-Q4_K_XL + DFlash2 n=4 + CCD0 绑核）"]
    E --> F{"输出含 ```python 代码块或 /deep？"}
    F -- "否" --> Z["直接返回 / 结束 SSE 流"]
    F -- "是" --> G["本地 Python 沙箱（np.trapz 垫片、负号清洗、可选 6x save_crop 与像素对称校验）"]
    G --> H{"是否生成了 6x 局部裁图？"}
    H -- "是（Plan Omega）" --> I["Turn 2：回传 6x 刻度放大图 + 上下翻转互相关客观结论（上限 12,288 tok）"]
    I --> J{"Turn 2 含代码或 /deep？"}
    J -- "常规" --> K["Turn 3：最终物理守恒 Python 验算 -> 低思考强度纯文本终审"]
    J -- "/deep" --> M
    H -- "否" --> L{"命中 FAIL/MISMATCH/AssertionError 或 /deep？"}
    L -- "否（快速通道）" --> N["Turn 2：剥离图片做纯文本复核（low effort，1,536/3,072 tok 上限）"]
    L -- "是（跳过 Turn 2）" --> M["Route 7.1 红蓝对抗：无状态红军挑刺 -> 沙箱对拍 -> 蓝军重构"]
    K --> Z
    N --> Z
    M --> Z
```

## 从源码提炼的四项核心工程设计

### 1. 双 CCD 3D V-Cache 亲和性调优，以及为何 2-bit 量化在 `-cmoe` 下反而不如 Q4

在 12 GB 显存上用 `-cmoe` 混合卸载 35.7 GB `UD-Q4_K_XL` 时，热专家驻留于 4,096 MiB 显存缓存，冷专家则在 CPU + DDR5 上实时反量化。**Ryzen 9 9955HX3D** 仅 CCD0 独享 96 MB 3D V-Cache，若盲目跨双 CCD 绑核（`--cpu-mask 0x55555555 -t 16 --poll 100`），Infinity Fabric 跨片争抢会让解码速度腰斩至 **~31 tok/s**；而将解码线程锁定到 CCD0 的 8 个物理核、同时保留 16 线程做 prefill（`-t 8 -tb 16 --cpu-mask 0x00005555 --cpu-strict 1 --moe-cache-mib 4096`），配合 `DFlash2-Q8_0` 块并行投机解码（本地 `--spec-draft-n-max 4`；云端 G4 取 `n=6` 可达单路 **357.31 tok/s**、8 并发 **814.31 tok/s**），即可将本地解码速度从 **65.49 推至 78.19 tok/s**。

同样具有普适参考价值的是 `TECHNICAL_REPORT.md` 中的三档量化实测（10 题工科 `bench_10`）：`UD-Q2_K_XL`（25.8 GB）与 `UD-IQ2_XXS`（21.8 GB）总耗时反而比 `UD-Q4_K_XL`（35.7 GB）慢了 **20.9%–24.9%**（**2,954.8 s / 3,053.0 s** vs. **2,444.0 s**），且准确率下降（94–95/100 vs. 100/100；Hell-Bench v1 前 7 题从 6/7 跌至 4/7）。背后存在三重叠加惩罚：CPU AVX-512 反量化 2-bit/IQ2 查表网格的指令开销更高；主模型 Logits 漂移使 `DFlash2-Q8_0` 投机接收率从 **37%–51% 暴跌至 28%–40%**；低精度带来的不确定性让模型多吐 **+13.7% 至 +15.1%** 的犹豫 Token。

### 2. 中层“护眼”极轻量化 LoRA（`v4`，0.99 MiB）与浅层视觉保护

通过检查 `training_scripts/g4_phase8_stem_rft_v4_midlayer_mm_final.py` 的权重导出与 `hf_device_map`，作者确认 `Qwen4-35B-A3B` 采用 **40 层 Mamba/DeltaNet + 每 4 层 1 个全注意力层**的混合拓扑（全注意力层位于 `blk.3, 7, 11, 15, 19, 23, 27, 31, 35, 39`）。四代 On-Policy RFT（`v1` → `v4`）完整暴露了纯文本微调破坏多模态几何理解的机理：

- `v1`（`r=16`，`blk.3/7/11`，9 条精简正确轨迹，约 7 步）：本地守住 **50/50**，纯文本/代码提速 16.6%。
- `v2`（同样浅层，25 条轨迹，约 21 步即 3 倍纯文本梯度）：云端纯文本升至 `8/12`，但本地跌至 **34/50**——`01_M1_axial` 把单/双边切槽截面积错看 2 倍，竟然与 `UD-IQ2_XXS` 量化噪声**犯下完全相同的几何错误**，说明浅层全注意力（`blk.3`、`blk.7`）紧接 `mmproj-BF16` 注入，是多模态细粒度空间绑定的敏感咽喉。
- `v3`（`r=16`，覆盖前 20 层 40 个张量）：出现典型权重过冲，`scale=0.5`（7/12）反超 `scale=1.0`（6/12）。
- **`v4`（0.99 MiB，`r=8, α=16, dropout=0.10, wd=0.05, Cosine 1.5e-5, 2 ep`）**：**硬冻结 0–10 层**彻底保护 `blk.3` 与 `blk.7`，只训练中后层全注意力（`blk.11 / 15 / 19`，24 个张量），语料采用 **22 条三域零泄漏交错样本**（12 条最短 `Hell-Bench v2` 正确轨迹 + 7 道留出考研题 + 3 道 `Hell-Bench v1` 锚点）。

训练脚本里的底层工程绕坑也很务实：`bitsandbytes` 4-bit 因未能正确量化 Qwen4 的 3D 融合 MoE 专家张量导致 95 GiB OOM，`trl.SFTTrainer` 则与 `qwen4_moe` 压缩掩码签名冲突；因此 `g4_phase8` 直接采用原生 BF16 + `device_map="auto"`（保证 Mamba `causal_conv1d` 核留在 CUDA）、动态读取 `hf_device_map` 中常驻 GPU 且 `layer >= freeze_until` 的层号，用 25 行纯 PyTorch `AdamW` + assistant-only loss 循环完成训练并导出 F16 GGUF。

### 3. 22 ms 动态 LoRA 热切与 Plan Ω 视觉代码解释器

即便 `v4` 冻结了浅层，直接全局挂 `scale=0.5` 在某道化工识图题（`06_C1`）上仍有失分。`src/qwen4_planA_proxy.py` 给出的工程破局极为干脆：在转发 `/v1/chat/completions` 前，`_sync_dynamic_lora_scale` 自动扫描消息中是否含 `image_url` / `input_image`，直接调用 `llama-server` 原生 `POST /lora-adapters`（实测约 **22 ms**，无需重启），**有图请求切至 `scale=0.0`**（零视觉漂移）、**纯文本请求切至 `scale=0.5`**（吃满 RFT 提速与提分）。这也顺带避开了 Windows 下 `--lora-scaled D:\...\v4.gguf:0.5` 因盘符冒号解析冲突的坑——`launch_champion.py` 只传 `--lora <路径>`，把倍率全权交给代理控制。

在不动权重的前提下，`src/qwen4_planA_proxy.py` 还集成了一套贴近实战的 STEM 可靠性增强层：

- **主动剥离 OpenAI `tools` 协议：** 代理直接剔除 `tools`、`tool_choice` 和 `parallel_tool_calls`，让本地 Qwen4 停留在高速稳定的原生对话分布中，改为引导模型直接输出标准 ````python` 代码块。
- **0.04 秒确定性 CV 预定位 + 0–1000 外框坐标标尺（`add_margin_ruler_data_url`）：** 图片进入前先自动裁去多余白边（零成本提升有效 ViT 分辨率），再经 NumPy 行墨迹密度扫描（`pre_analyze_diagram_cv`）检测多题同页扫描件与主水平杆件/轴线区并注入坐标提示，最后在原图外圈绘制 44 px 不遮挡画面的红 X / 蓝 Y `0–1000` 标尺。
- **Plan Ω 6× 裁图与像素对称互相关校验（`OMEGA_SANDBOX_PRELUDE`）：** 面对细密箭头或复杂管路，模型可在代码块中调用预装的 `save_crop(name, x1, y1, x2, y2, scale=6)`（最多 4 张、单边封顶 560 px、边缘自动画 `0%–100%` 蓝色刻度线）。脚本退出时 `atexit` 触发 `_auto_compare_saved_crops`，把尺寸相近的裁图质心对齐到 48×48 墨迹图块，在 `±8 px` 位移内计算原图（`corr_same`）与上下翻转（`corr_vflip`）的归一化互相关系数，直接向标准输出打印客观的 `同向 (SAME)` / `上下反向 (OPPOSITE / V-FLIPPED)` 判定，专门克制 VLM 对扭矩/力偶箭头方向的幻觉。若模型手滑写出语法错误导致 `SyntaxError`，`exec_run_omega_python` 还会用正则抢救合法的 `save_crop(...)` 调用并自动重跑。
- **免返工 Python 校验沙箱：** 每次执行前自动注入 NumPy 2.0 `np.trapz -> np.trapezoid` 兼容垫片、清洗全角负号 `−` / `–`，耗时 ≥ 1,500 ms 时自动追加 `[perf_timing]` 反馈给模型，并在纯文本复核轮（Turn 2）剥离历史大图载荷（设 `reasoning_effort="low"`、`max_tokens=1536/3072`），避免为简短验算重复做几十秒图像 prefill。

### 4. 有界预算的 Route 7.1 红蓝对抗与 `/deep` 模式

只有当沙箱输出命中明确的逻辑/断言错误（`FAIL`、`MISMATCH`、`WRONG_ANSWER`、`AssertionError`——刻意排除了普通 `Traceback` 以免小拼写错误误升级）或用户输入 `/deep` 指令时，代理才跳过常规 Turn 2 直接进入 **Route 7.1 红蓝军三角对抗**（`run_red_team_adversarial`）：无状态**红军**（`max_tokens=2560`, `temp=0.35`）脱离旧对话包袱专门找漏洞并编写独立暴力枚举/状态演化反例脚本，经本地沙箱实跑后，再交由**蓝军**（`max_tokens=4096`, `temp=0.20`）严格基于沙箱客观输出重构最终答案。这一机制正是云端 **Hell-Bench v2** 达成 **15/15** 的关键推手。

## 源码级细节、局限与注意事项

对照源码与文档，以下几项工程边界在使用或二次开发时值得提前知晓：

- **动态 LoRA 切换以请求串行化为前提：** `llama-server` 的 `/lora-adapters` 属于后端全局状态，因此开启 `QWEN4_LORA_AUTO=1` 时，代理会用 `_LORA_REQUEST_LOCK` 把整次多轮对话请求串行锁住。这对单人单槽本地部署（`-np 1`）非常合适，但不支持单后端上的图文并发混跑。
- **默认并非强隔离 OS 沙箱：** 代理默认以当前进程账号权限执行模型生成的 Python 代码。尽管源码提供了 `QWEN4_PY_EXEC=0`、`QWEN4_PY_ISOLATED=1`、`QWEN4_PY_MEMORY_MIB`、Linux `unshare` 断网（`QWEN4_PY_NO_NETWORK=1`）和严格 `CORS_ORIGIN` 校验，面向非信任输入仍须外挂容器或系统级沙箱。
- **提示词具有较强领域定制色彩，本地评测集样本量偏小：** 代理内置的避坑清单（`切槽/拉压`、`离心泵/柏努利`、`conv/卷积`）、文科路由（`detect_is_humanities`）与本地知识卡钩子（`retrieve_local_kb`）明显围绕中文工科考研与算法性能题打磨；同时本地零泄漏留出集仅含 **5 道题**，`v4` 训练集仅 **22 条轨迹**（且原始扫描图与训练轨迹未随开源仓分发）。
- **启动器与双模型路由器的配置差异：** 实际挂载 `qwen4_stem_rft_v4.gguf` 并启用 `QWEN4_LORA_AUTO=1` 的入口是 `src/launch_champion.py`；而 `src/qwen4_dsh_router.py` 在拉起 STEM 引擎时并未传 `--lora` 且默认将 `QWEN4_LORA_AUTO` 设为 `0`，若想兼得双引擎热切与 `v4` 动态倍率，需手动将相关参数同步到路由器中。
- **硬件与引擎版本耦合度高：** 78.19 tok/s 冠军配置依赖支持 Qwen4 多模态、DFlash2 与 `--moe-cache-mib` 的较新 `llama-server`（作者测试版本 `13004`）及 X3D 双 CCD 拓扑；换用其他机器需加 `--portable` 降级运行。

## 可复用的实践启示

1. **在混合卸载 MoE + 投机解码场景下，量化必须做端到端整机实测。** 一旦把 CPU 反量化开销、草稿模型 Logits 失配和低精度导致的思考膨胀合算进来，2-bit 量化完全可能在速度与精度上双输给 `UD-Q4_K_XL`。
2. **多模态模型做纯文本微调时要护住浅层跨模态注意力。** 针对混合 Mamba/全注意力架构，冻结浅层（`0..10`）能大幅减少视觉几何漂移；若要求零视觉退化，通过 `llama-server` 的 `/lora-adapters` 在代理层按请求做 `0.0 / 0.5` 热切是单实例下最省显存的解法。
3. **几十行确定性 CV + Python 辅助工具，在工程识图上往往比堆提示词更有效。** 自动切白边、不遮挡画面的 `0–1000` 外框标尺，加上裁图退出时自动运行的上下翻转像素互相关校验，把模糊的视觉猜测转化成了模型无法回避的客观数值证据。
4. **本地小/中模型与其强行拟合函数调用协议，不如直接约束原生代码块 + 按需触发无状态红蓝对抗。** 保持原生对话分布保住了吞吐，把重型反例验算严格留给明确报错或 `/deep` 则控制住了日常响应延迟。

</div>

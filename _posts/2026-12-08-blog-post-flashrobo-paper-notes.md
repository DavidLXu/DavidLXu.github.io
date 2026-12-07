---
title: "[Paper Notes] FlashRobo: Your VLM is a Robot Policy via Real-Time Reasoning"
date: 2026-12-08
permalink: /posts/2026/12/flashrobo-paper-notes/
excerpt: "FlashRobo accelerates open VLM robot policies into near real-time closed-loop control (>1 Hz on LIBERO) by combining success-gated length-aware GRPO post-training (0.66x tokens, +4.4 pp SR), rollout-trained DFlash2 speculative decoding (acceptance length 4.06, 3.54x faster), and NVFP4 MegaKernel-TP2 serving across two B300 GPUs (4.6 ms/step, >1,000 TPS), cutting LIBERO thinking latency 14x from 18.2 s to 1.3 s."
tags:
  - Paper Notes
  - VLM Policy
  - Robot-Use Agent
  - Real-Time Inference
  - Reinforcement Learning
  - Speculative Decoding
  - Quantization
  - Manipulation
  - Zero-Shot Generalization
  - Simulation
---

<div data-lang="en" markdown="1">

## TL;DR

Open vision-language models (VLMs) can act directly as general robot policies—reading camera frames and proprioception, reasoning in text, and outputting end-effector poses without a separate action head—yet overthinking blocks closed-loop control. Starting from **PEAR-27B** (`Qwen3.8-27B-PEAR`), which averages **3,230 reasoning tokens per LIBERO decision** (**18.2 s** plain autoregressive; **4.3 s** even with its published single-GPU megakernel and drafter on a GB300), **FlashRobo** factorizes thinking latency as $t_{\text{think}} = (N_{\text{tok}} \times t_{\text{step}}) / a$ and optimizes all three factors jointly in an open-source, model-agnostic pipeline:

1. **Efficient-reasoning post-training ($\downarrow N_{\text{tok}}$):** GRPO with a **success-gated, length-aware reward** prefers shorter reasoning only on scenes the policy already solves reliably, cutting episode tokens to **0.66×** of PEAR-27B while raising success by **+4.4 percentage points** across four benchmarks and two token budgets (64k, 128k).
2. **Rollout-trained multi-token prediction ($\uparrow a$):** Fine-tuning a 5-layer **DFlash2** block drafter (1.665B parameters) on the policy's own robot rollouts lifts lossless acceptance length from **3.20 to 4.06** and accelerates SGLang decoding by **3.54×**.
3. **NVFP4 + 2-GPU decode megakernel ($\downarrow t_{\text{step}}$):** Extending PEAR's persistent decode megakernel to tensor parallelism across **2×B300** GPUs (**MegaKernel-TP2**) collapses ~1,303 tiny SGLang kernels per step into **1 persistent kernel**, cutting step latency from **8.2 ms to 4.6 ms** and decoding at **1,012–1,160 TPS** (≤16k prompts) and **803–880 TPS** end to end across episodes up to 64k tokens (**1.7×** faster than SGLang with the same drafter and NVFP4 weights).

Together, these three components slash LIBERO thinking time **14.1×** from **18.2 s to 1.3 s** (**3.4×** faster than accelerated PEAR-27B). Half of LIBERO decisions finish within **0.73 s** (including 0.3 s TTFT) with full chains of thought, lifting median decision rate from **0.53 Hz to 1.37 Hz** on LIBERO and **0.34 Hz to 0.78 Hz** on RoboDojo. At a 128k budget, **FlashRobo-27B** preserves and slightly improves out-of-distribution transfer, leading $\pi_{0.5}$ by **+10.3 pp** on **LIBERO-Pro** (63.6% vs. 53.3%) and **+5.3 pp** zero-shot on **RoboLab-120** (33.3% vs. 28.0%).

## Paper and reading version

**FlashRobo: Your VLM is a Robot Policy via Real-Time Reasoning**, by Xiyuan Yang†, Lingjie Chen†, Pinxin Liu†, Shentao Yang, Tianxin Wei, Chenyue Li, Xuying Ning, Yuejia Li, Jing Lyu, Jianshu Zhang, Bingxuan Li, Rui Pan, Hanghang Tong\*, Jingrui He\*, and Zhenyu Liao\* (UIUC, University of Rochester, UT Austin, Meta, Stanford, UC Berkeley, Northwestern, and independent researchers; †equal contribution, \*corresponding authors). These notes cover the 2026 technical report (`FlashRobo.pdf`). [PDF](https://xiyuanyang45.github.io/FlashRobo/paper/FlashRobo.pdf) · [Project page](https://xiyuanyang45.github.io/FlashRobo/) · [Code](https://github.com/xiyuanyang45/FlashRobo) · [Models (Hugging Face)](https://huggingface.co/collections/DCTR/flashrobo-6b1224b4b49760f678db3fc1)

## Motivation: breaking the VLM latency wall by factorizing thinking time

Specialist action models—VLAs like $\pi_{0.5}$ and world action models like DreamZero—excel on trained distributions ($\pi_{0.5}$ hits **96.9%** on LIBERO), yet drop sharply under task perturbations or unseen robot arms. VLM-native policies invert this trade-off by treating manipulation as another general reasoning task alongside coding, math, and computer use: each decision reads visual observations and arm state, reasons in text, emits one JSON end-effector pose plus gripper command executed via IK, and appends the next observation to an untruncated context.

The catch is decision latency. Because a physical robot blocks on a single batch-size-1 request before moving, one decision's thinking time factorizes cleanly into three multiplicative knobs:

$$
t_{\text{think}} = \frac{N_{\text{tok}} \times t_{\text{step}}}{a},
$$

where $N_{\text{tok}}$ is the number of tokens emitted per decision, $t_{\text{step}}$ is the wall-clock time of one verification/decoding step, and $a$ is the acceptance length (tokens accepted per step under multi-token prediction). FlashRobo targets all three knobs sequentially so gains multiply ($2.4\times \times 3.5\times \times 1.7\times \approx 14\times$) without changing the model family or sacrificing reasoning generality.

```mermaid
flowchart TD
    A["Base VLM Policy: PEAR-27B (Qwen3.8-27B-PEAR, 3.23k tok/decision, 18.2 s plain / 4.3 s GB300)"] --> B["Stage 1: Efficient-Reasoning Post-Training (GRPO + LoRA r=64)"]
    B --> B1["Success-gated length reward -> 0.66x episode tokens, 1.36k tok/decision (2.4x fewer), +4.4 pp SR"]
    B1 --> C["Stage 2: Multi-Token Prediction (DFlash2 5-layer 1.665B Drafter)"]
    C --> C1["2-stage fine-tuning on 6.5k PEAR + 296 FlashRobo rollouts -> acceptance length 3.20 -> 4.06 (3.54x faster)"]
    C1 --> D["Stage 3: Deployment Optimization (NVFP4 + MegaKernel-TP2 on 2xB300)"]
    D --> D1["640-trajectory NVFP4 calibration + 1 persistent fused kernel (128 NVLink exchanges) -> 4.6 ms/step, >1,000 TPS (1.7x vs SGLang)"]
    D1 --> E["FlashRobo-27B Closed-Loop Policy: 1.3 s mean / 0.73 s median thinking -> 1.37 Hz on LIBERO (14.1x speedup)"]
```

## Core method

### 1. Efficient-reasoning post-training via success-gated GRPO ($\downarrow N_{\text{tok}}$)

Standard binary outcome RL (used in PEAR) gives identical reward to a 3,000-token success and a 30,000-token success, leaving long, redundant chains of thought untouched. Conversely, a naive global length penalty risks crushing rare, hard-won successes on difficult scenes. FlashRobo introduces a **group-relative, success-gated reward**. Each GRPO step samples 12 scenes and runs 8 rollouts per scene. Failed rollouts receive $0$ (or $-0.25$ on RoboDojo when breaking the scene), while successful rollout $i$ earns:

$$
r_i = 1 - \lambda(p)\left(1 - \max\!\left(f, \frac{L_{\min}}{L_i}\right)\right),
$$

with four interacting pieces:

- **Total rollout cost $L_i$:** generated tokens plus a fixed per-decision overhead $c$ ($c = 900$ tokens on LIBERO; $c = 2,500$ on RoboDojo), preventing the policy from gaming token length by splitting one decision into many short turns.
- **Relative efficiency $L_{\min}/L_i$ and floor $f$:** the shortest success in the 8-rollout group always earns $1.0$; longer successes decay proportionally down to a floor $f$ ($0.60$ on LIBERO; $0.75$ on RoboDojo), keeping every success far above failure.
- **Success-rate gate $\lambda(p)$:** equals $0$ whenever at most half of the 8 rollouts succeed ($p \le 0.5$) and increases linearly to $1$ at $p = 1$. On hard scenes where successes are rare, long chains of thought keep full reward $1.0$; once the policy solves a scene reliably, the reward smoothly presses for concise reasoning.

Optimization uses **GRPO** (group-mean advantage) with a **rank-64 LoRA** ($\alpha = 128$) on attention and **Gated DeltaNet** projections for just **76 steps** ($\text{lr} = 2\times 10^{-5}$, training episode budgets of 64k on LIBERO and 96k on RoboDojo) over 1,024 of 2,000 LIBERO episodes and 256 of 328 RoboDojo layouts (~**28 hours** on **8×H100** GPUs).

### 2. Rollout-trained multi-token prediction with DFlash2 ($\uparrow a$)

Speculative decoding proposes multiple draft tokens and verifies them in one target forward pass via rejection sampling, preserving the **exact** target output distribution. FlashRobo adopts **DFlash2**, a **5-layer** block draft model (**1.665B** trained parameters, block size 8, sharing the 27B policy's embedding and LM head) that reads target hidden states and proposes the next **7 tokens** in one pass.

Off-the-shelf DFlash2 drafters trained on general text underperform on embodied policies whose outputs alternate long spatial chains of thought with structured JSON poses (acceptance length **3.20**). FlashRobo fine-tunes `Qwen3.8-27B-DFlash2` on robot rollouts (failed episodes included), matching the policy's top-$p$ 0.95 next-token distribution to maximize expected accepted tokens per block:

1. **Stage 1:** 60,000 steps ($\text{lr} = 3\times 10^{-4}$) on 6,490 PEAR-27B LIBERO episodes (376M generated tokens).
2. **Stage 2:** 3,000 steps ($\text{lr} = 3\times 10^{-5}$) on 296 FlashRobo-27B LIBERO episodes.

Notably, Stage 2 shifts offline acceptance by only **0.2%**, showing that a drafter trained on base-policy robot rollouts transfers almost intact to the post-trained policy. Across 44,623 LIBERO and LIBERO-Pro decisions, acceptance length reaches **4.06** (vs. 3.20 for Inco's general drafter and 4.04 for PEAR's retrained drafter), running **3.54× faster** than autoregressive decoding in SGLang on 2×H100.

### 3. NVFP4 quantization and 2-GPU MegaKernel-TP2 ($\downarrow t_{\text{step}}$)

At batch size 1, a 27B decoding step needs only a few milliseconds of math, yet standard serving frameworks choke on launch overhead: **SGLang 0.5.23** with DFlash on **2×B300** launches roughly **1,303 GPU kernels per draft+verify step**, of which **83%** execute in under **10 µs**. Out of **8.2 ms** per step, **3.6 ms** goes purely to kernel launches and synchronization while computation takes **4.6 ms**.

FlashRobo eliminates this bottleneck by combining **NVFP4** weights with **MegaKernel-TP2**:

- **Persistent 2-GPU fused kernel:** Building on PEAR's single-GPU megakernel, MegaKernel-TP2 executes every 27B layer, the sampler, and the 5-layer DFlash2 drafter inside **one persistent GPU kernel** (144 cooperative thread arrays per launch on 2×B300). Attention heads and MLP columns follow vLLM-style tensor-parallel sharding across the two GPUs; after each row-parallel op, the GPUs exchange partial sums over NVLink (**128 exchanges/step** at ~**1.9 µs** each). Embeddings, the output head, and the draft model are replicated on both GPUs so drafting and sampling require zero cross-GPU communication.
- **Trajectory-calibrated NVFP4:** Weights are quantized to NVFP4 with a BF16 KV cache using NVIDIA Model Optimizer's Qwen3.8-27B recipe, replacing standard text calibration data with **640 long robot trajectories** generated by the policy itself.

A full draft+verify step drops from **8.2 ms to 4.6 ms** (3.19 ms policy + 0.53 ms drafter per launch). For prompts up to 16k tokens (excluding prefill), MegaKernel-TP2 reaches **1,012–1,160 TPS** vs. **553–597 TPS** for SGLang+DFlash (**1.85×** faster). End to end over whole episodes (prefill included, contexts up to 64k), it delivers **803–880 TPS** vs. **423–534 TPS** (**1.7×** faster on average), with step time growing gently at **~0.0052 ms per 1k tokens** above 3.75 ms.

## Experiments and main results

### 1. Benchmarks, token reduction, and multi-budget success (Tables 1, 2 & 4)

Evaluation spans four simulated benchmarks under PEAR's harness (BF16 weights, temperature 1.0, top-$p$ 0.95, 1 rollout/episode): **LIBERO** (40 training tasks, Franka, MuJoCo), **RoboDojo** (2 training tasks across 328 layouts, dual ARX X5 arms, Isaac Sim), **LIBERO-Pro** (40 LIBERO tasks under 4 unseen perturbations: new instructions, swapped objects, moved layouts), and **RoboLab-120** (120 unseen zero-shot tasks on an unseen Franka + Robotiq setup in Isaac Sim). FlashRobo-27B uses its training prompt (which adds small scene-object picture cards on LIBERO, LIBERO-Pro, and RoboDojo; RoboLab-120 has no cards, so both VLM policies share the exact same prompt).

| Benchmark (Setting) | Policy | SR @ 64k (%) | SR @ 128k (%) | SR @ 256k (%) | Tokens @ 128k | Tokens @ 256k (Ratio) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| LIBERO (Trained) | PEAR-27B | 68.3 | 71.6 | 72.5 | 38.5k | 48.5k |
| LIBERO (Trained) | **FlashRobo-27B** | **73.1** (+4.8) | **74.3** (+2.7) | **74.5** | **22.2k** (-42%) | **23.0k (0.47×)** |
| RoboDojo (Trained) | PEAR-27B | 52.1 | **71.3** | **72.6** | 52.1k | 55.1k |
| RoboDojo (Trained) | **FlashRobo-27B** | **66.2** (+14.1) | 69.5 (-1.8) | 69.5 | **28.9k** (-45%) | **28.9k (0.52×)** |
| LIBERO-Pro (Unseen tasks) | PEAR-27B | 57.9 | 62.6 | 63.4 | 45.8k | 56.2k |
| LIBERO-Pro (Unseen tasks) | **FlashRobo-27B** | **62.8** (+4.9) | **63.6** (+1.0) | **63.7** | **26.3k** (-43%) | **26.8k (0.48×)** |
| RoboLab-120 (Unseen arm+tasks) | PEAR-27B | 20.0 | 31.7 | **36.7** | 89.0k | 143.0k |
| RoboLab-120 (Unseen arm+tasks) | **FlashRobo-27B** | **27.9** (+7.9) | **33.3** (+1.6) | 35.4 | **66.3k** (-26%) | **90.0k (0.63×)** |

Across the eight benchmark×budget pairs at 64k and 128k, FlashRobo-27B beats PEAR-27B on seven pairs by **+4.4 pp** on average while using **0.66×** the episode tokens (gains peak at **+4.8 to +14.1 pp** under the tight 64k budget, where concise reasoning lets episodes finish before running out of tokens). Even at 256k—where PEAR-27B catches up within 1.3–3.1 pp (RoboDojo paired 95% CI: $[-9.1, +3.0]$)—FlashRobo-27B still uses **0.47×–0.63×** as many tokens. Per decision on LIBERO, FlashRobo-27B drops mean length from **3.23k to 1.36k tokens** (median **454** vs. **1,185**).

### 2. End-to-end latency breakdown (Fig. 1 & Fig. 6)

Adding components sequentially on LIBERO demonstrates multiplicative latency reduction:

| Configuration | Mean Thinking Time ↓ | Speed-up vs. Plain PEAR |
| --- | ---: | ---: |
| PEAR-27B (plain autoregressive, 177 TPS) | 18.23 s | 1.0× |
| PEAR-27B accelerated (DFlash2 + 1-GPU megakernel, 747 TPS) | 4.32 s | 4.2× |
| + ① Efficient-reasoning post-training (1.36k tok) | 1.82 s | 10.0× |
| + ② Rollout-trained DFlash2 ($a = 4.06$) | 1.43 s | 12.7× |
| + ③ NVFP4 + MegaKernel-TP2 (1,054 TPS @ 15k ctx) | **1.29 s** | **14.1×** |

Including 0.69 s of simulator execution, total round duration drops from **18.9 s** (plain PEAR) and **5.0 s** (accelerated PEAR) down to **2.0 s**. Using the median decision length (454 tokens + 0.3 s TTFT = **0.73 s** vs. 1.9 s for accelerated PEAR), median decision frequency climbs from **0.53 Hz → 1.37 Hz** on LIBERO and **0.34 Hz → 0.78 Hz** on RoboDojo.

### 3. Generalization against specialist VLAs and WAMs (Table 3, 128k budget)

| Policy | Type | LIBERO (Trained) | LIBERO-Pro (Unseen tasks) | RoboLab-120 (Unseen arm & tasks) |
| --- | --- | ---: | ---: | ---: |
| $\pi_{0.5}$ | VLA | **96.9%** | 53.3% | 28.0% |
| DreamZero | WAM | 75.1% | 13.5%† | 25.7% |
| PEAR-27B | VLM Policy | 71.6% | 62.6% | 31.7% |
| **FlashRobo-27B** | **VLM Policy** | 74.3% (+2.7) | **63.6%** (+1.0 / **+10.3 vs. $\pi_{0.5}$**) | **33.3%** (+1.6 / **+5.3 vs. $\pi_{0.5}$**) |

*(†DreamZero LIBERO-Pro from Cycle WAM across four selected conditions.)* Specialist VLAs dominate their trained domain ($\pi_{0.5}$ leads by 22.6 pp on LIBERO), yet the ranking flips under perturbations and zero-shot cross-embodiment transfer—and shortening reasoning via FlashRobo retains the entire generalization edge of the base VLM.

## Strengths and limitations

**Strengths.** FlashRobo delivers a crisp systems-plus-RL co-design built directly around the latency equation $t_{\text{think}} = N_{\text{tok}} t_{\text{step}}/a$. Each layer is well motivated and measured cleanly in isolation: the success-gated reward prevents length penalties from harming rare hard-scene solves, rollout-matched speculative decoding is strictly lossless, and MegaKernel-TP2 removes the exact 3.6 ms kernel-launch tax that dominates batch-1 LLM serving. Releasing all three stages (`1_post_training`, `2_multi_token_prediction`, `3_deployment`) plus BF16, NVFP4, and DFlash2 checkpoints makes the stack directly reusable for other VLM policies.

**Limitations.** First, the policy emits **one pose per decision**, tightly coupling reasoning frequency with control smoothness even at 1.37 Hz. Second, reasoning length remains **heavy-tailed** (mean 1.36k vs. median 454 tokens), because episode-level rewards do not cap individual slow turns. Third, the **untruncated context** degrades speculative acceptance (4.63 at ≤16k → 3.68 at >64k) and still exhausts 64k budgets on long RoboLab-120 episodes (+7.5 pp going from 64k to 256k). Fourth, all evaluations are **simulation-only** and require **2×B300** GPUs per robot for the flagship MegaKernel-TP2 numbers; additionally, FlashRobo-27B includes small scene-object picture cards in its prompt on LIBERO, LIBERO-Pro, and RoboDojo while PEAR-27B uses its own prompt (prompts are identical on RoboLab-120). Finally, a substantial **in-distribution precision gap** remains against dedicated VLAs (74.3% vs. 96.9% on LIBERO).

## Takeaways for research and practice

1. **Gate length penalties on scene-level mastery during reasoning RL.** Setting $\lambda(p) = 0$ until rollout success exceeds 50% and charging a per-turn cost $c$ lets GRPO trim 34%–53% of reasoning tokens without sacrificing difficult tasks or zero-shot transfer.
2. **Train speculative drafters on embodied rollouts—even failed ones.** General-text drafters miss the repetitive spatial-reasoning + JSON-pose structure of robot policies; domain-matched DFlash2 training lifts acceptance from 3.20 to 4.06 and transfers across post-training updates with almost zero re-tuning (0.2% delta).
3. **Batch-1 embodied serving is kernel-launch bound.** When one robot waits on a single reasoning stream, launching ~1,300 tiny kernels wastes ~44% of step latency; persistent megakernels with NVLink TP and trajectory-calibrated NVFP4 unlock >1,000 TPS on 27B models.
4. **Next levers for true closed-loop VLM control:** combine FlashRobo's serving stack with multi-pose action chunking (or a low-level controller), per-decision token budgets to tame tail latency, episodic history compaction, and smaller distilled backbones (e.g., 4B policies like Neso-4B).

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

开源视觉语言模型（VLM）已经可以直接作为通用机器人策略——读取相机图像与机械臂本体状态、用文本推理并输出末端执行器位姿，无需独立动作头——但“过度思考”严重阻碍了闭环实时控制。以基线模型 **PEAR-27B**（`Qwen3.8-27B-PEAR`）为例，它在 LIBERO 上单次决策平均生成 **3,230 个推理 token**（普通自回归解码耗时 **18.2 秒**；即便在 GB300 上叠加官方草稿模型与单卡 megakernel 仍需 **4.3 秒**）。**FlashRobo** 将单步思考耗时拆解为 $t_{\text{think}} = (N_{\text{tok}} \times t_{\text{step}}) / a$，并提出一套开源、模型无关的三段式加速框架，同时优化三个乘性因子：

1. **高效推理后训练（降低 $N_{\text{tok}}$）：** 采用带**成功率门控的长度感知奖励**运行 GRPO，仅在策略已能稳定解出的场景中偏好更短思维链，在四个基准与两档预算（64k、128k）上平均将每回合生成 token 压缩至 PEAR-27B 的 **0.66×**，同时成功率提升 **+4.4 个百分点**。
2. **基于策略轨迹的多 Token 预测（提升 $a$）：** 在策略自身的机器人 rollout 数据上微调 5 层 **DFlash2** 块草稿模型（1.665B 参数），在无损保持目标分布的前提下将平均接受长度从 **3.20 提升至 4.06**，SGLang 解码加速 **3.54×**。
3. **NVFP4 量化与双卡解码 Megakernel（降低 $t_{\text{step}}$）：** 将 PEAR 单卡持久化解码 megakernel 扩展至 **2×B300** 张量并行（**MegaKernel-TP2**），把 SGLang 每步约 1,303 个碎小核函数融合为 **1 个持久化核函数**，单步延迟从 **8.2 ms 降至 4.6 ms**；≤16k 提示词解码速率达 **1,012–1,160 TPS**，含 prefill 且上下文增长至 64k 的全回合端到端速率达 **803–880 TPS**（同草稿模型与 NVFP4 权重下较 SGLang 快 **1.7×**）。

三者叠加使 LIBERO 单次决策思考耗时从 **18.2 秒降至 1.3 秒**（较原生 PEAR-27B 提速 **14.1×**，较已加速版 PEAR-27B 提速 **3.4×**）；中位决策仅需 **0.73 秒**（含 0.3 秒首 token 延迟）即可输出完整思维链，中位决策频率在 LIBERO 上从 **0.53 Hz 升至 1.37 Hz**、RoboDojo 上从 **0.34 Hz 升至 0.78 Hz**。在 128k 预算下，**FlashRobo-27B** 完整保留并小幅增强了分布外泛化，在扰动任务 **LIBERO-Pro** 上领先 $\pi_{0.5}$ **+10.3 pp**（63.6% vs. 53.3%），在未见机械臂的 **RoboLab-120** 零样本测试上领先 **+5.3 pp**（33.3% vs. 28.0%）。

## 论文与阅读版本

**FlashRobo: Your VLM is a Robot Policy via Real-Time Reasoning**，作者为 Xiyuan Yang†、Lingjie Chen†、Pinxin Liu†、Shentao Yang、Tianxin Wei、Chenyue Li、Xuying Ning、Yuejia Li、Jing Lyu、Jianshu Zhang、Bingxuan Li、Rui Pan、Hanghang Tong\*、Jingrui He\* 与 Zhenyu Liao\*（UIUC、罗切斯特大学、UT Austin、Meta、斯坦福、UC Berkeley、西北大学及独立研究者；†共同一作，\*通讯作者）。本笔记基于 2026 年发布的技术报告（`FlashRobo.pdf`）。[PDF](https://xiyuanyang45.github.io/FlashRobo/paper/FlashRobo.pdf) · [项目主页](https://xiyuanyang45.github.io/FlashRobo/) · [代码](https://github.com/xiyuanyang45/FlashRobo) · [模型合集（Hugging Face）](https://huggingface.co/collections/DCTR/flashrobo-6b1224b4b49760f678db3fc1)

## 动机：用耗时因子分解击穿 VLM 策略的实时性瓶颈

专用动作模型（如 VLA 代表 $\pi_{0.5}$ 与世界动作模型 DreamZero）在已见训练任务上精度极高（$\pi_{0.5}$ 在 LIBERO 达 **96.9%**），但一旦遇到指令/物体/布局扰动或更换未见机械臂便大幅掉点。VLM 原生策略采取相反路线，把机械臂操作视为与编程、数学、计算机操控并列的通用推理任务：每轮读取图像与本体状态、生成文本推理、输出单条 JSON 末端位姿与夹爪指令交由 IK 执行，并将新观测持续追加到不截断的上下文中。

这一路线的核心障碍在于推理延迟。物理机器人每次移动前都在等待单个 batch=1 请求返回，其单步思考耗时可精确分解为三个乘性因子：

$$
t_{\text{think}} = \frac{N_{\text{tok}} \times t_{\text{step}}}{a},
$$

其中 $N_{\text{tok}}$ 为单次决策输出 token 数，$t_{\text{step}}$ 为单次解码/验证步长耗时，$a$ 为多 token 预测（投机解码）的每步接受长度。FlashRobo 按顺序击破三个因子，让各层收益以乘积形式叠加（$2.4\times \times 3.5\times \times 1.7\times \approx 14\times$），在不改动底座架构的前提下逼近实时控制。

```mermaid
flowchart TD
    A["基座 VLM 策略：PEAR-27B（Qwen3.8-27B-PEAR，3.23k tok/步，普通 18.2 s / GB300 4.3 s）"] --> B["阶段 1：高效推理后训练（GRPO + LoRA r=64）"]
    B --> B1["成功率门控长度奖励 -> 回合 token 降至 0.66x，单步 1.36k tok（省 2.4x），SR +4.4 pp"]
    B1 --> C["阶段 2：多 Token 预测（DFlash2 5 层 1.665B 草稿模型）"]
    C --> C1["在 6.5k PEAR + 296 FlashRobo 轨迹上两阶段微调 -> 接受长度 3.20 -> 4.06（解码快 3.54x）"]
    C1 --> D["阶段 3：部署系统优化（NVFP4 + 2xB300 MegaKernel-TP2）"]
    D --> D1["640 条轨迹 NVFP4 校准 + 单步 1 个持久化核函数（128 次 NVLink 通信）-> 4.6 ms/步，>1,000 TPS"]
    D1 --> E["FlashRobo-27B 闭环策略：均值 1.3 s / 中位 0.73 s 思考 -> LIBERO 达 1.37 Hz（提速 14.1x）"]
```

## 核心方法

### 1. 成功率门控的高效推理后训练（降低 $N_{\text{tok}}$）

PEAR 采用二元成败奖励，3,000 token 成功与 30,000 token 成功得分完全相同，毫无压缩冗余思考的动力；但若直接施加全局长度惩罚，又会误伤高难度场景中来之不易的稀疏成功。FlashRobo 提出**组内相对、成功率门控的长度奖励**：每步 GRPO 采样 12 个场景、每场景 rollout 8 次。失败轨迹记 $0$ 分（RoboDojo 中破坏场景记 $-0.25$ 分），成功轨迹 $i$ 的奖励定义为：

$$
r_i = 1 - \lambda(p)\left(1 - \max\!\left(f, \frac{L_{\min}}{L_i}\right)\right),
$$

包含四个协同设计：

- **含轮次成本的总长度 $L_i$：** 等于生成 token 数加上每轮决策固定代价 $c$（LIBERO 取 $c=900$，RoboDojo 取 $c=2,500$），杜绝策略通过把单步思考拆成多轮来规避长度惩罚。
- **组内相对长度 $L_{\min}/L_i$ 与下限 $f$：** 8 次尝试中最短的成功始终拿满分 $1.0$，更长的成功按比例衰减，但保底不低于 $f$（LIBERO 为 $0.60$，RoboDojo 为 $0.75$），确保成功始终远优于失败。
- **成功率门控 $\lambda(p)$：** 当 8 次中成功比例 $p \le 0.5$ 时 $\lambda(p)=0$，随后随 $p$ 线性增至 $p=1$ 时的 $1.0$。困难场景下的罕见长成功保持满分不被惩罚，只有当策略已稳定掌握该场景时才逐步压短思维链。

训练使用 **GRPO** 搭配 **rank-64 LoRA**（$\alpha=128$，作用于注意力层与 **Gated DeltaNet** 投影层），仅更新 **76 步**（学习率 $2\times 10^{-5}$，训练回合预算 LIBERO 64k / RoboDojo 96k），使用 1,024/2,000 个 LIBERO 回合与 256/328 个 RoboDojo 布局，在 **8×H100** 上耗时约 **28 小时**。

### 2. 基于策略自身轨迹的 DFlash2 多 Token 预测（提升 $a$）

投机解码由轻量草稿模型并行提议多个 token，目标大模型单次前向通过拒绝采样校验，严格保证输出分布**完全无损**。FlashRobo 沿用 **DFlash2** 块草稿架构——**5 层**网络、**1.665B** 可训练参数、块大小 8（复用 27B 策略的词嵌入与输出头，读取策略隐状态单次预测后续 **7 个 token**）。

通用文本训练的现成草稿模型难以匹配机器人策略“长空间推理 + JSON 动作”的分布，在 PEAR 论文中接受长度仅 **3.20**。FlashRobo 以策略自身的机器人 rollout（含失败回合）微调 `Qwen3.8-27B-DFlash2`，以策略 top-$p$ 0.95 分布为标签、直接最大化每块期望接受 token 数：

1. **阶段 1：** 在 6,490 条 PEAR-27B LIBERO 回合（3.76 亿生成 token）上训练 60,000 步（$\text{lr}=3\times 10^{-4}$）。
2. **阶段 2：** 在 296 条 FlashRobo-27B LIBERO 回合上微调 3,000 步（$\text{lr}=3\times 10^{-5}$）。

实验发现阶段 2 仅带来 **0.2%** 的离线接受率变化，说明在基座策略轨迹上训练好的草稿模型即可直接迁移到后训练策略。在 LIBERO 与 LIBERO-Pro 共 44,623 次决策上，平均接受长度升至 **4.06**（高于 Inco 通用版 3.20 与 PEAR 重训版 4.04），在 2×H100 SGLang 上相比普通自回归提速 **3.54×**。

### 3. NVFP4 量化与双卡持久化 MegaKernel-TP2（降低 $t_{\text{step}}$）

在单请求（batch=1）具身控制场景下，27B 模型每步有效算力只需数毫秒，常规推理框架的主要瓶颈变成核函数调度开销：**SGLang 0.5.23** 在 **2×B300** 上运行单步草稿+验证会启动约 **1,303 个 GPU 核函数**，其中 **83%** 执行时间不足 **10 µs**；每步 **8.2 ms** 中有 **3.6 ms** 消耗在核函数启动与同步上，纯计算仅占 **4.6 ms**。

FlashRobo 通过 **NVFP4** 量化与 **MegaKernel-TP2** 消除这部分系统税：

- **双卡持久化融合核函数：** 在 PEAR 单卡 megakernel 基础上扩展为两卡张量并行，将 27B 策略全部网络层、采样器与 5 层 DFlash2 草稿模型打包进**单次持久化核函数启动**（2×B300 NVLink，每次启动 144 个 CTA）。注意力头与 MLP 列按 vLLM 方式切分，每次行并行后经 NVLink 交换部分和（每步 **128 次通信**，每次约 **1.9 µs**）；词嵌入、输出头与草稿模型在双卡各存一份，采样与起草零跨卡通信。
- **长轨迹校准的 NVFP4 量化：** 采用 NVIDIA Model Optimizer 的 Qwen3.8-27B 方案将权重量化为 NVFP4（KV Cache 保持 BF16），仅将校准集替换为策略自身生成的 **640 条长机器人轨迹样本**。

单步草稿+验证耗时由此从 **8.2 ms 降至 4.6 ms**（单次启动中主模型占 3.19 ms，草稿模型占 0.53 ms）。在 ≤16k 提示词（不含 prefill）下解码速率达 **1,012–1,160 TPS**，较同配置 SGLang+DFlash（553–597 TPS）快 **1.85×**；在含 prefill、上下文长达 64k 的整回合评测中达到 **803–880 TPS**（SGLang 为 423–534 TPS，均值快 **1.7×**），单步耗时随上下文增长极为平缓（基础 3.75 ms 上每千 token 仅增约 **0.0052 ms**）。

## 实验与核心结果

### 1. 四大基准、Token 压缩与多预算成功率（Tables 1、2 与 4）

评测覆盖四个仿真操作基准（均在 PEAR 评测框架下以 BF16、temperature=1.0、top-$p$=0.95 单回合评测）：**LIBERO**（40 个训练任务，Franka，MuJoCo）、**RoboDojo**（2 类任务 328 个布局，双 ARX X5 臂，Isaac Sim）、**LIBERO-Pro**（LIBERO 施加新指令、换物体、移布局等 4 类未见扰动）以及 **RoboLab-120**（Isaac Sim 下 Franka + Robotiq 夹爪的 120 个零样本新任务）。说明一点评测差异：FlashRobo-27B 在 LIBERO、LIBERO-Pro 与 RoboDojo 上使用其训练期带场景物体小图卡的提示词，PEAR-27B 用自身提示词；RoboLab-120 无图卡，两者提示词完全一致。

| 基准（评测设定） | 策略 | 64k 成功率 (%) | 128k 成功率 (%) | 256k 成功率 (%) | 128k 回合 Token | 256k 回合 Token（占比） |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| LIBERO（已见任务） | PEAR-27B | 68.3 | 71.6 | 72.5 | 38.5k | 48.5k |
| LIBERO（已见任务） | **FlashRobo-27B** | **73.1** (+4.8) | **74.3** (+2.7) | **74.5** | **22.2k** (-42%) | **23.0k (0.47×)** |
| RoboDojo（已见任务） | PEAR-27B | 52.1 | **71.3** | **72.6** | 52.1k | 55.1k |
| RoboDojo（已见任务） | **FlashRobo-27B** | **66.2** (+14.1) | 69.5 (-1.8) | 69.5 | **28.9k** (-45%) | **28.9k (0.52×)** |
| LIBERO-Pro（未见扰动） | PEAR-27B | 57.9 | 62.6 | 63.4 | 45.8k | 56.2k |
| LIBERO-Pro（未见扰动） | **FlashRobo-27B** | **62.8** (+4.9) | **63.6** (+1.0) | **63.7** | **26.3k** (-43%) | **26.8k (0.48×)** |
| RoboLab-120（未见臂+任务） | PEAR-27B | 20.0 | 31.7 | **36.7** | 89.0k | 143.0k |
| RoboLab-120（未见臂+任务） | **FlashRobo-27B** | **27.9** (+7.9) | **33.3** (+1.6) | 35.4 | **66.3k** (-26%) | **90.0k (0.63×)** |

在 64k 与 128k 共 8 组“基准×预算”组合中，FlashRobo-27B 在 7 组上胜出，平均提升 **+4.4 pp** 且仅用 **0.66×** 的生成 token；在吃紧的 64k 预算下优势最大（**+4.8 至 +14.1 pp**），因为更短的思维链让更多回合在预算耗尽前完成任务。即便放宽到 256k 预算使 PEAR-27B 追近至 1.3–3.1 pp 以内（RoboDojo 配对差值 95% 置信区间 $[-9.1, +3.0]$），FlashRobo-27B 依然省去 **37%–53%** 的 token。按单次决策计，LIBERO 均值从 **3.23k 降至 1.36k token**（中位数从 **1,185 降至 454**）。

### 2. 端到端决策耗时逐项拆解（Fig. 1 与 Fig. 6）

在 LIBERO 上逐一叠加三个组件，可清晰看到乘性加速效果：

| 部署配置 | 平均单步思考耗时 ↓ | 相对原生 PEAR 加速比 |
| --- | ---: | ---: |
| PEAR-27B（普通自回归，177 TPS） | 18.23 s | 1.0× |
| PEAR-27B 加速版（DFlash2 + 单卡 megakernel，747 TPS） | 4.32 s | 4.2× |
| + ① 高效推理后训练（1.36k token） | 1.82 s | 10.0× |
| + ② 轨迹微调 DFlash2（$a = 4.06$） | 1.43 s | 12.7× |
| + ③ NVFP4 + MegaKernel-TP2（15k 上下文 1,054 TPS） | **1.29 s** | **14.1×** |

计入 0.69 秒物理执行时间后，单轮总耗时从原生 PEAR 的 **18.9 秒**、加速版 PEAR 的 **5.0 秒**压至 **2.0 秒**。按中位决策长度计算（454 token + 0.3 秒首 token 延迟 = **0.73 秒** vs. 加速版 PEAR 的 1.9 秒），中位决策频率在 LIBERO 上从 **0.53 Hz 升至 1.37 Hz**，RoboDojo 上从 **0.34 Hz 升至 0.78 Hz**。

### 3. 对比专用 VLA 与 WAM 的泛化表现（Table 3，128k 预算）

| 策略模型 | 类型 | LIBERO（已见任务） | LIBERO-Pro（未见扰动） | RoboLab-120（未见臂与任务） |
| --- | --- | ---: | ---: | ---: |
| $\pi_{0.5}$ | VLA | **96.9%** | 53.3% | 28.0% |
| DreamZero | WAM | 75.1% | 13.5%† | 25.7% |
| PEAR-27B | VLM 策略 | 71.6% | 62.6% | 31.7% |
| **FlashRobo-27B** | **VLM 策略** | 74.3% (+2.7) | **63.6%** (+1.0 / **超 $\pi_{0.5}$ 10.3 pp**) | **33.3%** (+1.6 / **超 $\pi_{0.5}$ 5.3 pp**) |

*（†DreamZero 的 LIBERO-Pro 成绩引自 Cycle WAM 的四个选定条件。）* 专用 VLA 在同分布训练任务上仍遥遥领先（$\pi_{0.5}$ 在 LIBERO 领先 22.6 pp），但在任务扰动与跨本体零样本迁移上排名彻底反转；FlashRobo 缩短思维链后完整守住了 VLM 路线的泛化优势。

## 优势与局限

**优势。** FlashRobo 以公式 $t_{\text{think}} = N_{\text{tok}} t_{\text{step}}/a$ 为主轴完成了算法与推理系统的全栈协同优化，每一层都有独立、干净的实测归因：成功率门控奖励避免压缩长度损害困难场景，领域 rollout 微调的 DFlash2 严格无损，MegaKernel-TP2 精准削掉了 batch=1 服务中最致命的 3.6 ms 核函数启动税。完整开源三段代码（`1_post_training`、`2_multi_token_prediction`、`3_deployment`）以及 BF16/NVFP4/DFlash2 权重，方便直接复用到任意开源 VLM 策略。

**局限。** 第一，当前**每次决策只输出一个末端位姿**，即使达到 1.37 Hz 仍将推理频率与控制平滑度硬耦合。第二，决策长度存在明显**长尾分布**（均值 1.36k vs. 中位 454 token），因 Eq. 2 仅约束回合总长度而未对单次慢思考设限。第三，**上下文永不截断**导致长程任务中接受长度从 4.63（≤16k）跌至 3.68（>64k），且 RoboLab-120 在 64k 预算下仍因上下文溢出损失 7.5 pp（对比 256k）。第四，全部实验限于**仿真环境**，且 27B 模型推理部署依赖每台机器人 **2×B300** GPU；此外 FlashRobo-27B 在 LIBERO、LIBERO-Pro 与 RoboDojo 上使用了带物体图卡的提示词，与 PEAR-27B 原提示词略有差异（RoboLab-120 提示词完全相同）。最后，已见任务精细度仍大幅落后于专用 VLA（74.3% vs. 96.9%）。

## 研究与工程实践启示

1. **推理 RL 中必须对长度惩罚加成功率门控。** 将 $\lambda(p)$ 设为成功率过半前归零，并加上单轮固定成本 $c$，可让 GRPO 稳定砍掉 34%–53% 的思维链冗余，同时不损伤难题与跨本体泛化。
2. **用策略自身轨迹（含失败回合）微调投机解码草稿模型。** 通用草稿模型难以预测“空间推理 + JSON 位姿”的具身输出分布；轨迹微调能将接受长度从 3.20 拉到 4.06，且在策略后训练迭代后几乎免重训复用（离线差异仅 0.2%）。
3. **单请求具身部署的头号系统开销往往是核函数启动延迟。** batch=1 下约 1,300 个碎核会吃掉 44% 的步长耗时；持久化 megakernel 结合 NVLink 双卡并行与轨迹校准 NVFP4 是将 27B 模型推过 1,000 TPS 的关键。
4. **迈向真正高频闭环 VLM 控制的下一步组合：** 将 FlashRobo 的低延迟推理底座与多步动作块（action chunking）或底层控制器、单步思考预算上限、回合历史压缩以及更小蒸馏模型（如 4B 级别的 Neso-4B）结合。

</div>

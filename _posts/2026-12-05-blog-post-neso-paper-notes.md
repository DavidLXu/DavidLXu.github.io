---
title: "[Paper Notes] Neso: Unlocking Robot-Use Capability in LLMs Efficiently via Reinforcement Learning"
date: 2026-12-05
permalink: /posts/2026/12/neso-paper-notes/
excerpt: "Neso turns open-weight LLMs (Qwen3.8-27B and Qwen3.5-4B) into direct closed-loop robot-use agents through simulation-only RL on LIBERO-Spatial—combining telescoping progress rewards, a tree-structured curriculum, and staged context annealing—to reach 70.6%/71.6% ID success and zero-shot cross-embodiment and sim-to-real transfer."
tags:
  - Paper Notes
  - Reinforcement Learning
  - Robot-Use Agent
  - LLM Policy
  - Curriculum Learning
  - Distillation
  - Sim-to-Real
  - Zero-Shot Generalization
  - Manipulation
  - Tool Use
---

<div data-lang="en" markdown="1">

## TL;DR

Frontier proprietary models such as GPT-6 Astra can act directly as closed-loop robot controllers through visual feedback, yet open-weight multimodal LLMs start near zero success (**0.2%** for Qwen3.8-27B on LIBERO-Spatial) and burn massive compute under sparse outcome-only RL (such as vanilla GRPO or DAPO). **Neso** introduces **Neso-RL**, an efficient simulation-only reinforcement learning pipeline that equips open-weight LLMs (**Neso-27B** from Qwen3.8-27B and **Neso-4B** from Qwen3.5-4B) to issue direct end-effector commands over an MCP tool interface—with **no human demonstrations, no depth/calibration inputs, no external perception modules, and no external VLA policies** in its core configuration.

Neso-RL resolves the two bottlenecks of multi-turn embodied LLM RL—reward sparsity and runaway context cost—via three coupled mechanisms: (1) **Progress-Guided Policy Optimization**, combining trajectory rewards with telescoping turn-level physical progress deltas and Monte Carlo returns; (2) **Tree-Structured Curriculum Learning**, unlocking full tasks only after prerequisite grasping and placement leaf subtasks meet verified success quotas; and (3) **Staged Annealing**, progressively disabling context compaction, adding 20-turn stagnation early stopping (~50% compute savings), and finally dropping turn-level shaping in favor of peak-progress outcome refinement. Trained purely on 1,500 LIBERO-Spatial instances in **~1,000 H100-equivalent GPU-hours**, **Neso-27B** jumps from **0.2% to 70.6%** on LIBERO-Spatial while losing only **2.8 / 2.4 percentage points** on LIBERO-Plus / LIBERO-PRO (where $\pi_{0.5}$ drops 8.8 / 30.2 pp). Distilling **~18K** successful 27B RL rollouts (**Neso-18K**) into Qwen3.5-4B plus 30 RL updates yields **Neso-4B**, reaching **71.6%** on LIBERO-Spatial while cutting token usage per trajectory by **48.7%** (21,564 vs. 42,001 tokens). Trained exclusively on a single-arm Franka in MuJoCo, Neso-27B transfers zero-shot to **dual-arm ARX-X5 in Isaac Sim (RoboDojo)** (**60.0%** on General Pick-up; **25.1%** average across 3 tasks; rising to **31.7%** across 6 tasks with a zero-shot RGB-D grounding plugin) and succeeds in **12/40 (30%)** trials across four unseen real-world tasks on a physical dual-arm **OpenArm** robot.

## Paper and reading version

**Neso: Unlocking Robot-Use Capability in LLMs Efficiently via Reinforcement Learning**, by the MolinX Team (Core contributors: Kehan Li, Kun Xiang, Zesen Cheng, Pengchong Qiao, Minghao Zhu, Bohan Hou, Xin Li; Contributors: Minghua Zeng, Siteng Huang, Yaxi Zhao, Xu Wang, Siheng Li; Senior advisory: Chengju Liu, Jianfei Yang, Deli Zhao, Mingxiu Chen). These notes cover **arXiv:2612.02557v1**, submitted December 1, 2026 (paper header dated December 3, 2026). [arXiv abstract](https://arxiv.org/abs/2612.02557v1) · [PDF](https://arxiv.org/pdf/2612.02557v1) · [Homepage](https://molinx.com/research/neso/) · [GitHub](https://github.com/molinx-ai/Neso) · [Hugging Face](https://huggingface.co/collections/molinx-ai/neso)

## Motivation: why sparse outcome RL stalls on open-weight robot-use LLMs

Specialist VLAs and WAMs ($\pi_{0.5}$, Fast-WAM) achieve >96% on in-distribution benchmarks when given expert demonstrations, yet collapse under visual/linguistic perturbations, novel reasoning goals, or cross-embodiment action shifts. Direct **Robot-Use Agents (RUAs)** avoid fixed action spaces by running a closed-loop observe–reason–act cycle through a lightweight end-effector tool API. However, training an open-weight LLM from scratch for direct control via RL hits two severe barriers:

- **Reward sparsity:** When the base policy succeeds on only 0.2% of full-task episodes, terminal binary rewards assign identical zero scores to a rollout that never moves near the object and one that grasps, lifts, and barely misses placement. Under GRPO, all-zero groups yield zero advantage contrast; under DAPO, dynamic sampling discards zero-variance groups and burns massive rollout compute before the first useful gradient update.
- **Long-horizon multimodal context growth:** Every ReAct turn appends multi-view RGB frames, chain-of-thought reasoning tokens, tool calls, and proprioceptive feedback. Unproductive or looping episodes rapidly inflate KV-cache memory, attention latency, and simulator time.

```mermaid
flowchart TD
    A["Qwen3.8-27B + Codex CLI ReAct Loop + 6-Tool MCP Robot Harness"] --> B["Stage 1: Progress-Guided Bootstrapping (30 steps) — 64K context + 2 compactions, tree curriculum, turn+traj advantage"]
    B --> C["Stage 2: Context Annealing (20 steps) — 0 compactions, 20-turn stagnation early stop (~50% faster), turn+traj advantage"]
    C --> D["Stage 3: Outcome Refinement (82 steps) — 0 compactions, 20-turn early stop, trajectory-only advantage + peak progress"]
    D --> E["Neso-27B (~1,000 H100-eq GPU-hours on 1,500 LIBERO-Spatial instances)"]
    E --> F["Stage 4: Trajectory Distillation — filter >40K successful rollouts to Neso-18K (<=64K, no errors), 2-epoch SFT on Qwen3.5-4B"]
    F --> G["Stage 5: Continued RL — 30 Stage-3 on-policy updates on 500 full LIBERO-Spatial tasks -> Neso-4B"]
    E --> H["Zero-Shot Transfer: LIBERO-Plus/PRO/Enhance, Dual-Arm RoboDojo (+ optional RGB-D/Triangulation plugins), Real OpenArm"]
```

## Core method

### 1. Minimal 6-tool MCP robot harness

Built atop **Codex CLI**, the agent interacts with any robot backend through a Model Context Protocol (MCP) server exposing six embodiment-agnostic tools: `init`, `get_environment_info`, `get_observation`, `move_to` (absolute pose), `move_by` (entry-relative pose delta), and `set_gripper` (`"open"` / `"close"`). Single-arm setups use unprefixed keys (`eef_position`, `eef_rotation_deg`, `gripper`), while dual-arm robots prefix fields with `left_` and `right_`. Every action call executes smooth trajectory interpolation internally (with no built-in collision avoidance) and returns measured proprioception plus RGB PNG blocks directly to the VLM's vision encoder. The core Neso configuration uses zero depth maps, camera intrinsics/extrinsics, or external detectors.

### 2. Progress-Guided Policy Optimization

To provide dense, non-exploitable credit assignment from privileged simulator state (hidden from the policy), Neso defines verifiable physical task progress $p_s = \sum_{v \in V} w_v c_{v,s} \in [0, 1]$ (with $p_s = 1$ on verified task completion). For pick-and-place, four stage nodes—**approaching, grasping, lifting, placing**—carry weights $(0.2, 0.2, 0.2, 0.4)$:

- **Approaching ($0.2$):** Normalized distance to an object-specific grasp region (e.g., half a bowl height below the rim) combined with wrist-camera target visibility and $15^\circ$ orientation alignment in a `3:1:1` ratio.
- **Grasping ($0.2$):** Continuous simulator contact predicate verifying physical grasp acquisition.
- **Lifting ($0.2$):** Active grasp raised above $h_{\text{lift}} = 0.05\text{ m}$ while breaking supporting contact; once earned, retained as a binary milestone so lowering toward the plate preserves prior credit.
- **Placing ($0.4$):** Smooth horizontal/vertical proximity to the destination ($\epsilon_{xy} = 0.03\text{ m}$, $\ell_{\text{place}} = 0.15\text{ m}$) doubling upon destination contact and measured as net gain over the initial layout; releasing misaligned drops grasping credit without earning placement credit.

For trajectory $\tau_i$ of length $T_i$ with terminal success $z_i \in \{0, 1\}$, the trajectory reward combines completion, progress, and success-gated speed (Eq. 1):

$$
R_i = z_i + \alpha_p \, p_{s_{i, T_i}} + \alpha_e \, e_i, \qquad e_i = z_i \left(1 - \min\!\left(\frac{T_i}{b}, 1\right)\right),
$$

with $\alpha_p = 0.5$, $\alpha_e = 0.05$, and reference turn budget $b = 64$. At each turn $t$, the turn-level reward uses the **telescoping progress delta** plus terminal success (Eq. 2):

$$
r_{i,t} = \alpha_p \big(p_{s_{i,t}} - p_{s_{i,t-1}}\big) + \mathbb{1}_{t=T_i} z_i.
$$

Because regressions subtract prior gains, turn deltas sum strictly to net episode progress, shutting down oscillatory reward hacking (such as repeatedly approaching/retreating or grasping/releasing). Undiscounted Monte Carlo returns $G_{i,t} = \sum_{u=t}^{T_i} r_{i,u}$ are normalized across all $N = \sum_{i=1}^K T_i$ pooled decision turns in the $K$-trajectory group (with floor $\sigma_{\min} = 0.01$) to form $A^{\text{turn}}_{i,t}$, then added to the within-group normalized trajectory advantage $A^{\text{traj}}_i$ (Eqs. 3–4):

$$
A^{\text{turn}}_{i,t} = \frac{G_{i,t} - \bar{G}}{\max(\sigma_G, \sigma_{\min})}, \qquad A_{i,t} = A^{\text{traj}}_i + \lambda A^{\text{turn}}_{i,t}.
$$

Policy optimization applies GRPO with DAPO's asymmetric **Clip-Higher** surrogate ($\varepsilon_{\text{low}} = 0.2$, $\varepsilon_{\text{high}} = 0.28$, importance-weight cap $2$, zero KL and entropy terms, Eq. 6). Loss supervision applies strictly to assistant reasoning and tool-call tokens (masking observations, prompts, and tool responses). Training runs synchronously on `slime` + Ray + 8 SGLang inference engines across 32 NVIDIA H20 GPUs (64 task groups × $K=8$ rollouts = 512 trajectories/batch; global update batch 128; Adam, $\text{lr} = 10^{-6}$).

### 3. Tree-Structured Curriculum Learning

Each LIBERO-Spatial task is decomposed into a prerequisite tree: leaf subtasks (**picking/lifting** and **placing**) beneath the full-task root, with 500 IK-verified initial states per branch (1,500 total instances, disjoint from test). During rollouts, an initial-state sample qualifies once its $K=8$ group success rate strictly exceeds $\tau = 0.25$ ($\ge 3/8$). A parent node unlocks once every immediate child accumulates $c_{\text{unlock}} = 2$ distinct qualified samples; non-root children remain eligible alongside newly unlocked parents until retiring at $c_{\text{complete}} = 5$, letting foundational skill consolidation overlap with full-task composition.

### 4. Staged Annealing and Distillation to Neso-4B

Training transitions across five stages (Table 10 & Sec. 2.3–2.4) to trade early exploration scaffolding for speed and policy generality:

| Stage | Target Model | Steps / Epochs | Compactions (at 57,344 / 65,536) | Turn Adv. ($\lambda$) | Trajectory Progress | Stagnation Cutoff |
| --- | --- | --- | ---: | ---: | --- | --- |
| Stage 1: Bootstrapping | Neso-27B | 30 steps | Up to 2 | 1 | Final | Disabled |
| Stage 2: Context Annealing | Neso-27B | 20 steps | 0 | 1 | Final | 20 turns |
| Stage 3: Outcome Refinement | Neso-27B | 82 steps | 0 | 0 | Peak | 20 turns |
| Stage 4: Distillation (SFT) | Qwen3.5-4B | 2 epochs (~18K trajs) | 0 (filtered $\le 64\text{K}$) | – | – | – |
| Stage 5: Continued RL | Neso-4B | 30 steps (500 full tasks) | 0 | 0 | Peak | 20 turns |

Disabling compaction in Stage 2 forces concise multi-turn histories, while terminating rollouts after **20 consecutive turns without a strict new maximum in task progress** saves roughly **50%** of training compute. Dropping $\lambda \to 0$ and switching to **peak progress** in Stage 3 prevents overfitting to local shaping quirks while still distinguishing trajectories that nearly succeeded from flat failures. For Neso-4B, over 40K successful 27B rollouts are filtered for clean formatting, steady progress, and $\le 64\text{K}$ length into **Neso-18K**, followed by 2-epoch SFT ($\text{lr}=2\times 10^{-6}$, batch 64) and 30 on-policy Stage-3 RL updates.

## Experiments and main results

### 1. In-domain mastery, perturbation robustness, and OOD task reasoning (LIBERO)

Evaluated across LIBERO-Spatial (ID), LIBERO-Goal (OOD objectives), and the newly introduced **LIBERO-Enhance** (15 tasks / 75 episodes: L1 unseen objects/goals, L2 rearranged layouts with clutter, L3 scene-grounded relational/geometric reasoning), Neso exhibits dramatic gains and far tighter perturbation stability than specialist VLAs/WAMs (Table 1):

| Model | Spatial Orig | Spatial Plus | Spatial Pro | Goal Orig / Plus / Pro | Enhance L1 / L2 / L3 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Astra *(proprietary)* | 82.6 | 79.4 | 93.6 | 80.2 / 69.6 / 79.2 | 80.0 / 92.0 / 84.0 |
| $\pi_{0.5}$ *(VLA)* | 98.2 | 89.4 | 68.0 | 97.8 / 77.7 / 53.4 | 28.0 / 32.0 / 4.0 |
| Fast-WAM *(WAM)* | 96.6 | 71.3 | 46.7 | 94.7 / 65.3 / 34.2 | 0.0 / 0.0 / 0.0 |
| DeepSeek-V4.1-Flash | 6.0 | 10.1 | 6.0 | 22.0 / 14.5 / 10.0 | 48.0 / 48.0 / 12.0 |
| Qwen3.5-4B / Qwen3.8-27B | 0.0 / 0.2 | 0.0 / 1.0 | 0.0 / 0.2 | 0.0 / 0.0 / 0.0 · 3.0 / 4.2 / 3.0 | 0.0 / 0.0 / 0.0 · 12.0 / 12.0 / 0.0 |
| **Neso-4B** | **71.6** | 63.6 | 59.2 | 26.6 / 23.0 / 20.8 | 60.0 / **68.0** / 20.0 |
| **Neso-27B** | 70.6 | **67.8** | **68.2** | **30.4 / 26.5 / 24.4** | **64.0** / 64.0 / **36.0** |

On LIBERO-Spatial, Neso-27B drops only **2.8 pp** (Plus) and **2.4 pp** (Pro), matching $\pi_{0.5}$ on Pro (68.2% vs. 68.0%) where $\pi_{0.5}$ plunges **30.2 pp** and Fast-WAM plunges **49.9 pp**. On unseen reasoning tasks (LIBERO-Enhance L3—completing a breakfast setting, matching rack symmetry, picking the largest bowl that fits a square opening), specialist policies collapse (4.0% and 0.0%) while Neso-27B hits **36.0%**, tripling DeepSeek-V4.1-Flash (12.0%).

### 2. Zero-shot cross-simulator, cross-embodiment, and real-world transfer

- **RoboDojo (Isaac Sim, dual-arm ARX-X5, Table 2):** Trained solely on single-arm Franka in MuJoCo, Neso-27B transfers zero-shot to achieve **60.0%** on General Pick-up, **11.3%** on Solve Equation (discovering bimanual hand-switching by setting a tile down near the workspace center for the opposite arm to pick up!), and **4.0%** on Stack Bowls—**25.1% average SR (25.9 Score)** vs. Qwen3.8-27B (8.9%), DeepSeek-V4.1-Flash (10.0%), and $\pi_{0.5}$/Fast-WAM (**0.0%**). Neso-4B reaches **8.7%** on General Pick-up (2.9% average), showing that single-domain distillation narrows cross-embodiment transfer at 4B scale.
- **Physical OpenArm dual-arm robot (4 RGB views, Table 3):** Zero-shot over 40 real-world trials across four unseen tasks, **Neso-27B** achieves **12/40 (30% SR, 38.8% progress)**—**5/10** on Bowl Stacking (exceeding GPT-6 Astra's 2/5), **2/10** Object Lifting, **3/10** Category Matching, **2/10** Container Selection—compared with **0/20** for Qwen3.8-27B, **1/20** for DeepSeek-V4.1-Flash, and **10/20 (50%)** for GPT-6 Astra.

### 3. Zero-shot geometric tool plugins, efficiency, and general capability retention

Harness ablations on RoboRSI and uni-robot-agent (Tables 7–8) establish that 3D geometric grounding (depth + calibration, or calibrated RGB triangulation) drives far larger gains than standalone 2D detectors or skill libraries. Plugging two zero-shot geometric plugins into a **frozen Neso-27B** across six RoboDojo tasks (120 episodes, Table 4) lifts average SR from **11.7%** (raw RGB) to **19.2%** (+RGB triangulation) and **31.7%** (+RGB-D grounding, hitting **100.0%** on General Pick-up and **50.0%–55.0%** on Solve Equation).

Efficiency and retention metrics confirm the practicality of the post-training recipe:

- **Training & inference efficiency (Fig. 8, Table 5):** Under the same H100-equivalent budget, Neso-RL yields orders of magnitude more signal-bearing trajectories than GRPO or DAPO. At inference on LIBERO-Spatial, **Neso-4B** uses **200 tokens/step, 25 steps, 21,564 tokens/trajectory**—cutting total tokens by **48.7%** vs. Neso-27B (**450 / 42 / 42,001**) and **56.1%** vs. GPT-6 Astra (**266 / 35 / 49,087**), and over **5×** below DeepSeek-V4.1-Flash (**2,254 / 51 / 114,940**).
- **General benchmark preservation (Fig. 9):** Compared to their Qwen backbones, both Neso variants stay within **4.34 pp** on ERQA and RealWorldQA and within **1 pp** on IFBench, while gaining **+0.75 pp** (27B: 90.3% → 91.1%) and **+7.68 pp** (4B: 55.8% → 63.5%) on **LiveCodeBench v6**.

## Strengths and limitations

**Strengths:**
- **Clean solution to embodied RL cold-start:** Telescoping progress deltas + prerequisite tree curriculum + stagnation early stopping directly attack the exact reasons vanilla GRPO/DAPO stall on weak open-weight VLMs, achieving ~1,000 H100-eq GPU-hour training without a single expert trajectory.
- **Genuine zero-shot embodiment and tool transfer:** Moving from single-arm MuJoCo bowl pick-and-place to dual-arm Isaac Sim hand-switching, plug-and-play RGB-D tools, and a physical OpenArm demonstrates that RL grounds the LLM's spatial reasoning in closed-loop feedback beyond memorizing trajectories.
- **Strong open-weight release for local deployment:** Releasing Neso-27B, Neso-4B, and Neso-18K makes compact, locally runnable closed-loop RUAs practical (~21.6K tokens/episode).

**Limitations:**
- **Single-suite training bottleneck:** All RL occurs on LIBERO-Spatial bowl pick-and-place; real-world success remains **30%** (trailing GPT-6 Astra's 50%), and cross-scenario generalization drops noticeably at 4B scale (**2.9%** avg SR on RoboDojo).
- **Privileged progress engineering:** Progress-Guided Policy Optimization relies on hand-defined simulator predicates (grasp rings, contact flags, lift heights, placement tolerances). Scaling to diverse open-world tasks will require automated or VLM/agent-generated progress verifiers.
- **High-latency multi-turn control:** Multi-turn LLM reasoning + discrete EEF interpolation suits quasi-static tabletop tasks and struggles with fast, dynamic, or contact-rich manipulation; the authors note pairing Neso as a System-2 planner with a high-frequency System-1 visuomotor controller as a key next step.
- **Relaxed Level-3 success predicates:** Appendix D notes that LIBERO-Enhance Level 3 scores target object–support contact/distance predicates without enforcing full-arrangement symmetry, upright orientation, or whole-rim containment.

## Takeaways for research and practice

1. **Shaped credit early, outcome credit late—and telescope your turn rewards.** For long-horizon agentic RL from weak initial models, sparse terminal rewards (GRPO/DAPO) waste compute on zero-variance batches, whereas permanent dense shaping invites reward hacking. Combining telescoping turn deltas ($p_t - p_{t-1}$) with a scheduled handoff to peak-progress outcome rewards ($\lambda: 1 \to 0$) captures both sample efficiency and final-policy freedom.
2. **Early-stopping stagnant rollouts is a free 2× speedup.** Cutting episodes after $N$ turns with no new progress peak (here 20 turns) directly eliminates the worst tail latency and KV-cache bloat in multi-turn multimodal RL.
3. **Keep core policies tool-minimal during RL, then plug in 3D geometry at test time.** Training on raw RGB + EEF pose forces visual-spatial grounding into the weights while preserving general tool-use ability; attaching calibrated RGB triangulation or RGB-D grounding zero-shot immediately adds +7.5 to +20 pp on unseen simulators without retraining.
4. **Distilling 4B RUAs needs multi-domain RL rollouts.** Single-suite distillation matches the 27B teacher in-distribution (71.6% vs. 70.6%) and halves token cost, yet loses cross-embodiment transfer—suggesting future compact RUAs should distill from multi-simulator, multi-embodiment teacher rollouts.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

GPT-6 Astra 等前沿闭源模型已经展现出直接充当闭环机器人控制器（Robot-Use Agent, RUA）的潜力，但开源多模态大模型起步成功率几乎为零（Qwen3.8-27B 在 LIBERO-Spatial 上仅 **0.2%**），若直接套用稀疏终局奖励的强化学习（如标准 GRPO 或 DAPO），探索成本极高。**Neso** 提出了 **Neso-RL** 纯仿真强化学习训练框架，将开源基座（**Qwen3.8-27B → Neso-27B**、**Qwen3.5-4B → Neso-4B**）转化为通过 MCP 工具接口直接输出末端执行器指令的闭环操作智能体——核心配置下**完全不需要人类示教、深度图/相机标定、外部视觉感知模块或外部 VLA 动作策略**。

针对多轮具身大模型强化学习的两大痛点（奖励稀疏与长程多模态上下文开销），Neso-RL 组合了三项核心机制：（1）**进度引导策略优化（Progress-Guided Policy Optimization）**，将轨迹级奖励与可伸缩的轮次物理进度增量及蒙特卡洛回报结合；（2）**树状课程学习（Tree-Structured Curriculum Learning）**，按前置依赖把完整任务拆解为抓取/放置叶子子任务，达标后才解锁父任务；（3）**分阶段退火策略（Staged Annealing）**，逐步关闭上下文压缩、引入 20 轮进度停滞早停（节省约 50% 训练算力），并在最后阶段撤去轮次级塑形、转为峰值进度终局精调。仅在 1,500 个 LIBERO-Spatial 仿真实例上消耗约 **1,000 H100 等效 GPU 小时**，**Neso-27B** 在 LIBERO-Spatial 上的成功率从 **0.2% 跃升至 70.6%**，在 LIBERO-Plus / LIBERO-PRO 扰动下仅分别下降 **2.8 / 2.4 个百分点**（同期 $\pi_{0.5}$ 下降 8.8 / 30.2 个百分点）。进一步从 Neso-27B 的成功 RL 轨迹中筛选约 **1.8 万条**（**Neso-18K**）蒸馏至 Qwen3.5-4B 并继续 30 步 RL，得到的 **Neso-4B** 在 LIBERO-Spatial 上达到 **71.6%**，单轨迹总 Token 消耗降低 **48.7%**（21,564 vs. 42,001）。更值得注意的是，仅在 MuJoCo 单臂 Franka 上训练的 Neso-27B 零样本迁移至 **Isaac Sim 双臂 ARX-X5（RoboDojo）** 上，在 General Pick-up 取得 **60.0%**（3 任务均值 **25.1%**；零样本挂载 RGB-D 几何插件后 6 任务均值升至 **31.7%**），并在真实双臂 **OpenArm** 机器人的 4 项未见任务中取得 **12/40（30%）** 成功。

## 论文与阅读版本

**Neso: Unlocking Robot-Use Capability in LLMs Efficiently via Reinforcement Learning**，作者为 MolinX Team（核心贡献者：Kehan Li、Kun Xiang、Zesen Cheng、Pengchong Qiao、Minghao Zhu、Bohan Hou、Xin Li；贡献者：Minghua Zeng、Siteng Huang、Yaxi Zhao、Xu Wang、Siheng Li；资深顾问：Chengju Liu、Jianfei Yang、Deli Zhao、Mingxiu Chen）。本笔记基于 **arXiv:2612.02557v1**（2026 年 12 月 1 日提交，正文页眉日期 2026 年 12 月 3 日）。[arXiv 摘要](https://arxiv.org/abs/2612.02557v1) · [PDF](https://arxiv.org/pdf/2612.02557v1) · [项目主页](https://molinx.com/research/neso/) · [GitHub](https://github.com/molinx-ai/Neso) · [Hugging Face](https://huggingface.co/collections/molinx-ai/neso)

## 动机：为什么稀疏结果奖励 RL 在开源具身大模型上难以冷启动

依赖大规模人类示教训练的专用 VLA/WAM（如 $\pi_{0.5}$、Fast-WAM）在分布内任务上轻松超过 96%，但在视觉、布局、指令扰动以及跨本体动作空间变化下会急剧退化。直接控制型的**机器人使用智能体（RUA）**通过极简末端工具接口执行“观测–推理–动作”闭环，天然摆脱了绑定特定本体的动作空间。但用强化学习从零激活开源大模型的直接控制能力面临两道硬门槛：

- **奖励稀疏导致零梯度冷启动：** 当基座模型在完整任务上的初始成功率只有 0.2% 时，纯二值终局奖励无法区分“完全没靠近物体”和“已经抓起碗却在最后放偏”的轨迹。在 GRPO 中全失败组没有优势方差；在 DAPO 中动态采样会丢弃全零组，导致收集到第一批有效更新前就耗尽大量仿真与推理算力。
- **长程多模态上下文滚雪球：** 每一轮 ReAct 都会把多视角 RGB 图像、思考 Token、工具调用与本体反馈追加进上下文，一旦策略陷入原地打转，KV 缓存显存、注意力耗时与仿真时间会迅速膨胀。

```mermaid
flowchart TD
    A["Qwen3.8-27B + Codex CLI ReAct 闭环 + 6 工具 MCP 机器人接口"] --> B["Stage 1：进度引导冷启动（30 步）— 64K 窗口 + 最多 2 次压缩，树状课程，轨迹+轮次优势"]
    B --> C["Stage 2：上下文退火（20 步）— 关闭压缩，20 轮停滞早停（提速约 50%），保持轮次优势"]
    C --> D["Stage 3：结果奖励精调（82 步）— 关闭压缩，20 轮早停，纯轨迹优势 + 峰值进度奖励"]
    D --> E["Neso-27B（1,500 个 LIBERO-Spatial 实例，约 1,000 H100 等效 GPU 小时）"]
    E --> F["Stage 4：轨迹蒸馏 — 从 >4 万成功轨迹筛出 Neso-18K（<=64K 无错），Qwen3.5-4B 做 2 epoch SFT"]
    F --> G["Stage 5：继续强化学习 — 在 500 个完整 LIBERO-Spatial 任务上做 30 步 Stage-3 RL -> Neso-4B"]
    E --> H["零样本泛化：LIBERO-Plus/PRO/Enhance、双臂 RoboDojo（可选 RGB-D/三角化插件）、真机 OpenArm"]
```

## 核心方法

### 1. 极简 6 工具 MCP 机器人交互底座

交互框架基于 **Codex CLI** 构建，通过模型上下文协议（MCP）服务器统一暴露 6 个跨本体工具：`init`、`get_environment_info`、`get_observation`、`move_to`（绝对末端位姿）、`move_by`（相对调用入口位姿的增量）和 `set_gripper`（离散 `"open"`/`"close"`）。单臂字段无前缀（`eef_position`、`eef_rotation_deg`、`gripper`），双臂自动增加 `left_`/`right_` 前缀。每次动作调用在适配器内部完成平滑轨迹插值（无内置避障，碰撞规避由策略自行规划），并返回**实测本体状态**与独立的 PNG 图像块直连 VLM 视觉编码器。核心 Neso 配置不使用深度图、相机标定或任何外部检测器。

### 2. 进度引导策略优化（Progress-Guided Policy Optimization）

评测后端利用对策略不可见的仿真特权物理状态，定义可验证的任务进度 $p_s = \sum_{v \in V} w_v c_{v,s} \in [0, 1]$（任务验证完成时置 $p_s = 1$）。以抓取放置为例，四个阶段节点**接近、抓取、抬起、放置**的权重分别为 $(0.2, 0.2, 0.2, 0.4)$：

- **接近（$0.2$）：** 末端到物体专属抓取区域（如碗沿下方半个碗高处的圆环）的归一化距离，与腕部相机可见性及 $15^\circ$ 姿态对齐按 `3:1:1` 加权融合。
- **抓取（$0.2$）：** 仿真器物理接触谓词持续判定，确认真实抓持成立。
- **抬起（$0.2$）：** 保持抓取并抬升超过 $h_{\text{lift}} = 0.05\text{ m}$ 且脱离桌面支撑接触；一旦达成即作为里程碑持久保留，避免后续下降放置时抹掉已有进度。
- **放置（$0.4$）：** 相对目标位置的水平/垂直平滑接近度（水平容差 $\epsilon_{xy} = 0.03\text{ m}$，塑形尺度 $\ell_{\text{place}} = 0.15\text{ m}$），接触目标后得分翻倍，且扣除初始布局基线；若对不准就松手，会失去抓取分又拿不到放置分，直接形成净进度回落惩罚。

对包含 $T_i$ 个决策轮次、终局成功标志为 $z_i \in \{0, 1\}$ 的轨迹 $\tau_i$，轨迹级奖励融合终局成功、任务进度与成功门控的步数效率（式 1）：

$$
R_i = z_i + \alpha_p \, p_{s_{i, T_i}} + \alpha_e \, e_i, \qquad e_i = z_i \left(1 - \min\!\left(\frac{T_i}{b}, 1\right)\right),
$$

其中 $\alpha_p = 0.5$，$\alpha_e = 0.05$，参考步数预算 $b = 64$。轮次级奖励定义为每轮的**可伸缩进度差分**加上终局成功奖励（式 2）：

$$
r_{i,t} = \alpha_p \big(p_{s_{i,t}} - p_{s_{i,t-1}}\big) + \mathbb{1}_{t=T_i} z_i。
$$

由于退步产生的负增量会严格抵消先前的正增量，全轨迹轮次差分之和严格等于净进度变化，从根本上杜绝了反复凑近后退或反复抓放刷分的“奖励投机”。随后对未折现蒙特卡洛回报 $G_{i,t} = \sum_{u=t}^{T_i} r_{i,u}$ 在同组 $K$ 条轨迹汇集的全部 $N = \sum_{i=1}^K T_i$ 个决策轮次上做归一化（标准差下限 $\sigma_{\min} = 0.01$）得到 $A^{\text{turn}}_{i,t}$，并与组内轨迹优势 $A^{\text{traj}}_i$ 叠加（式 3–4）：

$$
A^{\text{turn}}_{i,t} = \frac{G_{i,t} - \bar{G}}{\max(\sigma_G, \sigma_{\min})}, \qquad A_{i,t} = A^{\text{traj}}_i + \lambda A^{\text{turn}}_{i,t}。
$$

策略更新采用结合 DAPO **Clip-Higher** 的非对称 PPO 截断目标（$\varepsilon_{\text{low}} = 0.2$、$\varepsilon_{\text{high}} = 0.28$，重要性权重截断上限 $2$，KL 与熵正则系数均为 $0$，式 6），损失仅计算在策略生成的思考与工具调用 Token 上。框架基于 `slime` + Ray + 8 路 SGLang 引擎在 32 张 NVIDIA H20 上同步运行（每批 64 任务组 × $K=8$ = 512 条轨迹，全局更新批大小 128，Adam $\text{lr} = 10^{-6}$）。

### 3. 树状课程学习（Tree-Structured Curriculum Learning）

每个 LIBERO-Spatial 任务按前置依赖拆分为叶子子任务（**抓取并抬起**、**放置**）与根节点（**完整任务**），三者各由规则合成并通过 IK 校验生成 500 个与测试集互斥的初始状态（共 1,500 实例）。某个初始状态在 $K=8$ 组采样中成功率严格大于 $\tau = 0.25$（即 $\ge 3/8$）计为一次“达标样本”。当父节点的所有直接子节点各自累计 $c_{\text{unlock}} = 2$ 个独立达标样本后解锁父节点；子节点继续与父节点并行采样，直至达到更高的退役阈值 $c_{\text{complete}} = 5$ 才退出，让基础技能巩固与长程技能组合平滑衔接。

### 4. 分阶段退火与向 Neso-4B 蒸馏

整体训练分为五个阶段（Table 10 及第 2.3–2.4 节），在早期强引导与后期高效率/防过拟合之间平滑切换：

| 阶段 | 目标模型 | 步数 / 轮数 | 上下文压缩（阈值 57,344 / 65,536） | 轮次优势权重 $\lambda$ | 轨迹进度来源 | 停滞早停 |
| --- | --- | --- | ---: | ---: | --- | --- |
| Stage 1：冷启动 | Neso-27B | 30 步 | 最多 2 次 | 1 | 终局进度 | 关闭 |
| Stage 2：上下文退火 | Neso-27B | 20 步 | 0 次 | 1 | 终局进度 | 20 轮 |
| Stage 3：结果精调 | Neso-27B | 82 步 | 0 次 | 0 | 峰值进度 | 20 轮 |
| Stage 4：轨迹蒸馏（SFT） | Qwen3.5-4B | 2 epoch（~18K 轨迹） | 0（筛选 $\le 64\text{K}$） | – | – | – |
| Stage 5：继续 RL | Neso-4B | 30 步（500 完整任务） | 0 次 | 0 | 峰值进度 | 20 轮 |

Stage 2 关闭压缩逼迫策略输出更紧凑的推理与历史，同时引入**连续 20 轮最高进度无严格增长即提前终止**的早停机制，使训练算力效率提升约 **50%**。Stage 3 将 $\lambda$ 归零并将终局进度替换为**峰值进度（peak progress）**，在撤除局部塑形偏差的同时仍能区分接近成功与彻底失败的轨迹。Stage 4 从 27B 训练期积累的 4 万余条成功轨迹中过滤掉格式/状态错误、触发过压缩或大幅回退的轨迹，得到 **Neso-18K**，在 **Qwen3.5-4B** 上微调 2 个 epoch（$\text{lr}=2\times 10^{-6}$，批大小 64），最后经 30 步 Stage-3 规则的在线 RL 得到 **Neso-4B**。

## 实验与主要结果

### 1. 分布内表现、扰动鲁棒性与 OOD 任务推理（LIBERO 系列）

在 LIBERO-Spatial（分布内）、LIBERO-Goal（OOD 任务目标）以及作者新建的 **LIBERO-Enhance**（15 任务 / 75 回合：L1 未见物体与目标、L2 新桌面布局与杂物、L3 依赖视觉关系与几何约束的场景推理）上，Neso 展现出极强的抗扰动与泛化推理能力（Table 1）：

| 模型 | Spatial Origin | Spatial Plus | Spatial Pro | Goal Orig / Plus / Pro | Enhance L1 / L2 / L3 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Astra *（闭源）* | 82.6 | 79.4 | 93.6 | 80.2 / 69.6 / 79.2 | 80.0 / 92.0 / 84.0 |
| $\pi_{0.5}$ *（VLA）* | 98.2 | 89.4 | 68.0 | 97.8 / 77.7 / 53.4 | 28.0 / 32.0 / 4.0 |
| Fast-WAM *（WAM）* | 96.6 | 71.3 | 46.7 | 94.7 / 65.3 / 34.2 | 0.0 / 0.0 / 0.0 |
| DeepSeek-V4.1-Flash | 6.0 | 10.1 | 6.0 | 22.0 / 14.5 / 10.0 | 48.0 / 48.0 / 12.0 |
| Qwen3.5-4B / Qwen3.8-27B | 0.0 / 0.2 | 0.0 / 1.0 | 0.0 / 0.2 | 0.0 / 0.0 / 0.0 · 3.0 / 4.2 / 3.0 | 0.0 / 0.0 / 0.0 · 12.0 / 12.0 / 0.0 |
| **Neso-4B** | **71.6** | 63.6 | 59.2 | 26.6 / 23.0 / 20.8 | 60.0 / **68.0** / 20.0 |
| **Neso-27B** | 70.6 | **67.8** | **68.2** | **30.4 / 26.5 / 24.4** | **64.0** / 64.0 / **36.0** |

在 LIBERO-Spatial 扰动集上，Neso-27B 仅下降 **2.8 / 2.4 个百分点**，在 LIBERO-PRO-Spatial 上追平 $\pi_{0.5}$（68.2% vs. 68.0%），而 $\pi_{0.5}$ 与 Fast-WAM 分别暴跌 **30.2** 和 **49.9 个百分点**。在完全未见的推理任务 LIBERO-Enhance L3（如补全对称早餐摆盘、挑选能放进方孔的最大碗）上，专用策略几乎清零（4.0% 与 0.0%），Neso-27B 达到 **36.0%**，为 DeepSeek-V4.1-Flash（12.0%）的三倍。

### 2. 零样本跨仿真器、跨本体与真机迁移

- **RoboDojo（Isaac Sim，双臂 ARX-X5，Table 2）：** 仅在 MuJoCo 单臂 Franka 上训练的 Neso-27B 零样本取得了 General Pick-up **60.0%**、Solve Equation **11.3%**（在单臂够不到目标时自主演化出“先放桌面中区、再换另一只手臂接力抓取”的双手交接行为）以及 Stack Bowls **4.0%**，三项平均成功率 **25.1%（过程分 25.9）**，显著优于 Qwen3.8-27B（8.9%）、DeepSeek-V4.1-Flash（10.0%）以及因动作空间失配直接归零的 $\pi_{0.5}$/Fast-WAM（**0.0%**）。Neso-4B 在 General Pick-up 达到 **8.7%**（均值 2.9%），表明单域蒸馏在 4B 规模下跨场景迁移能力会收窄。
- **OpenArm 双臂 7 自由度真机（4 路 RGB 视角，Table 3）：** 零样本完成 4 项未见真机任务共 40 次试验，**Neso-27B** 取得 **12/40（30% 成功率，38.8% 平均进度）**——叠碗 **5/10**（超过 GPT-6 Astra 的 2/5）、红锅抬起 **2/10**、水果按类归碗 **3/10**、容器选择 **2/10**，远超 Qwen3.8-27B（**0/20**）与 DeepSeek-V4.1-Flash（**1/20**），整体仍落后于 GPT-6 Astra（10/20，50%）。

### 3. 零样本几何工具插件、效率与通用能力保持

对 RoboRSI 与 uni-robot-agent 两个工具底座的组件消融（Tables 7–8）表明，3D 几何定位（深度+标定或标定多视角三角化）对操作成功率的贡献远超 2D 目标检测器或可复用技能库。据此将两个即插即用几何插件零样本挂载到**冻结的 Neso-27B** 上，在 RoboDojo 6 项任务（120 回合，Table 4）中平均成功率从纯 RGB 的 **11.7%** 跃升至 **19.2%**（+多视角三角化）和 **31.7%**（+RGB-D 反投影；其中 General Pick-up 达 **100.0%**，Solve Equation 从 10.0% 跃升至 **50.0%–55.0%**）。

效率与通用能力结果同样扎实：

- **训练与推理效率（图 8，Table 5）：** 相同 H100 等效算力下，Neso-RL 产出的有效训练信号轨迹数远高于 GRPO 和 DAPO。推理端在 LIBERO-Spatial 上，**Neso-4B** 仅需 **200 Token/步、平均 25 步、单轨迹 21,564 Token**，较 Neso-27B（**450 / 42 / 42,001**）节省 **48.7%**，较 GPT-6 Astra（**266 / 35 / 49,087**）节省 **56.1%**，仅为 DeepSeek-V4.1-Flash（**2,254 / 51 / 114,940**）的不到五分之一。
- **通用基准保持（图 9）：** 后训练后两个模型在 ERQA 与 RealWorldQA 上与原基座差距均在 **4.34 个百分点**以内，IFBench 差距在 **1 个百分点**以内，在 **LiveCodeBench v6** 代码基准上反而有所提升（27B：**90.3% → 91.1%**，+0.75 pp；4B：**55.8% → 63.5%**，+7.68 pp）。

## 优势与局限

**优势：**
- **切实破解了开源具身大模型 RL 冷启动难题：** 可伸缩进度差分 + 前置依赖树课程 + 20 轮停滞早停直击 GRPO/DAPO 在弱基座上的零方差与长尾耗算力问题，零人类示教即可在约 1,000 H100 等效 GPU 小时内完成训练。
- **验证了跨本体与跨工具的真实涌现泛化：** 仅靠 MuJoCo 单臂抓取放置训练，即可在 Isaac Sim 双臂环境中涌现换手接力、空间记忆、视觉自省与避障，零样本调用未训练过的 RGB-D 几何插件并迁移至真机。
- **兼顾端侧部署的开源生态：** 开源 Neso-27B、Neso-4B 及 Neso-18K 轨迹集，为本地低开销运行闭环 RUA 提供了清晰基线（单轨迹 ~21.6K Token）。

**局限：**
- **单套件训练边界明显：** 全部 RL 仅局限在 LIBERO-Spatial 抓取放置；真机总体成功率仍为 **30%**（低于 GPT-6 Astra 的 50%），4B 蒸馏模型在跨本体 RoboDojo 上表现明显弱于 27B（均值 2.9%）。
- **进度塑形依赖手工特权谓词：** 进度引导优化需要为仿真任务编写抓取环、接触检测、抬升高度与放置容差等规则；向开放多任务大规模扩展时，需要更通用的自动进度验证器。
- **多轮推理延迟限制高频动态控制：** 离散末端插值加多轮 VLM 思考适合准静态桌面操作，难以覆盖高速或强接触动力学任务；作者也指出将 Neso 作为 System-2 高层规划器对接高频 System-1 视觉运动策略是重要后续方向。
- **LIBERO-Enhance L3 判定偏宽松：** 附录 D 明确说明 L3 仅判定目标物体与支撑面的接触与水平距离阈值（3 cm / 6 cm），未严格约束整体对称布局、正立姿态或完全入框。

## 研究与工程实践启示

1. **长程具身 RL 应采用“前期可伸缩密集塑形 + 后期峰值结果精调”的退火范式。** 弱基座冷启动离不开密集进度信号，但必须用 $p_t - p_{t-1}$ 差分形式堵死刷分漏洞，并在策略具备基本成功率后将 $\lambda$ 归零，避免策略锁死在手工塑形规则里。
2. **基于进度停滞的早停机制性价比极高。** 在多轮多模态 RL 中，对连续 20 轮未刷新最高进度的死循环轨迹强制截断，几乎无损效果即可直接省下约一半仿真与推理开销。
3. **训练期保持极简感知接口，部署期再按需挂载 3D 几何插件。** 训练时只给纯 RGB 与末端位姿能倒逼模型把空间对齐内化进权重，同时保留通用工具调用能力；部署时零样本接入标定三角化或 RGB-D 反投影，无需重新训练就能在跨仿真场景上带来 +7.5 至 +20 个百分点的跃升。
4. **小参数端侧 RUA 的泛化瓶颈在于蒸馏轨迹的域多样性。** 1.8 万条单套件 RL 轨迹足以让 4B 模型在分布内追平甚至小幅反超 27B 并砍半 Token 成本，但要守住跨本体能力，后续需要汇聚多仿真器、多本体的教师 RL 轨迹再行蒸馏。

</div>

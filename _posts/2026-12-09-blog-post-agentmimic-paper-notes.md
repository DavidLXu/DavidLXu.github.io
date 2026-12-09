---
title: "[Paper Notes] AgentMimic: Cross-Embodiment Transfer for Humanoid Whole-Body Control with Agentic Weight Editing"
date: 2026-12-09
permalink: /posts/2026/12/agentmimic-paper-notes/
excerpt: "AgentMimic transfers pretrained humanoid whole-body motion trackers (SONIC, SuperMimic) from the Unitree G1 to new humanoids (Unitree H2, R1, Booster T1) by directly rewriting and inserting network weights through a closed loop of four LLM agents—without gradient-based training or GPUs. Editing only 7.1% of SONIC's original weights raises H2 normalized tracking return from 0.162 to 0.795 across 67,953 held-out motions (surpassing H2-trained TRACE at 0.758 and SuperMimic at 0.708) and deploys zero-shot to a physical Unitree H2."
tags:
  - Paper Notes
  - Humanoid Control
  - Whole-Body Control
  - Cross-Embodiment Transfer
  - Weight Editing
  - LLM Agents
  - Sim-to-Real
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

Whole-body motion tracking controllers (WBCs) give humanoids agile balance and expressive motion, yet moving a pretrained controller from one humanoid to another usually demands either retraining from scratch, training a shared multi-embodiment model, or running target-robot reinforcement learning (RL) with millions of frames and GPU hours. Each of those routes leaves opaque parameter shifts that are hard to trace when hardware fails.

**AgentMimic** replaces target-robot gradient training with **agentic weight editing**: a closed loop of four frontier LLM agents (**Network**, **Study**, **Edit**, and **Sim-to-Real**) that inspect a pretrained WBC, formulate and test falsifiable hypotheses in MuJoCo, write explicit closed-form or directly constructed weight edits, and stress-test releases under domain randomization. Everything runs through a shared scientific log $\mathcal{L}$ without GPU training, original training data, or the original training pipeline. Transferring **SONIC** from the Unitree G1 to the much larger Unitree H2 alters just **7.1%** of the original weights (plus targeted kinematic layers and dynamically scaled leg PD gains), lifting normalized tracking return across **67,953 held-out motions** from **0.162** (direct transfer) to **0.795**—above H2-trained baselines **TRACE (0.758)**, **[SuperMimic](/posts/2026/10/supermimic-paper-notes/) (0.708)**, and **Any2Any (0.503)**. The same harness transfers **SuperMimic** from G1 to H2 (**0.122 → 0.781**), transfers **SONIC** to the **Unitree R1** (**0.432 → 0.725**) and **Booster T1** (**0.056 → 0.382** on validation), enables a decoder-only swap for the G1-trained VLA **HuGe** on H2 (**25.0%** zero-shot on HumanoidArena), and deploys directly on a physical **Unitree H2** for squats, single-leg balance, high kicks, dancing, and hops.

## Paper and reading version

**AgentMimic: Cross-Embodiment Transfer for Humanoid Whole-Body Control with Agentic Weight Editing**, by **Jason Chen\***, **Toan Nguyen\***, **Yue Wang†**, and **Daniel Seita†** (University of Southern California; \*equal contribution, †equal advising). These notes cover **arXiv:2612.12289v1** (December 8, 2026). [arXiv](https://arxiv.org/abs/2612.12289) · [PDF](https://arxiv.org/pdf/2612.12289) · [Project Page](https://agentmimic.github.io/) · [GitHub](https://github.com/jasoon-chen/AgentMimic)

## Problem statement and motivation

A pretrained WBC $\pi_\theta(o_t, g_t) \to a_t$ maps proprioceptive history $o_t$ (past joint positions and velocities, base angular velocity, previous actions) and a reference motion goal $g_t$ to target joint positions $a_t$. Running a G1-trained controller directly on another humanoid by matching joint names collapses immediately (0.162 return for SONIC on H2; 0.122 for SuperMimic), because the robots differ sharply in scale, mass, actuator strength, joint axis orientation, and kinematic chain order. For instance, the Unitree H2 stands **1.83 m** tall at **75.6 kg** (vs. G1's **1.32 m**, **35.1 kg**), tilts its hip-pitch axis **30°** from horizontal, and chains its ankle joints as **roll-then-pitch** (G1 uses pitch-then-roll).

Retraining per robot discards the balance and coordination priors already encoded in $\pi_\theta$; multi-embodiment policies (e.g., XHugWBC) focus largely on locomotion and require retraining the shared backbone to add or patch a single robot; RL adaptation methods (Any2Any, TRACE) still need target-robot rewards, GPU compute, and large motion datasets (TRACE uses 10M frames), while producing black-box weight deltas. AgentMimic starts from a structural hypothesis: cross-embodiment failures stem predominantly from systematic physical and kinematic mismatches shared across all motions, so an agentic loop can diagnose them in simulation and write targeted, auditable weight programs $\theta' = \mathcal{E}(\theta)$ directly.

```mermaid
flowchart TD
    A["Pretrained Source WBC π_θ (Unitree G1: SONIC or SuperMimic)"] --> B["1. Network Agent: Inspect architecture, select editable subset θ_c & insertion points"]
    B --> L["Shared Log ℒ (Editable layers θ_c, pre-registered claims & predictions, verified/refuted outcomes, edit programs, failures)"]
    L --> C["2. Study Agent (Lead + Parallel Workers): Propose claim c + numeric prediction → Batched MuJoCo test (≥8 replicates)"]
    C --> L
    L --> D["3. Edit Agent: Turn verified claims into explicit weight program ℰ_k(θ_{k-1}) → Evaluate on 190 tuning clips"]
    D -->|Rejected: re-test cited claims| C
    D -->|Accepted release θ_k| E["4. Sim-to-Real Agent: Stress-test under full DR, control delay & closed-linkage H2 model"]
    E -->|Observed falls become new claims| L
    E -->|Final verified sequence ℰ = ℰ_K ∘ ... ∘ ℰ_1| F["Target WBC π_{θ'} (Unitree H2 / R1 / Booster T1 & Real H2 Deployment)"]
```

## Core method

### 1. Weight-editing objective and evaluation protocol

Given a source policy $\pi_\theta$, AgentMimic seeks a composed weight edit $\mathcal{E} = \mathcal{E}_K \circ \dots \circ \mathcal{E}_1$ mapping $\theta_0 = \theta$ to $\theta' = \mathcal{E}(\theta)$ that maximizes target-robot motion-tracking return $J(\theta) = \mathbb{E}[\sum_{t=0}^{T-1} r_{t+1}]$ without gradient descent. Each step $\mathcal{E}_k$ modifies only a restricted layer subset $\theta_c \subset \theta$ or inserts new layers whose weights are written explicitly or solved in closed form (such as least-squares kinematic maps fitted strictly to joint configurations sampled from the two URDF/MuJoCo models, never to motion rollouts). Target joints with no source counterpart (such as H2's two head joints) remain fixed at standing angles.

Policies are scored using the six weighted Gaussian-kernel tracking terms from [SuperMimic](/posts/2026/10/supermimic-paper-notes/) and BeyondMimic (excluding training-only smoothness/limit regularizers). Four body terms (position, orientation, linear velocity, angular velocity; weight $1.0$ each) average over $|B|=14$ bodies (pelvis, torso, and bilateral hip, knee, ankle, shoulder, elbow, wrist) after aligning the reference to the robot's current root position and heading; two world-frame root terms (position and orientation; weight $0.5$ each) capture path drift. Because the maximum per-step reward is $5$, the normalized return over a reference of length $T$ ending at fall/completion step $T_f \le T$ is:

$$
\bar{J} = \frac{1}{5T} \sum_{t=0}^{T_f - 1} r_t,
$$

with zero reward after a fall. A rollout counts as a fall if root height deviates from the reference by $>0.25\text{ m}$ or if the vertical-gravity tilt error exceeds $0.8$ ($\approx 78^\circ$ for an upright reference). All agent tuning uses **190 clips** from LaFAN1 and AMASS; final policies are evaluated once on a strictly held-out test set of **67,953 motions**.

### 2. Four-agent closed loop over a shared scientific log

The agents run on **Claude Sonnet 5.5** and **Claude Opus 5.5**, switching to **Claude Fable 5.2** at higher reasoning effort when progress stalls. Every agent reads from and appends to a **Shared Log $\mathcal{L}$** enforcing strict hygiene: zero gradient training, zero modification to the simulator or evaluator, strict tuning/validation/test separation, explicit labeling of any PD gain override, and mandatory pre-registration of numeric predictions before running simulation.

- **Network Agent:** Runs first to inspect the WBC graph and designate editable layers $\theta_c$ plus layer-insertion points. This architectural adaptability lets the same pipeline handle both encoder–quantizer–decoder controllers (SONIC) and direct state-to-action policies (SuperMimic) while freezing the remaining weights to preserve source priors. It tracks parameter counts, favors smaller edits on ties, runs post-release undo ablations to prune redundant changes, and expands $\theta_c$ if the Study Agent demonstrates the current scope is too narrow.
- **Study Agent (Lead + Parallel Workers):** Operates like an automated experimentalist. A lead agent reads open questions, refuted claims, failed edits, and contradictions in $\mathcal{L}$, then dispatches waves of independent worker agents (on a smaller model) in parallel. Each worker registers a falsifiable claim $c$ with a concrete numeric prediction in $\mathcal{L}$ *before* execution, runs the test alongside an unperturbed control in a single batched MuJoCo call with $\ge 8$ replicate rollouts, and closes $c$ as *verified*, *refuted*, or *narrowed* (requiring effects larger than inter-replicate spread). Refuted claims stay in $\mathcal{L}$ to prevent repeated blind alleys.
- **Edit Agent:** Converts verified claims into short deterministic Python programs $\theta_k = \mathcal{E}_k(\theta_{k-1})$, explicitly recording which claims each edit depends on. Candidates are evaluated with replicate rollouts on the 190 tuning clips and ranked jointly on fall count and tracking error. An edit becomes a new release only if it beats the current best without regressing other metrics; rejected edits bounce their cited claims back to the Study Agent for re-verification under target-robot conditions.
- **Sim-to-Real Agent:** Stress-tests accepted releases in closed loop under the source policy's full domain randomization suite (friction, mass, joint offsets, external pushes, sensor noise, control delay) and on a second H2 model from TRACE whose ankles are driven through closed-chain linkages. It prioritizes fall reduction before tracking refinement, maintains its fixes as a composable top layer, explicitly labels PD gain adjustments, routes nominal-tracking needs back to the Edit Agent, and writes newly discovered failures into $\mathcal{L}$ as claims for the next Study wave.

### 3. Anatomy of the final SONIC G1 → H2 edits

Remarkably, the final H2 controller changes only **7.1%** of SONIC's original weights, leaving most of the pretrained network untouched. Every kept edit traces directly to an interpretable physical or kinematic mechanism (Table 7 & Section V-B of the paper):

1. **Reference frame, scaling, and leg PD gains:** Initial linear hip-axis compensation, partial anchoring of the reference to current pose, and dynamic-similarity rescaling of leg joint positions and leg PD gains from the G1/H2 mass and length ratios (the sole change outside network weights, labeled as a gain change).
2. **Exact nonlinear hip and ankle maps:** Inserted layers at encoder input, decoder input, and decoder output, fitted by least squares to joint configurations sampled from both robot models (no motion data), resolving H2's **30°** inclined hip-pitch axis and reversed **roll-then-pitch** ankle chain. Adding the ankle map raised validation success from **90.3% to 91.7%**.
3. **Hip map across decoder joint history:** Mapping hip coordinates only in the last decoder layer failed because the first decoder layer still read raw inclined H2 states. Applying the exact hip map across both input history frames and output layers slashed the fall rate from **22.9% to 7.8%**.
4. **Leg reference down-scaling and orientation scaling:** Because H2 legs initially reached only 76% of reference joint amplitude, the agents first hypothesized scaling leg reference inputs *up* (1.3×)—which increased falls from **207 to 276**. Refuting that hypothesis led them to scale leg references *down* by **0.8×** (cutting falls to **190**), paired with rescaled root orientation inputs.
5. **State-gated lean correction:** Four inserted encoder layers tilt the reference root orientation **0.15 rad** backward whenever H2 stands on one foot, leans forward over the stance foot, and tracks a slow reference (gated from joint positions), lowering validation falls from **114 to 101 / 1,800**.
6. **Ankle pitch damping (1.25×) and ankle roll bias (±0.06 rad):** Increasing ankle pitch damping stabilized stance legs, while adding opposite-signed **0.06 rad** offsets to the last decoder layer's ankle-roll biases reduced falls. Notably, hiding this offset from the policy's observed previous action erased the gain—showing the benefit comes from the pretrained decoder reacting to the offset inside its own action history.
7. **Froude-like time scaling (1.2×):** Reading future reference frames **1.2×** further ahead and scaling reference velocities by **1.2×** ($\sqrt{\text{leg length ratio}}$) aligned temporal dynamics between the taller H2 and G1.

Equally instructive are the **rejected edits** recorded in $\mathcal{L}$: uniform 1.25× PD gains (did nothing because higher gains cannot add motor torque), output-only hip mapping, a delay-specific oscillation gate (helped under delay yet hurt nominal tests), and global black-box re-search over all scaling coefficients (validation falls worsened from **132 to 144** due to overfitting on tuning clips).

## Experiments and main results

### 1. Primary simulation benchmark: SONIC G1 → Unitree H2

Evaluated once on **67,953 held-out motions** in MuJoCo under nominal and randomized physics, AgentMimic outperforms both training-free baselines and every H2-trained RL/distillation method on five of six tracking terms and overall normalized return:

| Method | Target Training? | Body Pos. | Body Ori. | Body Lin. Vel. | Body Ang. Vel. | Root Pos. | Root Ori. | Norm. Return ↑ |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SONIC Direct Transfer | No | 0.250 | 0.126 | 0.125 | 0.143 | 0.043 | 0.122 | 0.162 |
| Any2Any (LoRA RL on H2) | Yes | 0.648 | 0.412 | 0.494 | 0.562 | 0.085 | 0.312 | 0.503 |
| Single LLM Agent | No | 0.874 | 0.613 | 0.652 | 0.747 | 0.125 | 0.423 | 0.687 |
| SuperMimic (H2 from scratch, 3 seeds) | Yes | 0.873 | 0.604 | 0.681 | 0.791 | 0.125 | **0.463** | 0.708 |
| TRACE (Distill enc. + RL dec., 10M frames) | Yes | 0.917 | 0.675 | 0.739 | 0.801 | 0.228 | 0.431 | 0.758 |
| **AgentMimic (Ours)** | **No** | **0.925** | **0.705** | **0.790** | **0.845** | **0.255** | 0.455 | **0.795** |

Relative to TRACE, the strongest trained baseline, the largest margins appear in **body linear velocity (+0.051)** and **body angular velocity (+0.044)**, indicating tighter dynamic fidelity to reference speeds. Remaining falls cluster in extreme motions—jumps (**31%**), fighting (**20%**), and running (**20%**) vs. walking (**2%**) and dancing (**3%**) —primarily when single-leg deep knee bends saturate H2's stance ankle-pitch torque limit (67 Nm). Doubling H2's simulated ankle-pitch torque limit cuts falls on the six hardest motions from **22/48 to 2/48 rollouts**, isolating hardware actuation limits as the bottleneck.

### 2. Real-world deployment on Unitree H2

The edited SONIC policy deploys directly to a physical Unitree H2 without any real-world fine-tuning, executing walking, deep squats, single-leg balance, lunges, dancing (including freestyle dance and the Macarena), above-head high kicks, and single-leg hops with the opposite knee tucked. Baselines are kept in simulation to avoid hardware damage while preserving statistically significant comparisons.

### 3. Generalization across controllers, embodiments, and ablations

Eight targeted simulation studies establish the scope and mechanics of AgentMimic:

| Study / Transfer Setting | Baseline / Direct Transfer | Trained Target Baseline | AgentMimic (Ours) | Key Takeaway |
| --- | ---: | ---: | ---: | --- |
| **SuperMimic: G1 → H2** (Table 5) | 0.122 | 0.708 (SuperMimic on H2) | **0.781** | Harness generalizes beyond SONIC's architecture |
| **SONIC: G1 → Unitree R1** (Table 4) | 0.432 | 0.695 (SuperMimic on R1) | **0.725** | Same agents/rules handle R1's 25° hip pitch & 1.23 m frame |
| **SONIC: G1 → Booster T1** (Val. set) | 0.056 | — | **0.382** | Cross-manufacturer transfer bounded by T1's 25 Nm hip-roll limit |
| **Network Agent Ablation** (Falls / 1,800, Table 3) | 1,672 (unedited) | 144 / 122 / 93 (human edit spaces) | **62** | Automatic layer selection outperforms hand-picked edit spaces |
| **Downstream VLA (HuGe on HumanoidArena)** | — | 65.0% (G1 source decoder) | **25.0%** (H2 decoder swap) | Swapping only the edited decoder transfers a frozen VLA zero-shot |
| **Random-Init Weights Baseline** | 0.032 (random net) | 0.479 (40 h hand-crafted balance) | **0.795** | Pretrained WBC prior is essential; agents cannot synthesize WBCs from scratch |
| **Same-Robot Polish (SONIC G1 → G1)** | 0.693 (test set) | — | **0.707** | Small in-domain gain; main leverage is cross-embodiment mismatch |

Two scaling behaviors stand out in Figure 6:
- **Motion-data invariance:** Increasing tuning clips from **50 to 100k** leaves H2 normalized return nearly flat, confirming that edits repair embodiment-wide physical discrepancies using orders of magnitude less data than TRACE's **10M frames**.
- **Token-budget scaling:** Most of the jump from **0.16 to 0.77** happens within the first **216M tokens (14% of total budget)**, followed by steady incremental gains up to **0.795 at 1,549M tokens** without fully plateauing.

## Strengths and limitations

**Strengths.** AgentMimic introduces a clean paradigm shift from gradient-based policy adaptation to **scientific, auditable weight-space programming** for control. Requiring zero GPU training, zero target-robot rewards, and only ~50–190 tuning clips makes cross-embodiment transfer dramatically lighter in data and infrastructure, while the shared log $\mathcal{L}$ produces an exact causal changelog—every modified tensor links back to a pre-registered hypothesis and replicate-controlled simulation test. Demonstrating parity with and superiority over target-trained TRACE and SuperMimic across two distinct WBC architectures and physical H2 hardware provides compelling empirical validation.

**Limitations.** First, the token cost is substantial (**1,549M tokens** for the full SONIC G1→H2 run) and relies on non-deterministic frontier proprietary models, so the paper reports a single agent run per setting. Second, weight editing cannot transcend hardware physics (as seen in Booster T1's 25 Nm hip-roll limit and H2's stance ankle-pitch saturation during jumps) or invent complex locomotion priors from random weights. Third, the loop is inherently sequential across releases—each edit builds on the previous release and requires batched MuJoCo verification—limiting wall-clock parallelism, and progress slows once the LLMs exhaust their control/mechanistic hypotheses. Finally, transferring upstream visuomotor VLAs like HuGe via decoder swaps alone still faces visual embodiment shift (different H2 arms/hands in egocentric views).

## Takeaways for research and practice

1. **Pretrained WBCs encode transferable dynamical structure behind a thin embodiment shell.** Changing only 7.1% of SONIC's weights plus analytic kinematic/temporal wrappers recovers >0.79 normalized tracking across a 2.15× heavier robot with inclined hips and inverted ankles. Even when you still plan to fine-tune with RL, inserting exact URDF-derived hip/ankle kinematic maps and Froude time-scaling layers upfront is an immediate high-leverage inductive bias.
2. **Scientific protocol is what makes agentic search beat naive single-agent loops.** Separating Network, Study, Edit, and Sim-to-Real roles—and enforcing pre-registered predictions, $\ge 8$ replicate controls, undo ablations, and explicit retention of refuted claims—raises H2 return from **0.687** (Single LLM Agent) to **0.795** and cuts validation falls from **93–144** (human edit scopes) down to **62**.
3. **Closed-loop proprioceptive coupling matters as much as feed-forward kinematics.** Both the hip-map failure (output-only mapping failed until input history was mapped too) and the ankle-roll bias discovery (vanishing when hidden from previous-action inputs) underscore that recurrent/history-conditioned WBCs rely heavily on self-consistent action–observation feedback loops.
4. **Weight-space programming is an emerging complement to code-level robot agents.** Whereas coding agents such as Code as Policies or [Fast-RUA](/posts/2026/12/fast-rua-paper-notes/) orchestrate high-level perception/control APIs, AgentMimic shows frontier models can inspect, hypothesize over, and directly patch low-level neural controller weights—pointing toward hybrid stacks where agents edit both skill code and underlying neural primitives.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

全身运动跟踪控制器（WBC）让人形机器人具备敏捷平衡与丰富动作能力，但将预训练控制器迁移到新本体时，通常仍需要从头重训、在多本体上联合训练，或在目标机器人上使用数百万帧动作数据与大量 GPU 算力做强化学习（RL）微调。这些梯度方法都会带来不透明的参数变化，真机失效时很难定位原因。

**AgentMimic** 用**智能体权重编辑（Agentic Weight Editing）**替代目标机器人上的梯度训练：由四个前沿大语言模型智能体（**Network**、**Study**、**Edit**、**Sim-to-Real**）组成闭环，直接检查预训练 WBC 结构，在 MuJoCo 仿真中提出并验证可证伪假设，编写显式解析/直接构造的权重编辑程序，并在域随机化下进行压力测试。全流程围绕一份**共享实验日志 $\mathcal{L}$** 协同运转，无需 GPU 训练、无需原始训练数据，也无需原始训练流水线。将 Unitree G1 上预训练的 **SONIC** 迁移到体型和质量大得多的 Unitree H2 时，仅修改了 **7.1%** 的原始权重（辅以插入的运动学映射层和按动力学相似缩放的腿部 PD 增益），就在 **67,953 条留出测试动作**上将归一化跟踪回报从直接迁移的 **0.162** 提升至 **0.795**——超越了直接在 H2 上训练的 **TRACE（0.758）**、**[SuperMimic](/posts/2026/10/supermimic-paper-notes/)（0.708）** 与 **Any2Any（0.503）**。同一套框架还将 **SuperMimic** 从 G1 迁移至 H2（**0.122 → 0.781**），将 **SONIC** 迁移至 **Unitree R1**（**0.432 → 0.725**）和 **Booster T1**（验证集 **0.056 → 0.382**），通过仅替换解码器实现了 G1 训练 VLA **HuGe** 在 H2 上的零样本迁移（HumanoidArena 成功率 **25.0%**），并在真实 **Unitree H2** 硬件上零样本完成了深蹲、单腿平衡、高踢腿、舞蹈与单脚跳等动态动作。

## 论文与阅读版本

**AgentMimic: Cross-Embodiment Transfer for Humanoid Whole-Body Control with Agentic Weight Editing**，作者：**Jason Chen\***、**Toan Nguyen\***、**Yue Wang†**、**Daniel Seita†**（南加州大学 USC；\*共同一作，†共同指导）。本笔记基于 **arXiv:2612.12289v1**（2026 年 12 月 8 日）。[arXiv](https://arxiv.org/abs/2612.12289) · [PDF](https://arxiv.org/pdf/2612.12289) · [项目主页](https://agentmimic.github.io/) · [GitHub](https://github.com/jasoon-chen/AgentMimic)

## 问题定义与动机

预训练全身控制器 $\pi_\theta(o_t, g_t) \to a_t$ 根据本体感知历史 $o_t$（历史关节位置与速度、基座角速度、上一拍动作）以及参考动作目标 $g_t$ 输出目标关节位置 $a_t$。如果仅按关节名称映射，把 G1 上训练的控制器直接放到另一台人形机器人上运行，策略几乎立即崩溃（SONIC 在 H2 上回报仅 0.162，SuperMimic 仅 0.122）。根源在于跨本体的结构与动力学差异：例如 Unitree H2 身高 **1.83 m**、质量 **75.6 kg**（G1 为 **1.32 m**、**35.1 kg**），髋关节俯仰轴相对水平面倾斜了 **30°**，且踝关节串联顺序为 **roll 后 pitch**（与 G1 的 pitch 后 roll 相反）。

为每台新机器人从头训练会丢弃 $\pi_\theta$ 已经学到的平衡与全身协调先验；多本体联合策略（如 XHugWBC）主要面向基础行走，新增或修复单个本体时需要重训共享模型；基于 RL 的迁移微调（Any2Any、TRACE）仍需要目标机器人奖励函数、GPU 算力和大规模动作数据（TRACE 使用了 1000 万帧），且权重改动难以解释。AgentMimic 基于一个核心判断：跨本体迁移失败大多来自所有动作共有的系统性物理与运动学失配，因此可以通过智能体闭环在仿真中逐项诊断，直接编写可审计的权重编辑程序 $\theta' = \mathcal{E}(\theta)$ 来修复。

```mermaid
flowchart TD
    A["源机器人预训练 WBC π_θ (Unitree G1: SONIC / SuperMimic)"] --> B["1. Network Agent：分析网络结构，选定可编辑层子集 θ_c 与插层位置"]
    B --> L["共享日志 ℒ（可编辑层 θ_c、预注册假设与数值预测、验证/证伪结果、编辑程序、失败案例）"]
    L --> C["2. Study Agent（主控 + 并行子体）：提出假设 c 与数值预测 → 批量 MuJoCo 验证（≥8 组重复）"]
    C --> L
    L --> D["3. Edit Agent：将已验证假设写成显式权重程序 ℰ_k(θ_{k-1}) → 在 190 条调优动作上评估"]
    D -->|被拒绝：回退所依赖假设重测| C
    D -->|通过并发布 θ_k| E["4. Sim-to-Real Agent：在全量域随机化、控制延迟与闭链踝关节 H2 模型下压测"]
    E -->|新观测到的跌倒转为新假设| L
    E -->|组合全部保留编辑 ℰ = ℰ_K ∘ ... ∘ ℰ_1| F["目标机器人 WBC π_{θ'}（Unitree H2 / R1 / Booster T1 及真机 H2 部署）"]
```

## 核心方法

### 1. 权重编辑目标与评估指标

给定源机器人策略 $\pi_\theta$，AgentMimic 寻找一组串行权重编辑 $\mathcal{E} = \mathcal{E}_K \circ \dots \circ \mathcal{E}_1$（从 $\theta_0 = \theta$ 出发得到 $\theta' = \mathcal{E}(\theta)$），在不使用梯度下降的前提下最大化目标机器人的运动跟踪回报 $J(\theta) = \mathbb{E}[\sum_{t=0}^{T-1} r_{t+1}]$。每轮编辑 $\mathcal{E}_k$ 仅改动限定子集 $\theta_c \subset \theta$，或插入权重由公式直接写出、或以闭式求解的新层（例如仅基于双机器人运动学模型采样关节构型、通过最小二乘拟合的运动学映射层，完全不依赖动作回放数据）。目标机器人上没有对应项的关节（如 H2 的两个头部关节）固定在站立角度。

评估采用与 [SuperMimic](/posts/2026/10/supermimic-paper-notes/) 和 BeyondMimic 一致的 6 项加权高斯核跟踪奖励（去掉仅用于训练的平滑与限位正则项）。其中 4 项全身误差（位置、姿态、线速度、角速度，权重各为 $1.0$）在将参考动作对齐到机器人当前根部位置和朝向后，于 $|B|=14$ 个刚体（骨盆、躯干及左右髋、膝、踝、肩、肘、腕）上取平均；2 项世界坐标系根部误差（位置与姿态，权重各为 $0.5$）用于衡量路径漂移。每步最高奖励为 $5$，参考长度 $T$、在 $T_f \le T$ 步终止的归一化回报定义为：

$$
\bar{J} = \frac{1}{5T} \sum_{t=0}^{T_f - 1} r_t,
$$

跌倒后剩余步数奖励计为 0。当根部高度偏差超过 $0.25\text{ m}$ 或竖直重力倾角误差超过 $0.8$（直立参考下约 $78^\circ$）即判定为跌倒。智能体全过程仅使用来自 LaFAN1 和 AMASS 的 **190 条调优动作**，最终策略仅在完全未见过的 **67,953 条留出动作**上测试一次。

### 2. 基于共享科学日志的四智能体闭环

智能体默认运行在 **Claude Sonnet 5.5** 和 **Claude Opus 5.5** 上；当编辑收益停滞时，切换至更高推理强度的 **Claude Fable 5.2** 继续推进。所有智能体读写同一份**共享日志 $\mathcal{L}$**，并遵守严格约束：禁止任何形式的梯度训练，禁止修改仿真器/机器人模型/评估器，严格隔离调优集/验证集/测试集，任何 PD 增益修改必须显式标注，且每次仿真测试前必须先在日志中预注册具体数值预测。

- **Network Agent（网络智能体）：** 率先运行，解析预训练策略的拓扑与各层功能，划定允许修改的层集合 $\theta_c$ 及可插入新层的位置。这一设计使框架能够统一适配不同架构（如“编码器–量化器–解码器”式的 SONIC，以及直接状态到动作映射的 SuperMimic），同时冻结其余参数以保留源策略先验。它还记录参数改动规模、在效果相近时偏好更小改动、每次发布后尝试逐项撤销以剔除冗余修改，并在 Study Agent 发现范围不足时按需扩展 $\theta_c$。
- **Study Agent（研究智能体：主控 + 并行子体）：** 承担自动化实验研究职责。主控智能体读取日志中的开放问题、已证伪假设、失败编辑和相互矛盾的结论，按波次并行派发多个轻量级子智能体，每个子体独立检验一个问题。子体必须在运行仿真前将假设 $c$ 及其数值预测写入 $\mathcal{L}$，在单次批量 MuJoCo 调用中同时跑实验组与未扰动对照组（每条件至少 8 组重复 rollout），只有当观测效应大于重复组间方差时才标记为“已验证”，否则标记为“已证伪”或“范围收窄”。被证伪的结论同样保留在日志中，避免后续重复踩坑。
- **Edit Agent（编辑智能体）：** 将已验证的假设转化为简短的确定性 Python 权重编辑脚本 $\theta_k = \mathcal{E}_k(\theta_{k-1})$，并显式记录该编辑所依据的假设编号。候选编辑在 190 条调优动作上做重复 rollout，同时按跌倒数与跟踪误差综合排序；仅当其在不损害其他指标的前提下优于当前最优版本时才晋级为新发布版本。若编辑失败，其所依赖的假设会被退回 Study Agent，在更贴近目标机器人的条件下重新验证。
- **Sim-to-Real Agent（仿真到现实智能体）：** 接收通过标称测试的发布版本，在源策略所用的完整域随机化（摩擦、质量、关节偏置、外力推扰、传感器噪声、控制延迟）下做闭环压测，并在来自 TRACE 的第二套闭链踝关节 H2 仿真模型上进行交叉检验。它优先降低随机化下的跌倒率，再提升跟踪精度；将自身改动保持为可叠加的独立层；若问题根源在标称跟踪，则向 Edit Agent 提交修改请求，并把新发现的跌倒写入 $\mathcal{L}$ 作为下一轮 Study 的新假设。

### 3. 最终 SONIC（G1 → H2）权重编辑解剖

最终部署到 H2 的 SONIC 控制器仅修改了 **7.1%** 的原始权重，大部分源层保持原样。每一项保留改动都对应明确的物理或运动学机理（论文表 7 与第 V-B 节）：

1. **参考坐标系、缩放与腿部 PD 增益：** 引入髋轴差异的线性近似，将参考动作部分锚定到机器人当前姿态，并依据 G1 与 H2 的质量比和肢长比，按动力学相似性缩放腿部关节位置及腿部 PD 增益（这是网络权重之外的唯一改动，已明确标注为增益修改）。
2. **精确非线性髋/踝关节映射层：** 在编码器输入、解码器输入与解码器输出处插入新层，仅通过从双机器人运动学模型采样的关节角度做最小二乘拟合（零动作数据），精确修正 H2 倾斜 **30°** 的髋俯仰轴与顺序相反的 **roll-then-pitch** 踝关节。加入踝关节映射后，验证集成功率从 **90.3% 提升至 91.7%**。
3. **解码器历史状态中的髋关节映射：** 仅在解码器最后一层修正髋关节坐标系并无效果，因为第一层解码器仍在倾斜的 H2 坐标系下读取历史关节角。在解码器输入历史每一帧与输出层同时施加精确映射后，跌倒率从 **22.9% 大幅降至 7.8%**。
4. **腿部参考下调与根部姿态缩放：** 智能体发现 H2 腿部只达到了参考幅度的 76%，最初预测将编码器第一层的腿部参考输入**放大 1.3 倍**能补齐差距，结果跌倒数反从 **207 升至 276**。证伪该假设后，改为**缩小至 0.8 倍**，跌倒数降至 **190**，并与重缩放后的根部姿态输入一并保留。
5. **状态门控前倾补偿：** 在编码器中插入 4 层，当基于关节角计算的门控检测到 H2 处于慢速单腿支撑且身体前倾时，将参考根部姿态向后仰偏 **0.15 rad**，使 1,800 次验证 rollout 中的跌倒从 **114 降至 101**。
6. **踝俯仰阻尼增强（1.25×）与踝横滚偏置（±0.06 rad）：** 提高踝俯仰阻尼有助于稳定支撑腿；在解码器最后一层偏置中为双腿踝横滚目标分别加上符号相反的 **0.06 rad** 常数偏移后，调优动作跌倒明显减少。对照实验发现，如果将该偏移从策略观测到的“上一拍动作”中隐藏，增益即消失，证明其收益来源于预训练解码器对自身动作历史中偏置的闭环响应。
7. **类 Froude 时间尺度缩放（1.2×）：** 编码器提前 **1.2 倍**读取未来参考帧，并将参考速度放大 **1.2 倍**（对应双机器人腿长比的平方根），对齐高低体型差异下的节拍动力学。

日志中保留的**未采纳编辑**同样很有启发：1.3 倍腿部参考放大（跌倒 207→276）、仅输出端髋映射、全关节 PD 增益统一提高 1.25 倍（无法凭空增加电机力矩）、隐藏踝横滚偏置、对全部缩放系数做全局黑盒再搜索（验证集跌倒从 **132 恶化至 144**，出现调优集过拟合），以及仅在有延迟时有效、标称条件下无益的延迟门控。

## 实验与核心结果

### 1. 主仿真基准：SONIC（G1 → Unitree H2）

在 MuJoCo 标称与随机化物理条件下、针对 **67,953 条留出动作**进行一次性测试，AgentMimic 在 6 项分指标中的 5 项及总归一化回报上，同时击败了免训练基线与全部在 H2 上做过梯度训练的方法：

| 方法 | 目标机器人训练 | 全身位置 | 全身姿态 | 全身线速度 | 全身角速度 | 根部位置 | 根部姿态 | 归一化回报 ↑ |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SONIC Direct Transfer | 无 | 0.250 | 0.126 | 0.125 | 0.143 | 0.043 | 0.122 | 0.162 |
| Any2Any（H2 上 LoRA RL） | 有 | 0.648 | 0.412 | 0.494 | 0.562 | 0.085 | 0.312 | 0.503 |
| Single LLM Agent（单智能体） | 无 | 0.874 | 0.613 | 0.652 | 0.747 | 0.125 | 0.423 | 0.687 |
| SuperMimic（H2 从头训练，3 种子） | 有 | 0.873 | 0.604 | 0.681 | 0.791 | 0.125 | **0.463** | 0.708 |
| TRACE（蒸馏编码器 + RL 解码器，10M 帧） | 有 | 0.917 | 0.675 | 0.739 | 0.801 | 0.228 | 0.431 | 0.758 |
| **AgentMimic（本文）** | **无** | **0.925** | **0.705** | **0.790** | **0.845** | **0.255** | 0.455 | **0.795** |

相比最强训练基线 TRACE，AgentMimic 提升最明显的是**全身线速度（+0.051）**和**全身角速度（+0.044）**，说明编辑后的策略能更紧贴参考动作的速度节拍。残余跌倒高度集中在少数高动态类别——跳跃（**31%**）、格斗（**20%**）和跑步（**20%**），行走（**2%**）与舞蹈（**3%**）极少跌倒。根因在于单腿深屈膝支撑时，H2 支撑腿踝关节俯仰力矩触及 67 Nm 上限导致塌腿；在仿真中将踝俯仰力矩上限翻倍后，6 条最难动作的跌倒次数从 **22/48 骤降至 2/48**，说明瓶颈在于硬件力矩上限。

### 2. Unitree H2 真机验证

编辑后的 SONIC 策略未经任何真机微调，直接部署到实体 Unitree H2，完成了朝向相机行走、深蹲、双侧交替单腿平衡、弓步、舞蹈（含自由舞与 Macarena）、高过头顶的高踢腿以及单腿屈膝跳等高动态动作。为避免损坏硬件，各基线方法在仿真中完成大样本统计对比，真机仅部署最终策略。

### 3. 跨控制器、跨本体与消融实验

论文第 VI 节通过 8 组仿真实验系统检验了框架边界：

| 实验 / 迁移场景 | 直接迁移 / 基线 | 目标端训练基线 | AgentMimic（本文） | 核心结论 |
| --- | ---: | ---: | ---: | --- |
| **SuperMimic：G1 → H2**（表 5） | 0.122 | 0.708（H2 上训练 SuperMimic） | **0.781** | 不绑定 SONIC 架构，同样适用于直出式 WBC |
| **SONIC：G1 → Unitree R1**（表 4） | 0.432 | 0.695（R1 上训练 SuperMimic） | **0.725** | 原封不动的智能体规则直接适配 R1（25° 髋倾角、1.23 m） |
| **SONIC：G1 → Booster T1**（验证集） | 0.056 | — | **0.382** | 跨厂商迁移受限于 T1 仅 25 Nm 的髋横滚力矩上限 |
| **Network Agent 消融**（跌倒数 / 1,800，表 3） | 1,672（未编辑） | 144 / 122 / 93（人工指定编辑层） | **62** | 自动选择可编辑层显著优于人工划定编辑空间 |
| **下游 VLA 迁移（HuGe / HumanoidArena）** | — | 65.0%（G1 源解码器） | **25.0%**（仅换 H2 解码器） | 冻结 G1 VLA，仅替换编辑后的解码器即可零样本迁移 |
| **随机初始化权重对照** | 0.032（随机网络） | 0.479（40 h 手写平衡控制器） | **0.795** | 预训练 WBC 先验不可或缺，智能体无法从零拼出跟踪网络 |
| **同本体精调（SONIC G1 → G1）** | 0.693（测试集） | — | **0.707** | 同本体收益有限，核心优势在于修复跨本体系统性失配 |

图 6 揭示了两条关键的扩展规律：
- **对调优动作数量近乎不敏感：** 将调优片段从 **50 条**增至 **10 万条**，H2 归一化回报基本持平，印证了权重编辑修复的是跨所有动作共享的本体差异，数据需求远低于 TRACE 的 **1000 万帧**。
- **Token 扩展曲线：** 策略回报在最初 **2.16 亿 tokens（占总预算的 14%）**内即从 **0.16 跃升至 0.77**，随后持续缓慢爬升至 **15.49 亿 tokens 时的 0.795**，且尚未完全饱和。

## 优势与局限

**优势。** AgentMimic 将跨本体策略迁移从黑盒梯度微调推进到了**可解释、可审计的权重空间编程（weight-space programming）**。全流程免去目标端 GPU 训练与奖励工程，仅需 50–190 条调优动作即可复现或超越目标端重训模型；共享日志 $\mathcal{L}$ 留下了逐项可溯源的改动记录，每处权重调整都对应预注册假设与重复对照实验。跨 SONIC 与 SuperMimic 两种架构、多台异构人形以及实体 H2 的验证使结论相当扎实。

**局限。** 其一，单次完整迁移消耗的 Token 成本较高（SONIC G1→H2 约 **15.49 亿 tokens**），且依赖输出非确定性的闭源前沿模型，论文每种设定仅报告单次运行结果。其二，权重编辑无法突破目标硬件的物理极限（例如 Booster T1 的 25 Nm 髋横滚力矩上限与 H2 跳跃时的踝俯仰力矩饱和），也无法从随机权重从零构建复杂运动先验。其三，由于每次编辑必须基于上一发布版本并经过仿真闭环验证，跨轮次的并行扩展性受限，一旦大模型耗尽控制与机理解释思路，收敛速度会显著放缓。其四，将解码器替换扩展到上游视觉 VLA（如 HuGe）时，第一视角下新机器人手臂和手部的外观差异仍会造成较大的视觉域偏移。

## 对研究与实践的启示

1. **预训练全身控制器在“薄本体外壳”之下编码了高度可迁移的动力学先验。** 仅修改 7.1% 的原始权重并叠加解析运动学/时间尺度层，就足以把 35 kg 级 G1 的策略迁移到 75.6 kg、髋轴倾斜且踝顺序相反的 H2 上。即便在仍需 RL 微调的工作流中，预先注入基于 URDF 拟合的精确髋/踝映射与 Froude 时间缩放层，也是性价比极高的结构归纳偏置。
2. **严谨的科学实验协议是智能体搜索超越单智能体的关键。** 将“选层、假设检验、编写编辑、域随机化压测”拆分为四个职责清晰的角色，并强制执行实验前数值预测、$\ge 8$ 次重复对照、发布后撤销消融以及保留证伪记录，使 H2 回报从单智能体的 **0.687** 提升到 **0.795**，验证集跌倒从人工划定编辑空间的 **93–144 次**压低至 **62 次**。
3. **历史条件化控制器的输入–输出自洽闭环至关重要。** 无论是仅在输出端映射髋关节失效（必须同步映射解码器历史输入），还是踝横滚偏置一旦对上一拍动作历史不可见就立刻失去增益，都说明基于历史状态的 WBC 高度依赖动作与本体感知历史之间的闭环耦合。
4. **权重空间编程与代码级机器人智能体形成互补。** 相比 Code as Policies 或 [Fast-RUA](/posts/2026/12/fast-rua-paper-notes/) 这类在高层调用感知与控制 API 的编程智能体，AgentMimic 证明前沿模型已经能够阅读、实验剖析并直接改写底层神经网络控制器权重，未来有望与高层代码智能体组合成“代码 + 权重”双层自进化机器人系统。

</div>

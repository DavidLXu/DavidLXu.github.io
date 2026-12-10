---
title: "[Paper Notes] CanonMimic: A Canonical Interface for Zero-Shot Motion Tracking on Unseen Humanoids"
date: 2026-12-10
permalink: /posts/2026/12/canonmimic-paper-notes/
excerpt: "CanonMimic decomposes humanoid embodiment differences into arbitrary interface conventions and real physical properties, standardizing four conventions (per-role action scales, pelvis IMU with canonical zero pose, hip-midpoint base frame, and dimensionless morphology descriptors) before training a single per-joint transformer policy with a differentiable world model across 15 template humanoids and 285 procedurally generated bodies (covering 51 of 71 enumerated joint layouts). Trained in ~1 hour on two GPUs (3,000 updates), the shared policy reaches 94.4% zero-shot tracking success across 16 unseen humanoids on 9,049 held-out BONES-SEED clips each (vs. 69.9% for MorphMimic on the same 300 bodies), and 96.1% after 20,000 updates."
tags:
  - Paper Notes
  - Humanoid Control
  - Whole-Body Control
  - Cross-Embodiment Transfer
  - Motion Tracking
  - World Models
  - Reinforcement Learning
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

High-level humanoid foundation models (such as GR00T N1/N2) increasingly operate across embodiments, yet low-level whole-body motion trackers still require per-robot training, retraining with the new platform added, or robot-specific adaptation layers. Prior cross-embodiment trackers condition a shared policy on morphology vectors or train over procedurally varied bodies, yet zero-shot transfer to unseen humanoids still breaks down on many platforms.

**CanonMimic** diagnoses a structural cause that prior cross-embodiment pipelines conflate: robots differ in **interface conventions** (arbitrary URDF/model-file choices that change what policy inputs and outputs mean without changing the hardware) and in **physical properties** (link lengths, masses, inertias, motor limits, gains, and joint layouts that genuinely govern dynamics). Leaving conventions unaligned forces the policy to untangle model-file quirks alongside real physics; even adding hundreds of generated bodies fails to rescue unseen robots whose conventions diverge from the training set.

CanonMimic separates the two before learning. A **canonical interface** replaces four model-file conventions with one shared rule each (fixed per-role action scales, pelvis IMU with a shared canonical zero pose, hip-midpoint base frame, and dimensionless physical descriptors). A **procedural body generator** expands **15 template humanoids** into **300 training bodies** spanning widened physical distributions and **51 of 71 enumerated joint layouts** (including reduced-DoF limbs such as single-axis ankles). A **shared per-joint attention policy** trained through a **differentiable world model** (following [SuperMimic](/posts/2026/10/supermimic-paper-notes/) and PartyMimic) learns on all 300 bodies in **~1 hour on two GPUs** (3,000 updates). Evaluated zero-shot on **16 unseen humanoids** across **9,049 held-out BONES-SEED clips** each, CanonMimic reaches **94.4%** tracking success (mean over 3 seeds), compared with **69.9%** for MorphMimic trained in the same pipeline on the same 300 bodies, and climbs to **96.1%** at 20,000 updates (with a 40,000-update checkpoint on the project page reaching **98.5%** across the 8 validation humanoids).

## Paper and reading version

**CanonMimic: A Canonical Interface for Zero-Shot Motion Tracking on Unseen Humanoids**, by **Gaoxiang Zhao\***, **Geng Chen\***, and **Lingjie Liu** (University of Pennsylvania; \*equal contribution). These notes cover the initial release PDF (December 10, 2026; 7 pages, 3 figures, 2 tables) alongside the companion project page and WebGL interactive demo. [PDF](https://canonmimic.github.io/static/paper/CanonMimic.pdf) · [Project Page](https://canonmimic.github.io/) · [Browser Demo](https://canonmimic.github.io/build-your-own-robot/index.html) · Code & checkpoint: coming soon

## Problem statement and motivation

In hierarchical humanoid stacks, a vision-language-action or world-action policy selects a target motion while a low-level motion tracker converts that motion into joint position targets that maintain balance. Unlike fixed-base robot arms, a humanoid cannot execute motions without a learned whole-body controller, so cross-embodiment generalization at the high level stalls whenever a new humanoid arrives without its own tracker. Recent trackers either train single-robot specialists (SONIC, [SuperMimic](/posts/2026/10/supermimic-paper-notes/), BeyondMimic, PartyMimic), adapt a pretrained controller to a new target robot (TRACE, [AgentMimic](/posts/2026/12/agentmimic-paper-notes/)), or train a morphology-conditioned policy on multiple robots (MorphMimic, MimicAll).

To explain why direct zero-shot transfer still fails on unseen humanoids, CanonMimic writes each embodiment $b \in \mathcal{E}$ as a pair of **conventions** $c_b$ and **physical properties** $p_b$:

$$
b = (c_b, p_b).
$$

Conventions specify how observations and actions are encoded on a given model file and can be changed freely without modifying the physical robot—for example, how a unit policy action maps to radians, which link carries the IMU, what pose counts as zero joint angle, or where the base origin sits. Physical properties determine how the robot actually responds to identical joint targets—link lengths, masses, inertias, torque limits, PD gains, and joint axis orderings. Under the standard action-scale formula $\alpha_j = 0.25 \tau_j^{\max} / k_j^p$, the exact same policy output rotates the wrist-roll joint by **0.06 rad** on one template robot and **1.54 rad** on another (and swings hip-roll by **30°** vs. **97°** across robots shown on the project page). Similarly, model root origins sit **6–16 cm** above the hip joints depending on the URDF. When a policy trains on raw per-robot conventions, convention mismatches masquerade as dynamics shifts and cause immediate zero-shot collapse on unseen robots.

CanonMimic therefore isolates the two sources of variation: fix every convention to a single shared value $c^*$ across all robots, then populate the space of genuine physical properties $p_b$ around existing template humanoids so one morphology-conditioned tracker can generalize zero-shot.

```mermaid
flowchart TD
    A["15 Template Humanoids B_template (URDF / MuJoCo models)"] --> B["Canonical Interface (c_b → c*): 4 Shared Rules"]
    B --> B1["Rule 1: Constant α_j per joint role\nRule 2: Pelvis IMU + canonical zero\nRule 3: Hip-midpoint base frame\nRule 4: Dimensionless descriptor d_b"]
    A --> C["Procedural Body Generator (19 bodies per template → 285 generated)"]
    C --> C1["Widened Gaussian (1.5× SD, 0.5× corr) over sizes, masses & motors\n+ 51 / 71 enumerated joint layouts (10% reduced-DoF per limb)"]
    B1 --> D["300 Training Bodies B_train = B_template ∪ B_gen (Online GPU IK Retargeting)"]
    C1 --> D
    D --> E["1. Collect Simulator Rollouts → Replay Buffer 𝒟"]
    E --> F["2. Fit Differentiable World Model f_ω & Critic (154-D body vector m_b)"]
    F --> G["3. Backprop Imagined Rollouts → Per-Joint Attention Policy π_θ (29 slots × 27-D d_b)"]
    G -->|Loop 3,000 updates ~1h on 2 GPUs| E
    G --> H["Zero-Shot Evaluation on 16 Unseen Humanoids (9,049 BONES-SEED clips each → 94.4% SR)"]
```

## Core method

### 1. Problem formulation over embodiments

For a fixed humanoid $b$, motion tracking is an MDP $\mathcal{M} = \langle \mathcal{S}, \mathcal{A}, T, R, \gamma \rangle$ where a policy reads an observation history $o_{t-k:t}$ and upcoming reference motion frames $g_t$, outputting joint position targets. Extending to cross-embodiment control adds an expectation over a training embodiment distribution $\rho$:

$$
J(\theta) = \mathbb{E}_{b \sim \rho} \left[ \mathbb{E} \left[ \sum_{t \ge 0} \gamma^t r_{t+1} \;\middle|\; b \right] \right].
$$

After mapping every robot to the shared conventions $c^*$, two humanoids differ to the policy strictly in their physical properties $p_b$, exposed through a fixed-size dimensionless physical description $d_b = d(p_b)$:

$$
a_t = \pi_\theta(o_{t-k:t}, g_t, d_b).
$$

### 2. The four rules of the canonical interface

Every robot's actuated joints are assigned to **29 shared joint slots** (following MorphMimic) with a common **canonical zero** pose; symmetric left and right slots share one **joint role**. The policy emits one scalar $a_j$ per slot, converted into a joint setpoint via $q_j^{\text{sp}} = q_j^{\text{ref}} + \alpha_j a_j$. Four rules, applied identically in training and zero-shot evaluation, standardize the interface:

| Rule | Convention | Common practice | Canonical interface ($c^*$) |
| :--- | :--- | :--- | :--- |
| **1** | Action scale $\alpha_j$ | $0.25\,\tau_j^{\max} / k_j^p$ (per-robot) | One constant per joint role: median of $0.25\,\tau_j^{\max} / k_j^p$ over the 15 template robots |
| **2** | IMU link & joint-angle origin | Model root link; model file default pose | Always read gravity & angular velocity at the **pelvis**; measure joint angles relative to **canonical zero** |
| **3** | Base-frame origin | Model root-link origin | **Midpoint of the two hip joints**, oriented with the pelvis link |
| **4** | Units of $d_b$ | Raw SI units from model file | Dimensionless ratios scaled by leg length $L$ and $MgL$ |

In **Rule 4**, all positions and joint axes are expressed in Rule 3's hip-midpoint base frame at the canonical zero pose. Geometric lengths are normalized by leg length $L$ (hip-to-ankle distance); torque limits $\tau_j^{\max}$ and stiffness gains $k_j^p$ are normalized by $MgL$ (where $M$ is total robot mass and $g$ is gravity); joint damping is encoded as the dimensionless ratio $(k_j^d + d_j) / k_j^p$ combining active damping gain $k_j^d$ and passive damping $d_j$; and rotor inertia $I_j^r$ is encoded as the inertia share $I_j^r / (I_j^r + I_j^\ell)$, where $I_j^\ell$ is the inertia about the joint axis of all downstream links carried by that joint.

PD gains $k_j^p$ and $k_j^d$ remain **physical properties**: real humanoids keep the gains specified in their model files, while generated bodies sample their own gains alongside other actuator parameters.

### 3. Procedural body generator

Even under a clean canonical interface, 15 real template humanoids form sparse, isolated points in physical-property space. CanonMimic builds a procedural body generator fitted **strictly to the 15 template robots** ($B_{\text{template}}$: Unitree G1, Elf 3, H2X, Oli, Luna, Unitree H1-2, RP1, A3, PM01, E1, Unitree H2, Booster T1, Z1, X2, N1) and generates **19 synthetic bodies per template** (**285 generated bodies** $B_{\text{gen}}$, **300 training bodies** total).

* **Sizes, masses, and actuation**: Fitted with a multivariate Gaussian over template robots whose standard deviations are widened by **1.5×** and correlations **halved**, rejecting samples beyond **2 widened standard deviations**. Each joint also draws per-joint deviations in rotor inertia, stiffness, and damping ratio (determining $k_j^d$). Joint limits, passive damping, and friction are copied from randomly selected template robots independently for legs, waist, and arms.
* **Collision geometry**: Limb segment collision shapes, masses, and inertias scale with the sampled link dimensions, while foot and hand collision shapes are copied from a randomly chosen template robot.
* **Joint arrangements (kinematic topology)**: The authors enumerate **71 joint-axis arrangements** across six body parts (hip, ankle, waist, wrist, shoulder, elbow) by rule; **51 of those 71** appear across the 285 generated bodies. Hip and waist layouts follow template frequencies with probability mass shifted toward arrangements absent from all templates. Independently, each of hip, ankle, wrist, shoulder, and elbow is replaced with probability **0.1** by a reduced-DoF layout (such as a single-axis ankle).

### 4. Shared motion tracker architecture and world-model training

CanonMimic trains a single policy, a single differentiable world model $f_\omega$, and a single critic across all 300 bodies using the model-based RL loop of [SuperMimic](/posts/2026/10/supermimic-paper-notes/) and **PartyMimic**: (1) collect simulator transitions into replay buffer $\mathcal{D}$, (2) fit $f_\omega$ to $\mathcal{D}$, and (3) update $\pi_\theta$ by backpropagating gradients through imagined rollouts of the frozen world model, using the critic to value states beyond the rollout horizon.

The actor and world model consume distinct body representations tailored to their roles:

* **Policy input ($d_b$) and per-joint transformer**: Each of the 29 joint slots receives a **27-dimensional descriptor** covering joint kinematics (position, axis, range), motor parameters (torque limit, stiffness, damping, rotor inertia, action scale), carried-limb inertia properties (mass, lever arm, inertia), and global scale (total mass, leg length), with absent joints masked out. Each slot descriptor becomes one token. One **self-attention layer** mixes the 29 joint tokens using an attention bias indexed by **distance in the kinematic tree**. Each joint token then incorporates its own recent angles, velocities, previous actions, and reference angles, cross-attends once to memory tokens summarizing the reference motion and observation history, and outputs that joint's scalar action $a_j$.
* **World model and critic input ($m_b$)**: Both take a **154-dimensional** whole-body morphology vector—MorphMimic's morphology descriptor augmented with 29 binary joint-presence flags.
* **Training recipe**: Adopts PartyMimic's reward, optimizer, termination, and domain randomization with two adjustments: termination height is measured in Rule 3's hip-midpoint base frame, and random actuator delay is disabled.

## Experiments and main results

### Setup

All experiments run in simulation using motions from **BONES-SEED** filtered by SONIC's keyword list: **120,700 training clips (246 h)** and a random 7% held-out test split of **9,049 retargetable clips** evaluated on every robot via an online GPU inverse-kinematics retargeter. Unseen evaluation covers **16 humanoids** excluded from training, split into **8 validation robots** (Booster T2, Booster K1, Unitree R1, Unitree H1, ROBROS IGRIS-C, JAKA Pi, DR02 Pro, Lumos LUS2; used to choose training recipes) and **8 test robots** (Bumi, TRON 2, Q1, ROBOTIS K1\*, Roban, N2, Kuavo 5, Elf 2; untouched during development).

Following [SuperMimic](/posts/2026/10/supermimic-paper-notes/), a clip fails if pelvis height deviates from the reference by $>0.25\text{ m}$ or unit-gravity tilt deviates by $>0.8$ before the end of the clip. Standard runs use **3,000 policy updates**, taking **~1 hour on two GPUs** (one L40S for training, one A40 for online retargeting). The baseline trains **MorphMimic's** morphology-conditioned network inside the exact same pipeline and compute budget.

### Main comparison and factorized ablations (Table II)

| Row | Network | Training bodies | Interface rules | Seeds | Unseen Val (8) | Unseen Test (8) | **Unseen All (16)** | Seen Templates (15) |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| 1 | MorphMimic | 15 | – | 3 | 53.3% | 53.6% | **53.4%** | 98.6% |
| 2 | MorphMimic | 300 | – | 3 | 56.1% | 83.7% | **69.9%** | 95.7% |
| 3 | MorphMimic | 15 | 1–3 | 1 | 73.8% | 52.2% | **63.0%** | 98.6% |
| 4 | MorphMimic | 300 | 1–3 | 1 | 93.4% | 86.9% | **90.2%** | 97.0% |
| 5 | CanonMimic | 15 | – | 2 | 54.0% | 58.3% | **56.1%** | 98.7% |
| 6 | CanonMimic | 300 | – | 1 | 67.9% | 87.6% | **77.8%** | 96.5% |
| 7 | CanonMimic | 15 | 1–4 | 1 | 85.8% | 65.7% | **75.8%** | 98.6% |
| 8 | **CanonMimic (full)** | **300** | **1–4** | **3** | **96.6%** | **92.3%** | **94.4%** | **97.5%** |

*Note: MorphMimic reads a single whole-body vector, so Rules 1–3 apply directly while Rule 4 pairs with CanonMimic's per-joint description $d_b$.*

Three findings stand out from this $2 \times 2 \times 2$ factorial matrix:

1. **The canonical interface eliminates convention-driven collapse**: Holding network and training bodies fixed, adding the canonical interface lifts unseen success in all four pairs—most dramatically from **69.9% to 90.2%** (+20.3 pts) on MorphMimic + 300 bodies and from **77.8% to 94.4%** (+16.6 pts) on CanonMimic + 300 bodies, while slightly improving seen-robot tracking (**96.5% → 97.5%**). Gains concentrate on convention-divergent humanoids where 285 generated bodies alone completely failed: **LUS2** jumps from **1.8% to 97.3%**, **IGRIS-C** from **13.4% to 94.7%**, and **T2** from **50.6% to 98.4%** (Rows 6 vs. 8).
2. **Generated bodies and joint-layout randomization cover physical and topological gaps**: Adding the 285 generated bodies on top of the canonical interface raises CanonMimic from **75.8% to 94.4%** (+18.6 pts; seen robots shift modestly from 98.6% to 97.5%). Five robots carry most of this gain—**N2 (3.1% → 94.8%)**, **H1 (23.2% → 90.3%)**, **Elf 2 (35.2% → 90.4%)**, **TRON 2 (34.5% → 76.7%)**, and **Kuavo 5 (74.0% → 85.9%)**—each possessing a hip or ankle joint arrangement present in at most one template robot.
3. **Isolating topology vs. parameter scaling**: Training on 300 generated bodies that vary sizes, masses, and motors while keeping each template's original joint arrangement yields **86.4%** (1 seed) across the 16 unseen robots—halfway between 75.8% and 94.4%. The three **single-axis-ankle** robots remain far below full CanonMimic (**N2: 15.2% vs. 94.8%**, **H1: 56.1% vs. 90.3%**, **TRON 2: 61.3% vs. 76.7%**), whereas Elf 2 and Kuavo 5 already match Row 8. Randomizing joint arrangements specifically unlocks reduced-DoF topologies.

**Scaling training updates**: Extending one CanonMimic seed from 3,000 to **20,000 updates** pushes mean zero-shot success on all 16 unseen humanoids from **94.4% to 96.1%**. The project page further reports a **40,000-update** single-seed checkpoint reaching **98.5%** across the 8 validation humanoids (72,392 robot–motion pairs; Unitree H1 lowest at 94.9%, Booster T2/K1 and JAKA Pi at 99.5%). At 3,000 updates, the two hardest test humanoids are **TRON 2 (76.7%)** and **Kuavo 5 (85.9%)**.

## Strengths and limitations

**Strengths**

* **Sharp problem decomposition with causal proof**: Splitting $b = (c_b, p_b)$ gives a crisp, testable explanation for zero-shot failure, and Table II cleanly separates which robots fail due to conventions (LUS2, IGRIS-C, T2) versus physical/topological novelty (N2, H1, Elf 2, TRON 2, Kuavo 5).
* **Architecture-agnostic payoff**: Simply applying Rules 1–3 to MorphMimic's existing network on 300 bodies already lifts unseen success from 69.9% to 90.2%, confirming the canonical interface is broadly reusable.
* **Fast iteration and strong evaluation hygiene**: ~1 hour on 2 GPUs per run, 16 unseen humanoids split cleanly into 8 validation and 8 untouched test platforms, 9,049 held-out clips per robot, and an interactive in-browser WebGL demo where users edit limb lengths, masses, and motors live.

**Limitations**

* **Simulation only, with actuator delay disabled**: No physical humanoid hardware deployment is reported yet, and PartyMimic's random actuator delay is turned off during training, leaving sim-to-real robustness unverified.
* **Coarse pass metric**: The SuperMimic survival criterion verifies pelvis height and tilt until clip completion, leaving limb-level tracking fidelity, foot slip, and horizontal path drift unmeasured.
* **Single-seed ablations and long-tail gaps**: Several ablation cells (Rows 3, 4, 6, 7, the fixed-layout ablation, and the 20k/40k runs) use a single seed, and two test robots (**TRON 2** at 76.7%, **Kuavo 5** at 85.9%) still trail the >94% pack.
* **Interface assumptions**: Deployment assumes accurate URDF physical parameters ($k_p, k_d, \tau^{\max}, I^r$, segment inertias) and clean mapping onto the 29 shared humanoid joint slots.

## Takeaways for research and practice

1. **Audit conventions before scaling data or architectures**: In cross-embodiment robotics, a huge fraction of "generalization failure" can be self-inflicted interface noise—action scales tied to $\tau^{\max}/k_p$, inconsistent root-frame offsets, arbitrary URDF zero poses, and raw SI descriptors. Standardizing those four rules buys +20 percentage points before changing a single layer of the network.
2. **Dimensionless physics descriptors make scaling laws legible to networks**: Expressing lengths by $L$, torques/stiffness by $MgL$, damping by $(k_d+d)/k_p$, and rotor inertia by $I^r/(I^r+I^\ell)$ maps wildly different humanoid scales into a shared physical coordinate system where dynamic similarity holds.
3. **Compare two complementary cross-embodiment paradigms**: [AgentMimic](/posts/2026/12/agentmimic-paper-notes/) takes an existing single-robot controller (e.g., SONIC on G1) and uses LLM agents to diagnose convention/kinematic/gain mismatches post hoc via explicit weight edits; CanonMimic eliminates convention mismatches up front at interface design time and amortizes physical diversity into one ~1-hour world-model-trained generalist policy. Combining CanonMimic's canonical interface with real-world system identification and delay-robust sim-to-real training is an obvious next milestone for universal humanoid controllers.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

高层人形机器人基础模型（如 GR00T N1/N2）正快速走向跨本体泛化，但底层的全身运动跟踪控制器（whole-body motion tracker）仍停留在“一机一训”——每出现一款新人形机器人，都需要重新训练专用控制器、把新机型加回多本体训练集中重训，或为其额外训练适配模块。此前的跨本体运动跟踪方法尝试把形态描述输入共享策略，或在大量程序化生成的身体上训练，但面对训练中未见过的真实人形机器人，零样本（zero-shot）迁移依然大面积失效。

**CanonMimic** 指出了一个被既有跨本体方法混为一谈的根因：不同人形机器人之间的差异由两部分构成——**接口约定（conventions）**（URDF/模型文件中的任意定义，改变的是策略输入输出的含义，硬件本身并未改变）与**物理属性（physical properties）**（连杆长度、质量、惯量、力矩上限、PD 增益与关节排布等真正决定动力学的量）。若不先对齐约定，模型文件里的任意差异就会与真实动力学纠缠在一起；即使加入数百个生成身体，也救不回接口约定偏离训练集的新机型。

CanonMimic 在学习之前先把这两类差异彻底拆开：**规范化接口（Canonical Interface）**用四条统一规则替换掉每款机器人各自为政的约定（按关节角色固定 action scale、统一在骨盆读取 IMU 并以共享规范零位作关节零点、以双髋关节中点作基坐标系原点、用无量纲物理比值书写本体描述）；**程序化身体生成器（Body Generator）**从 **15 款模板人形机器人**出发生成 **285 个合成身体**（共 **300 个训练身体**），同时覆盖加宽的物理参数分布以及 **71 种规则枚举关节排布中的 51 种**（含单轴踝等少自由度构型）；**共享运动跟踪器**采用逐关节注意力策略网络，结合 [SuperMimic](/posts/2026/10/supermimic-paper-notes/) / PartyMimic 的**可微世界模型**强化学习框架，仅需**两张 GPU 约 1 小时**（3,000 次更新）即可完成全部 300 个身体的联合训练。在 **16 款未见过的真实人形机器人**、每款 **9,049 条留出 BONES-SEED 动作**上零样本评测，CanonMimic 达到 **94.4%** 平均成功率（3 种子均值），大幅领先在相同流程与相同 300 个身体上训练的 MorphMimic 基线（**69.9%**）；训练延长至 20,000 次更新后进一步升至 **96.1%**（项目页还报告了 40,000 次更新在 8 款验证机器人上的 **98.5%** 成绩）。

## 论文与阅读版本

**CanonMimic: A Canonical Interface for Zero-Shot Motion Tracking on Unseen Humanoids**，作者为 **Gaoxiang Zhao\***、**Geng Chen\*** 与 **Lingjie Liu**（宾夕法尼亚大学；\*共同一作）。本笔记基于 2026 年 12 月 10 日发布的初版论文 PDF（7 页、3 图、2 表）及配套项目主页与浏览器 WebGL 交互演示整理。[PDF](https://canonmimic.github.io/static/paper/CanonMimic.pdf) · [项目主页](https://canonmimic.github.io/) · [浏览器交互 Demo](https://canonmimic.github.io/build-your-own-robot/index.html) · 代码与权重：即将开源

## 问题定义与动机

在分层人形控制架构中，VLA 或世界-动作模型负责规划期望运动，底层运动跟踪器则把参考运动转化为维持平衡的关节目标指令。与固定底座机械臂不同，人形机器人缺少底层全身控制器便无法行动，因此一旦换上新本体，高层模型的跨本体能力就会在控制器这一环被卡住。现有路线要么为单台机器人训练专用跟踪器（SONIC、[SuperMimic](/posts/2026/10/supermimic-paper-notes/)、BeyondMimic、PartyMimic），要么对已有控制器做目标机适配（TRACE、[AgentMimic](/posts/2026/12/agentmimic-paper-notes/)），要么在多台真实/生成机器人上训练形态条件化策略（MorphMimic、MimicAll），但面向未见本体的零样本跟踪成功率一直偏低。

为了厘清零样本泛化困难的根源，CanonMimic 将任意本体 $b \in \mathcal{E}$ 显式分解为**约定** $c_b$ 与**物理属性** $p_b$ 两部分：

$$
b = (c_b, p_b).
$$

“约定”规定了策略观测和动作在某份模型文件上的数值含义，可以在不改动真实硬件的前提下任意重选——例如单位动作输出对应的关节转角缩放系数、IMU 挂在哪个连杆、哪个姿态算作关节零点、基坐标系原点设在何处。“物理属性”则决定机器人在相同关节目标下如何真实运动——连杆长度、质量、惯量、电机力矩上限、PD 刚度与阻尼、关节轴序与自由度数。以目前运动跟踪领域最常见的 action scale 约定 $\alpha_j = 0.25 \tau_j^{\max} / k_j^p$ 为例，完全相同的策略输出在模板机器人之一上会让腕滚转关节转动 **0.06 rad**，在另一款上却转动 **1.54 rad**（项目页的髋侧摆示例则从 **30°** 跨到 **97°**）；不同 URDF 的根连杆原点也会高出双髋中心 **6–16 cm**。若放任这些约定各行其是，策略被迫同时拟合真实动力学与模型文件噪声，一旦遇到约定不同的新机器人便迅速摔倒。

CanonMimic 的核心思路顺理成章：先把所有机器人的接口约定锁死为同一套共享规则 $c^*$，让不同机器人之间只剩下纯粹的物理属性差异 $p_b$；再用程序化身体生成器填满模板机器人周边的物理与拓扑空间，最后训练一个接收物理描述的共享运动跟踪器。

```mermaid
flowchart TD
    A["15 款模板人形机器人 B_template（URDF / MuJoCo 模型）"] --> B["规范化接口（c_b → c*）：4 条共享规则"]
    B --> B1["规则 1：按关节角色固定常数 α_j\n规则 2：骨盆 IMU + 共享规范零位\n规则 3：双髋关节中点作基坐标系原点\n规则 4：无量纲物理描述 d_b"]
    A --> C["程序化身体生成器（每款模板衍生 19 个 → 285 个生成身体）"]
    C --> C1["1.5× 标准差、相关性减半的高斯采样（尺寸/质量/电机）\n+ 覆盖 51 / 71 种规则枚举关节排布（含 10% 少自由度替换）"]
    B1 --> D["300 个训练身体 B_train = B_template ∪ B_gen（训练期 GPU 在线 IK 重定向）"]
    C1 --> D
    D --> E["1. 仿真器采样轨迹 → 回放缓冲区 𝒟"]
    E --> F["2. 拟合可微世界模型 f_ω 与 Critic（154 维本体向量 m_b）"]
    F --> G["3. 经想象轨迹反传梯度 → 逐关节注意力策略 π_θ（29 槽位 × 27 维 d_b）"]
    G -->|循环 3,000 次更新，2 卡约 1 小时| E
    G --> H["16 款未见人形机器人零样本评测（各 9,049 条 BONES-SEED 动作 → 94.4% SR）"]
```

## 核心方法

### 1. 跨本体运动跟踪的统一目标

对固定本体 $b$，运动跟踪是标准 MDP $\mathcal{M} = \langle \mathcal{S}, \mathcal{A}, T, R, \gamma \rangle$：策略读取过去 $k$ 步观测历史 $o_{t-k:t}$ 与未来参考运动帧 $g_t$，输出各关节目标角度。扩展到跨本体控制后，优化目标增加一层对训练本体分布 $\rho$ 的期望：

$$
J(\theta) = \mathbb{E}_{b \sim \rho} \left[ \mathbb{E} \left[ \sum_{t \ge 0} \gamma^t r_{t+1} \;\middle|\; b \right] \right].
$$

施加规范化接口将所有机器人的约定统一为 $c^*$ 之后，策略眼中不同机器人的差异仅由物理属性 $p_b$ 决定，并通过定长无量纲描述 $d_b = d(p_b)$ 喂给策略：

$$
a_t = \pi_\theta(o_{t-k:t}, g_t, d_b).
$$

### 2. 规范化接口的四条规则

系统沿用 MorphMimic 的 **29 个共享关节槽位**，并定义统一的**规范零位（canonical zero）**；左右对称槽位共享同一个**关节角色（joint role）**。策略为每个槽位输出一个标量 $a_j$，关节目标位置按 $q_j^{\text{sp}} = q_j^{\text{ref}} + \alpha_j a_j$ 计算。以下四条规则在训练和零样本测试中完全保持一致：

| 规则 | 涉及约定 | 常见做法 | 规范化接口（$c^*$） |
| :-: | :--- | :--- | :--- |
| **1** | 动作缩放系数 $\alpha_j$ | 按单机计算的 $0.25\,\tau_j^{\max} / k_j^p$ | 每个关节角色统一使用一个常数：15 款模板机器人 $0.25\,\tau_j^{\max} / k_j^p$ 的中位数 |
| **2** | IMU 挂点与关节零点 | 模型默认 root 连杆；模型文件默认姿态 | 统一在**骨盆（pelvis）**读取重力与角速度；所有关节角均相对**规范零位**计量 |
| **3** | 基坐标系原点 | 模型 root 连杆原点 | 取**双髋关节中心的中点**，姿态与骨盆连杆一致 |
| **4** | 本体描述 $d_b$ 的单位 | 模型文件的原始 SI 单位 | 以腿长 $L$ 与 $MgL$ 归一化的无量纲比值 |

在**规则 4**中，所有位置与关节轴向均在规范零位下表达于规则 3 的双髋中点基坐标系内：长度除以腿长 $L$（髋到踝的距离）；力矩上限 $\tau_j^{\max}$ 与刚度增益 $k_j^p$ 除以 $MgL$（$M$ 为整机质量，$g$ 为重力加速度）；阻尼写作无量纲比 $(k_j^d + d_j) / k_j^p$（综合主动阻尼增益 $k_j^d$ 与被动阻尼 $d_j$）；转子惯量 $I_j^r$ 写作占比 $I_j^r / (I_j^r + I_j^\ell)$，其中 $I_j^\ell$ 是该关节所驱动全部下游连杆绕关节轴的转动惯量。

此外，控制器 PD 增益 $k_j^p, k_j^d$ 保留为**物理属性**：真实机器人直接使用各自模型文件中的增益，生成身体则将其与其余电机参数一并采样。

### 3. 程序化身体生成器

即使接口已经对齐，15 款真实模板机器人（$B_{\text{template}}$：Unitree G1、Elf 3、H2X、Oli、Luna、Unitree H1-2、RP1、A3、PM01、E1、Unitree H2、Booster T1、Z1、X2、N1）在物理属性空间中依然是孤立的散点。CanonMimic 仅基于这 15 款模板机器人拟合分布，为每款模板衍生 **19 个合成身体**，得到 **285 个生成身体** $B_{\text{gen}}$ 与总计 **300 个训练身体** $B_{\text{train}}$：

* **尺寸、质量与执行器参数**：在 15 款模板机器人上拟合多元高斯分布（涵盖尺寸、质量、力矩上限、转子惯量、刚度与阻尼比），将标准差**放宽至 1.5 倍**、相关系数**减半**，并拒绝超出 2 倍放宽标准差的样本；每个关节还会叠加独立的转子惯量、刚度与阻尼比扰动（由此反推出阻尼增益 $k_j^d$）。关节限位、被动阻尼与摩擦则按腿部、腰部、手臂三个区域分别从随机模板机器人复制。
* **碰撞几何**：各肢段碰撞体、质量与惯量随采样尺寸缩放，脚部与手部碰撞体从随机模板机器人拷贝。
* **关节排布（运动学拓扑）**：作者按规则枚举了髋、踝、腰、腕、肩、肘六个部位共 **71 种关节轴排布**，其中 **51 种**出现在 285 个生成身体中。髋部与腰部排布以模板频率为基础，并把一部分概率质量分配给模板中未出现的新排布；同时，髋、踝、腕、肩、肘五个部位各自以 **0.1 概率**独立替换为更少自由度的构型（例如单轴踝关节）。

### 4. 共享运动跟踪器与世界模型训练

CanonMimic 沿用 [SuperMimic](/posts/2026/10/supermimic-paper-notes/) 与开源单机跟踪器 **PartyMimic** 的基于可微世界模型的强化学习循环，在全部 300 个身体上联合训练单一策略、单一世界模型 $f_\omega$ 与单一 Critic：（1）在仿真器中采集转移样本写入缓冲区 $\mathcal{D}$；（2）在 $\mathcal{D}$ 上拟合可微世界模型 $f_\omega$；（3）冻结世界模型，将策略置于想象轨迹中通过反向传播直接更新策略参数，并由 Critic 估计轨迹终点之后的回报。

策略与世界模型接收粒度不同的本体表示：

* **策略输入（$d_b$）与逐关节注意力架构**：29 个关节槽位各对应一个 **27 维物理描述子**，包含关节信息（位置、轴向、限位）、电机信息（力矩上限、刚度、阻尼、转子惯量、action scale）、所带动部位信息（质量、力臂、惯量）以及整机尺度（总质量、腿长）；不存在的关节直接掩码（mask）。每个槽位描述子编码为一个 token，先经一层**带运动学树距离偏置的自注意力层**交互，再将本关节近期位置/速度/动作历史与参考关节角注入对应 token，随后对汇总参考运动与观测历史的记忆 token 做一次交叉注意力，直接输出该关节的动作标量 $a_j$。
* **世界模型与 Critic 输入（$m_b$）**：二者读取一个 **154 维**整机形态向量，即 MorphMimic 的形态描述子外加 29 位关节存在标志。
* **训练配方**：保留 PartyMimic 的奖励函数、优化器、终止条件与域随机化，仅做两处修改：终止高度改在规则 3 的双髋中点基坐标系下度量，并关闭随机执行器延迟（random actuator delay）。

## 实验与主要结果

### 实验设置

所有实验均在仿真中完成。动作数据来自 **BONES-SEED**，按 SONIC 开源代码的关键词列表过滤后随机留出 7% 作为测试集，得到 **120,700 条训练片段（246 小时）**与每款机器人均可重定向的 **9,049 条留出评测片段**；训练期间使用 GPU 逆运动学重定向器在线将参考动作重定向到各个身体。评测覆盖 **16 款未参与训练的人形机器人**，严格划分为 **8 款验证机器人**（Booster T2、Booster K1、Unitree R1、Unitree H1、ROBROS IGRIS-C、JAKA Pi、DR02 Pro、Lumos LUS2，用于筛选训练方案）与 **8 款测试机器人**（Bumi、TRON 2、Q1、ROBOTIS K1\*、Roban、N2、Kuavo 5、Elf 2，开发期间完全未触碰）。

成功判据沿用 [SuperMimic](/posts/2026/10/supermimic-paper-notes/)：整条动作播放完毕期间，骨盆高度偏差超过 $0.25\text{ m}$ 或单位重力向量倾角偏差超过 $0.8$ 即判失败。标准实验统一训练 **3,000 次策略更新**，在两张 GPU（一张 L40S 训练 + 一张 A40 在线重定向）上耗时约 **1 小时**。基线选用当前唯一开源的跨本体人形运动跟踪器 **MorphMimic** 的策略网络与形态描述子，在同一套训练管线与更新步数下公平对比。

### 主实验与因素拆解消融（Table II）

| 行号 | 网络架构 | 训练身体数 | 接口规则 | 种子数 | 未见验证集（8） | 未见测试集（8） | **未见总计（16）** | 已见模板（15） |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| 1 | MorphMimic | 15 | – | 3 | 53.3% | 53.6% | **53.4%** | 98.6% |
| 2 | MorphMimic | 300 | – | 3 | 56.1% | 83.7% | **69.9%** | 95.7% |
| 3 | MorphMimic | 15 | 1–3 | 1 | 73.8% | 52.2% | **63.0%** | 98.6% |
| 4 | MorphMimic | 300 | 1–3 | 1 | 93.4% | 86.9% | **90.2%** | 97.0% |
| 5 | CanonMimic | 15 | – | 2 | 54.0% | 58.3% | **56.1%** | 98.7% |
| 6 | CanonMimic | 300 | – | 1 | 67.9% | 87.6% | **77.8%** | 96.5% |
| 7 | CanonMimic | 15 | 1–4 | 1 | 85.8% | 65.7% | **75.8%** | 98.6% |
| 8 | **CanonMimic（完整）** | **300** | **1–4** | **3** | **96.6%** | **92.3%** | **94.4%** | **97.5%** |

*注：MorphMimic 接收整机单一形态向量，因此仅直接接入规则 1–3；规则 4 与 CanonMimic 的逐关节描述 $d_b$ 配套。*

这张 $2 \times 2 \times 2$ 交叉实验表清晰揭示了三个关键结论：

1. **规范化接口直接消除“约定失配型”崩溃**：在固定网络和训练身体数的全部四组对照中，加入规范化接口均大幅抬升未见本体成功率——MorphMimic + 300 身体从 **69.9% 跃升至 90.2%**（+20.3 个百分点），CanonMimic + 300 身体从 **77.8% 跃升至 94.4%**（+16.6 个百分点），且不损伤已见模板机表现（**96.5% → 97.5%**）。收益高度集中在接口约定偏离严重的机型上：**LUS2** 从 **1.8% 飙升至 97.3%**，**IGRIS-C** 从 **13.4% 升至 94.7%**，**T2** 从 **50.6% 升至 98.4%**（第 6 行 vs 第 8 行），而单纯堆 285 个生成身体对这几款机器人几乎束手无策。
2. **生成身体与拓扑随机化补齐“物理与构型新颖型”短板**：在规范化接口基础上加入 285 个生成身体，CanonMimic 未见总成功率从 **75.8% 提升至 94.4%**（+18.6 个百分点；已见模板微降 1.1 个百分点至 97.5%）。主要增量来自五款具有罕见髋/踝关节排布（在 15 款模板中至多出现过 1 次）的机器人：**N2（3.1% → 94.8%）**、**H1（23.2% → 90.3%）**、**Elf 2（35.2% → 90.4%）**、**TRON 2（34.5% → 76.7%）** 和 **Kuavo 5（74.0% → 85.9%）**。
3. **拆解关节拓扑 vs 物理参数缩放**：若仍训练 300 个身体，但保持每个生成身体与原模板完全相同的关节排布、仅随机化尺寸/质量/电机，16 款未见机器人的平均成功率为 **86.4%**（单种子），恰好落在 75.8% 与 94.4% 中间。其中三款**单轴踝关节**未见机型显著落后于完整版（**N2：15.2% vs 94.8%**，**H1：56.1% vs 90.3%**，**TRON 2：61.3% vs 76.7%**），而 Elf 2 与 Kuavo 5 已追平完整版——直接证明关节排布随机化是攻克少自由度拓扑的核心杠杆。

**延长训练步数的收益**：将单个 CanonMimic 种子从 3,000 次更新继续训练至 **20,000 次更新**，16 款未见机器人的平均成功率从 **94.4% 升至 96.1%**。项目主页还展示了训练至 **40,000 次更新**的单种子检查点在 8 款验证机器人（72,392 组机器人-动作对）上达到 **98.5%**（最低为 Unitree H1 的 94.9%，Booster T2/K1 与 JAKA Pi 达 99.5%）。在 3,000 次更新设定下，剩余最难的两款测试机器人是 **TRON 2（76.7%）** 与 **Kuavo 5（85.9%）**。

## 优势与局限

**优势**

* **问题拆解直击要害且归因干净**：$b = (c_b, p_b)$ 的划分把零样本失败清晰归因于两类正交机制，Table II 能逐机型指认“约定失配”（LUS2、IGRIS-C、T2）与“物理/拓扑越界”（N2、H1、Elf 2、TRON 2、Kuavo 5）。
* **即插即用的接口红利**：仅将规则 1–3 接入现有 MorphMimic 网络（配合 300 身体）就能把零样本成功率从 69.9% 拉到 90.2%，说明规范化接口本身具有跨架构复用价值。
* **极高训练效率与严谨评测**：两张 GPU 约 1 小时完成一次完整训练，16 款未见机器人严格拆成 8 验证 + 8 留出测试，每款评测 9,049 条动作，并提供了纯前端 WebGL 实时改机身、跑同策略的交互 Demo。

**局限**

* **尚未完成真机部署且关闭了执行器延迟**：全部结果基于仿真，且训练中关闭了 PartyMimic 的随机执行器延迟，真机 sim-to-real 鲁棒性仍有待验证。
* **通过判据偏粗**：沿用 SuperMimic 的防摔判据只约束骨盆高度和倾角，尚未报告末端肢体跟踪误差、足底打滑或水平漂移指标。
* **部分消融为单种子且仍有长尾短板**：Table II 的第 3、4、6、7 行、固定拓扑消融以及 20k/40k 长训均为单种子结果；TRON 2（76.7%）与 Kuavo 5（85.9%）距离 95%+ 仍有明显差距。
* **依赖先验物理参数与 29 槽位映射**：零样本部署假设目标机器人的 URDF 物理参数（$k_p, k_d, \tau^{\max}, I^r$ 与连杆惯量）相对准确，且关节结构可映射到 29 个共享人形槽位。

## 对研究与工程的启发

1. **在盲目扩模型与堆数据之前，先审查接口约定**：跨本体机器人控制中相当大一部分“泛化难题”其实是自找的接口噪声——随 $\tau^{\max}/k_p$ 剧烈波动的 action scale、各不相同的根连杆偏置、随意指定的 URDF 默认姿态、带 SI 量纲的形态向量。先用四条统一规则抹平约定，不用改一行网络结构就能换回超过 20 个百分点的零样本收益。
2. **用无量纲物理比值让动力学相似性对网络显式可见**：把长度归一到 $L$、力矩与刚度归一到 $MgL$、阻尼归一到 $(k_d+d)/k_p$、转子惯量归一到 $I^r/(I^r+I^\ell)$，相当于把不同体型与电机规格的人形机器人映射到共享的相似动力学坐标系中，极大降低了策略跨尺度外推的负担。
3. **两条互补的跨本体路径正在合流**：[AgentMimic](/posts/2026/12/agentmimic-paper-notes/) 选择事后路径——面对已训好的单机控制器（如 G1 上的 SONIC），用多智能体闭环在仿真中诊断约定、运动学和增益失配并直接改写权重；CanonMimic 则选择事前路径——在接口设计阶段彻底剔除约定噪声，再靠可微世界模型在约 1 小时内把物理与拓扑多样性摊销进一个通用策略。将 CanonMimic 的规范化接口与真机系统辨识、延迟鲁棒 sim-to-real 训练结合，是迈向“开箱即用”通用人形底层控制器的清晰下一步。

</div>

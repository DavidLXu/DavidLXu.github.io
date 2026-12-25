---
title: "[Paper Notes] SteerWBC: Precise and Steerable Whole-Body Control for Humanoids"
title_zh: "[论文笔记] SteerWBC：面向人形机器人的高精度可操控全身控制"
date: 2026-12-26
permalink: /posts/2026/12/steerwbc-paper-notes/
excerpt: "SteerWBC trains a single ~1M-parameter masked Target-State Transformer directly with RL on a 90.9 h physics-verified loco-manipulation corpus to track any of eight subsets of six 6D keypoints (pelvis, head, wrists, ankles). Using command-dependent precision supervision and explicit heading-frame pose errors, it reaches 7.0-7.2 mm wrist error across 1,383 unseen motions, expands vertical reach by 63%, lifts closed-loop GR00T N1.7 simulation success to 86.7%, and executes UMI demonstration replay (88.3%) and closed-loop manipulation (68.3%) on a real Unitree G1."
tags:
  - Paper Notes
  - Humanoid
  - Whole-Body Control
  - Loco-Manipulation
  - Reinforcement Learning
  - Sim-to-Real
  - Cross-Embodiment
  - Proprioception
  - Motion Capture
  - Simulation
  - Transformer
---

<div data-lang="en" markdown="1">

## TL;DR

**SteerWBC** is a unified humanoid whole-body controller designed to execute sparse 6D keypoint trajectories with millimeter-level accuracy and adaptive full-body support. Existing whole-body motion trackers tend to drift by several centimeters because they imitate full-body references without explicit global pose error feedback, whereas decoupled upper/lower-body controllers preserve wrist accuracy at the cost of coordinated squatting, leaning, and stepping. SteerWBC bridges this gap by training a single **~1M-parameter masked Target–State Transformer** directly via reinforcement learning (RL) on a curated, physics-verified **90.9 h** loco-manipulation corpus.

A single policy supports **eight command modes** over **six keypoints** (pelvis, head-top, left/right wrists, left/right ankles) through three design choices: **command-dependent precision supervision** that splits body parts into *Target*, *Guidance*, and *Released* roles; **explicit pose error feedback** expressed in a ground-projected heading frame; and **dual-critic PPO** separating tracking from regularization advantages. Across **1,383 unseen test motions (9.8 h)**, SteerWBC holds **7.00–7.22 mm** mean wrist error across all modes (nearly **3× lower** than Anchor 1 global and **7× lower** than ScaleBFM-XL), expands single-wrist vertical reach by **63%** (0.77 m $\to$ 1.25 m), boosts fixed-policy GR00T N1.7 closed-loop success in Isaac Sim to **86.7%** (+30.7 pp over Anchor 1), and enables both direct hand-held UMI replay (**88.3%**, 53/60) and closed-loop GR00T N1.7 manipulation (**68.3%**, 41/60) on a real Unitree G1.

## Paper info

**SteerWBC: Precise and Steerable Whole-Body Control for Humanoids**, by Jingze Zhang$^{1,2}$, Ziyu Meng$^{2,3}$, Dianyi Yang$^{2,4}$, Min Yang$^{2,5}$, Haoyu Shao$^{2,5}$, Xianhao Wang$^{2}$, Zimeng Yuan$^{2,6}$, Song-Chun Zhu$^{1,2,7}$, Baoxiong Jia$^{2,\dagger}$, and Siyuan Huang$^{2,\dagger}$ ($^1$Peking University; $^2$State Key Laboratory of General Artificial Intelligence, BIGAI; $^3$Shandong University; $^4$Beijing Institute of Technology; $^5$USTC; $^6$Beihang University; $^7$Tsinghua University; $^\dagger$corresponding authors). Preprint: [arXiv:2612.40660](https://arxiv.org/abs/2612.40660) (Dec 24, 2026) · [PDF](https://arxiv.org/pdf/2612.40660) · [Project Page](https://steerwbc.github.io/).

## Problem statement and motivation

Collecting humanoid teleoperation datasets at scale is costly and embodiment-specific, while demonstrations from egocentric human hands (EgoDex), hand-held grippers (UMI / HiFi-UMI), and other robots (H1-2, SIMPLE) are far more abundant. Representing task intent through sparse 6D trajectories of task-relevant keypoints (such as one wrist, both wrists, or pelvis plus wrists) transfers cleanly across embodiments, yet leaves the rest of the humanoid's body motion unspecified.

Executing those sparse trajectories on hardware imposes two simultaneous demands: **millimeter-scale end-effector accuracy** (even a few centimeters of drift ruins grasps and insertions) and **mode steerability** (the same controller must track wrist-only paths when hand-held grippers omit pelvis data, and track pelvis plus wrists tightly when both are given). Prior whole-body trackers fall short for three reasons: kinematic cross-embodiment retargeting injects pose and foot-penetration errors; pooling acrobatic/dancing clips with slow manipulation dilutes precision under a single imitation objective; and omitting global pose error feedback lets spatial drift accumulate across long rollouts.

## Core method

SteerWBC replaces full-body motion imitation and teacher-to-student distillation with direct RL over a steerable masked Transformer, assigning each body part a training objective determined by the active command mask.

```mermaid
flowchart TD
    subgraph DATA["Curated 90.9 h Physics-Verified Corpus (Training Only)"]
        MC["MotionDecode & BONES-SEED\nExclude Dancing / Acrobatics / Fast Gaits"] --> ROLL["mjlab Full-Body Replay\nContact & Penetration Filter (~2.5 cm fixed)"]
        SIM["Simulated Omnidirectional Locomotion\n(14.1 h)"] --> MIX["80% Replayed Mocap + 20% Sim Locomotion\n(76.8 h Train / 9.8 h Unseen Test)"]
        ROLL --> MIX
    end

    subgraph POLICY["Deployment Execution Loop (50 Hz)"]
        CMD["Active Keypoint Targets (6-bit Mask m)\n[-0.16 s, +0.64 s] World-Frame Windows"] --> HF["Ground-Projected Heading Frame (Eq. 2)\nTarget Poses + Explicit Pose Errors (delta p, delta R)"]
        FK["Localized Base Pose + Joint Encoders (FK)\n0.32 s Joint & Root History"] --> HF
        HF --> TR["Masked Target-State Transformer (~1M params)\n3 Layers | d=128 | 4 Heads | Mask Inactive K/V"]
        TR --> ACT["Action Head -> 29-DoF Joint Offsets (50 Hz PD)\nGrippers on Independent Channel"]
    end

    subgraph RL["Training-Only Role Supervision & Dual-Critic PPO"]
        MIX --> ROLES["Command-Dependent Roles from Mask m\nTarget: r_prec (Eq. 1) | Guidance: r_coord | Released: r_inact"]
        ROLES --> CRIT["Privileged Dual-Head Critic (Full Reference)\nSeparate Value Heads for r_track and r_reg"]
        CRIT --> TR
    end
```

### 1. Steerable six-keypoint interface

The interface exposes **six keypoints**—pelvis ($P$), head-top ($H$), left and right wrists ($L, R$), and left and right ankles ($LA, RA$)—controlled by a 6-bit binary mode mask $m$ covering **eight command modes**: pelvis-only, left or right wrist, both wrists, pelvis plus one wrist, pelvis plus both wrists, and full six-point control. Active keypoints receive 50 Hz world-frame reference poses $(p_k^{\text{ref}}, R_k^{\text{ref}})$ over a temporal window from **$-0.16\text{ s}$** (history for velocity cues) to **$+0.64\text{ s}$** (preview for anticipatory stepping).

Forward kinematics from the localized base pose and joint encoders produces current keypoint poses $(p_k, R_k)$. The policy $\pi_\theta(a_t \mid o_t, m)$ outputs 29-DoF joint-position offsets as 50 Hz PD targets, leaving grippers on a separate channel. Offline cross-embodiment trajectories map directly into active slots after frame alignment without spatial rescaling or time warping; for closed-loop visuomotor policies predicting relative pose chunks, each chunk is anchored in world coordinates using the robot's localized keypoint pose and the calibrated gripper-to-wrist offset.

### 2. Command-dependent precision supervision and dual-critic PPO

Under standard whole-body imitation, centimeter-scale wrist errors get diluted across 29 joints and uncommanded arms get forced to track irrelevant reference motions. Conversely, tightening a single Gaussian kernel uniformly destabilizes early RL exploration from large offsets. SteerWBC therefore assigns every body part one of three roles conditioned on mask $m$:

- **Target keypoints ($r_{\text{prec}}$):** scored independently with **coarse-and-fine exponential kernels** using $\exp(-e/\sigma)$ in SI units ($\text{m}, \text{rad}, \text{m/s}, \text{rad/s}$):

$$
r_{\text{prec}} = \sum_{k \in \text{active}} \left[ w_c \exp\!\left(-\frac{\|p^{\text{ref}}_k - p_k\|_2}{\sigma_c}\right) + w_f \exp\!\left(-\frac{\|p^{\text{ref}}_k - p_k\|_2}{\sigma_f}\right) + w_R \exp\!\left(-\frac{d_R(R^{\text{ref}}_k, R_k)}{\sigma_R}\right) \right],
$$

  where $d_R$ is geodesic orientation error. Wrists pair a broad capture kernel ($\sigma_c = 0.30\text{ m}$, weight $1.5$) with a steep precision kernel ($\sigma_f = 0.04\text{ m}$, weight $1.5$) and orientation tracking ($\sigma_R = 0.40\text{ rad}$, weight $1.5$), creating strong gradients across the 1–5 cm band. Pelvis targets use fine position/orientation ($\sigma = 0.03\text{ m}, 0.10\text{ rad}$, weights $1.0, 0.25$) plus linear/angular velocity ($\sigma = 0.15, 0.50$, weights $0.10, 0.10$); head-top uses fine position ($\sigma = 0.04\text{ m}$, weight $1.0$); ankles combine coarse/fine position, orientation, and velocity ($\sigma = 0.15, 0.03, 0.15, 0.50$, weights $0.5, 1.0, 0.5, 0.25$).
- **Supporting-body guidance ($r_{\text{coord}}$):** pairs coarse world pelvis tracking ($\sigma = 0.30, 0.40, 1.0, 2.5$, weight $0.5$ each) with pelvis-local body pose ($\sigma = 0.30, 0.40$, weight $1.0$ each), body velocity ($\sigma = 1.0, 2.5$, weight $0.5$ each), and joint pose/velocity ($\sigma = 0.25, 2.5$, weight $0.5$ each) over the torso, legs, and commanded arms, fostering natural stepping even when the pelvis itself is uncommanded.
- **Released uncommanded arms ($r_{\text{inact}}$):** excluded from reference tracking and early termination so idle arms freely act as balance counterweights, regularized only by lightweight L2 penalties on anchor pose ($-0.5$), joint speed ($-0.05$), acceleration ($-0.1$), and relative wrist velocity ($-0.1$).

General penalties $r_{\text{gen}}$ add action/speed/soft-limit penalties ($-0.1, -10^{-4}, -10$), self-collision ($-1.0$), airtime ($+4.0$), and survival ($+4.0$). To stop steep fine-scale tracking gradients from destabilizing locomotion, rewards are scaled by $\Delta t = 0.02\text{ s}$ and split into $r_{\text{track}} = \Delta t(r_{\text{prec}} + r_{\text{coord}})$ and $r_{\text{reg}} = \Delta t(r_{\text{inact}} + r_{\text{gen}})$. A privileged critic observing the full reference motion predicts separate value heads for $r_{\text{track}}$ and $r_{\text{reg}}$ and averages their GAE advantages before batch normalization.

### 3. Heading-frame pose errors and masked Target–State Transformer

Expressing targets directly in world coordinates varies with global heading, while pelvis-body frames couple torso pitch, roll, and heave into manipulation goals. SteerWBC maps every active target window and current pose error into a **ground-projected heading frame** anchored at horizontal pelvis position $p_0$ ($z = 0$) with pelvis yaw rotation $R_{\text{yaw}}$:

$$
\text{Target: } \Big(R_{\text{yaw}}^\top (p^{\text{ref}}_k - p_0),\; R_{\text{yaw}}^\top R^{\text{ref}}_k\Big), \qquad
\text{Pose error: } \delta p_k = R_{\text{yaw}}^\top (p^{\text{ref}}_k - p_k),\quad
\delta R_k = R_{\text{yaw}}^\top R^{\text{ref}}_k R_k^\top R_{\text{yaw}},
$$

encoding target orientation $R_{\text{yaw}}^\top R^{\text{ref}}_k$ in 6D and orientation error $\delta R_k$ as 3D axis-angle. Ground projection preserves absolute height for crouching and overhead reaching without pitch/roll coupling, while $(\delta p_k, \delta R_k)$ supplies explicit global localization feedback to cancel spatial drift.

To avoid zero-padding bias from concatenating masked vectors, a shared goal MLP encodes each of the six keypoint slots (including its pose errors), two state MLPs embed 0.32 s joint and root histories, and learned token-identity embeddings distinguish slots. Inactive slots are zeroed before and after observation normalization and masked out of attention keys and values inside a **3-layer pre-norm masked Transformer** (width 128, 4 heads, $\approx 1\text{ M}$ parameters) while keeping state tokens visible. An action head decodes 29-DoF PD offsets from the joint-state token.

### 4. Physics-verified 90.9 h loco-manipulation corpus and RL recipe

Focusing strictly on slow-to-normal-speed manipulation, the authors build a **90.9 h, 50 Hz** training corpus in three stages:
1. **Domain-focused curation:** select everyday locomotion and manipulation clips from G1-retargeted MotionDecode and BONES-SEED, discarding dancing, acrobatics, high-speed running, and kinematically invalid sequences.
2. **Physical rollout and filtering:** replay each clip on Unitree G1 in `mjlab` using a full-body tracker, removing unstable or severely penetrating rollouts and replacing kinematic references with physically feasible rollout states—eliminating ~2.5 cm average foot penetration observed in raw retargeted clips. This yields **76.8 h** of training data and **9.8 h** of held-out test data (**1,383 motions**) across disjoint motion families.
3. **Locomotion rollout mix:** sample **80%** replayed mocap with **20%** simulated omnidirectional locomotion rollouts (**14.1 h**) to broaden turning and stepping coverage.

The single policy trains from scratch via parallel asymmetric actor-critic PPO in `mjlab` (MimicLite) at 200 Hz physics and 50 Hz control, sampling uniformly over the eight command modes at each reset with domain randomization over friction, link masses, PD gains, actuator delay, observation noise, root pushes, and 0–2 kg per-hand payloads.

## Experiments and main results

Tracking success (SR) requires all commanded keypoints to stay within 0.4 m position and 1.2 rad orientation tolerance (failing if exceeded for 5 consecutive frames); position and orientation errors are evaluated in the world frame.

### 1. Held-out tracking accuracy and whole-body workspace (Q1 & Q2)

On **1,383 unseen MuJoCo test motions (9.8 h)**, SteerWBC holds sub-centimeter error across every command mode (Table III):

| Method / Mode | Wrist Pos (mm) $\downarrow$ | Wrist Ori (deg) $\downarrow$ | Pelvis Pos (mm) $\downarrow$ | Pelvis Ori (deg) $\downarrow$ | SR (%) $\uparrow$ |
| --- | ---: | ---: | ---: | ---: | ---: |
| *Both wrists (matched)* — ScaleBFM-XL | 49.89 | 4.76 | — | — | 99.42 |
| *Both wrists (matched)* — **SteerWBC** | **7.22** | **0.91** | — | — | **99.93** |
| *Pelvis + both wrists (matched)* — ScaleBFM-XL | 47.53 | 4.60 | 34.84 | 3.49 | 100.00 |
| *Pelvis + both wrists (matched)* — **SteerWBC** | **7.11** | **0.91** | **6.46** | **0.75** | **100.00** |
| *Native* — TWIST2 | 114.74 | 27.35 | 81.95 | — | 35.86 |
| *Native* — SONIC / SONIC v1.1 | 78.70 / 84.61 | 9.54 / 6.58 | 71.38 / 79.01 | — | 87.85 / 82.43 |
| *Native* — Anchor 1 (5-pt, relocate / global) | 60.75 / 20.01 | 3.10 / 3.14 | 56.30 / 15.32 | 1.59 / 1.61 | 92.12 / 100.00 |
| *Native* — **SteerWBC (6-point)** | **7.02** | **0.94** | **7.17** | **0.67** | **100.00** |
| *Remaining modes* — SteerWBC (Pelvis / 1-Wrist / P+1-W) | — / **7.02** / **7.00** | — / **0.87** / **0.88** | **5.55** / — / **6.01** | **0.70** / — / **0.72** | **100.0 / 99.60 / 99.96** |

SteerWBC cuts wrist position error by ~85% relative to ScaleBFM-XL in matched sparse modes and nearly 3× relative to Anchor 1's global 5-point mode. In the **workspace probe** (Q2, Fig. 4), commanding only the right wrist with feet planted under sustained 20 mm / 5° hold tolerances expands vertical reach by **63%** over fixed-base 7-DoF arm FK—from **0.77 m** to **1.25 m** across heights **0.15–1.40 m**—as the legs, pelvis, and torso coordinate while the uncommanded left arm balances.

### 2. Cross-embodiment demonstration reuse (Q3)

Directly tracking extracted wrist trajectories from **EgoDex** (full test split), **HiFi-UMI-2K** (300 demos), and **Humanoid Everyday H1-2** (300 demos) without spatial rescaling or time warping (Table IV), SteerWBC reaches **99.94–100.00% SR** across all sources:
- **Dual-wrist mode:** HiFi-UMI-2K **5.79 / 5.66 mm** (vs. ScaleBFM-M 82.19 / 82.53 mm); H1-2 **3.87 / 9.39 mm** (vs. 65.67 / 80.57 mm); EgoDex **25.60 / 14.92 mm** (vs. 59.01 / 65.28 mm, with residual error mainly from human hand targets outside G1's physical reach).
- **Single-wrist mode** (unsupported by ScaleBFM-M): HiFi-UMI-2K **4.42 / 6.53 mm** and H1-2 **2.54 / 6.36 mm**, both at **100.00% SR**.

On **358 SIMPLE loco-manipulation demonstrations** across four tasks in MuJoCo (Table V, replaying original finger commands while replacing the WBC), SteerWBC achieves **88.8%** overall success and **10.16 mm** wrist error (*XMovePick* 99.1%, *Handover* 87.9%, *PickBetweenTables* 87.0%, *CarryBox* 72.0%), ahead of **Anchor 1** (**75.7%**, 30.65 mm), **ScaleBFM-M** (**44.4%**, 60.24 mm), and **SONIC v1.1** (**17.0%**, 244.67 mm).

### 3. Closed-loop visuomotor policies in simulation and on Unitree G1 (Q4)

In **Isaac Sim** (Table VI), a single **GR00T N1.7** checkpoint per task (trained on 100 SONIC teleop demos, predicting pelvis + dual-wrist pose deltas and gripper actions from head RGB and proprioception) is evaluated across 50 matched trials per controller:

| Controller | Pick & Place (%) | Stack Blocks (%) | Open Drawer (%) | Average (%) |
| --- | ---: | ---: | ---: | ---: |
| SONIC v1.1 (VR_3PT) | 0 | 0 | 0 | 0.0 |
| ScaleBFM-M | 18 | 2 | 88 | 36.0 |
| Anchor 1 (5-pt, ankles fixed) | 76 | 42 | 50 | 56.0 |
| **SteerWBC** | **84** | **78** | **98** | **86.7** |

Holding the high-level VLA fixed, swapping the low-level WBC alone lifts average task success by **+30.7 pp** over Anchor 1 and **+50.7 pp** over ScaleBFM-M.

On a **real Unitree G1** (Table VII, Fig. 7), the left wrist carries a UMI gripper and camera, 100 robot-free hand-held UMI demonstrations are collected per task, and motion capture localizes both the collection gripper and the G1 base in a shared world frame. Task-specific GR00T N1.7 policies predict 0.80 s relative pose chunks at 20 Hz from wrist RGB and proprioception, resampled to 50 Hz for SteerWBC:

| Real Unitree G1 Task | Open-Loop Replay SR | Closed-Loop Pick Stage | Closed-Loop Second Stage | Closed-Loop Full SR |
| --- | ---: | ---: | ---: | ---: |
| Pick and place | 90% (18/20) | 19/20 | Place 16/19 | 80% |
| Stack blocks | 90% (18/20) | 18/20 | Stack 13/18 | 65% |
| Pen insertion | 85% (17/20) | 16/20 | Insert 12/16 | 60% |
| **Overall** | **88.3% (53/60)** | **53/60** | **41/53** | **68.3% (41/60)** |

Motion-capture measurements during real open-loop replay record **11.1–15.9 mm** mean wrist position error and **2.9°–3.6°** orientation error. Qualitative hardware demos further show a 7.7 m figure-eight walk returning to the start marker plus walking air-writing, dual-wrist patterns, and deep-squat spirals from the exact same policy.

### 4. Ablation study (Q5)

Averaged across all eight command modes under identical training budgets (Table VIII, full SteerWBC: **7.06 mm / 0.90°** wrist, **6.24 mm / 0.71°** pelvis, **99.88% SR**):
- **Removing heading-frame pose errors** degrades wrist position error the most (**+61%**, to **11.36 mm** and **1.49°**; pelvis 6.99 mm), confirming explicit global pose error feedback as the main anti-drift mechanism.
- **Coarse-only position rewards** double pelvis position error (**6.24 $\to$ 12.49 mm**) and push wrist error to **9.80 mm**, validating the dual-scale coarse-and-fine kernel design.
- **Tracking uncommanded arms** hurts both wrists (**8.08 mm / 1.24°**) and pelvis (**10.55 mm / 1.41°**), showing that freeing idle arms helps whole-body balance and target accuracy.
- **Matched-parameter Masked MLP** increases both wrist (**7.69 mm**) and pelvis (**7.63 mm**) error relative to the masked Transformer, though the gap is modest compared with the supervision and error-feedback choices.

## Strengths and limitations

SteerWBC demonstrates a clean, modular lesson for humanoid manipulation: treating whole-body control as **steerable keypoint task execution** via command-dependent RL rewards, dual-scale kernels, and heading-frame pose errors achieves sub-centimeter precision across eight command subsets inside a tiny ~1M-parameter policy—without teacher distillation, full-body retargeting at deployment, or online motion generation. The Isaac Sim comparison (Table VI) also makes an underappreciated empirical point: on the exact same GR00T N1.7 weights, low-level WBC precision accounts for over 30 percentage points of end-to-end visuomotor task success.

Key limitations to keep in mind for deployment and follow-up work:
- **Reliance on external motion capture for real-world global feedback:** the real Unitree G1 setup depends on mocap to localize the robot base in a shared world frame; deploying outside instrumented labs will require integrating low-drift onboard odometry or SLAM and testing robustness to localization noise.
- **Scope of real-world manipulation validation:** hardware quantitative tasks (Table VII) evaluate only single-arm (left-wrist) UMI tabletop manipulation; real-world bimanual manipulation and mobile stepping-while-grasping with closed-loop VLAs remain open.
- **Single evaluated humanoid and unrescaled reach limits:** all experiments run on Unitree G1, and the larger EgoDex errors (14.9–25.6 mm) reflect unrescaled human hand targets falling outside G1's kinematic reach.
- **Missing data-curation ablation:** while the 90.9 h physics-verified corpus clearly removes ~2.5 cm foot penetration, Table VIII does not separately ablate training on raw retargeted mocap or including dynamic/acrobatic clips versus the curated corpus.

## Takeaways for research and practice

1. **Supervise body parts by command role, using dual-scale kernels on targets.** Combining $\sigma_c = 0.30\text{ m}$ and $\sigma_f = 0.04\text{ m}$ on commanded wrists while freeing uncommanded arms for balance resolves the classic exploration-versus-precision tension in RL whole-body control.
2. **Feed explicit pose errors in a ground-projected heading frame.** Dropping pitch/roll coupling while keeping absolute height and adding $(\delta p_k, \delta R_k)$ is the single largest driver of millimeter-level wrist precision (+61% error when removed).
3. **Clean kinematic retargeting artifacts in physics before training precision WBCs.** Replaying retargeted mocap through a physics tracker and filtering falls/penetration stops the controller from chasing physically impossible floor contacts.
4. **Audit the low-level controller before blaming the VLA.** When a visuomotor policy misses grasps or insertions by 2–5 cm, replacing a drifting motion tracker with an error-fed steerable WBC can unlock dramatic closed-loop gains with zero changes to the high-level policy.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结（TL;DR）

**SteerWBC** 是一套面向人形机器人的统一全身控制器（WBC），能够以毫米级精度和自适应全身协调能力直接执行稀疏 6D 关键点轨迹。现有的全身动作跟踪器普遍缺乏显式全局位姿误差反馈，执行时会产生数厘米漂移；而上下身解耦控制器虽能保住末端精度，却牺牲了蹲伏、前倾与迈步协同。SteerWBC 在精选且经物理验证的 **90.9 小时**移动操作运动语料上，直接用强化学习（RL）从零训练单个 **约 1M 参数的掩码 Target–State Transformer**，打破了这一权衡。

单个策略通过三项核心设计支持覆盖 **6 个关键点**（骨盆、头顶、左右手腕、左右脚踝）的 **8 种指令模式**：按当前指令将身体划分为*目标（Target）*、*引导（Guidance）*与*释放（Released）*三类角色的**指令依赖精度监督**；在地面投影航向坐标系中显式输入**位姿误差反馈**；以及将跟踪与正则化回报解耦的**双 Critic PPO**。在 **1,383 条未见测试运动（9.8 小时）**上，SteerWBC 在全部 8 种模式下都将手腕平均位置误差压在 **7.00–7.22 mm**（比 Anchor 1 全局模式低近 **3 倍**，比 ScaleBFM-XL 低约 **7 倍**），将单腕垂直可达空间相对固定底座 7-DoF 机械臂扩展 **63%**（0.77 m $\to$ 1.25 m），在 Isaac Sim 中使用相同 GR00T N1.7 策略将闭环成功率拉升至 **86.7%**（领先 Anchor 1 达 **+30.7 pp**），并在真机 Unitree G1 上实现手持 UMI 示教直接回放 **88.3%**（53/60）与闭环 GR00T N1.7 操作 **68.3%**（41/60）。

## 论文信息

**SteerWBC: Precise and Steerable Whole-Body Control for Humanoids**，作者：Jingze Zhang$^{1,2}$、Ziyu Meng$^{2,3}$、Dianyi Yang$^{2,4}$、Min Yang$^{2,5}$、Haoyu Shao$^{2,5}$、Xianhao Wang$^{2}$、Zimeng Yuan$^{2,6}$、Song-Chun Zhu$^{1,2,7}$、Baoxiong Jia$^{2,\dagger}$、Siyuan Huang$^{2,\dagger}$（$^1$北京大学；$^2$北京通用人工智能研究院 BIGAI 通用人工智能全国重点实验室；$^3$山东大学；$^4$北京理工大学；$^5$中国科学技术大学；$^6$北京航空航天大学；$^7$清华大学；$^\dagger$通讯作者）。预印本：[arXiv:2612.40660](https://arxiv.org/abs/2612.40660)（2026 年 12 月 24 日）· [PDF](https://arxiv.org/pdf/2612.40660) · [项目主页](https://steerwbc.github.io/)。

## 问题背景与动机

人形机器人遥操作数据采集成本高且难以跨本体复用，而第一视角人手视频（EgoDex）、手持夹爪（UMI / HiFi-UMI）以及其他机器人（H1-2、SIMPLE）的示教数据要丰富得多。用任务相关关键点（如单手腕、双手腕或骨盆加手腕）的稀疏 6D 位姿轨迹来表征操作意图，可以自然跨越本体差异，但也把其余全身关节的配合动作完全留给了底层控制器。

在真机上执行这类稀疏关键点轨迹同时面临两项硬约束：**毫米级末端精度**（几厘米偏移就足以让抓取或插笔失败）与**模式可操控性**（手持夹爪仅提供手腕轨迹时控制器需自主调度骨盆和下肢，同时给出骨盆与手腕轨迹时则需二者同精跟踪）。现有全身动作跟踪器受限于三个瓶颈：跨本体运动学重定向会引入末端位姿与足部穿模误差；把舞蹈、特技等高速动作与慢速操作混在一个统一模仿目标里会稀释操作精度；缺少显式全局位姿误差反馈则会导致长时程空间漂移累积。

## 核心方法

SteerWBC 跳过全身动作模仿教师蒸馏，直接基于掩码 Transformer 进行 RL 训练，让每个身体部位的监督目标随当前指令掩码动态切换。

```mermaid
flowchart TD
    subgraph DATA["90.9 小时物理验证移动操作语料（仅训练阶段）"]
        MC["MotionDecode & BONES-SEED\n剔除舞蹈 / 特技 / 高速奔跑"] --> ROLL["mjlab 全身物理回放\n接触与穿模过滤（修复约 2.5 cm 足部穿模）"]
        SIM["仿真全向行走回放\n（14.1 小时）"] --> MIX["80% 物理回放动捕 + 20% 仿真行走\n（76.8 h 训练 / 9.8 h 未见测试）"]
        ROLL --> MIX
    end

    subgraph POLICY["部署执行闭环（50 Hz）"]
        CMD["激活关键点目标（6 位掩码 m）\n[-0.16 s, +0.64 s] 世界坐标系时序窗口"] --> HF["地面投影航向坐标系（式 2）\n目标位姿 + 显式位姿误差 (delta p, delta R)"]
        FK["全局定位底座位姿 + 关节编码器 (FK)\n0.32 s 关节与根部历史"] --> HF
        HF --> TR["掩码 Target-State Transformer（约 1M 参数）\n3 层 | d=128 | 4 头 | 屏蔽未激活槽位 K/V"]
        TR --> ACT["动作头 -> 29-DoF 关节位置偏置（50 Hz PD）\n夹爪走独立控制通道"]
    end

    subgraph RL["指令依赖角色监督与双 Critic PPO（仅训练阶段）"]
        MIX --> ROLES["按掩码 m 划分三类角色\n目标 r_prec（式 1）| 引导 r_coord | 释放 r_inact"]
        ROLES --> CRIT["特权双头 Critic（可见完整参考轨迹）\n分别估计 r_track 与 r_reg 价值头"]
        CRIT --> TR
    end
```

### 1. 可操控六关键点接口

控制器暴露 **6 个关键点**——骨盆（$P$）、头顶（$H$）、左手腕（$L$）、右手腕（$R$）、左脚踝（$LA$）与右脚踝（$RA$）——由 6 位二进制掩码 $m$ 门控，涵盖 **8 种指令模式**：仅骨盆、单手腕（左或右）、双手腕、骨盆+单手腕、骨盆+双手腕以及完整 6 点控制。每个激活关键点接收 50 Hz 世界坐标系参考位姿 $(p_k^{\text{ref}}, R_k^{\text{ref}})$，时间窗口覆盖 **$-0.16\text{ s}$**（历史速度线索）至 **$+0.64\text{ s}$**（未来预瞄以提前迈步）。

根据全局定位得到的底座位姿与关节编码器，正向运动学（FK）算出当前关键点位姿 $(p_k, R_k)$。策略 $\pi_\theta(a_t \mid o_t, m)$ 以 50 Hz 输出 29 自由度关节位置偏置作为 PD 目标，夹爪通过独立通道控制。离线跨本体轨迹经坐标系对齐后直接填入对应关键点槽位，无需空间缩放或时间规整；对接输出相对位姿块的闭环视觉运动策略时，则利用机器人当前全局定位的关键点位姿与标定的夹爪到手腕外参，把相对动作块锚定到世界坐标系。

### 2. 指令依赖精度监督与双 Critic PPO

传统全身模仿奖励会把厘米级手腕误差稀释到 29 个关节上，还会强迫未受控手臂去跟随无关参考动作；若简单收窄所有关键点的核宽度 $\sigma$，又会导致早期大偏差阶段梯度消失、训练崩塌。SteerWBC 按当前指令掩码 $m$ 把全身部位划分成三类角色：

- **目标关键点（Target，$r_{\text{prec}}$）：** 对每个激活关键点独立使用**粗细双尺度指数核**（所有误差 $e$ 采用国际单位 $\text{m}, \text{rad}, \text{m/s}, \text{rad/s}$，统一形式 $\exp(-e/\sigma)$）：

$$
r_{\text{prec}} = \sum_{k \in \text{active}} \left[ w_c \exp\!\left(-\frac{\|p^{\text{ref}}_k - p_k\|_2}{\sigma_c}\right) + w_f \exp\!\left(-\frac{\|p^{\text{ref}}_k - p_k\|_2}{\sigma_f}\right) + w_R \exp\!\left(-\frac{d_R(R^{\text{ref}}_k, R_k)}{\sigma_R}\right) \right],
$$

  其中 $d_R$ 为测地旋转误差。手腕同时配备宽范围捕获粗核（$\sigma_c = 0.30\text{ m}$，权重 $1.5$）、在 1–5 cm 区间提供陡峭梯度的细核（$\sigma_f = 0.04\text{ m}$，权重 $1.5$）及姿态核（$\sigma_R = 0.40\text{ rad}$，权重 $1.5$）。骨盆使用细位置/姿态核（$\sigma = 0.03\text{ m}, 0.10\text{ rad}$，权重 $1.0, 0.25$）及线/角速度项（$\sigma = 0.15, 0.50$，权重 $0.10, 0.10$）；头顶使用细位置核（$\sigma = 0.04\text{ m}$，权重 $1.0$）；脚踝结合粗细位置、姿态与速度项（$\sigma = 0.15, 0.03, 0.15, 0.50$，权重 $0.5, 1.0, 0.5, 0.25$）。
- **支撑身体引导（Guidance，$r_{\text{coord}}$）：** 结合粗粒度世界骨盆跟踪（$\sigma = 0.30, 0.40, 1.0, 2.5$，权重各 $0.5$）以及躯干、下肢与受控手臂的骨盆局部躯体位姿（$\sigma = 0.30, 0.40$，权重各 $1.0$）、躯体速度（$\sigma = 1.0, 2.5$，权重各 $0.5$）和关节位置/速度（$\sigma = 0.25, 2.5$，权重各 $0.5$），即使骨盆未受控也能引导出自然迈步与重心协调。
- **释放未受控手臂（Released，$r_{\text{inact}}$）：** 将未受控手臂移出参考跟踪和早停判定，使其自由充当动态平衡配重，仅保留轻量 L2 正则项（锚点姿态 $-0.5$、关节速度 $-0.05$、加速度 $-0.1$、相对手腕速度 $-0.1$）。

通用正则项 $r_{\text{gen}}$ 包含动作/速度/软限位惩罚（$-0.1, -10^{-4}, -10$）、自碰撞惩罚（$-1.0$）、腾空时间（$+4.0$）与存活奖励（$+4.0$）。为防止陡峭的细尺度跟踪梯度破坏步态稳定，所有奖励乘以 $\Delta t = 0.02\text{ s}$ 并拆分为 $r_{\text{track}} = \Delta t(r_{\text{prec}} + r_{\text{coord}})$ 与 $r_{\text{reg}} = \Delta t(r_{\text{inact}} + r_{\text{gen}})$。特权 Critic 接收完整参考动作并分别预测两个价值头，先各自计算 GAE 优势、取平均后再做批归一化。

### 3. 地面投影航向坐标系误差与掩码 Target–State Transformer

直接用世界坐标表示目标会随全局朝向变化，而固连在骨盆上的局部系会把躯干俯仰（pitch）、横滚（roll）与起伏耦合进操作目标。SteerWBC 将激活目标窗口与当前位姿误差统一转换到**地面投影航向坐标系**——以骨盆水平投影 $p_0$（$z = 0$）为原点、骨盆偏航角旋转矩阵 $R_{\text{yaw}}$ 为朝向：

$$
\text{目标：}\Big(R_{\text{yaw}}^\top (p^{\text{ref}}_k - p_0),\; R_{\text{yaw}}^\top R^{\text{ref}}_k\Big), \qquad
\text{位姿误差：}\delta p_k = R_{\text{yaw}}^\top (p^{\text{ref}}_k - p_k),\quad
\delta R_k = R_{\text{yaw}}^\top R^{\text{ref}}_k R_k^\top R_{\text{yaw}},
$$

其中目标姿态 $R_{\text{yaw}}^\top R^{\text{ref}}_k$ 采用 6D 连续旋转编码，姿态误差 $\delta R_k$ 采用 3D 轴角编码。地面投影在消除躯干俯仰/横滚耦合的同时保留了绝对高度信息（支撑下蹲与高处伸手），而显式位姿误差 $(\delta p_k, \delta R_k)$ 直接注入全局定位反馈以抑制累积漂移。

为了避免直接拼接掩码向量带来的零填充偏置，网络用共享 Goal MLP 分别编码 6 个关键点槽位（含各自位姿误差），用两个 State MLP 编码 0.32 s 的关节与根部状态历史，并叠加槽位身份嵌入。未激活槽位在观测归一化前后均置零，并在 **3 层 pre-norm 掩码 Transformer**（宽度 128、4 头、约 **1M 参数**）中被屏蔽出注意力的 Key 与 Value，同时始终保持状态 Token 可见；最终由动作头从关节状态 Token 解码出 29-DoF PD 目标偏置。

### 4. 90.9 小时物理验证移动操作语料与 RL 训练配方

针对中低速日常操作场景，作者分三步构建了 **90.9 小时、50 Hz** 的专用语料库：
1. **领域聚焦筛选**：从重定向到 Unitree G1 的 MotionDecode 与 BONES-SEED 动捕数据中仅保留日常行走与操作片段，剔除舞蹈、特技踢腿、高速奔跑与运动学异常片段。
2. **物理回放与接触过滤**：在 `mjlab` 中用全身跟踪器将每段动捕在 G1 上实际物理回放，剔除跌倒或严重穿模样本，用物理可行的回放状态替换原始运动学参考，消除了部分重定向片段中平均约 **2.5 cm** 的足部穿模。由此得到 **76.8 小时**训练集与跨不重叠运动家族的 **9.8 小时**测试集（**1,383 条运动**）。
3. **行走回放混合**：按 **80% 物理回放动捕 + 20% 仿真全向行走（14.1 小时）** 的比例混合采样，补齐全向迈步与转向覆盖。

策略在 `mjlab`（MimicLite）中通过并行非对称 Actor-Critic PPO 从零训练（200 Hz 物理仿真、50 Hz 控制），每回合重置均匀采样 8 种指令模式，并对摩擦系数、连杆质量、PD 增益、执行器延迟、观测噪声、根部推力以及每只手 **0–2 kg** 负载进行域随机化。

## 实验与主要结果

跟踪成功率（SR）定义为全程无任一激活关键点连续 5 帧超出 0.4 m 位置或 1.2 rad 姿态容差；位置与姿态误差均在世界坐标系下度量。

### 1. 未见运动跟踪精度与全身可达空间（Q1 & Q2）

在 MuJoCo 中 **1,383 条未见测试运动（9.8 小时）**上，SteerWBC 在全部 8 种模式下均保持厘米以内误差（表 III）：

| 方法 / 指令模式 | 手腕位置误差 (mm) $\downarrow$ | 手腕姿态误差 (deg) $\downarrow$ | 骨盆位置误差 (mm) $\downarrow$ | 骨盆姿态误差 (deg) $\downarrow$ | 成功率 SR (%) $\uparrow$ |
| --- | ---: | ---: | ---: | ---: | ---: |
| *双手腕（同接口对比）* — ScaleBFM-XL | 49.89 | 4.76 | — | — | 99.42 |
| *双手腕（同接口对比）* — **SteerWBC** | **7.22** | **0.91** | — | — | **99.93** |
| *骨盆+双手腕（同接口对比）* — ScaleBFM-XL | 47.53 | 4.60 | 34.84 | 3.49 | 100.00 |
| *骨盆+双手腕（同接口对比）* — **SteerWBC** | **7.11** | **0.91** | **6.46** | **0.75** | **100.00** |
| *原生接口* — TWIST2 | 114.74 | 27.35 | 81.95 | — | 35.86 |
| *原生接口* — SONIC / SONIC v1.1 | 78.70 / 84.61 | 9.54 / 6.58 | 71.38 / 79.01 | — | 87.85 / 82.43 |
| *原生接口* — Anchor 1（5 点 relocate / global） | 60.75 / 20.01 | 3.10 / 3.14 | 56.30 / 15.32 | 1.59 / 1.61 | 92.12 / 100.00 |
| *原生接口* — **SteerWBC（6 点）** | **7.02** | **0.94** | **7.17** | **0.67** | **100.00** |
| *其余模式* — SteerWBC（仅骨盆 / 单腕 / 骨盆+单腕） | — / **7.02** / **7.00** | — / **0.87** / **0.88** | **5.55** / — / **6.01** | **0.70** / — / **0.72** | **100.0 / 99.60 / 99.96** |

在相同稀疏接口下，SteerWBC 相对 ScaleBFM-XL 将手腕位置误差降低约 **85%**，相比最强原生基线 Anchor 1 全局模式也低近 **3 倍**。在**可达空间评测**（Q2，图 4）中，双脚着地仅控制右手腕、要求稳定保持在 20 mm / 5° 误差内时，SteerWBC 通过协同下蹲、前倾、过顶伸展与左手配重，将垂直可达范围相比固定底座 7-DoF 单臂正运动学包络扩展 **63%**（从 **0.77 m** 增至 **1.25 m**，覆盖高度 **0.15–1.40 m**）。

### 2. 跨本体示教直接复用（Q3）

直接读取 **EgoDex**（完整测试集）、**HiFi-UMI-2K**（300 条）与 **Humanoid Everyday H1-2**（300 条）中提取的手腕轨迹，不做空间缩放或时间规整（表 IV），SteerWBC 在全部来源上达到 **99.94–100.00%** 跟踪成功率：
- **双手腕模式**：HiFi-UMI-2K **5.79 / 5.66 mm**（ScaleBFM-M 为 82.19 / 82.53 mm）；H1-2 **3.87 / 9.39 mm**（对比 65.67 / 80.57 mm）；EgoDex **25.60 / 14.92 mm**（对比 59.01 / 65.28 mm，残余误差主要来自人手目标超出 G1 物理臂展）。
- **单手腕模式**（ScaleBFM-M 不支持）：HiFi-UMI-2K **4.42 / 6.53 mm**，H1-2 **2.54 / 6.36 mm**，成功率均为 **100.00%**。

在 MuJoCo 的 **358 条 SIMPLE 移动操作示教**（4 项任务，表 V）替换底层控制器回放测试中，SteerWBC 仅靠骨盆+双手腕稀疏指令即取得 **88.8%** 总成功率与 **10.16 mm** 手腕误差（*XMovePick* 99.1%、*Handover* 87.9%、*PickBetweenTables* 87.0%、*CarryBox* 72.0%），领先 **Anchor 1**（**75.7%**，30.65 mm）、**ScaleBFM-M**（**44.4%**，60.24 mm）与 **SONIC v1.1**（**17.0%**，244.67 mm）。

### 3. 仿真与 Unitree G1 真机闭环视觉运动控制（Q4）

在 **Isaac Sim**（表 VI）中，每项任务基于 100 条 SONIC 遥操作数据微调一个 **GR00T N1.7** 策略（输入头部 RGB 与本体感知，输出骨盆+双手腕位姿增量及夹爪指令），并在相同 50 组初始条件下评测四个底层控制器：

| 底层控制器 | Pick & Place (%) | Stack Blocks (%) | Open Drawer (%) | 平均成功率 (%) |
| --- | ---: | ---: | ---: | ---: |
| SONIC v1.1 (VR_3PT) | 0 | 0 | 0 | 0.0 |
| ScaleBFM-M | 18 | 2 | 88 | 36.0 |
| Anchor 1（5 点，脚踝固定） | 76 | 42 | 50 | 56.0 |
| **SteerWBC** | **84** | **78** | **98** | **86.7** |

高层 VLA 权重完全不变时，仅替换底层全身控制器就带来比 Anchor 1 高 **+30.7 pp**、比 ScaleBFM-M 高 **+50.7 pp** 的端到端任务增益。

在 **Unitree G1 真机**（表 VII，图 7）上，左腕挂载 UMI 夹爪与腕部相机，使用手持 UMI 夹爪无机器人采集每任务 100 条示教，并由动捕系统在统一世界坐标系中定位采集夹爪与机器人底座。GR00T N1.7 以 20 Hz 预测 0.80 s 相对位姿块，经重采样到 50 Hz 交由 SteerWBC 执行：

| Unitree G1 真机任务 | 开环示教回放 SR | 闭环抓取阶段 | 闭环第二阶段 | 闭环总成功率 SR |
| --- | ---: | ---: | ---: | ---: |
| Pick and place | 90% (18/20) | 19/20 | 放置 16/19 | 80% |
| Stack blocks | 90% (18/20) | 18/20 | 堆叠 13/18 | 65% |
| Pen insertion | 85% (17/20) | 16/20 | 插入 12/16 | 60% |
| **总计** | **88.3% (53/60)** | **53/60** | **41/53** | **68.3% (41/60)** |

动捕实测显示，真机开环回放手腕平均位置误差为 **11.1–15.9 mm**，姿态误差为 **2.9°–3.6°**。同一策略还完成了 7.7 m 8 字形行走精准回到起点标记、边走边空中写字（“SteerWBC”）、双腕轨迹与深蹲螺旋等定性真机展示。

### 4. 消融实验（Q5）

在相同训练预算下对 8 种模式取平均（表 VIII，完整 SteerWBC：手腕 **7.06 mm / 0.90°**、骨盆 **6.24 mm / 0.71°**、SR **99.88%**）：
- **移除航向坐标系位姿误差**：手腕位置误差飙升 **+61%**（至 **11.36 mm / 1.49°**，骨盆 6.99 mm），证实显式全局误差反馈是抑制漂移的最关键因素。
- **仅用粗尺度位置奖励**：骨盆位置误差翻倍（**6.24 $\to$ 12.49 mm**），手腕误差升至 **9.80 mm**，验证了粗细双核设计的必要性。
- **强制跟踪未受控手臂**：手腕（**8.08 mm / 1.24°**）与骨盆（**10.55 mm / 1.41°**）精度同步变差，说明释放空闲手臂参与平衡有益于目标跟踪。
- **等参数掩码 MLP 替代 Transformer**：手腕（**7.69 mm**）与骨盆（**7.63 mm**）误差均有所上升，但影响幅度明显小于监督目标与误差反馈两项核心改动。

## 优势与局限

SteerWBC 给出了一条非常干净的人形全身控制范式：把全身控制直接建模为**面向稀疏关键点任务执行的可操控 RL 控制**，借助指令依赖角色分工、粗细双核与地面投影航向误差，在仅约 1M 参数的单一网络里实现 8 种模式的毫米级跟踪——部署时完全摆脱全身教师蒸馏、完整重定向与在线动作生成。同时，Isaac Sim 对比（表 VI）提供了一个极具说服力的实证：即便高层 GR00T N1.7 策略完全不动，底层 WBC 的跟踪精度差异就能左右超过 30 个百分点的闭环任务成功率。

从落地与后续研究视角看，论文仍有几项需要补齐的局限：
- **真机全局反馈依赖外部动捕**：Unitree G1 真机实验依赖动作捕捉系统提供统一世界系底座定位；走出实验室需要接入低漂移机载里程计/SLAM 并验证对定位噪声的鲁棒性。
- **真机定量操作范围较窄**：真机定量评测（表 VII）仅覆盖单臂（左腕）桌面 UMI 操作，真机双手协同操作以及“边走边抓”的闭环 VLA 任务尚未做定量验证。
- **单一本体与未缩放臂展失配**：全部实验基于 Unitree G1 单一形态；EgoDex 上较高的残余误差（14.9–25.6 mm）也表明，跨体型直接不缩放复用人手轨迹仍会触发物理可达性边界问题。
- **缺少数据净化独立消融**：虽然 90.9 小时物理回放语料明显消除了约 2.5 cm 的足部穿模，表 VIII 未单独对比“原始重定向动捕 / 含舞蹈特技数据”与“净化语料”各自对精度的贡献。

## 研究与工程启示

1. **按指令角色差异化监督，对激活目标使用粗细双尺度核。** 手腕同时叠加 $\sigma_c = 0.30\text{ m}$ 与 $\sigma_f = 0.04\text{ m}$、并释放未受控手臂用于平衡，能有效化解 RL 全身控制中“大偏差难探索”与“毫米级难收敛”的矛盾。
2. **在地面投影航向坐标系中显式提供位姿误差。** 剥离躯干俯仰/横滚耦合、保留绝对高度并显式输入 $(\delta p_k, \delta R_k)$，是实测收益最大的抗漂移设计（移除后手腕误差增加 61%）。
3. **训练高精度 WBC 前先在物理仿真中清洗重定向穿模。** 用物理跟踪器回放并过滤跌倒与足部穿模片段，能防止底层策略在训练期去拟合违背接触力学的参考轨迹。
4. **高层 VLA 出现几厘米抓偏时，先排查底层控制器的空间漂移。** 固定高层策略不动，把易漂移的全身模仿跟踪器换成带全局误差反馈的可操控 WBC，往往能立刻释放可观的闭环操作收益。

</div>

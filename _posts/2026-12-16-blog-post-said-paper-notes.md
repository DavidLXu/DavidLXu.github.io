---
title: "[Paper Notes] SAID: Intent-Driven Shared Autonomy Enables In-Hand Manipulation in Dexterous Teleoperation"
date: 2026-12-16
permalink: /posts/2026/12/said-paper-notes/
excerpt: "SAID introduces intent-driven shared autonomy for dexterous teleoperation: a 1-D CNN Intent Decoder maps empty-hand glove motions into a 10-motion velocity vocabulary with latching, and a general point-cloud RL controller distilled via sliding-goal DAgger and hybrid RL executes the commanded object twist while following the retargeted hand pose, raising real-world in-hand teleoperation success from 6/130 (4.6%) to 88/130 (67.7%) on a Tesollo DG-5F hand."
tags:
  - Paper Notes
  - Shared Autonomy
  - Teleoperation
  - Dexterous Manipulation
  - In-Hand Manipulation
  - Reinforcement Learning
  - Sim-to-Real
  - Point Cloud
  - Distillation
---

<div data-lang="en" markdown="1">

## TL;DR

**SAID (Shared Autonomy via Intent Decoding)** makes in-hand manipulation practical during real-world dexterous teleoperation by splitting labor between human intent and autonomous finger coordination. Plain kinematic retargeting handles grasping and placing reliably, yet breaks down on in-hand reorientation and sliding because the operator lacks force feedback and human finger kinematics differ from the robot hand. SAID starts from a sharp observation: an empty hand gesturing in mid-air conveys coarse, partly symbolic intent (*which way to turn or slide, and how fast*), while failing to reliably specify nearby axes or exact target angles across diverse objects.

SAID implements this division in two stages. First, a lightweight **Intent Decoder** (273k-parameter 1-D CNN) reads a 1.6 s window of Manus data-glove motion and outputs a velocity command from a **10-motion vocabulary** expressed in a unified palm/object frame $(N, A, B)$, stabilized by a 30 Hz latching rule. Second, a **General Controller** is trained with **decoupled multi-critic PPO** in Isaac Lab on 256 procedurally generated compact and rod-shaped objects in an any-grasp-to-any-grasp regime, then distilled via **sliding-goal DAgger** and **LUCID-style hybrid RL** into a wrist point-cloud student policy (2.7M parameters). At deployment, the operator toggles SAID on and off with a space bar; while active, the student executes the decoded object twist and tracks the kinematically retargeted hand pose simultaneously. Across 13 real-world tasks with unseen objects on a Tesollo DG-5F hand (fixed on a table and mounted on a Franka arm), SAID succeeds in **88/130 trials (67.7%)** versus **6/130 (4.6%)** for direct kinematic teleoperation.

## Paper info

**Intent-Driven Shared Autonomy Enables In-Hand Manipulation in Dexterous Teleoperation**, by Han Yang¹\*, Ziling Chen², Matteo Grimaldi², Tong Jian², Gregory R. Freeburn², Chuang Gan¹, Tao Yu²†, and Saleh Nabi²† (¹University of Massachusetts Amherst; ²Dexterous AI Group, Analog Devices, Inc.; \*work done during Han Yang's internship at Analog Devices, Inc.; †corresponding authors). Preprint: [arXiv:2612.20185](https://arxiv.org/abs/2612.20185) (Dec 2026); project page: [hanyangclarence.github.io/said](https://hanyangclarence.github.io/said/); code: [github.com/hanyangclarence/intent-driven-shared-autonomy](https://github.com/hanyangclarence/intent-driven-shared-autonomy).

## Problem statement and design premise

Real-world teleoperation supplies the core training data for dexterous robot policies, yet in-hand skills such as rotating an apple, reposing a hammer handle, or twirling a screwdriver remain the hardest motions to collect. Humans perform in-hand manipulation through rapid tactile and force adjustments; a teleoperator using vision and a glove has no immediate force feedback, and morphological differences keep human finger gaits from mapping cleanly to a robotic hand.

Prior shared-autonomy methods sit at two extremes: force/fingertip-reactive controllers (DexterityGen, DexTeleop-0, FOMO-Dex) stabilize grasps without explicitly decoding object-manipulation intent, while explicit-intent systems rely either on foot pedals limited to a few fixed skills (IMCopilot) or on motion-captured physical props that demand per-object policies (TeleDexter). SAID targets three practical requirements for data collection: **plug-and-play** switching on top of standard glove teleoperation with no instrumented objects, **versatility** across rotations, translations, and unseen geometries with a single policy, and **hand-following** so non-object-motion intent (such as extending a finger to press a button while holding an apple) stays intact. Its central hypothesis is that empty-hand gestures reliably carry only coarse symbolic velocity commands, and that composing those primitives interactively lets a human-in-the-loop achieve arbitrary in-hand reposing.

## Core method

### 1. Unified frame $(N, A, B)$ and 10-motion velocity vocabulary

SAID partitions rigid in-hand objects into two geometric regimes: **compact objects** (aspect ratio $\le 1.3$, e.g., cubes, spheres, tubes) and **rods** (aspect ratio $\ge 3$, e.g., hammers, screwdrivers, wrenches). Every command is expressed in a shared frame $(N, A, B)$ where $N$ is the outward palm normal and $B = A \times N$ lies in the palm plane (a left-handed triple on the left DG-5F hand). For compact objects, $A$ is fixed in the wrist frame toward the thumb and $B$ points toward the fingertips; for rods, $A$ is the rod's axis projected onto the palm plane (signed toward the thumb) and $B$ is perpendicular to the rod in that plane.

This frame defines **10 primitive motion types**: a **hold**, **6 rotations** about $\pm N, \pm A, \pm B$, a **palm-plane translation** along direction $\psi$ (measured from $A$ toward $B$), and a **push / pull** along $\pm N$. Compact objects support all 10 commands; rods use 6 (hold, continuous spin about $\pm A$, one-time pivot about $\pm N$, continuous slide along $A$, and one-time lateral move along $B$, mapping $\pm B$ rotations and push/pull to hold). Each decoded intent is packed into a 6-D velocity twist $c_t = (\omega, v) = (\omega_N, \omega_A, \omega_B, v_N, v_A, v_B)$ with clamped speeds of $0.5\text{--}1.4\text{ rad/s}$ (rotations), $1.9\text{--}3.75\text{ cm/s}$ (translations), and $1.9\text{--}2.8\text{ cm/s}$ (push/pull). The downstream controller resolves the object-dependent axes $(A, B)$ from its wrist point cloud.

### 2. Intent Decoder, empty-hand recordings, and latching

The **Intent Decoder** is a 273k-parameter 1-D CNN (four kernel-5 conv layers with 64/64/96/96 channels and GELU activations, strides $1, 2, 2, 2$, followed by a 128-unit MLP with 0.2 dropout). It consumes a $T_{\text{hist}} = 1.6\text{ s}$ window (96 frames at 60 Hz) of 20 Manus glove joint angles and angular velocities, predicting at 8 evenly spaced timestamps across the last 64 frames (the newest timestamp yields $c_t$; the 7 earlier points act as auxiliary targets weighted by 0.5). At each point, the network outputs 10 motion-type logits, standardized log speed for each of the three motion families, and $(\cos\psi, \sin\psi)$ for translation direction, trained with cross-entropy plus $0.5\times$ squared log-speed error and $0.5\times(1 - \cos\Delta\psi)$.

Paired training data (3.6 h total) is recorded by displaying scripted vocabulary motions on a simulated object while the operator mimes along **empty-handed in mid-air**, because holding a real prop alters hand kinematics away from actual teleoperation. Recordings include continuous motions, interleaved holds, direct switches, and non-command finger motions labeled as holds. Labels are re-timed to each gesture's onset in finger speed plus a 0.2 s lag so labels never lead the hand, and augmented with time warping ($0.6\text{--}1.6\times$ with matching speed scaling), per-window joint bias ($2^\circ$), per-frame noise ($0.3^\circ$), 2% frame drops, and spliced motion transitions.

Because gesture onset is ambiguous before a full stroke completes, a **30 Hz latching rule** converts raw predictions $c_t$ into a committed command $\bar{c}_t$:

- **Start / stop:** a motion latches after **4 consecutive matching predictions** ($0.13\text{ s}$) with $P(\text{hold}) < 0.4$, and stops immediately once a single prediction has $P(\text{hold}) > 0.5$.
- **Early correction & chunk refresh:** within the first $H/2$ steps after starting, two consecutive predictions of another type can switch the command once. Otherwise $\bar{c}_t$ is held for a chunk of $H = 64$ control steps ($\approx 1.07\text{ s}$ at 60 Hz) and refreshed at step $H$, with an early refresh at $H/2$ if the predicted type changes, speed shifts by $> 20\%$, or translation direction turns by $> 20^\circ$.

```mermaid
flowchart TD
    D1["Paired Empty-Hand Recordings (3.6 h, Manus Glove)"] --> ID["Intent Decoder (1-D CNN, 273k params)"]
    ID --> LATCH["30 Hz Latching Rule -> Velocity Command c_bar_t"]

    P1["256 Procedural Objects (128 compact + 128 rods)\nDexonomy + Tight Squeeze Grasps"] --> T["Privileged Teacher Policy\nAny-Grasp-to-Any-Grasp + Decoupled PPO (w=0.3)"]
    T --> SLIDE["Sliding-Goal Reference Path P_bar(tau + l_t)"]
    SLIDE --> DIST["DAgger (5k iters) + LUCID Hybrid RL (9k iters)"]
    DIST --> S["Point-Cloud Student Policy (2.7M params, 60 Hz)"]

    G["Live Manus Glove Window (1.6 s)"] --> ID
    G --> RET["Kinematic Retargeting (AnyTeleop) -> Hand Goal g_hand"]
    PC["RealSense D405 Wrist Cloud (512 pts) + 8-step Proprioception"] --> S
    LATCH --> S
    RET --> S
    S --> SW{"Space-Bar Toggle"}
    RET --> SW
    SW -->|"SAID On"| HAND["Tesollo DG-5F Joint Targets (60 Hz)"]
    SW -->|"SAID Off (Direct)"| HAND
```

### 3. General Controller: privileged teacher and decoupled PPO

The teacher policy $\pi_{\text{teacher}}$ (2.9M-parameter GRU+MLP actor, 5.3M dual-critic) trains in 10,240 parallel Isaac Lab environments (60 Hz control, 120 Hz physics, 40k iterations) on **256 procedurally generated objects** across 14 families (128 compact shapes of 3–8 cm; 128 rods of 11–30 cm, bare or with hammer, mallet, screwdriver, or block heads). Each object gets up to 2,048 Dexonomy grasps plus **synthesized tight squeeze grasps** that replicate how human teleoperators compress an object past its measured joint angles right before switching assistance on.

Episodes start from a random bank grasp tilted to a uniform random orientation in gravity, then chain goals $g = (g_{\text{obj}}, g_{\text{hand}})$ paced over $H = 64$ control steps. For each goal, $g_{\text{obj}}$ applies one sampled vocabulary motion and $g_{\text{hand}}$ comes from the 8 nearest bank grasps (while **40% of training goals** come directly from the Intent Decoder recordings—pairing a recorded object command with the operator's actual retargeted hand pose—so the controller learns to tolerate imperfect real-world pairings, and 15% are pure finger gestures that keep the object still). An arrival requires the object within $0.1\text{ rad}$ and $1\text{ cm}$ of $g_{\text{obj}}$ and all fingertips within $3\text{ cm}$ ($6\text{ cm}$ for thumb) of $g_{\text{hand}}$.

With a single value head, tuning object-tracking versus hand-tracking weights proved brittle: increasing one group's weight degraded the other. SAID adopts **decoupled PPO**, assigning one critic to the **object reward group** (position/rotation tracking, distance progress, arrival and on-time bonuses, acceleration/action-rate/torque penalties) and a second critic to the **hand reward group** (joint and fingertip tracking, multiplied by a second-half ramp $\rho = \operatorname{clip}((\tau/H - 0.5)/0.5, 0, 1)^2$ and an object-accuracy gate $\gamma = e^{-(\theta/0.15)^2}e^{-(d/1.5\text{ cm})^2}$ so fingers stay free to move the object during the first half). Each critic estimates its own GAE advantage, standardized independently and combined with fixed hand weight $w = 0.3$:

$$
\hat{A}_t = \operatorname{norm}\!\Big((1 - w)\operatorname{norm}(\hat{A}_t^{\text{obj}}) + w\operatorname{norm}(\hat{A}_t^{\text{hand}})\Big).
$$

Domain randomization covers PD stiffness/damping, contact friction ($0.3\text{--}1.0$), object mass ($25\text{--}300\text{ g}$ compact, $50\text{--}500\text{ g}$ rods), observation delays (0–2 steps switched on at 20k iterations), and action latency (1–3 physics steps).

### 4. Velocity-conditioned student distillation and hybrid RL

While the teacher trains cleanly on pose goals, commanding the student by goal poses would add intrinsic latency: the decoder only learns an operator's target pose once the gesture ends, whereas velocity intent is readable mid-gesture (a similar insight to ExtremControl). SAID therefore conditions $\pi_{\text{student}}$ on the latched velocity command $(\bar{c}_t, g_{\text{hand}})$ and bridges the interface gap during **DAgger** (5k iterations in 1,024 depth-rendering environments) via a **sliding object goal** for the frozen teacher.

When $\bar{c}_t = (\omega, v)$ refreshes at step $t_a$ with elapsed steps $\tau = t - t_a$ and $\Delta t = 1/60\text{ s}$, the command induces a constant-speed reference trajectory $\bar{P}(k) = (\bar{R}(k), \bar{p}(k))$ bounded by workspace limits:

$$
\bar{R}(k) = e^{k\Delta t [\omega]_\times} R_{t_a}, \qquad \bar{p}(k) = o + e^{k\Delta t [\omega]_\times}(p_{t_a} - o) + k\Delta t\, v,
$$

where $o$ is the object center (or the rod-axis/palm-centerline intersection for pivots). The teacher receives the current waypoint $\bar{P}(\tau)$ and a sliding goal $\ell_t$ steps ahead that adapts to tracking lag $b_t$:

$$
g_t^{\text{obj}} = \bar{P}(\tau + \ell_t), \qquad \ell_t = \operatorname{clip}\!\big(8 + \operatorname{round}(\kappa b_t),\, 0,\, 48\big), \qquad b_t = \min(\tau, k_{\max}) - \frac{a_t}{s\Delta t},
$$

with $\kappa = 1$ for rotations, $\kappa = 3$ for translations, and $a_t$ measuring actual progress along the commanded axis. Thus the teacher paces the motion at the commanded speed and pulls harder only when the object falls behind. Synthetic teleoperator command streams inject measured decoder imperfections (drift, false starts, brief dropouts, plus 25% replayed real decoder logs).

The student (2.7M parameters) takes only real-world-available inputs: an 8-step history of joint positions and previous actions (omitting joint velocities unavailable from the DG-5F driver), normalized $\bar{c}_t$, phase $\tau/H$, gravity direction, $g_{\text{hand}}$, and **512 wrist-camera points** from a RealSense D405 (each point storing its 3D coordinate and signed distance to the hand collision mesh, encoded by a PointNet-style MLP plus two 4-head cross-attention blocks with 8 observation-shifted queries and a 256-unit GRU). Depth rendering applies a noise model fitted to the real D405 (surface offsets, depth-step blur, lasting clump dropouts within 7 cm, per-frame jitter, 5 cm minimum range, and synthetic backgrounds in 80% of frames). After DAgger, **LUCID-style hybrid RL** fine-tunes the student for 9k iterations using the teacher's initialized privileged critics:

$$
\mathcal{L} = (1 - \beta)\mathcal{L}_{\text{PPO}} + 4(\mathcal{L}_V^{\text{obj}} + \mathcal{L}_V^{\text{hand}}) + 0.1\mathcal{L}_{\text{bound}} + 10\beta\|\mu - \mu_T\|^2,
$$

with $\beta$ annealed from $1$ down to a floor of $0.9$ (after 50 critic-only warmup iterations) and exploration noise fixed at $\sigma = 0.1$.

## Experiments and main results

### 1. Real-world teleoperation on unseen objects (Exp. 1, Table I)

Evaluated on a real Tesollo DG-5F hand (RealSense D405 wrist camera, Manus glove, baseline AnyTeleop `dex-retargeting`), SAID outperforms direct kinematic teleoperation on all 13 tasks (10 episodes each, unseen everyday objects):

| Setup | Task (10 trials each) | SAID | Kinematic |
| --- | --- | :---: | :---: |
| **Hand on Franka arm** | Apple: pick, turn $360^\circ$, place | **10/10** | 3/10 |
| | Hammer: pick, repose, use, place | **6/10** | 2/10 |
| | Screwdriver: pick, fasten screw, place | **4/10** | 0/10 |
| *Arm subtotal* | | **20/30 (66.7%)** | *5/30 (16.7%)* |
| **Fixed hand, upright** | Cube: flip $180^\circ$ | **10/10** | 0/10 |
| | Toothpick tube: logo to front, upright | **6/10** | 0/10 |
| | String coil: logo to front, upright | **8/10** | 0/10 |
| | Screwdriver: logo to front, horizontal | **6/10** | 0/10 |
| | Marker: logo to front, horizontal | **4/10** | 1/10 |
| **Fixed hand, palm down** | Sphere: flip $180^\circ$ | **10/10** | 0/10 |
| | Toothpick tube: logo down | **7/10** | 0/10 |
| | String coil: reel in string against a pull | **8/10** | 0/10 |
| | Hammer: turn $180^\circ$, slide to end | **5/10** | 0/10 |
| | Socket wrench: socket head down | **4/10** | 0/10 |
| *Fixed-hand subtotal* | | **68/100 (68.0%)** | *1/100 (1.0%)* |
| **All 13 tasks** | **Total** | **88/130 (67.7%)** | **6/130 (4.6%)** |

Two details stand out: fixed-hand performance is identical upright (**34/50**) and palm down (**34/50**), confirming gravity-invariant training, and on the 8 fixed-hand tasks with unseen everyday objects that differ in mass and center of mass from procedural training shapes, SAID still completes **48/80 (60%)** trials. On the arm tasks, the space-bar toggle lets the operator grasp and place with direct retargeting and engage SAID only during the in-hand phase.

### 2. Motion vocabulary validation: resolution and sufficiency (Exp. 2, Tables II, III & XV)

- **Why 90° axis spacing?** On the full 10-command vocabulary (90° rotation spacing), 5-fold cross-validation reaches **94.7%** accuracy (**94.2%** on the 6 rotations alone). Inserting $45^\circ$ diagonal axes cuts accuracy sharply: 5 axes in $A\text{--}B$ (10 commands) drops to **74.3%**, 5 axes in $N\text{--}B$ (10 commands) drops to **76.8%**, and 7 axes (14 commands) falls to **58.7%** (with 36.3% of all windows misclassified onto $45^\circ/60^\circ$ neighbors). Comparing the two 10-command settings confirms that closer gesture axes—beyond mere class count—cause the breakdown.
- **Is the 10-motion vocabulary expressive enough?** On an interactive Isaac Lab reorientation benchmark (6 objects $\times$ 30 random goal poses, success within $30^\circ$ and $2\text{ cm}$), **SAID with the glove reaches 85% (152/179, median 6.6 s)** and **SAID with a keyboard reaches 85% (153/180, median 9.5 s)**. Both match a TeleDexter-style goal-pose student that observes **privileged simulated object pose** (**87%**, 157/180, 0.8 s), whereas an unprivileged goal-pose student without object pose collapses to **11% (20/178)**. Interactive human correction over coarse primitives compensates for missing real-world 6D pose tracking, and the glove reaches goals 31% faster than a keyboard while keeping the other hand free for future bimanual teleoperation.

### 3. Ablations: Intent Decoder, object scaling, and decoupled PPO (Exps. 3–5)

- **Intent Decoder architecture (Table IV, 262 held-out recordings / 39.5 min):** Replayed through the RL-fine-tuned student, the **structured decoder** delivers the highest rotation/translation progress (**0.63 / 0.47**, holds 39%, drops 0.21/10 s), ahead of a **continuous 6D-twist decoder** snapped to the vocabulary (**0.57 / 0.43**, holds 41%, drops 0.19) and an **implicit end-to-end encoder** reading 1.4 s of raw glove motion directly (**0.52 / 0.38**, holds 49%, drops 0.14). Across the three designs, higher travel progress trades off slightly against hold stability and drops; the structured decoder is also directly interpretable for operator visualization. Through the latching rule (Table VIII), the decoder gets **70.1%** of strokes fully right, **83.3%** first-latched type accuracy, **94.7%** continuous-motion accuracy, **0.28 s / 0.30 s** median start/stop delay, and **9.4°** median translation direction error (with 1.95 false starts/min during holds and 7.5/min during non-command finger motions).
- **Object pool scaling (Table V):** Teachers trained on nested pools of **64, 128, 256, and 512 objects** (22k iterations) evaluated on the 64 shared objects show no consistent degradation: arrivals per 10 s are **4.29 / 4.00 / 3.98 / 4.06**, drops are **0.116 / 0.098 / 0.099 / 0.119**, and arrivals per drop are **37.0 / 41.0 / 40.3 / 34.0**. Shared finger-gait substructure allows one policy to absorb hundreds of shapes without per-object specialization.
- **Decoupled PPO (Table VI, 3 seeds, 10k iterations):** At $w = 0.3$, **decoupled critics** achieve **3.05 arrivals**, **0.119 drops**, and **14.8 mm** fingertip error. A standard single critic ($\times 4$ hand reward scaling) achieves comparable arrivals (2.91) and fingertip error (14.8 mm) yet suffers **22% more drops** (0.145); a single critic on normalized reward groups ($w = 0.3$) reaches 3.14 arrivals with **15% more drops** (0.137) and **0.8 mm worse** fingertip tracking (15.6 mm). Both return normalization and separate value functions contribute to the balance.

## Strengths and limitations

**Strengths.** SAID grounds its interface in an empirically verified physical constraint—the angular resolution of empty-hand human gestures—yielding a clean separation between a 273k-parameter symbolic/velocity decoder and a point-cloud RL skill controller. The sim-to-real engineering details are unusually cohesive and honest: synthesizing tight "squeeze" grasps for the teleop-switch boundary, mixing 40% real recorded retargeting pairings into training so $g_{\text{hand}}$ and $\bar{c}_t$ need not perfectly agree, converting pose-conditioned teacher supervision into velocity control via lag-adaptive sliding goals, and fitting a realistic D405 clump-dropout depth model all address real failure modes that typically break lab prototypes on hardware.

**Limitations.** As the authors note, **student distillation is the main performance bottleneck**: without precise object pose or contact forces, the point-cloud student still trails the privileged teacher, and adding sim-to-real tactile sensing is the most direct path to closing that gap. Second, the rigid 10-motion vocabulary covers compact objects and rods but omits **articulated tools** (e.g., opening/closing pliers or scissors) and deformable objects. Third, the Intent Decoder reads only the operator's glove without scene or object context, shows 7.5 false starts/min during non-command finger movements, and was trained/evaluated on data from a single operator's gesture style (cross-operator generalization is untested). Finally, while arm integration works via a keyboard space bar, single-hand switching still needs a foot pedal or automatic mode trigger for bimanual setups.

## Takeaways for research and practice

1. **Match the teleoperation interface to the true bandwidth of human empty-hand gestures.** Asking operators to convey continuous 6D object trajectories in mid-air exceeds human gesture resolution (accuracy drops from 94.2% at 90° spacing to 58.7% at 45°). Discretizing direction into a clean orthogonal vocabulary plus continuous speed gives a high-SNR channel that humans can compose interactively to match privileged 6D pose trackers.
2. **Train teachers on pose goals, distill students on velocity commands via sliding goals.** Goal-pose rewards are far easier for RL to optimize, while velocity commands eliminate gesture-completion latency at deployment. Driving the frozen teacher with a lag-adaptive sliding reference pose bridges both worlds cleanly during DAgger.
3. **Model deployment boundary conditions explicitly in simulation.** Two small additions—tight "squeeze" initialization grasps for the moment assistance turns on, and 40% recorded teleoperator goals with mismatched hand poses—directly prevent distribution shift when plugging an RL controller into live teleoperation.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**SAID（Shared Autonomy via Intent Decoding）** 通过把“人类意图表达”与“机器人手指协调”解耦，让真实世界的灵巧手遥操作首次稳定具备手内操作能力。传统的运动学重定向在抓取与放置上表现可靠，但到了手内旋转、滑动和工具重握时往往很快掉物——操作员没有即时力反馈，且人手与机械手构型不同。SAID 抓住了一个关键现象：人在空中徒手比划时只能稳定表达**粗糙且带符号性的意图**（往哪转、往哪滑、多快），难以对不同几何物体精确区分相近转轴或目标角度。

据此，SAID 构建了两阶段共享自主框架：第一阶段用轻量级 **Intent Decoder**（273k 参数的一维卷积网络）读取 1.6 秒 Manus 数据手套运动窗口，将其解码为统一手掌/物体坐标系 $(N, A, B)$ 下的 **10 类基础动作词汇 + 连续速度指令**，并配合 30 Hz 锁存规则消除起手抖动；第二阶段在 Isaac Lab 中用 **解耦多 Critic PPO** 在 256 个程序化生成的紧凑物体与杆状物体上训练任意抓取到任意抓取（any-grasp-to-any-grasp）的通用教师策略，再通过 **滑动目标 DAgger** 与 **LUCID 风格混合 RL** 蒸馏为基于腕部点云的学生策略（2.7M 参数）。部署时，操作员按空格键即可即插即用地开关辅助；开启后，学生策略同时执行解码出的物体速度旋量并跟踪运动学重定向的手部姿态。在 Tesollo DG-5F 灵巧手（含固定桌面与安装于 Franka 机械臂两种形态）的 13 项未见真实物体手内操作任务中，SAID 取得 **88/130（67.7%）** 的成功率，大幅超越直接运动学遥操作的 **6/130（4.6%）**。

## 论文信息

**Intent-Driven Shared Autonomy Enables In-Hand Manipulation in Dexterous Teleoperation**，作者 Han Yang¹\*、Ziling Chen²、Matteo Grimaldi²、Tong Jian²、Gregory R. Freeburn²、Chuang Gan¹、Tao Yu²†、Saleh Nabi²†（¹麻省大学阿默斯特分校；²Analog Devices, Inc. Dexterous AI Group；\*一作在 Analog Devices 实习期间完成；†通讯作者）。预印本：[arXiv:2612.20185](https://arxiv.org/abs/2612.20185)（2026 年 12 月）；项目主页：[hanyangclarence.github.io/said](https://hanyangclarence.github.io/said/)；代码：[github.com/hanyangclarence/intent-driven-shared-autonomy](https://github.com/hanyangclarence/intent-driven-shared-autonomy)。

## 问题背景与核心洞察

真实遥操作目前仍是灵巧手策略监督数据的主要来源，但最体现灵巧性的手内操作（旋转苹果、调整锤柄握姿、捻动螺丝刀）恰恰最难遥操作。人类完成手内操作依赖瞬时触觉与力反馈来动态调整指端接触；隔空使用数据手套和视觉画面时，操作员无法实时感知滑移与受力，人手与机械手的形态差异也导致手指步态难以直接迁移。

已有的灵巧手共享自主系统大多偏向两端：一类基于力或指尖修正的控制器（DexterityGen、DexTeleop-0、FOMO-Dex）侧重稳握与接触响应，未显式建模物体操控意图；另一类显式意图系统要么用脚踏板切换少数固定技能（IMCopilot），要么需要操作员手持带动作捕捉标记的实物道具并为每个物体单独训练策略（TeleDexter）。为了真正服务真机数据采集，SAID 提出三项工程需求：**即插即用**（直接叠加在现有手套遥操作上，无需额外追踪器或改造物体）、**通用多能**（单一控制器覆盖多种旋转/平移组合及未见物体）、**跟随手势**（持续响应操作员的手部姿态，例如握住苹果的同时伸出手指按按钮）。论文的核心假设在于：空手手势天然适合传递低维符号化的速度意图，只要底层控制器负责具体手指配合，操作员通过交互式组合基础动作即可完成丰富的手内位姿调整。

## 核心方法

### 1. 统一坐标系 $(N, A, B)$ 与 10 动作速度词汇表

SAID 将常见刚性手内物体按长宽比分为两类：**紧凑物体**（长宽比 $\le 1.3$，如方块、球体、牙签筒）与**杆状物体**（长宽比 $\ge 3$，如锤子、螺丝刀、套筒扳手）。所有指令统一定义在坐标系 $(N, A, B)$ 中：$N$ 为手掌法向（指向掌外），$B = A \times N$ 位于掌平面内（左手版 DG-5F 上构成左手系）。对紧凑物体，$A$ 固定在腕系中指向拇指，$B$ 指向指尖；对杆状物体，$A$ 取杆轴在掌平面上的投影（朝向拇指一侧），$B$ 在掌平面内垂直于杆轴。

在此坐标系上共设计了 **10 类原语动作**：**保持（hold）**、绕 $\pm N, \pm A, \pm B$ 的 **6 个旋转**、掌平面内沿方向角 $\psi$（从 $A$ 转向 $B$）的 **平移**，以及沿 $\pm N$ 的 **推 / 拉**。紧凑物体支持全部 10 类指令；杆状物体启用其中 6 类（保持、绕 $\pm A$ 连续自转 spin、绕 $\pm N$ 单次摆转 pivot、沿 $A$ 连续轴向滑动 slide 与沿 $B$ 单次侧移 lateral，其余 $\pm B$ 旋转与推拉映射为保持）。解码后的意图封装为 6 维速度旋量 $c_t = (\omega, v) = (\omega_N, \omega_A, \omega_B, v_N, v_A, v_B)$，速度截断至录制范围：旋转 $0.5\text{--}1.4\text{ rad/s}$、平移 $1.9\text{--}3.75\text{ cm/s}$、推拉 $1.9\text{--}2.8\text{ cm/s}$。下游控制器根据腕部点云自行确定当前物体上的 $(A, B)$ 轴并执行该旋量。

### 2. 意图解码器、空手配对采集与锁存机制

**Intent Decoder** 是一个 273k 参数的轻量一维卷积网络（4 层核宽为 5、通道数 64/64/96/96、GELU 激活、步长 $1, 2, 2, 2$ 的 1-D Conv，接 128 维隐藏层与 0.2 Dropout）。网络输入 $T_{\text{hist}} = 1.6\text{ s}$（60 Hz 下 96 帧）的 Manus 手套 20 个手指关节角与角速度，在窗口后 64 帧均匀分布的 8 个时刻上同时预测（最新时刻用于输出 $c_t$，其余 7 个作为权重 0.5 的辅助监督）。每个时刻输出 10 类动作 logits、三类动作族的标准化对数速度以及平移方向 $(\cos\psi, \sin\psi)$，损失为动作分类交叉熵加 $0.5\times$ 真实动作族对数速度均方误差与 $0.5\times(1-\cos\Delta\psi)$。

训练数据共录制 **3.6 小时**：屏幕播放仿真物体的脚本化词汇动作，操作员佩戴数据手套**在空中徒手跟随比划**——论文特别指出，手持实物与空手比划的手部运动差异很大，真机遥操作时人手是空的，因此采集必须保持空手。录制覆盖变速连续动作、动作与保持交替、动作直接切换以及标注为保持的非指令手指晃动。标签按操作员手指速度起动点重新对齐并加 0.2 秒延迟（避免标签超前手势），训练时加入 $0.6\text{--}1.6\times$ 时间拉伸（同步缩放目标速度）、窗口常值偏置（$2^\circ$）、逐帧噪声（$0.3^\circ$）、2% 丢帧与动作拼接增强。

由于动作刚开始时窗口尚未覆盖完整手势、解码置信度偏低，系统在 30 Hz 下引入**锁存规则（latching rule）**将瞬时预测 $c_t$ 转为稳定指令 $\bar{c}_t$：

- **启停判定：** 连续 **4 次预测**（$0.13\text{ s}$）指向同一动作类型且 $P(\text{hold}) < 0.4$ 时启动动作；一旦出现单次 $P(\text{hold}) > 0.5$ 立即切换为保持。
- **起手纠错与分块刷新：** 启动后的前 $H/2$ 步内，若连续 2 次预测为另一类型，允许一次性纠偏切换。其余情况下，$\bar{c}_t$ 保持一个长度 $H = 64$ 步（60 Hz 下约 $1.07\text{ s}$）的指令块并在第 $H$ 步刷新；若在第 $H/2$ 步检测到类型变更、速度偏差超 $20\%$ 或平移方向偏转超 $20^\circ$，则提前刷新。

```mermaid
flowchart TD
    D1["空手配对动作采集 (3.6 小时, Manus 手套)"] --> ID["Intent Decoder (一维卷积网络, 273k 参数)"]
    ID --> LATCH["30 Hz 锁存规则 -> 速度指令 c_bar_t"]

    P1["256 个程序化物体 (128 紧凑 + 128 杆状)\nDexonomy + 紧握挤压抓取库"] --> T["特权教师策略\n任意抓取到任意抓取 + 解耦 PPO (w=0.3)"]
    T --> SLIDE["滑动目标参考轨迹 P_bar(tau + l_t)"]
    SLIDE --> DIST["DAgger (5k 轮) + LUCID 混合 RL (9k 轮)"]
    DIST --> S["点云学生策略 (2.7M 参数, 60 Hz)"]

    G["实时 Manus 手套窗口 (1.6 s)"] --> ID
    G --> RET["运动学重定向 (AnyTeleop) -> 手部目标 g_hand"]
    PC["RealSense D405 腕部点云 (512 点) + 8 步本体历史"] --> S
    LATCH --> S
    RET --> S
    S --> SW{"空格键切换开关"}
    RET --> SW
    SW -->|"开启 SAID"| HAND["Tesollo DG-5F 关节目标 (60 Hz)"]
    SW -->|"关闭 SAID（直控）"| HAND
```

### 3. 通用控制器：特权教师策略与解耦 PPO

教师策略 $\pi_{\text{teacher}}$（2.9M 参数 GRU+MLP actor，5.3M 双 critic）在 Isaac Lab 的 10,240 个并行环境中训练（60 Hz 控制、120 Hz 物理仿真、40k 迭代），覆盖 14 个形状族共 **256 个程序化物体**（128 个 3–8 cm 紧凑物体与 128 个 11–30 cm 杆状物体，含裸杆及锤头、木槌、螺丝刀头、方头）。每个物体用 Dexonomy 生成最多 2,048 个抓取，并额外合成大量**紧握挤压抓取**——因为真实遥操作切换开关瞬间，操作员往往把手指往物体内部“捏过头”，仅用普通物理合理抓取初始化的策略在接管瞬间容易脱手。

每个回合从抓取库随机采样初始姿态并将手与物体整体旋转到任意重力朝向，随后串联采样以 $H = 64$ 步为节拍的目标 $g = (g_{\text{obj}}, g_{\text{hand}})$。其中 $g_{\text{obj}}$ 按词汇动作移动物体，$g_{\text{hand}}$ 从目标位姿最近的 8 个库抓取中选取；同时 **40% 的训练目标直接取自解码器录制数据**（真实指令配对操作员重定向手姿），使控制器适应真实遥操作中手姿与物体目标不完全匹配的情况，另有 15% 为物体保持静止、单指或双指自由移动的手势目标。目标达成条件为满 $H$ 步后物体误差在 $0.1\text{ rad}$ 与 $1\text{ cm}$ 内，且指尖距 $g_{\text{hand}}$ 在 $3\text{ cm}$ 内（拇指 $6\text{ cm}$）。

使用单一价值头时，物体跟踪与手部跟踪的奖励权重极难平衡：提高一组权重往往明显破坏另一组精度。SAID 采用**解耦 PPO（decoupled PPO）**，为**物体奖励组**（位置/旋转跟踪、进度奖励、到达与准时奖励、加速度/动作变化率/力矩惩罚）和**手部奖励组**（关节与指尖跟踪）各配一个独立 Critic。手部奖励乘以仅在后半周期爬坡的系数 $\rho = \operatorname{clip}((\tau/H - 0.5)/0.5, 0, 1)^2$ 与物体跟踪门控 $\gamma = e^{-(\theta/0.15)^2}e^{-(d/1.5\text{ cm})^2}$，确保前半周期手指可以自由配合移动物体。两组 GAE 优势分别归一化后以固定手部权重 $w = 0.3$ 混合：

$$
\hat{A}_t = \operatorname{norm}\!\Big((1 - w)\operatorname{norm}(\hat{A}_t^{\text{obj}}) + w\operatorname{norm}(\hat{A}_t^{\text{hand}})\Big).
$$

域随机化覆盖 PD 刚度与阻尼、接触摩擦（$0.3\text{--}1.0$）、物体质量（紧凑物体 $25\text{--}300\text{ g}$、杆状 $50\text{--}500\text{ g}$）、观测延迟（第 20k 轮起开启 0–2 步）和动作延迟（1–3 物理步）。

### 4. 速度条件学生蒸馏与混合 RL 微调

教师用目标位姿训练更易收敛，但部署阶段若要求学生接收目标位姿会带来固有延迟——操作员必须把整套手势做完才能确定目标位姿，而速度意图在手势进行中即可实时读出（与 ExtremControl 的速度前馈思路一致）。因此，学生策略 $\pi_{\text{student}}$ 以锁存速度指令 $(\bar{c}_t, g_{\text{hand}})$ 为输入；在 **DAgger 蒸馏**（1,024 并行渲染环境，5k 迭代）中，论文为冻结教师构造**滑动目标（sliding goal）**来对齐两种接口。

每当 $\bar{c}_t = (\omega, v)$ 在时刻 $t_a$ 刷新（已过步数 $\tau = t - t_a$，$\Delta t = 1/60\text{ s}$），指令在物体上解析为匀速参考路径 $\bar{P}(k) = (\bar{R}(k), \bar{p}(k))$（到达工作空间边界即停止）：

$$
\bar{R}(k) = e^{k\Delta t [\omega]_\times} R_{t_a}, \qquad \bar{p}(k) = o + e^{k\Delta t [\omega]_\times}(p_{t_a} - o) + k\Delta t\, v,
$$

其中 $o$ 为旋转中心（物体中心，或杆摆转时杆轴与掌中线的交点）。教师读取当前路点 $\bar{P}(\tau)$ 以及超前 $\ell_t$ 步的滑动目标，且超前步数随物体滞后量 $b_t$ 动态增大：

$$
g_t^{\text{obj}} = \bar{P}(\tau + \ell_t), \qquad \ell_t = \operatorname{clip}\!\big(8 + \operatorname{round}(\kappa b_t),\, 0,\, 48\big), \qquad b_t = \min(\tau, k_{\max}) - \frac{a_t}{s\Delta t},
$$

旋转取 $\kappa = 1$、平移取 $\kappa = 3$，$a_t$ 为物体沿指令轴的实际行进量。如此教师便能按指令节奏匀速推进，仅在落后时加大牵引，避免一口气猛冲向远端目标。虚拟遥操作指令流还注入了实测解码器误差（速度/方向漂移、误触发、短暂丢帧，并有 25% 环境回放真实解码日志）。

学生网络（2.7M 参数）仅接收真机可用观测：8 步关节位置与上一步动作历史（DG-5F 驱动不回报关节速度）、归一化 $\bar{c}_t$、相位 $\tau/H$、重力方向、$g_{\text{hand}}$ 以及腕部 RealSense D405 的 **512 点局部点云**（每点含三维坐标与到手部碰撞网格的有符号距离，经 PointNet 式 MLP + 两层 4 头交叉注意力与 8 个观测偏置查询编码后送入 256 维 GRU）。深度渲染使用拟合自真实 D405 的噪声模型（同表面偏置、深度阶跃模糊、7 cm 内持续块状缺洞、逐帧抖动、5 cm 最近盲区，以及 80% 帧叠加合成背景）。DAgger 结束后，按 **LUCID 混合 RL** 方式用教师最终检查点的特权 Critic 继续微调 9k 迭代：

$$
\mathcal{L} = (1 - \beta)\mathcal{L}_{\text{PPO}} + 4(\mathcal{L}_V^{\text{obj}} + \mathcal{L}_V^{\text{hand}}) + 0.1\mathcal{L}_{\text{bound}} + 10\beta\|\mu - \mu_T\|^2,
$$

前 50 轮先单独预热 Critic，随后 $\beta$ 从 $1$ 衰减至下限 $0.9$（保留较强 BC 锚定），探索噪声固定为 $\sigma = 0.1$。

## 实验与主要结果

### 1. 未见真实物体遥操作评测（实验 1，表 I）

在真实 Tesollo DG-5F 灵巧手（腕部 RealSense D405 + Manus 手套，对比基线为 AnyTeleop `dex-retargeting`）上，SAID 在全部 13 项任务（每项 10 回合，使用训练未见的日常物体）上全面胜出：

| 配置 | 任务（每项 10 次试验） | SAID | 运动学重定向 |
| --- | --- | :---: | :---: |
| **手装在 Franka 臂上** | 苹果：抓取、旋转 $360^\circ$、放回 | **10/10** | 3/10 |
| | 锤子：抓取、调握姿、敲击、放回 | **6/10** | 2/10 |
| | 螺丝刀：抓取、拧螺丝两圈、放回 | **4/10** | 0/10 |
| *臂-手系统小计* | | **20/30 (66.7%)** | *5/30 (16.7%)* |
| **固定手，掌心向上** | 方块：翻转 $180^\circ$ | **10/10** | 0/10 |
| | 牙签筒：标志朝前、竖直 | **6/10** | 0/10 |
| | 线轴：标志朝前、竖直 | **8/10** | 0/10 |
| | 螺丝刀：标志朝前、水平 | **6/10** | 0/10 |
| | 记号笔：标志朝前、水平 | **4/10** | 1/10 |
| **固定手，掌心向下** | 球体：翻转 $180^\circ$ | **10/10** | 0/10 |
| | 牙签筒：标志朝下 | **7/10** | 0/10 |
| | 线轴：对抗拉力收卷尼龙线 | **8/10** | 0/10 |
| | 锤子：转 $180^\circ$ 并滑握柄端 | **5/10** | 0/10 |
| | 套筒扳手：套筒头朝下并正常握持 | **4/10** | 0/10 |
| *固定手小计* | | **68/100 (68.0%)** | *1/100 (1.0%)* |
| **全部 13 项任务** | **总计** | **88/130 (67.7%)** | **6/130 (4.6%)** |

两个现象很值得留意：固定手在掌心向上（**34/50**）与掌心向下（**34/50**）的成功率完全一致，验证了任意重力朝向训练的有效性；在 8 项涉及质量、质心均不同于程序化训练物体的日常物品任务中，SAID 仍取得 **48/80（60%）** 成功率。在臂-手联动任务里，操作员用空格键无缝切换，常规抓放走直控，手内调姿阶段开启 SAID。

### 2. 动作词汇表验证：手势分辨率与表达完备性（实验 2，表 II、III & XV）

- **为何转轴间隔取 $90^\circ$？** 在完整 10 指令词汇表（$90^\circ$ 转轴间隔）上，5 折交叉验证准确率达 **94.7%**（仅 6 个旋转指令时为 **94.2%**）。一旦在 $A\text{--}B$ 或 $N\text{--}B$ 平面插入 $45^\circ$ 对角轴，准确率立刻骤降：5 轴 $A\text{--}B$（10 指令）降至 **74.3%**，5 轴 $N\text{--}B$（10 指令）降至 **76.8%**，7 轴（14 指令）跌至 **58.7%**（全部窗口中有 36.3% 误判到 $45^\circ/60^\circ$ 邻轴）。两组同为 10 类的对比证明，准确率下降源于手势轴间夹角过密，超出类别数本身的影响。
- **10 类基础动作是否够用？** 在 Isaac Lab 交互式任意位姿重定向测试中（6 类物体 $\times$ 30 个随机目标，成功阈值 $30^\circ$ 与 $2\text{ cm}$），**SAID 手套版成功率 85%（152/179，中位耗时 6.6 s）**，**SAID 键盘版 85%（153/180，中位耗时 9.5 s）**，与**享有仿真特权物体位姿**的 TeleDexter 风格目标位姿基线（**87%**，157/180，0.8 s）几乎持平；而去掉特权物体位姿的目标位姿基线暴跌至 **11%（20/178）**。这说明人在回路中的实时观察与组合纠偏，足以弥补真机缺少精确 6D 物体位姿跟踪的短板；同时手套输入比键盘快 31% 且无需占用另一只手，为双手遥操作留出了空间。

### 3. 消融实验：解码器结构、物体规模与解耦 PPO（实验 3–5）

- **意图解码器设计（表 IV，262 段留出录制 / 39.5 分钟）：** 接入 RL 微调学生回放测试时，**结构化解码器**的旋转/平移推进度最高（**0.63 / 0.47**，保持率 39%，掉物 0.21 次/10 s），高于直接回归 6D 旋量再吸附到词汇表的**连续解码器**（**0.57 / 0.43**，保持 41%，掉物 0.19）以及直接输入 1.4 s 原始手部运动的**隐式端到端方案**（**0.52 / 0.38**，保持 49%，掉物 0.14）。三者呈现推进度与稳持/掉物率的权衡，而结构化输出还具备清晰的可视化反馈优势。经锁存规则离线评估（表 VIII），解码器完整命中率为 **70.1%**，首次锁存类型正确率 **83.3%**，连续动作类型正确占比 **94.7%**，启停中位延迟 **0.28 s / 0.30 s**，平移方向中位误差 **9.4°**（保持期间误触发 1.95 次/分钟，非指令手指晃动期间 7.5 次/分钟）。
- **训练物体规模扩展（表 V）：** 在 **64、128、256、512 个嵌套物体池**上分别训练 22k 轮并在共享的 64 个物体上评估，到达次数（4.29 / 4.00 / 3.98 / 4.06）、掉物率（0.116 / 0.098 / 0.099 / 0.119）与每次掉物前到达数（37.0 / 41.0 / 40.3 / 34.0）均无单调退化。手内操作在不同形状间存在共享子结构，说明无需按物体逐个训练专有策略。
- **解耦 PPO 消融（表 VI，3 种子，10k 轮）：** 在 $w = 0.3$ 下，**解耦双 Critic** 取得 **3.05 次到达**、**0.119 掉物**与 **14.8 mm** 指尖误差；将手部奖励放大 4 倍的标准单 Critic 虽有相近到达数（2.91）和指尖误差（14.8 mm），但掉物率高出 **22%**（0.145）；采用归一化奖励组的单 Critic（$w = 0.3$）到达 3.14，却多掉物 **15%**（0.137）且指尖误差扩大 0.8 mm（15.6 mm）。奖励归一化与独立价值函数两者共同促成了更稳的权衡。

## 优势与局限

**优势。** SAID 将接口设计锚定在经过实证验证的人因约束上——空手手势的角分辨率极限，从而用 273k 参数的结构化解码器与点云 RL 控制器搭建起清晰高效的共享自主架构。整套 Sim-to-Real 工程细节环环相扣：为接管瞬间专门合成“挤压紧握”初始抓取、把 40% 真实遥操作配对目标混入训练以容忍 $g_{\text{hand}}$ 与 $\bar{c}_t$ 的偏差、用滞后自适应滑动目标把位姿教师无缝转译为速度学生，以及拟合真实 D405 块状缺洞噪声模型，都精准命中了真机落地的典型失效点。

**局限。** 如作者坦陈，**学生蒸馏仍是整条链路的主要瓶颈**：缺少精确物体位姿与接触力观测使点云学生仍明显落后于特权教师，引入可 Sim-to-Real 迁移的触觉传感是缩小差距的关键方向。其次，当前 10 动作词汇表只覆盖刚性紧凑物体与杆状物，尚未涵盖**带关节的铰接工具**（如钳子、剪刀的开合）及柔性物体。第三，Intent Decoder 目前仅看手套运动而不看手内物体上下文，在非指令手指活动期间仍有 7.5 次/分钟的误触发，且训练与评测基于单一操作员的手势习惯，跨操作员泛化尚待验证。此外，目前用键盘空格键切换开关，在双手遥操作场景下仍需改为脚踏板或自动触发机制。

## 启发与思考

1. **遥操作接口应匹配人类空手手势的真实信息带宽。** 强求操作员在空中比划出高分辨率连续 6D 物体轨迹超出人手表达上限（转轴间隔从 $90^\circ$ 加密到 $45^\circ$，解码准确率即从 94.2% 骤降至 58.7%）；把方向离散为正交原语词汇并保留连续速度，反而通过人在回路的组合纠偏追平了依赖特权 6D 位姿追踪的系统。
2. **用“位姿教师 + 滑动目标蒸馏出速度学生”化解训练与部署的延迟矛盾。** 位姿目标更容易设计稠密 RL 奖励，速度指令则能消去等待手势完成的交互延迟；带滞后补偿的滑动参考路径提供了一个非常通用的蒸馏桥梁。
3. **把真机切换边界显式纳入仿真训练分布。** 共享自主系统往往死在“人机交接的那一帧”：把操作员习惯性捏紧的挤压抓取加入初始化分布、把不完美重定向手姿混入训练目标，这类看似朴素的分布对齐比复杂网络结构更能决定真机成功率。

</div>

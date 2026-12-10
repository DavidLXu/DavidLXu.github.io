---
title: "[Paper Notes] Kin-Π: Physics-Normalized Policies for Zero-Shot Humanoid Control"
date: 2026-12-10
permalink: /posts/2026/12/kin-pi-paper-notes/
excerpt: "Kin-Π canonicalizes floating-base humanoids by construction via automatic LCA pelvis re-rooting, dimensionless Buckingham-Π (M, L, g) scaling, exact Z2^N hinge-axis sign symmetry, and a 3.25M kinematic-tree Transformer with random joint locking and 960 Hz variable-impedance control, reaching 95.0% zero-shot no-fall completion across 12 unseen robots (16.1–171.7 kg, 12–52 DoFs) after single-GPU world-model training."
tags:
  - Paper Notes
  - Humanoid
  - Whole-Body Control
  - Motion Tracking
  - Cross-Embodiment
  - Zero-Shot Generalization
  - World Models
  - Differentiable Physics
  - Impedance Control
  - Simulation
  - MuJoCo
---

<div data-lang="en" markdown="1">

## TL;DR

Zero-shot cross-embodiment humanoid tracking usually relies on brute-force procedural generation of thousands of synthetic robots across multi-GPU clusters. **Kin-Π** shows that a large fraction of the cross-robot gap stems from arbitrary URDF/MJCF conventions—physical SI units, floating-base root placement (pelvis vs. torso), hinge-axis sign flips, and variable joint counts—and eliminates all four by construction. A single **3.25M-parameter** (`13 MB`) kinematic-tree Transformer trained via differentiable per-topology MLP world models on **40 parametric humans and 6 robots in under 6 hours on one RTX 4070 (12 GiB)** transfers zero-shot to **12 unseen humanoid robots** spanning **16.1–171.7 kg** (10.7× mass range) and **12–52 active DoFs** without fine-tuning or per-robot joint tables.

On a 24-clip held-out benchmark in 960 Hz MuJoCo, the base Kin-Π policy achieves **92.4% no-fall completion / 78.1% strict pose tracking** (position error $\le 0.5 L$) across all 12 unseen robots and **100% / 100%** on Unitree G1—outperforming a G1-only specialist (**95.8% / 91.7%**). Scaling training from 230 to **1,168 clean clips** (**10.8 h** on one RTX 4070) lifts 100-clip unseen-robot performance to **95.0% no-fall / 83.7% strict tracking** (**93.9% / 81.1%** on 44 agile non-walk clips and **100%, 36/36** on 30 s continuous walking). Controlled ablations link each normalization to an exact physical failure regime, while **2 hours** of noise-and-delay fine-tuning raises unseen-robot survival under combined sensor noise, pushes, and 33.3 ms command lag by **+32.5 percentage points** (39.2% → 71.7%). The author also documents a sharp failure boundary on **AgiBot X1** ($\pm 45^\circ$ canted hip-pitch axes below a rigid torso, 0/24 strict passes).

## Release and sources

**Kin-Π: Physics-Normalized Policies for Zero-Shot Humanoid Control**, by Mohamed Adjel (NaturalPad, `mohamed.adjel@naturalpad.fr`). These notes cover the public project release, benchmark figures, `v1.0.0` pretrained weights (`13 MB`, Apache 2.0), and official implementation (`Naturalpad-studio/kin-pi`; the standalone PDF preprint is marked "coming soon" at the time of writing). [Project page](https://naturalpad-studio.github.io/kin-pi/) · [Code & Weights](https://github.com/Naturalpad-studio/kin-pi) · [New Embodiment Tutorial](https://github.com/Naturalpad-studio/kin-pi/blob/main/docs/new_embodiment.md)

## Motivation: eliminating arbitrary URDF conventions before learning

Public humanoid models share the same underlying bipedal mechanics—two legs supporting a floating torso under gravity—yet standard neural policies fail catastrophically when moved across manufacturers. Four file-level quirks explain much of that collapse:

1. **Floating-base root choice:** Robots like Booster T1 place the floating base at the upper torso, shifting root coordinates and inverting subtree masses relative to pelvis-rooted models.
2. **Metric scale mismatch:** Raw SI positions, velocities, inertias, stiffnesses, and torque caps span orders of magnitude between a 16.1 kg Berkeley Humanoid ($L = 0.57\text{ m}$) and a 171.7 kg Atlas ($L = 0.94\text{ m}$).
3. **Arbitrary joint-axis signs:** Two URDFs can describe identical sagittal flexion with opposite unit vectors $+\mathbf{a}_i$ and $-\mathbf{a}_i$, causing sign-sensitive policies to drive reversed joints into instant collapse.
4. **Heterogeneous DoF layouts:** Active body joint counts vary from 12 (leg-only bipeds) to 52 (anatomical human models), preventing fixed-width MLP observation/action vectors from transferring cleanly.

Kin-Π removes all four ambiguities analytically at the policy boundary so the network devotes its 3.25M parameters to shared bipedal dynamics.

```mermaid
flowchart TD
    A["Arbitrary Floating-Base Humanoid MJCF / URDF (12–52 DoFs, 16–172 kg)"] --> B["1. Automatic LCA Pelvis Re-Rooting: pelvis = LCA(foot_L, foot_R), flip torso-pelvis edges, recompute m_sub & I_eff"]
    B --> C["2. Buckingham-Pi (M, L, g) Scaling: r/L, v/sqrt(gL), qdot*sqrt(L/g), log(I/ML^2), log(kp/MgL), log(tau/MgL)"]
    C --> D["3. Exact Z_2^N Sign-Invariant Lift: a_i x a_i (6D), q_i*a_i, qdot_i*T*a_i, q_span, q_mid*a_i (0.00 rad flip error)"]
    D --> E["4. 4-Layer Kinematic-Tree Transformer (3.25M, d=256, 4 heads, SwiGLU, RMSNorm, 6 tree relations, d <= 12)"]
    E --> F["Training Only: Random Upper-Body Joint Locking + Parent Bypass + Per-Topology MLP World Models (BPTT, H=32)"]
    E --> G["5. Sign-Equivariant Projection: a_pos,i = c*tanh(<v_i, a_i>/c) + Variable Impedance a_imp -> (log m_kp, log zeta)"]
    G --> H["30 Hz Policy -> 960 Hz MuJoCo Servo (32 substeps, gravity feedforward u_g/k_p, 50 ms gain lag)"]
```

## Core method

### 1. Automatic LCA pelvis re-rooting

At load time—without editing XML files—Kin-Π identifies the lowest floor-collidable left and right foot bodies (`foot_L`, `foot_R`), finds their **least common ancestor** $\text{pelvis} = \mathrm{LCA}(\text{foot}_L, \text{foot}_R)$, reverses parent–child edges along the torso-to-pelvis chain when the native floating base sits on the trunk (such as Booster T1), and recomputes downstream subtree masses $m_{\text{sub}, i}$ and effective joint inertias $I_{\text{eff}, i}$ under the canonical pelvis root.

### 2. Dimensionless Buckingham-Π $(M, L, g)$ normalization

Every embodiment is expressed in its own fundamental units: total mass $M$, standing pelvis height $L$, and gravity $g = 9.81\text{ m/s}^2$, defining characteristic pendulum period $T = \sqrt{L/g}$ and velocity $V = \sqrt{gL}$. Measuring all kinematics and dynamics in $(M, L, g)$ aligns small and heavy humanoids at matched Froude numbers:

| Physical Quantity | SI Units | Normalized Policy Input |
| --- | --- | --- |
| Joint & CoM offsets ($r_i, c_i$) | $\text{m}$ | $r_i / L,\; c_i / L$ |
| Linear & joint velocities ($v, \dot{q}_i$) | $\text{m/s},\; \text{rad/s}$ | $v / \sqrt{gL},\; \dot{q}_i \sqrt{L/g}$ |
| Downstream subtree mass ($m_{\text{sub},i}$) | $\text{kg}$ | $\log(m_{\text{sub},i} / M)$ |
| Effective inertia ($I_{\text{eff},i}$) | $\text{kg}\cdot\text{m}^2$ | $\log(I_{\text{eff},i} / ML^2)$ |
| Rotor armature inertia ($J_{\text{arm},i}$) | $\text{kg}\cdot\text{m}^2$ | $\log(1 + 10^3 J_{\text{arm},i} / ML^2)$ |
| Baked PD stiffness ($k_{p0,i}$) & torque limit ($\tau_{\max,i}$) | $\text{N}\cdot\text{m/rad},\; \text{N}\cdot\text{m}$ | $\log(k_{p0,i} / MgL),\; \log(\tau_{\max,i} / MgL)$ |

Reference motion retargeting (`scripts/retarget.py`) applies the same dimensional scaling automatically: clip time scales by Froude ratio $\sqrt{L_{\text{robot}} / L_{\text{human}}}$ and root translation scales by $L_{\text{robot}} / L_{\text{human}}$, removing manual joint-mapping tables.

### 3. Exact $\mathbb{Z}_2^N$ joint-axis sign symmetry

To guarantee invariance to arbitrary per-joint hinge flips $\sigma_i \in \{-1, +1\}$ with zero discontinuities across $S^2$ (even on oblique axes), Kin-Π lifts every signed scalar quantity into 3D root-frame vectors by multiplying by the joint's pelvis-frame unit axis $\mathbf{a}_i$:

- **Axis & range representation (`25-D`):** The undirected axis line enters via the symmetric outer product $\mathbf{a}_i \otimes \mathbf{a}_i$ (6 unique entries: $a_x^2, a_y^2, a_z^2, a_x a_y, a_x a_z, a_y a_z$), combined with 15 unsigned physical/inertia scalars, range span $q_{\text{hi},i} - q_{\text{lo},i}$, and signed midpoint $\frac{1}{2}(q_{\text{lo},i} + q_{\text{hi},i})\mathbf{a}_i$.
- **Proprioception & future goals:** Joint angle, angular rate, and $k_{\text{goal}} = 10$ future reference frames enter as $q_i \mathbf{a}_i$, $\dot{q}_i T \mathbf{a}_i$, $(q_{\text{ref},i} - q_i)\mathbf{a}_i$, and $\dot{q}_{\text{ref},i} T \mathbf{a}_i$, alongside 3D relative link positions/velocities and unnormalized impedance log-gain states $(\log m_{k_p}, \log \zeta)$.

Under any simultaneous flip $(\mathbf{a}_i, q_i, \dot{q}_i, q_{\text{lo},i}, q_{\text{hi},i}) \mapsto (-\mathbf{a}_i, -q_i, -\dot{q}_i, -q_{\text{hi},i}, -q_{\text{lo},i})$, every product satisfies $(\sigma_i q_i)(\sigma_i \mathbf{a}_i) = q_i \mathbf{a}_i$, leaving all token features strictly identical (`0.00 rad` discrepancy verified by unit tests, with zero sign-flip data augmentation). To recover a sign-equivariant scalar action, the policy predicts a 3D target vector $\mathbf{v}_i \in \mathbb{R}^3$ per joint and projects it onto $\mathbf{a}_i$:

$$
a_{\text{pos}, i} = c \tanh\!\left(\frac{\langle \mathbf{v}_i, \mathbf{a}_i \rangle}{c}\right).
$$

Smooth $\tanh$ bounding replaces hard clipping so imagination backpropagation never hits a zero-gradient wall.

### 4. Kinematic-tree Transformer, random joint locking, and 960 Hz variable impedance

The shared policy (`KinTreePolicy`, **3.25M parameters**, `d = 256`, `4` heads, `4` pre-RMSNorm layers, SwiGLU FFN width `640`) processes a variable-length token sequence consisting of **1 root token** (23-D proprioception + L/R foot box extents + 10-frame root goals) and **$N_J$ active hinge tokens** (`10–52` DoFs), with zero robot IDs. Standardized token inputs are clamped to `[-5, 5]` to prevent extreme out-of-distribution robot parameters from exploding early activations, while the already $O(1)$ impedance log-gain states bypass standardization.

Each attention head adds Graphormer-style learned structural biases indexed by shortest-path kinematic hop distance ($0\dots 12$) and **6 pelvis-rooted topological relations** (`self`, `root-joint`, `ancestor`, `descendant`, `same-branch`, `cross-branch`). During training (`lock_frac = 0.35` on multi-robot rigs), random subsets of upper-body joints are locked, masked out of attention keys (`-inf`), and bypassed onto their nearest active parent so a single checkpoint smoothly handles 12-DoF bipeds, no-waist/no-wrist variants, and 52-DoF humans.

The policy runs at **30 Hz** (`DT = 1/30 s`) and drives a **960 Hz** MuJoCo `implicitfast` servo (**32 substeps per control step**) combining position targets with gravity feedforward and variable impedance (building on ImpedanceMimic):

$$
q_{\text{sp}, i} = q_{\text{ref}, i} + \alpha_i a_{\text{pos}, i} + \frac{u_{g, i}}{k_{p, i}}, \qquad a_{\text{imp}, i} = \tanh(g(h_i)) \mapsto (\log m_{k_p, i},\; \log \zeta_i).
$$

On leg and lumbar joints, the impedance head modulates stiffness multiplier $m_{k_p} \in [0.4, 2.5]$ and universal dimensionless damping ratio $\zeta \in [0.30, 1.80]$ (centered at $\zeta = 1.0$, mapped to $k_p = k_{p0} m_{k_p}$ and $k_d = k_{d0}(\zeta/\zeta_0)\sqrt{m_{k_p}}$), filtered through a first-order **50 ms** lag and ramped linearly in log-space across the 32 substeps.

### 5. Single-GPU differentiable world-model training

Following SuperMimic's model-based training paradigm, Kin-Π pairs the shared Transformer policy with **per-topology 3-layer MLP world models** (`[1536, 1536, 1536]` per robot rig, `wm_k = 8`-step autoregressive rollouts with exact `33/64` 32-substep semi-implicit Euler integration and foot ground-reaction-force / CoP heads) and auxiliary critics (`[512, 512, 256]`). World models and critics exist *only* during training and are discarded at deployment.

Training runs batched **MuJoCo-Warp** collection (`224` parallel worlds per robot rig) interleaved with **32-step imagination BPTT** (`imag_batch = 2048`, `600` world-model warm-up iterations, `4,500` total iterations, Muon optimizer on Transformer 2D hidden weights and AdamW on stems/heads, policy EMA `0.992`). Each robot rig samples `256` lightweight physics variants (`pi_aug`: perturbing mass shares, CoM offsets, $k_p$, $\tau_{\max}$, rotor armatures, and Froude scales `[0.85, 1.0, 1.15]`). Because analytical normalizations remove most cross-morphology variance and world-model gradients replace sample-heavy PPO, the base multi-embodiment policy trains on **40 humans + 6 robots (230 clips) in under 6 hours on a single 12 GiB RTX 4070**.

## Experiments and main results

### 1. Embodiment cohorts and evaluation protocol

Training uses **40 parametric humans** (`24.8–112.1 kg`, 52 DoF) plus **6 robots**: Unitree G1 (`33.3 kg`, 29 DoF), Fourier N1 (`39.7 kg`, 23 DoF), Unitree H1 (`51.4 kg`, 19 DoF), Unitree H1-2 (`67.0 kg`, 27 DoF), Apptronik Apollo (`80.9 kg`, 32 DoF), and PAL Talos (`94.0 kg`, 32 DoF).

Zero-shot evaluation tests **12 unseen humanoid robots** across a 10.7× mass span and 12–32 DoFs—Berkeley Humanoid (`16.1 kg`, 12 DoF, $L=0.57\text{ m}$), Unitree R1 (`28.9 kg`, 24 DoF), Booster T1 (`31.6 kg`, 23 DoF, torso-rooted), G1 No-Waist (`33.3 kg`, 26 DoF), G1 No-Wrist (`33.3 kg`, 23 DoF), EngineAI PM01 (`40.9 kg`, 24 DoF), AgiBot X2 (`44.8 kg`, 31 DoF), Fourier GR1T2 (`54.0 kg`, 32 DoF), PND Adam Lite (`58.2 kg`, 25 DoF), TienKung (`61.8 kg`, 20 DoF), SkeletonTorque (`86.6 kg`, 23 DoF), and Atlas (`171.7 kg`, 27 DoF, $L=0.94\text{ m}$)—plus **9 unseen humans**. All rollouts run closed-loop in 960 Hz MuJoCo; **Strict** tracking requires completing the clip without falling while keeping pose position error $\le 0.5 L$.

### 2. 24-clip held-out benchmark and controlled ablations

Every row below uses identical base training budgets (230 clips, 4,500 iterations, one RTX 4070). Cells report **No-Fall % / Strict % / Mean Error (cm)**:

| Model / Ablation | **12 Unseen Robots** | Unseen Humans (9) | Seen Robots (6) | Unitree G1 |
| --- | ---: | ---: | ---: | ---: |
| **Kin-Π (Full Policy)** | **92.4 / 78.1 / 11.24** | **99.1 / 92.6** / 8.02 | 97.9 / 88.9 / 7.94 | **100.0 / 100.0** / 5.16 |
| Without Buckingham-Π (raw metric) | 88.9 / 74.0 / 13.31 | **99.1** / 90.3 / 8.27 | **99.3 / 89.6** / 8.48 | **100.0** / 95.8 / 5.43 |
| Without tree bias & joint locking | 85.4 / 70.1 / 14.68 | 98.6 / 91.7 / **7.43** | 97.9 / **89.6 / 7.41** | **100.0** / 95.8 / 5.14 |
| Without $\mathbb{Z}_2^N$ sign symmetry | 77.8 / 60.1 / 15.42 | **99.1** / 85.2 / 10.72 | **99.3** / 84.0 / 8.46 | **100.0** / 83.3 / 5.81 |
| Human-Only (0 training robots) | 58.7 / 44.4 / 22.46 | 98.6 / 89.4 / 7.97 | 25.0 / 20.8 / 24.77 | 95.8 / 83.3 / 9.23 |
| G1-Specialist (Unitree G1 only) | 31.2 / 24.7 / 19.55 | 3.2 / 0.0 / 25.44 | 19.4 / 17.4 / 27.66 | 95.8 / 91.7 / **4.98** |
| Zero-Action PD (open-loop) | 0.0 / 0.0 / 21.37 | 0.0 / 0.0 / 24.13 | 0.0 / 0.0 / 23.05 | 0.0 / 0.0 / 20.03 |

Per-robot strict pass counts (Figure 3, Unseen-8 new-manufacturer cohort where Kin-Π reaches **89.6% no-fall / 73.4% strict**) isolate each component's exact physical responsibility:

- **Buckingham-Π protects mass extremes:** Removing dimensionless scaling drops unseen-12 strict tracking by 4.1 pp and hits lightweight 16.1 kg Berkeley Humanoid hardest (strict passes drop **15 → 8 / 24**, and 171.7 kg Atlas slips **17 → 16 / 24**).
- **Tree bias + joint locking protects low-DoF topologies:** Removing them collapses 12-DoF Berkeley Humanoid from **15 → 2 / 24** strict passes and drops unseen-8 strict tracking from **73.4% → 64.1%**.
- **$\mathbb{Z}_2^N$ sign symmetry prevents catastrophic axis-flip collapse:** Removing it wipes out reversed-axis SkeletonTorque (**21 → 0 / 24**) and Atlas (**17 → 0 / 24**), cutting unseen-12 strict tracking by **18.0 pp** (78.1% → 60.1%).
- **LCA pelvis re-rooting fixes torso-rooted models:** Disabling re-rooting drops Booster T1 from **83.3% / 70.8% (9.5 cm)** to **66.7% / 62.5% (14.4 cm)**.
- **Multi-robot co-training beats specialists and human-only models:** Training on 40 humans alone reaches only **44.4%** strict unseen-robot tracking (20/24 on human-like SkeletonTorque, dropping to 3–5/24 on compact robots). Conversely, co-training across 40 humans + 6 robots gives Kin-Π **100% / 100%** on Unitree G1, outperforming a dedicated G1-only specialist (**95.8% / 91.7%**).

### 3. Corpus scaling and agile long-horizon generalization

Scaling the training set from 230 to **1,168 clean clips** (**10.8 h** on one RTX 4070) yields the default `kinpi_scaled.pt` checkpoint:

- **100 held-out clips across 12 unseen robots:** **95.0% no-fall / 83.7% strict tracking** (up from 92.8% / 78.6% for the 230-clip base policy).
- **44 agile non-walk clips** (running, fast sprints, turns, deep squats, stairs, warrior lunges, jumps) across 12 unseen robots: **93.9% no-fall / 81.1% strict tracking**.
- **30 s continuous walking:** **100% (36 / 36)** completion across unseen humanoids at **97.2% strict pose tracking** with minimal horizontal drift.

### 4. Sim-to-real stress testing (Figure 4) and known failure boundary

Stress tests on **5 unseen-brand robots (U5)** plus 4 reference bodies (**All-9**) sweep sensor noise (`0–3×`), 960 Hz command delay (`0–33.3 ms`), horizontal push impulses (`0–1.0 m/s`), and combined stress:

- **Latency dominates degradation:** Unseen-robot completion stays resilient to noise and moderate pushes, then falls from **91.7%** clean to **49.2%** at 33.3 ms delay and **39.2%** under combined stress.
- **Two-hour Sim2Real fine-tuning (`kinpi_sim2real.pt`):** Adding 2 hours of randomized sensor noise and command-lag fine-tuning raises U5 completion by **+19.2 pp** at 20 ms delay and **+32.5 pp** under combined 33.3 ms stress (**39.2% → 71.7%** on U5; **83.8%** on All-9), while keeping **100%** on 30 s walking and **95.4% no-fall / 82.0% strict** on the 100-clip unseen-12 suite. Clean 100-clip mean error rises modestly (**11.0 → 12.6 cm**), while lightweight 16.1 kg Berkeley Humanoid remains difficult (**29.2%**) under combined 33.3 ms lag.
- **Documented failure boundary (`AgiBot X1`):** Across every trained variant, AgiBot X1 (`36 kg`, 12 DoF) scores **0 / 24** strict passes because its $\pm 45^\circ$ canted hip-pitch axes sit below a rigid torso, violating the orthogonal sagittal/coronal hip kinematics shared by the training distribution.

## Strengths and limitations

**Strengths.** Kin-Π demonstrates how far exact physical inductive biases can compress compute: a **3.25M-parameter (`13 MB`)** model trained in **< 6–10.8 hours on a single consumer RTX 4070** achieves 95% zero-shot survival across a 10.7× mass span of unseen humanoids. Every design choice is backed by both unit-tested mathematical invariants (`0.00 rad` $\mathbb{Z}_2^N$ equivariance) and surgical per-robot ablations that map each normalization to a specific failure mode. Releasing complete Apache 2.0 training/retargeting/preparation code plus three `13 MB` checkpoints makes cross-embodiment experimentation immediately reproducible.

**Limitations.** First, all evaluations so far are conducted in **MuJoCo simulation**; physical real-robot deployment remains future work, and the author candidly highlights command latency (33.3 ms lag on lightweight 16.1 kg robots like Berkeley Humanoid) as an open bottleneck requiring delay conditioning and action history. Second, the $\mathbb{Z}_2^N$ formulation handles arbitrary sign flips while still struggling with non-orthogonal kinematic coupling such as **AgiBot X1's $\pm 45^\circ$ canted hip axes** (0/24). Third, Kin-Π focuses on pure whole-body motion tracking without dexterous hands or external object-contact manipulation, and the accompanying full technical manuscript is still pending release (limiting visibility into exact training-clip curation and wall-clock comparisons against PPO baselines).

## Takeaways for research and practice

1. **Canonicalize physical invariances in math before scaling morphology randomization.** Removing root-link, SI-scale, and hinge-sign ambiguities by construction delivers stronger zero-shot cross-embodiment transfer from 40 humans + 6 robots on one RTX 4070 than scaling brute-force synthetic robot zoos.
2. **Use continuous $\mathbf{a}_i \otimes \mathbf{a}_i$ + vector-projection heads for hinge-sign equivariance.** Multiplying signed joint scalars by the unit axis $\mathbf{a}_i$ and projecting a 3D policy head via $\langle \mathbf{v}_i, \mathbf{a}_i \rangle$ guarantees exact `0.00 rad` flip equivariance with zero discontinuities at oblique axes and zero sign-flip augmentation overhead.
3. **Keep world models per-topology and discard them at deployment.** Pairing a morphology-agnostic Transformer policy with lightweight per-rig MLP world models gets SuperMimic-level BPTT sample efficiency without forcing one dynamics network to generalize across disparate contact meshes.
4. **Add latency randomization early if targeting lightweight humanoids.** Even when noise and push robustness hold up cleanly, 20–33 ms command delay severely hurts low-inertia bipeds; 2 hours of delay-randomized fine-tuning recovers +32.5 pp under combined stress, and explicit action history / delay conditioning is an immediate lever for real hardware.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

面向未见人形机器人的零样本跨形态全身运动跟踪，主流路线往往依赖多卡集群暴力生成数千个随机合成机器人。**Kin-Π** 指出，跨机器人泛化鸿沟的很大一部分源自 URDF/MJCF 文件中的人为约定——物理量纲、浮动基座挂点（骨盆还是躯干）、铰链轴正负号以及自由度数量——并通过架构级精确物理归一化将这四类歧义一并消除。仅需在 **单张 RTX 4070（12 GiB）上耗时不到 6 小时**，利用可微世界模型在 **40 个参数化人体与 6 款机器人** 上联合训练单个 **3.25M 参数（13 MB）** 的运动学树 Transformer，即可零样本迁移至 **12 款未见人形机器人**（覆盖 **16.1–171.7 kg** 共 10.7 倍质量跨度与 **12–52 个活跃自由度**），全程无需微调或手写关节映射表。

在 960 Hz MuJoCo 闭环 24 段留出动作基准上，Kin-Π 基础策略在 12 款未见机器人上取得 **92.4% 不摔倒完成率 / 78.1% 严格姿态跟踪率**（位置误差 $\le 0.5 L$），在 Unitree G1 上达到 **100% / 100%**（反超 G1 单体专家的 **95.8% / 91.7%**）。将训练数据从 230 段扩展至 **1,168 段干净动作**（单卡 RTX 4070 耗时 **10.8 小时**）后，12 款未见机器人在 100 段留出动作上的表现升至 **95.0% 不摔倒 / 83.7% 严格跟踪**（44 段敏捷非行走动作达 **93.9% / 81.1%**，30 秒连续行走 **36/36 全数完成**）。受控消融将每项归一化精确对应到一种物理失效模式；额外 **2 小时** 噪声与延迟微调可将 33.3 ms 指令延迟叠加噪声与推力下的未见机器人完成率提升 **+32.5 个百分点**（39.2% → 71.7%）。同时，作者坦诚记录了 **AgiBot X1**（刚性躯干下方带 $\pm 45^\circ$ 倾角髋俯仰轴，0/24）作为已知失效边界。

## 发布信息与资料来源

**Kin-Π: Physics-Normalized Policies for Zero-Shot Humanoid Control**，作者 Mohamed Adjel（NaturalPad，`mohamed.adjel@naturalpad.fr`）。本笔记依据官方项目主页、公开实验图表、`v1.0.0` 预训练权重（13 MB，Apache 2.0 协议）以及官方开源代码仓库（`Naturalpad-studio/kin-pi`）整理（撰写时独立 PDF 预印本标注为 coming soon）。[项目主页](https://naturalpad-studio.github.io/kin-pi/) · [代码与权重](https://github.com/Naturalpad-studio/kin-pi) · [新机器人接入教程](https://github.com/Naturalpad-studio/kin-pi/blob/main/docs/new_embodiment.md)

## 动机：在学习之前先消除 URDF 的人为歧义

市面上的双足人形机器人遵循同一套重力下的双足动力学规律，但标准神经网络策略跨品牌迁移时往往瞬间崩溃。四类与物理本质无关的建模差异是主要诱因：

1. **浮动基座挂点不统一：** 部分模型（如 Booster T1）把浮动基座设在上躯干，导致根节点轨迹偏移、下游子树质量分布反转。
2. **公制量纲跨度悬殊：** 16.1 kg 的 Berkeley Humanoid（骨盆高 $L=0.57\text{ m}$）与 171.7 kg 的 Atlas（$L=0.94\text{ m}$）在位置、速度、转动惯量、刚度与力矩上限上相差一到两个数量级。
3. **铰链轴方向正负号任意：** 同一矢状面屈伸运动在不同 URDF 中可能分别定义为 $+\mathbf{a}_i$ 与 $-\mathbf{a}_i$，轴号反转直接导致常规策略反向发力摔倒。
4. **关节数量与拓扑异构：** 活跃自由度从纯双腿 12 DoF 跨越到人体骨架 52 DoF，定长 MLP 观测与动作向量难以统一表征。

Kin-Π 在策略入口处以解析方式消除这四类歧义，让 3.25M 参数全部专注于跨形态共享的双足控制规律。

```mermaid
flowchart TD
    A["任意浮动基座人形 MJCF / URDF（12–52 DoF，16–172 kg）"] --> B["1. 自动 LCA 骨盆重定根：pelvis = LCA(foot_L, foot_R)，翻转躯干-骨盆边，重算 m_sub 与 I_eff"]
    B --> C["2. Buckingham-Pi (M, L, g) 无量纲化：r/L, v/sqrt(gL), qdot*sqrt(L/g), log(I/ML^2), log(kp/MgL), log(tau/MgL)"]
    C --> D["3. 精确 Z_2^N 轴号不变提升：a_i x a_i (6D), q_i*a_i, qdot_i*T*a_i, q_span, q_mid*a_i（翻转误差 0.00 rad）"]
    D --> E["4. 4 层运动学树 Transformer（3.25M，d=256，4 头，SwiGLU，RMSNorm，6 类树关系，跳数 <= 12）"]
    E --> F["仅训练阶段：随机锁死上身关节 + 父节点旁路 + 分拓扑 MLP 世界模型（想象 BPTT，H=32）"]
    E --> G["5. 轴号等变投影：a_pos,i = c*tanh(<v_i, a_i>/c) + 可变阻抗头 a_imp -> (log m_kp, log zeta)"]
    G --> H["30 Hz 策略 -> 960 Hz MuJoCo 伺服（32 子步，重力前馈 u_g/k_p，50 ms 增益一阶滞后）"]
```

## 核心方法

### 1. 自动 LCA 骨盆重定根

加载任意机器人模型时（无需改动原 XML），Kin-Π 自动检测可与地面碰撞的最低左右脚刚体（`foot_L`、`foot_R`），求其**最近公共祖先（LCA）** $\text{pelvis} = \mathrm{LCA}(\text{foot}_L, \text{foot}_R)$。若原生浮动基座位于躯干（如 Booster T1），则在内存中自动反转躯干至骨盆路径上的父子边，并重新计算每个关节的下游子树质量 $m_{\text{sub},i}$ 与有效惯量 $I_{\text{eff},i}$。

### 2. Buckingham-Π $(M, L, g)$ 无量纲物理归一化

以每台机器人自身的总质量 $M$、站立骨盆高度 $L$ 与重力加速度 $g = 9.81\text{ m/s}^2$ 为基本单位，导出特征摆动周期 $T = \sqrt{L/g}$ 与特征速度 $V = \sqrt{gL}$，使 16.1 kg 到 171.7 kg 的机器人在相同弗劳德数（Froude number）下对齐：

| 物理量 | SI 单位 | 归一化后的策略输入 |
| --- | --- | --- |
| 关节与质心偏置（$r_i, c_i$） | $\text{m}$ | $r_i / L,\; c_i / L$ |
| 线速度与关节角速度（$v, \dot{q}_i$） | $\text{m/s},\; \text{rad/s}$ | $v / \sqrt{gL},\; \dot{q}_i \sqrt{L/g}$ |
| 下游子树质量（$m_{\text{sub},i}$） | $\text{kg}$ | $\log(m_{\text{sub},i} / M)$ |
| 有效惯量（$I_{\text{eff},i}$） | $\text{kg}\cdot\text{m}^2$ | $\log(I_{\text{eff},i} / ML^2)$ |
| 转子电枢惯量（$J_{\text{arm},i}$） | $\text{kg}\cdot\text{m}^2$ | $\log(1 + 10^3 J_{\text{arm},i} / ML^2)$ |
| 标称 PD 刚度（$k_{p0,i}$）与力矩上限（$\tau_{\max,i}$） | $\text{N}\cdot\text{m/rad},\; \text{N}\cdot\text{m}$ | $\log(k_{p0,i} / MgL),\; \log(\tau_{\max,i} / MgL)$ |

配套动作重定向脚本（`scripts/retarget.py`）同步遵循弗劳德时间缩放（时间乘 $\sqrt{L_{\text{robot}} / L_{\text{human}}}$，根部平移乘 $L_{\text{robot}} / L_{\text{human}}$），免除逐机器人手写关节对照表。

### 3. 精确 $\mathbb{Z}_2^N$ 铰链轴正负号对称性

为对任意单关节轴号翻转 $\sigma_i \in \{-1, +1\}$ 保持严格不变且在球面 $S^2$ 上处处连续（兼容斜轴），Kin-Π 将所有带符号标量乘以该关节在骨盆坐标系下的单位轴向量 $\mathbf{a}_i$，提升至三维向量表示：

- **轴线与限位特征（25 维）：** 无向轴线由对称外积 $\mathbf{a}_i \otimes \mathbf{a}_i$ 的 6 个独立分量（$a_x^2, a_y^2, a_z^2, a_x a_y, a_x a_z, a_y a_z$）表达，拼接 15 维无符号物理/惯量特征、限位跨度 $q_{\text{hi},i} - q_{\text{lo},i}$ 以及带符号中点向量 $\frac{1}{2}(q_{\text{lo},i} + q_{\text{hi},i})\mathbf{a}_i$。
- **本体感知与未来参考目标：** 关节角、角速度与未来 $k_{\text{goal}}=10$ 帧参考轨迹映射为 $q_i \mathbf{a}_i$、$\dot{q}_i T \mathbf{a}_i$、$(q_{\text{ref},i} - q_i)\mathbf{a}_i$ 与 $\dot{q}_{\text{ref},i} T \mathbf{a}_i$，并拼接三维连杆相对位姿/速度及未经标准化的对数阻抗状态 $(\log m_{k_p}, \log \zeta)$。

当任意关节执行翻转 $(\mathbf{a}_i, q_i, \dot{q}_i, q_{\text{lo},i}, q_{\text{hi},i}) \mapsto (-\mathbf{a}_i, -q_i, -\dot{q}_i, -q_{\text{hi},i}, -q_{\text{lo},i})$ 时，所有乘积满足 $(\sigma_i q_i)(\sigma_i \mathbf{a}_i) = q_i \mathbf{a}_i$，输入特征严格恒等（单元测试验证翻转偏差 `0.00 rad`，零需轴号翻转数据增强）。输出端为每个关节预测三维目标向量 $\mathbf{v}_i \in \mathbb{R}^3$，再向原轴向 $\mathbf{a}_i$ 投影还原等变标量动作：

$$
a_{\text{pos}, i} = c \tanh\!\left(\frac{\langle \mathbf{v}_i, \mathbf{a}_i \rangle}{c}\right).
$$

平滑 $\tanh$ 限幅避免了硬截断在世界模型想象反向传播中产生零梯度死区。

### 4. 运动学树 Transformer、随机锁死关节与 960 Hz 可变阻抗伺服

共享策略网络（`KinTreePolicy`，**3.25M 参数**，`d=256`、`4` 注意力头、`4` 层 pre-RMSNorm + 宽 `640` SwiGLU FFN）接收由 **1 个根 Token**（23 维根部本体 + 左右脚包围盒 + 10 帧根目标）和 **$N_J$ 个活跃关节 Token**（10–52 DoF）构成的变长序列，全程不含机器人 ID。标准化后的特征被裁剪至 `[-5, 5]` 以防未见机器人的极端参数引发首层激活爆炸，而天然处于 $O(1)$ 量级的阻抗对数状态保持原值输入。

每层注意力注入 Graphormer 风格的可学习树结构偏置，由最短树跳数（$0\dots 12$）与 **6 类以骨盆为根的拓扑关系**（`self`、`root-joint`、`ancestor`、`descendant`、`same-branch`、`cross-branch`）共同索引。训练期间（多机器人配置 `lock_frac = 0.35`），系统随机锁死上身部分关节、将其从注意力键中屏蔽（`-inf`），并把连接关系旁路至最近的活跃父节点，使单一权重无缝覆盖 12 DoF 双腿构型、无腰/无腕变体乃至 52 DoF 完整人体。

策略以 **30 Hz**（`DT = 1/30 s`）推理，驱动 **960 Hz** MuJoCo `implicitfast` 物理伺服（每控制步 32 个子步），融合重力前馈与可变阻抗控制（借鉴 ImpedanceMimic）：

$$
q_{\text{sp}, i} = q_{\text{ref}, i} + \alpha_i a_{\text{pos}, i} + \frac{u_{g, i}}{k_{p, i}}, \qquad a_{\text{imp}, i} = \tanh(g(h_i)) \mapsto (\log m_{k_p, i},\; \log \zeta_i).
$$

在双腿与腰椎关节上，阻抗头输出刚度倍率 $m_{k_p} \in [0.4, 2.5]$ 与跨形态通用的无量纲阻尼比 $\zeta \in [0.30, 1.80]$（中性动作对应临界阻尼 $\zeta = 1.0$，按 $k_p = k_{p0} m_{k_p}$、$k_d = k_{d0}(\zeta/\zeta_0)\sqrt{m_{k_p}}$ 换算），经 **50 ms** 一阶滞后滤波并在 32 个子步内沿对数空间线性插值。

### 5. 单卡可微世界模型训练

沿用 SuperMimic 的基于世界模型一阶梯度训练范式，Kin-Π 为每种训练拓扑配备独立的 **3 层 MLP 世界模型**（单机配置 `[1536, 1536, 1536]`，8 步自回归拟合，采用精确匹配 32 子步的 `33/64` 半隐式欧拉积分并联合预测足底地面反力与压力中心 CoP）及辅助 Critic（`[512, 512, 256]`）。世界模型与 Critic **仅用于训练，部署时全部丢弃**。

训练在 **MuJoCo-Warp** 中并行采集（每款机器人 `224` 个并行环境），穿插 **32 步想象 BPTT**（`imag_batch = 2048`、前 `600` 轮世界模型预热、总计 `4,500` 轮；Transformer 隐藏二维线性层用 Muon 优化器，输入/输出头用 AdamW，EMA 衰减 `0.992`）。同时每款训练机器人通过 `pi_aug` 生成 `256` 个轻量物理变体（微调质量分配、质心偏置、$k_p$、$\tau_{\max}$、转子电枢与 `[0.85, 1.0, 1.15]` 弗劳德尺度）。得益于解析归一化大幅压缩跨形态方差加上世界模型梯度的高样本效率，基础策略（40 人体 + 6 机器人，230 段动作）在 **单张 12 GiB RTX 4070 上不到 6 小时** 即可训完。

## 实验与核心结果

### 1. 机器人队列与评测设定

训练集包含 **40 个参数化人体**（`24.8–112.1 kg`，52 DoF）与 **6 款机器人**：Unitree G1（`33.3 kg`，29 DoF）、Fourier N1（`39.7 kg`，23 DoF）、Unitree H1（`51.4 kg`，19 DoF）、Unitree H1-2（`67.0 kg`，27 DoF）、Apptronik Apollo（`80.9 kg`，32 DoF）与 PAL Talos（`94.0 kg`，32 DoF）。

零样本测试涵盖 **12 款未见人形机器人**（10.7 倍质量跨度、12–32 DoF）：Berkeley Humanoid（`16.1 kg`，12 DoF，$L=0.57\text{ m}$）、Unitree R1（`28.9 kg`，24 DoF）、Booster T1（`31.6 kg`，23 DoF，躯干定根）、G1 无腰版（`33.3 kg`，26 DoF）、G1 无腕版（`33.3 kg`，23 DoF）、EngineAI PM01（`40.9 kg`，24 DoF）、AgiBot X2（`44.8 kg`，31 DoF）、Fourier GR1T2（`54.0 kg`，32 DoF）、PND Adam Lite（`58.2 kg`，25 DoF）、TienKung（`61.8 kg`，20 DoF）、SkeletonTorque（`86.6 kg`，23 DoF）与 Atlas（`171.7 kg`，27 DoF，$L=0.94\text{ m}$），外加 **9 个未见人体**。评测全部在 960 Hz MuJoCo 闭环中运行；**严格跟踪（Strict）** 要求全程不摔倒且平均位置误差 $\le 0.5 L$。

### 2. 24 段留出基准与受控消融

下表所有模型采用相同基础训练预算（230 段动作、4,500 轮、单卡 RTX 4070），单元格格式为 **不摔倒率 % / 严格跟踪率 % / 平均误差（cm）**：

| 模型 / 消融条件 | **12 款未见机器人** | 未见人体（9） | 训练已见机器人（6） | Unitree G1 |
| --- | ---: | ---: | ---: | ---: |
| **Kin-Π（完整策略）** | **92.4 / 78.1 / 11.24** | **99.1 / 92.6** / 8.02 | 97.9 / 88.9 / 7.94 | **100.0 / 100.0** / 5.16 |
| 去掉 Buckingham-Π（原始公制） | 88.9 / 74.0 / 13.31 | **99.1** / 90.3 / 8.27 | **99.3 / 89.6** / 8.48 | **100.0** / 95.8 / 5.43 |
| 去掉树偏置与随机锁关节 | 85.4 / 70.1 / 14.68 | 98.6 / 91.7 / **7.43** | 97.9 / **89.6 / 7.41** | **100.0** / 95.8 / 5.14 |
| 去掉 $\mathbb{Z}_2^N$ 轴号对称 | 77.8 / 60.1 / 15.42 | **99.1** / 85.2 / 10.72 | **99.3** / 84.0 / 8.46 | **100.0** / 83.3 / 5.81 |
| 仅人体训练（0 款机器人） | 58.7 / 44.4 / 22.46 | 98.6 / 89.4 / 7.97 | 25.0 / 20.8 / 24.77 | 95.8 / 83.3 / 9.23 |
| G1 专家（仅 Unitree G1） | 31.2 / 24.7 / 19.55 | 3.2 / 0.0 / 25.44 | 19.4 / 17.4 / 27.66 | 95.8 / 91.7 / **4.98** |
| 零动作 PD（开环基线） | 0.0 / 0.0 / 21.37 | 0.0 / 0.0 / 24.13 | 0.0 / 0.0 / 23.05 | 0.0 / 0.0 / 20.03 |

Figure 3 按机型拆解了 8 款全新厂商未见机器人（Unseen-8，Kin-Π 整体 **89.6% 不摔倒 / 73.4% 严格跟踪**）的 24 段严格通过数，清晰锁定了每个模块解决的具体失效边界：

- **Buckingham-Π 守护极端质量尺度：** 去掉无量纲化后，12 款未见机器人严格跟踪掉点 4.1 pp，最轻的 16.1 kg Berkeley Humanoid 严格通过数从 **15 骤降至 8 / 24**（171.7 kg Atlas 从 17 降至 16）。
- **树偏置与随机锁关节守护低自由度拓扑：** 移除后 12 DoF 的 Berkeley Humanoid 从 **15 暴跌至 2 / 24**，Unseen-8 严格跟踪从 **73.4% 跌至 64.1%**。
- **$\mathbb{Z}_2^N$ 对称杜绝轴号反转崩溃：** 移除后存在反向铰链轴的 SkeletonTorque（**21 → 0 / 24**）与 Atlas（**17 → 0 / 24**）彻底归零，12 款未见机器人严格跟踪暴跌 **18.0 pp**（78.1% → 60.1%）。
- **LCA 骨盆重定根修复躯干定根机型：** 关闭重定根后，Booster T1 从 **83.3% / 70.8%（9.5 cm）** 退化至 **66.7% / 62.5%（14.4 cm）**。
- **多形态联合训练反超单体专家与纯人体策略：** 仅用 40 个人体训练在 12 款未见机器人上严格跟踪仅 **44.4%**（仿生 SkeletonTorque 达 20/24，而紧凑型商业机器人跌至 3–5/24）；加入 6 款机器人联训后，通用策略在 Unitree G1 上实现 **100% / 100%**，反超 G1 单体专家（**95.8% / 91.7%**）。

### 3. 数据规模扩展与敏捷/长时程泛化

将训练语料从 230 段扩至 **1,168 段干净动作**（单张 RTX 4070 耗时 **10.8 小时**）得到默认发布权重 `kinpi_scaled.pt`：

- **12 款未见机器人 × 100 段留出动作：** 达到 **95.0% 不摔倒 / 83.7% 严格跟踪**（230 段基础版为 92.8% / 78.6%）。
- **44 段敏捷非行走动作**（奔跑、冲刺、急转、深蹲、上下楼梯、弓步、纵跳）：12 款未见机器人上取得 **93.9% 不摔倒 / 81.1% 严格跟踪**。
- **30 秒连续行走：** 未见人形机器人 **36 / 36（100%）** 无摔倒完成，严格跟踪率 **97.2%**，水平漂移极小。

### 4. Sim-to-Real 抗扰压测（Figure 4）与已知失效边界

作者在 **5 款未见品牌机器人（U5）** 及 4 个参考躯体（合称 **All-9**）上测试了传感器噪声（`0–3×`）、960 Hz 指令延迟（`0–33.3 ms`）、水平推力冲击（`0–1.0 m/s`）以及叠加压测：

- **指令延迟是核心瓶颈：** U5 对噪声与中等推力保持稳定，但在 33.3 ms 延迟下完成率从干净条件的 **91.7%** 跌至 **49.2%**，叠加全部扰动时跌至 **39.2%**。
- **2 小时 Sim2Real 抗扰微调（`kinpi_sim2real.pt`）：** 引入随机噪声与指令延迟微调 2 小时后，U5 在 20 ms 延迟下提升 **+19.2 pp**，在 33.3 ms 叠加压测下跃升 **+32.5 pp**（**39.2% → 71.7%**；All-9 达 **83.8%**），同时保持 30 秒行走 **100%** 与 100 段留出动作 **95.4% 不摔倒 / 82.0% 严格跟踪**。代价较为温和：干净 100 段平均误差从 **11.0 略升至 12.6 cm**，但超轻 16.1 kg 的 Berkeley Humanoid 在 33.3 ms 叠加延迟下仍仅 **29.2%**。
- **明确记录的失效边界（`AgiBot X1`）：** 全部模型变体在 AgiBot X1（`36 kg`，12 DoF）上严格通过数均为 **0 / 24**，根因是其刚性躯干下方采用 $\pm 45^\circ$ 倾斜髋俯仰轴，偏离了训练分布共有的正交矢状/冠状髋关节运动学结构。

## 优势与局限

**优势。** Kin-Π 极具说服力地证明了精确物理归纳偏置对算力需求的压缩威力：单个 **3.25M 参数（13 MB）** 网络在 **单张消费级 RTX 4070 上训练 6–10.8 小时**，即可在横跨 10.7 倍质量的 12 款未见人形机器人上取得 95% 零样本不摔倒完成率。每项归一化既有单元测试把关的数学不变量（`0.00 rad` 轴号等变），又在逐机型消融热力图中一一对应到独立失效模式；完整开源的 Apache 2.0 训练/准备/重定向代码与三份 13 MB 权重具备极高的工程复现与落地价值。

**局限。** 首先，目前全部评测均在 **MuJoCo 仿真** 中完成，尚未给出真机硬件部署结果；压测表明 33.3 ms 指令延迟对低惯量轻型双足（如 16.1 kg Berkeley Humanoid）仍是严峻瓶颈，未来需引入延迟条件与动作历史。其次，$\mathbb{Z}_2^N$ 轴号提升可精确消除 180° 反向轴歧义，却仍难以覆盖 **AgiBot X1 这类 $\pm 45^\circ$ 非正交斜轴耦合构型**（0/24）。最后，当前框架聚焦无外物交互的全身运动跟踪，且独立学术论文 PDF 尚未放出，部分数据筛选细节及与主流 PPO 基线的严格算力横评有待后续补充。

## 研究与工程实践启示

1. **先用解析归一化消除人为建模歧义，再谈大规模形态随机化。** 把根连杆位置、公制单位与铰链轴正负号在输入/输出边界彻底规范化，单张 RTX 4070 加 40 人体 + 6 机器人即可产出极强的零样本跨形态泛化能力。
2. **用连续 $\mathbf{a}_i \otimes \mathbf{a}_i$ 提升与三维投影头实现零开销轴号等变。** 将带符号关节状态乘以单位轴向量 $\mathbf{a}_i$，并在输出端通过 $\langle \mathbf{v}_i, \mathbf{a}_i \rangle$ 投影回标量，可在球面 $S^2$ 上无间断地保证 `0.00 rad` 翻转等变，彻底省去轴号翻转数据增强。
3. **训练期保留分拓扑世界模型、部署期彻底剥离。** 将跨形态共享的 Transformer 策略与轻量级单机 MLP 世界模型解耦，既能享受 SuperMimic 式一阶 BPTT 的高样本效率，又避免了单个动力学模型难以兼容不同接触网格的负担。
4. **面向轻型人形机器人真机迁移时，尽早加入延迟随机化与动作历史。** 相比传感器白噪声与中等推力，20–33 ms 通信/执行延迟对低惯量机型的破坏要剧烈得多；2 小时延迟微调即可挽回 +32.5 pp 叠加抗扰成绩，进一步引入显式延迟条件与历史帧将是上真机的关键一步。

</div>

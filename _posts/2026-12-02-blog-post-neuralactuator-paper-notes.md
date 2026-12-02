---
title: "[Paper Notes] NeuralActuator: Neural Actuation Modeling for Robot Dynamics and External Force Perception"
date: 2026-12-02
permalink: /posts/2026/12/neuralactuator-paper-notes/
excerpt: "NeuralActuator embeds a 1.44M-parameter gated Transformer inside differentiable MuJoCo/Warp simulation to predict torque surrogates from pose trajectories without torque labels, while jointly estimating sensorless 3D contact forces and motor condition across OpenManipulator-X, SO-101, and Franka Panda."
tags:
  - Paper Notes
  - Differentiable Simulation
  - Actuator Modeling
  - Force Perception
  - Robot Dynamics
  - Sim-to-Real
  - System Identification
  - Imitation Learning
  - Manipulation
  - Robot Datasets
---

<div data-lang="en" markdown="1">

## TL;DR

Differentiable physics engines model rigid bodies well while leaving low-cost servo actuators poorly captured: high gear ratios, friction, backlash, current saturation, and thermal drift break the standard linear current-to-torque map $\tau = K_t I$. **NeuralActuator** embeds a lightweight **1.44M-parameter** query-gated Transformer directly inside a differentiable simulator (**MuJoCo MJX**, plus an **NVIDIA Warp** adapter) to map a 9-step window of commands, proprioception, tracking errors, and actuator telemetry (current or load register, bus voltage, coil temperature) into four coupled outputs: (i) a **direct torque surrogate** that drives forward dynamics, (ii) a **raw 3D end-effector external force**, (iii) a **contact-probability gate** producing the gated force $\hat{f} = g \hat{f}_{\text{raw}}$ without dedicated F/T sensors at inference time, and (iv) a **per-motor condition score** distinguishing normal from mechanically restricted operation. Crucially, the torque-surrogate head requires zero ground-truth joint-torque measurements; it is supervised purely through pose-trajectory rollout losses backpropagated through differentiable simulation.

To train and evaluate the framework, the authors build a twin-arm leader–follower teleoperation rig and release the **Neural Actuation Dataset (NAD)** (**430 distinct trajectories**: 330 on a 5-DoF OpenManipulator-X and 100 on a 6-DoF SO-101, supplemented by an offline 7-DoF Franka Panda payload benchmark). On OpenManipulator-X, NeuralActuator achieves **0.12 N** average force MAE on the 100-step payload benchmark—**5.5× lower** than the best classical sensorless observer (Generalized Momentum Observer at **0.66 N**), even though classical baselines receive ground-truth robot states at every step—while cutting no-contact false-positive rates from **33–59%** down to near zero (**0.00–0.02 N**). Inference runs in **0.25 ms** (4,019 Hz at batch size 1; 10,992 Hz at batch size 32) on an RTX 5080. Few-trajectory online adaptation (**12 trajectories**, 356 s) reduces curve-level tracking error by **~44%**, Joint 3 restriction classification reaches **91.0% accuracy / 0.95 AUC-ROC**, and feeding frozen NeuralActuator force estimates into behavior cloning lifts 40-trial real-robot success from **80% to 92.5%** on pick-and-place and from **85% to 95%** on lift-and-hold by preventing >1,200 mA over-current shutdowns.

## Paper and reading version

**NeuralActuator: Neural Actuation Modeling for Robot Dynamics and External Force Perception**, by Zhiyang Dou, John U. Onyemelukwe\*, Hangxing Zhang\*, Heng Zhang, Minghao Guo, Yunsheng Tian, Michal Piotr Lipiec, Joshua Jacob, Chao Liu, Peter Yichen Chen, Yuri Ivanov, and Wojciech Matusik (MIT; Amazon Robotics). These notes cover **arXiv:2607.11734v2**, dated July 17, 2026 (v1 submitted July 13, 2026). [arXiv abstract](https://arxiv.org/abs/2607.11734) · [PDF](https://arxiv.org/pdf/2607.11734) · [HTML](https://arxiv.org/html/2607.11734) · [Project page](https://frank-zy-dou.github.io/projects/NeuralActuator/index.html)

## Problem statement: why $\tau = K_t I$ fails on low-cost servos

Industrial arms with joint torque sensors or well-calibrated direct/quasi-direct drives let inverse-dynamics residuals $\tau_{\text{ext}} = \tau_{\text{ID}} - \tau_{\text{act}}$ serve as reliable virtual force sensors. Low-cost servo manipulators—such as OpenManipulator-X (DYNAMIXEL XM430-W350-T, **353.5:1** gear ratio) and LeRobot SO-101 (STS3215 serial-bus servos)—operate in a different physical regime. High-reduction gearboxes, dry friction, hysteresis, backlash, current limits, and coil heating make effective joint-side effort strongly nonlinear and history-dependent. When the authors calibrate a linear current-to-torque slope $K_{t,j}$ per joint on OpenManipulator-X free-motion data, two joints yield **negative** unconstrained slopes, demonstrating how strongly transmission effects mask the underlying motor constant.

Prior learned actuator models (e.g., ANYmal actuator networks or residual friction identification) rely on direct torque targets from joint torque sensors or calibrated motor-current conversions. Neither signal is trustworthy on low-cost geared servos. NeuralActuator sidesteps torque supervision altogether: it predicts a history-conditioned **torque surrogate** directly from available actuator telemetry and learns that mapping end-to-end by backpropagating pose-tracking residuals through a differentiable rigid-body simulator.

```mermaid
flowchart TD
    A["9-Frame Window X_t: commands, proprioception, tracking error, telemetry (u, V, T)"] --> B["Input Projection + Learned Positional Embeddings"]
    B --> C["4x Pre-LN Transformer Blocks (d=192, 4 heads, d_ff=384) — Query-Gated MHA + GELU FFN"]
    C --> D["Temporal Mean Pooling -> h_pool"]
    D --> E["Head 1: Direct Torque Surrogate tau_pred"]
    D --> F["Head 2 & 3: Raw 3D Force f_raw & Contact Gate g -> f_hat = g * f_raw"]
    D --> G["Head 4: Per-Motor Condition Score c in [0, 1]"]
    E --> H["Differentiable Physics (MuJoCo MJX / NVIDIA Warp) — Implicit Coupling"]
    H --> I["Pose & Velocity Rollout Loss (Huber, H = 128 -> 256 -> 320) + Optional Silhouette Loss"]
    I -. "BPTT through DiffSim (no GT torque needed)" .-> C
    F --> J["Force Huber Loss + Gate BCE Loss (6-axis F/T sensor & known payloads)"]
    G --> K["Condition BCE Loss (Joint 3 mechanical restriction)"]
```

## Core method

### 1. Manipulator dynamics, direct torque surrogates, and implicit force coupling

With $f_{\text{ext}} \in \mathbb{R}^3$ defined as the environment-on-robot force at the end-effector reference point and $J_v(q)$ as the translational Jacobian, the arm dynamics satisfy:

$$
\tau_{\text{ID}} = M(q)\ddot{q} + C(q,\dot{q})\dot{q} + g(q) = \tau_{\text{act}} + \tau_{\text{ext}}, \qquad \tau_{\text{ext}} = J_v(q)^\top f_{\text{ext}}.
$$

For each actuator channel $j$, the real joint-side effort depends on the commanded position, effort-related telemetry $u_j$ (motor current on OpenManipulator-X, signed load register on SO-101, commanded torque on Franka), joint kinematics, bus voltage $V_j$, thermal state $T_j$, and recent operating history $\mathcal{H}_t$:

$$
\tau^{\text{real}}_j(t) = f_\tau\big(q^{\text{cmd}}_j(t), u_j(t), q_j(t), \dot{q}_j(t), V_j(t), T_j(t), \mathcal{H}_t\big).
$$

Two architectural choices shape how this mapping interacts with differentiable physics:

- **Direct vs. residual torque parameterization:** The authors test direct prediction $\tau^{\text{pred}}_t = g_\theta(X_t)$ against a linear-prior residual $\tau^{\text{pred}}_t = \tau_{\text{base}}(u_t) + \Delta g_\theta(X_t)$ (with $K_t = 1.3\text{ N}\cdot\text{m/A}$ on OpenManipulator-X). Because the fixed linear prior clashes with geared-servo nonlinearities, **direct prediction** wins on both OpenManipulator-X and SO-101 and is used throughout. Note that "torque surrogate" denotes generalized effort: torque on revolute arm joints, linear force on OpenManipulator-X's prismatic gripper channel, and an affine PD position-actuator control surrogate on Franka.
- **Implicit vs. explicit force coupling:** Under **implicit coupling**, only $\tau^{\text{pred}}_t$ advances the simulator ($s_{t+1} = F_t(s_t, \tau^{\text{pred}}_t)$), while $\hat{f}_{\text{ext}}$ is supervised in parallel without being injected into the physics engine. Under **explicit coupling**, $\hat{f}_{\text{ext}}$ is applied at the grasp point as an external load $J_v(q)^\top \hat{f}_{\text{ext}}$ alongside $\tau^{\text{pred}}_t$. Ablations show **implicit coupling** is consistently more accurate on both low-cost arms because explicit injection amplifies small kinematics, frame, and inertia calibration mismatches during sustained payload holds.

### 2. Multi-task Transformer with query-gated attention

At step $t$, the input sequence $X_t = (x_{t-8}, \dots, x_t) \in \mathbb{R}^{9 \times n_f}$ stacks $H_{\text{hist}}=8$ historical frames and the current frame (at ~58.8–63.5 Hz). Each normalized vector $x_t$ packs commanded targets $(q^{\text{cmd}}, q^{\text{cmd}}_g)$, proprioception $(q, \dot{q}, q_g)$, actuator telemetry $(u, V, T)$, and tracking errors $(e = q^{\text{cmd}} - q,\; e_g = q^{\text{cmd}}_g - q_g)$.

After linear projection and learned positional embeddings $H^{(0)}_{\text{enc}} = X_t W_{\text{in}} + P$, the sequence passes through **4 pre-normalized residual blocks** ($d = 192$, 4 attention heads, $d_{\text{ff}} = 384$, **1.44M total parameters**). Each attention layer applies a query-dependent sigmoid gate to the concatenated multi-head attention output before the output projection:

$$
U^{(l)} = \mathrm{LayerNorm}\big(H^{(l-1)}_{\text{enc}}\big), \qquad A^{(l)} = \Big[\mathrm{MHA}\big(U^{(l)}\big) \odot \sigma\big(U^{(l)} W^{(l)}_g\big)\Big] W^{(l)}_o,
$$

$$
Z^{(l)} = H^{(l-1)}_{\text{enc}} + A^{(l)}, \qquad H^{(l)}_{\text{enc}} = Z^{(l)} + \mathrm{FFN}^{(l)}_{\text{GELU}}\big(\mathrm{LayerNorm}(Z^{(l)})\big).
$$

Temporal mean pooling over the final normalized tokens yields $h_{\text{pool}} \in \mathbb{R}^{192}$, which feeds four SiLU MLP heads:

- **Torque surrogate:** $\tau^{\text{pred}} = \mathrm{MLP}_\tau(h_{\text{pool}}) \in \mathbb{R}^{n_m}$.
- **Decoupled contact-gated force:** A shared force feature branches into a raw 3D force $\hat{f}_{\text{raw}} \in \mathbb{R}^3$ and a scalar contact probability $g \in [0, 1]$, outputting $\hat{f} = g \hat{f}_{\text{raw}}$. During training, the binary gate target is $g^{\text{gt}} = \mathbb{I}[\|f^{\text{gt}}\|_2 > \epsilon]$ with $\epsilon = 0.01\text{ N}$, sharply suppressing free-space force noise.
- **Per-motor condition:** $c = \sigma(\mathrm{MLP}_{\text{cond}}(h_{\text{pool}})) \in [0, 1]^{n_m}$. In the OpenManipulator-X benchmark, only Joint 3 ($c_3$) is supervised ($1$ for nominal, $0$ for mechanically restricted).

### 3. Training through differentiable simulation and gripper kinematics

Training embeds NeuralActuator inside **MuJoCo MJX** (JAX JIT-compiled, 4 substeps for OpenManipulator-X, 5 for SO-101, 8 for Franka; plus an **NVIDIA Warp** `FeatherstoneIntegrator` adapter at 60 Hz with 5 substeps). For a rollout loss $\mathcal{L} = \sum_{k=1}^T \ell_k(s_k)$, reverse-mode automatic differentiation backpropagates through both physics transitions and the autoregressive history buffer:

$$
\frac{d\mathcal{L}}{d\theta} = \sum_{k=1}^T \frac{\partial \ell_k}{\partial s_k}\frac{ds_k}{d\theta}, \qquad \frac{ds_{t+1}}{d\theta} = \frac{\partial F_t}{\partial s_t}\frac{ds_t}{d\theta} + \frac{\partial F_t}{\partial \tau^{\text{pred}}_t}\frac{d g_\theta(X_t)}{d\theta}.
$$

The composite objective combines Smooth L1 (Huber) losses on arm positions, gripper slide coordinates (scaled by $\kappa_g = 1000$ to millimeters), 3D forces (with nonzero-force focal reweighting $w_{\text{focal}} = 5$, or $3$ for the F/T sensor run, and $\beta_f = 0.15$ in fine-tuning / sensor runs), auxiliary finite-difference velocity loss on SO-101/Franka, and BCE losses on the contact gate and motor condition:

$$
\mathcal{L} = \lambda_{\text{joint}}\mathcal{L}_{\text{joint}} + \lambda_{\text{grip}}\mathcal{L}_{\text{grip}} + \lambda_{\text{force}}\mathcal{L}_{\text{force}} + \lambda_{\text{gate}}\mathcal{L}_{\text{gate}} + \lambda_{\text{cond}}\mathcal{L}_{\text{cond}} + \lambda_{\text{vel}}\mathcal{L}_{\text{vel}}.
$$

A useful diagnostic for differentiable-simulation practitioners appears in **Table II**: across rollout horizons $H \in \{64, 128, 256, 320, 500\}$, simulator-input gradient norms remain $O(10^{-2})$ without exploding or vanishing, parameter-gradient cosine similarity stays $\ge 0.96$ relative to $H=128$, and $\|\nabla_\theta \mathcal{L}\|$ plateaus around $H = 256\text{--}320$. This directly motivates their **truncated rollout curriculum** ($128 \to 256 \to 320$ steps) trained with AdamW and cosine annealing (converging in ~1.5 hours on an RTX 4090 for the 80-trajectory free-motion benchmark).

Because OpenManipulator-X's rotary servo drives two symmetric prismatic jaws via a crank-slider linkage (crank radius $r$, link length $l$, crank angle $\alpha$, pin-to-jaw offset $\delta$), jaw aperture follows $a(\alpha) = 2(\sqrt{l^2 - r^2 \sin^2\alpha} + r\cos\alpha) - 2\delta$, while quasi-static gripping force satisfies $F = T\cos\beta$ and $\tau = 2Tr\sin\gamma$, highlighting why gripper force transmission is configuration-dependent.

A critical distinction separates offline evaluation from online deployment: **offline multi-step rollouts condition on the recorded telemetry sequence** (including recorded current $i_t$), whereas **online hardware deployment is strictly causal**—at each 60 Hz cycle, live proprioception and current $i_t$ produce $\hat{f}_t$ for the downstream controller before appending $x_t$ to the history buffer.

### 4. Neural Actuation Dataset (NAD)

The authors construct a leader–follower twin-arm system using two identical 5-DoF OpenManipulator-X arms (380 mm reach, 500 g payload capacity) plus a fixture-mounted 6-axis F/T sensor (3 translational force channels transformed to robot base frame), standardized payloads (100–500 g), and a time-synchronized RGB camera. Across all tasks (split 8:1:1 into train/val/test per 10-trajectory task instance), the complete NAD comprises **430 distinct trajectories** with paired videos:

- **OpenManipulator-X (330 distinct trajectories; ~94.52 min in the experimental subset):** Free motion (119,933 frames across circular motions, 5 per-motor sweeps, lean/extend, empty pick-and-place, lift-and-hold), payload-labeled tasks (88,611 frames in the 200–500 g experimental subset; 100 g also released), directional 6-axis F/T pushes/pulls along $\pm X, \pm Y, \pm Z$ paired with matched no-contact motion trajectories (74,020 frames), and mechanically restricted Joint 3 trajectories wrapped with rubber bands with/without a 200 g load (49,898 frames).
- **SO-101 (100 trajectories; 65,916 frames, 1,037.7 s at ~63.5 Hz):** Teleoperated lift-and-hold and pick-and-place across $\{0, 200, 300, 400, 500\}\text{ g}$ using STS3215 signed load registers.
- **Franka Emika Panda (offline benchmark):** Lift-and-hold across 200–600 g payloads with a 52-D feature vector (including commanded torques and motor-side states), where sparse logged setpoints are replaced offline by the smooth future-state proxy $\tilde{q}^{\text{cmd}}_t = 1.03 q^{\text{rec}}_{t+5}$.

## Experiments and main results

### 1. Rollout fidelity and sensorless external force estimation

On held-out OpenManipulator-X trajectories conditioned on recorded current, trajectory propagation stays bounded over 600 steps (~10 s): free-motion average joint MAE is **2.5°–3.6°** at 100 steps and **2.8°–3.2°** at 600 steps, with **0.2 mm** gripper slide MAE (Table III). Across force benchmarks:

- **Directional 6-axis F/T sensor (up to 9 N, Table IV):** Contact trajectories reach **0.36–0.39 N** componentwise MAE at 100 steps and **0.38–0.57 N** at 500 steps; matched no-contact trajectories stay at **0.00–0.02 N**. Payloads $\le 50\text{ g}$ ($\sim 0.5\text{ N}$) approach the platform's noise floor.
- **Payload benchmark (200–500 g, Table V):** Average force MAE is **0.12 N** (100 steps), **0.08 N** (300 steps), and **0.11 N** (600 steps). On two unseen object geometries held statically (**261 g / 2.56 N** and **226 g / 2.21 N**), the pretrained model predicts **2.80 N** and **2.40 N**.
- **Force-gauge pushing (front/top across 3 heights, Table VI):** Average componentwise force MAE is **0.08–0.10 N** from 100 to 600 steps (representative front-push contact-axis trace MAEs: 0.037 N, 0.015 N, 0.028 N in Fig. 1).

Comparing against adapted classical sensorless observers on the 100-step payload benchmark (Table VII)—where all three baselines receive **ground-truth** robot states at every step while NeuralActuator uses its own simulated rollout states—highlights the failure of linear current-to-torque modeling:

| Method | State input | Go Up & Stay (200–400 g) | Pick & Place (200–500 g) | Avg Force MAE (N) | No-contact FP rate |
| --- | --- | --- | --- | ---: | ---: |
| ID-Linear | Ground truth | 1.37 / 1.81 / 2.30 | 0.72 / 0.95 / 1.22 / 1.47 | 1.41 | 33–59% |
| ID-Friction (Stribeck + backlash) | Ground truth | 1.06 / 1.59 / 2.15 | 0.62 / 0.82 / 1.10 / 1.31 | 1.23 | 33–59% |
| Generalized Momentum Observer (GMO) | Ground truth | 0.58 / 0.66 / 1.23 | 0.33 / 0.47 / 0.63 / 0.75 | 0.66 | 33–59% |
| **NeuralActuator** | **Simulated rollout** | **0.12 / 0.20 / 0.07** | **0.24 / 0.00 / 0.19 / 0.05** | **0.12** | **~0% (0.00–0.02 N)** |

### 2. Cross-platform validation, online adaptation, and motor condition

- **SO-101 (STS3215 servos, Table X):** Evaluated on 300–500 g payloads at 500 steps, force MAE is **0.47–0.73 N** and per-joint MAE spans **1.53°–9.77°** (largest on Joint 3), showing transfer to a load-register-only low-cost platform with more unmodeled compliance.
- **Franka Emika Panda (offline benchmark, Table IX):** Across 200–600 g lift-and-hold, average 3-component force MAE is **0.34 N** at 100 steps and **0.28 N** at 500 steps (0.26–0.42 N across payloads), with vertical-only supervision ($f_z = -mg$).
- **Few-trajectory online adaptation (Table VIII, Fig. 11):** Fine-tuning a pretrained checkpoint on **12 newly collected trajectories** (7,810 frames) for 70 epochs takes **356 s** (~5.1 s/epoch) and reduces curve-level tracking error by **~44%**. At 500 steps, average J1/J2/J3/J4 MAE drops from **2.20° / 3.25° / 1.44° / 1.64°** to **1.04° / 1.58° / 1.10° / 1.35°**, while force MAE edges from 0.23 N to 0.22 N (with slightly higher no-contact drift of 0.05–0.08 N on a few reference traces).
- **Motor-condition classification (Table XI):** Wrapping rubber bands around Joint 3 increases current draw under matched position commands. On 4 held-out pick-and-place trajectories (200 g), NeuralActuator achieves **91.0% accuracy, 84.5% precision, 96.2% recall, and 0.95 AUC-ROC** at framewise granularity, versus **67.1% accuracy / 0.72 AUC-ROC** for a 20-feature Random Forest and **59.9% / 0.62** for an RBF-SVM (note the protocol asymmetry: NeuralActuator trains on 32 trajectories with 9-frame context, whereas the baselines train on 16 trajectories over 64-step windows).

### 3. Ablations, runtime, downstream BC, and visual supervision

Ablations (Tables XIV–XV) clarify each design choice:

| Design axis | Variant | OMX Joint MAE (°) | OMX Force MAE (N) | SO-101 Joint MAE (°) | SO-101 Force MAE (N) |
| --- | --- | ---: | ---: | ---: | ---: |
| Torque parameterization | **Direct** | **0.30 / 0.39** | – | **1.52** | **0.22** |
| Torque parameterization | Residual ($K_t i + \Delta g_\theta$) | 0.49 / 0.64 | – | 1.53 | 0.38 |
| Force coupling | **Implicit** | **0.88** (0.84–0.90) | **0.06** | **2.50** | **0.22** |
| Force coupling | Explicit ($J_v^\top \hat{f}_{\text{ext}}$ injected) | 1.33 (1.00–1.53) | 0.08 | 6.9 (6.35–7.34) | 0.33 |

At matched capacity (~1.14–1.44M parameters, 500-step force-sensor test set, Table XV), the gated **Transformer** achieves **0.23 N** force MAE—nearly halving **LSTM (0.41 N)**, **MLP (0.47 N)**, and **GRU (0.49 N)**—while leading or tying on 4 of 6 metrics (GRU slightly edges out J2/J3 angle MAE at 2.08°/1.68° vs. 3.31°/2.01°). Runtime on RTX 5080 (Table XII) is **0.25 ms mean / 0.31 ms P95** latency, **5.46M FLOPs**, **5.50 MiB** FP32 weights, and **4,019 Hz** ($b=1$) / **10,992 Hz** ($b=32$) throughput—far above the 60 Hz hardware loop.

For **force-aware behavior cloning** (Table XIII, Appendix F), identical 4-layer Transformer policies ($d=128$, 4 heads) receive an 8-step history of joint positions and gripper aperture, with or without the frozen NeuralActuator's online force prediction $\hat{f}_t$. Trained on $\{100, 200, 300, 500\}\text{ g}$ demonstrations and evaluated over **40 real-robot trials** per task, adding $\hat{f}_t$ lifts **Pick-and-Place (500 g)** from **80% to 92.5%** and **Go Up-and-Stay (400 g)** from **85% to 95%**. Current traces (Fig. A21) explain the failure mode: the position-only policy spikes past the **1,200 mA** hardware safety limit and triggers motor protection shutdowns, whereas force-conditioned actions modulate motion safely.

Finally, an **image-space visual supervision** demo (Sec. IV-J, Appendix C) chains NeuralActuator, differentiable physics, forward kinematics, and EasyHeC-style differentiable silhouette rendering against SAM3 robot masks (with fixed VGGT intrinsics). Jointly refining camera extrinsics $\xi \in \mathfrak{se}(3)$, NeuralActuator weights $\theta$, and regularized per-frame offsets $\Delta q_i$ over 6 non-consecutive frames (1,845 steps, 180.23 s on an A6000) raises soft silhouette IoU from **0.2589** (initialization) and **0.2974** (robot-only refinement) to **0.8515**.

## Strengths and limitations

**Strengths:**
- **Eliminates joint-torque supervision:** Backpropagating pose losses through differentiable physics turns ordinary kinematics + servo telemetry logs into an actuator model, solving the main bottleneck for cheap geared arms.
- **High-impact sensorless force perception:** Achieving 0.08–0.12 N MAE at 4 kHz with near-zero free-space false positives unlocks practical force feedback on $500–$1,500 hardware where F/T wrists cost more than the entire robot.
- **Transparent engineering ablations:** The paper honestly reports negative or nuanced findings—negative $K_t$ slopes, why implicit coupling beats explicit force injection, and the exact causal vs. offline distinctions across platforms.

**Limitations:**
- **No counterfactual command planning yet:** Offline rollouts replay recorded current/load telemetry, and online deployment reads live telemetry at each step. Because the model does not predict how current $u_t$ responds to unexecuted candidate commands $q^{\text{cmd}}_t$, using it for MPC or offline RL over counterfactual actions requires adding an effort-response model.
- **Single resultant 3D force at the end effector:** The force head omits 3D moments (full 6D wrench), cannot localize multipoint or mid-link contacts, requires labeled force data for training, and hits a noise floor around ~50 g (~0.5 N).
- **Scoped auxiliary benchmarks:** The Franka benchmark relies on a future-state command proxy $\tilde{q}^{\text{cmd}}_t = 1.03 q^{\text{rec}}_{t+5}$ offline; motor-condition classification covers only binary rubber-band restriction on Joint 3 (not general wear or failure diagnosis) with a different training split/granularity from its classical baselines; and the silhouette IoU experiment jointly optimizes camera extrinsics and $\Delta q_i$, so it does not isolate rollout-accuracy gains from visual supervision alone.

## Takeaways for research and practice

1. **In differentiable simulation for low-cost hardware, drop the linear $K_t I$ prior.** High-reduction gearboxes break linear current-to-torque assumptions so severely that even a residual over $K_t i$ underperforms a direct history-conditioned neural torque surrogate.
2. **Watch gradient saturation to set rollout horizons.** Table II offers a clean recipe for anyone training neural modules through differentiable physics: check input-gradient norms and parameter-gradient cosine similarity across horizons to pick a curriculum cap (here $H = 256\text{--}320$) before drift or vanishing gradients set in.
3. **Separate "telemetry-conditioned state estimation" from "counterfactual dynamics."** Conditioning on live motor current makes NeuralActuator immediately valuable as a real-time sensorless force estimator for imitation learning and safety monitoring (preventing over-current trips). Turning it into a closed-loop simulator for RL or MPC requires one extra piece: predicting the actuator telemetry (or directly mapping command/state history without live current) under counterfactual actions.
4. **Implicit coupling can beat physically "cleaner" explicit force injection when kinematics are imperfect.** Until calibration errors in inertia, frames, and contact geometry are tiny, letting the dynamics head absorb unmodeled load effects while supervising external force in a parallel head avoids compounding simulator mismatch.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

可微物理仿真器对刚体动力学建模已相当成熟，却往往忽略了低成本舵机的执行器动力学：高减速比齿轮箱、摩擦、背隙、电流饱和与温漂会彻底破坏经典的线性电流-力矩近似 $\tau = K_t I$。**NeuralActuator** 将一个仅 **1.44M 参数**的查询门控（query-gated）Transformer 直接嵌入可微仿真器（**MuJoCo MJX**，并附带 **NVIDIA Warp** 适配器），输入 9 帧历史指令、本体状态、跟踪误差与执行器遥测（电流或负载寄存器、母线电压、线圈温度），多任务联合输出四类预测：（i）驱动前向动力学的**直接力矩代理量（torque surrogate）**，（ii）**原始三维末端外力**，（iii）**接触概率门控**（两者相乘得到推理期无力传感器的门控外力 $\hat{f} = g\hat{f}_{\text{raw}}$），以及（iv）区分正常与机械受限状态的**电机状态评分**。其核心亮点在于：力矩代理头无需真实关节力矩标签，直接借助可微仿真将位姿轨迹的滚动误差反向传播，实现端到端监督学习。

作者搭建了主从双臂遥操作系统并开源了 **Neural Actuation Dataset (NAD)**（共 **430 条独立轨迹**：5 自由度 OpenManipulator-X 上 330 条，6 自由度 SO-101 上 100 条，辅以 7 自由度 Franka Panda 离线负载基准）。在 OpenManipulator-X 的 100 步负载基准上，NeuralActuator 的平均外力 MAE 低至 **0.12 N**——比最佳经典无传感器观测器（广义动量观测器 GMO，**0.66 N**）低 **5.5 倍**，且经典基线每步都使用了真实状态，而 NeuralActuator 使用自身仿真滚动状态；在无接触工况下，它将经典方法 **33–59%** 的误报率压低至接近零（**0.00–0.02 N**）。模型在 RTX 5080 上的平均推理耗时仅 **0.25 ms**（batch=1 时 4,019 Hz，batch=32 时 10,992 Hz）。使用 **12 条新轨迹**（356 秒）做在线自适应可将曲线级跟踪误差降低约 **44%**；关节 3 受限分类达到 **91.0% 准确率 / 0.95 AUC-ROC**；将冻结的 NeuralActuator 在线外力预测接入行为克隆（BC）策略后，真机 40 次测试中抓取放置成功率从 **80% 提升至 92.5%**，举起保持成功率从 **85% 提升至 95%**，有效避免了超过 1,200 mA 的过流保护停机。

## 论文与阅读版本

**NeuralActuator: Neural Actuation Modeling for Robot Dynamics and External Force Perception**，作者 Zhiyang Dou、John U. Onyemelukwe\*、Hangxing Zhang\*、Heng Zhang、Minghao Guo、Yunsheng Tian、Michal Piotr Lipiec、Joshua Jacob、Chao Liu、Peter Yichen Chen、Yuri Ivanov、Wojciech Matusik（MIT；Amazon Robotics）。本笔记基于 **arXiv:2607.11734v2**（2026 年 7 月 17 日更新，v1 提交于 2026 年 7 月 13 日）。[arXiv 摘要](https://arxiv.org/abs/2607.11734) · [PDF](https://arxiv.org/pdf/2607.11734) · [HTML](https://arxiv.org/html/2607.11734) · [项目主页](https://frank-zy-dou.github.io/projects/NeuralActuator/index.html)

## 问题定义：为什么 $\tau = K_t I$ 在低成本舵机上会失效

带有高精度关节力矩传感器或直驱/准直驱电机的工业机械臂，可以通过逆动力学残差 $\tau_{\text{ext}} = \tau_{\text{ID}} - \tau_{\text{act}}$ 实现可靠的虚拟力感知。然而低成本舵机机械臂——例如 OpenManipulator-X（DYNAMIXEL XM430-W350-T，齿轮减速比高达 **353.5:1**）和 LeRobot SO-101（STS3215 串口总线舵机）——处于完全不同的物理区间：高减速比齿轮摩擦、迟滞、背隙、电流饱和以及线圈发热使关节实际输出力矩呈现强非线性与历史依赖性。作者在 OpenManipulator-X 自由运动数据上逐关节拟合线性电流-力矩斜率 $K_{t,j}$ 时，甚至有两个关节拟合出了**负斜率**，直观说明传动非理想因素严重掩盖了电机本身的力矩常数。

此前的神经网络执行器建模工作（如 ANYmal 的 actuator network 或残差摩擦辨识）通常依赖关节力矩传感器读数或已标定的电流-力矩换算作为监督标签，而这两者在低成本齿轮舵机上都难以可靠获取。NeuralActuator 绕开了直接力矩标签：它直接从执行器遥测历史预测一个**力矩代理量（torque surrogate）**，再借助可微刚体物理仿真器将未来位姿误差反向传播回网络参数，从而仅靠位姿轨迹完成动力学训练。

```mermaid
flowchart TD
    A["9 帧历史窗口 X_t：指令、本体状态、跟踪误差、执行器遥测 (u, V, T)"] --> B["输入线性投影 + 可学习位置编码"]
    B --> C["4 层 Pre-LN Transformer 块 (d=192, 4 头, d_ff=384) — 查询门控 MHA + GELU FFN"]
    C --> D["时间维度均值池化 -> h_pool"]
    D --> E["输出头 1：直接力矩代理量 tau_pred"]
    D --> F["输出头 2 & 3：原始 3D 外力 f_raw 与接触门控 g -> f_hat = g * f_raw"]
    D --> G["输出头 4：逐电机状态评分 c in [0, 1]"]
    E --> H["可微物理仿真 (MuJoCo MJX / NVIDIA Warp) — 隐式耦合"]
    H --> I["位姿与速度滚动损失 (Huber, H = 128 -> 256 -> 320) + 可选可微轮廓视觉损失"]
    I -. "穿过 DiffSim 做 BPTT（无需真实力矩标签）" .-> C
    F --> J["外力 Huber 损失 + 接触门控 BCE 损失（六维力传感器与已知砝码监督）"]
    G --> K["电机状态 BCE 损失（关节 3 机械受限）"]
```

## 核心方法

### 1. 机械臂动力学、直接力矩代理与隐式外力耦合

记 $f_{\text{ext}} \in \mathbb{R}^3$ 为环境作用在机械臂末端参考点上的三维外力，$J_v(q)$ 为该点的平动雅可比矩阵，则臂关节动力学满足：

$$
\tau_{\text{ID}} = M(q)\ddot{q} + C(q,\dot{q})\dot{q} + g(q) = \tau_{\text{act}} + \tau_{\text{ext}}, \qquad \tau_{\text{ext}} = J_v(q)^\top f_{\text{ext}}。
$$

对每个执行器通道 $j$，真实关节侧广义力取决于指令位置、与出力相关的遥测信号 $u_j$（OpenManipulator-X 为电机电流，SO-101 为有符号负载寄存器，Franka 为指令关节力矩）、关节位姿与速度、母线电压 $V_j$、线圈温度 $T_j$ 以及近期运行历史 $\mathcal{H}_t$：

$$
\tau^{\text{real}}_j(t) = f_\tau\big(q^{\text{cmd}}_j(t), u_j(t), q_j(t), \dot{q}_j(t), V_j(t), T_j(t), \mathcal{H}_t\big)。
$$

该方法在动力学接口上有两个关键设计取舍：

- **直接预测 vs. 残差参数化：** 作者对比了直接预测 $\tau^{\text{pred}}_t = g_\theta(X_t)$ 与线性先验残差形式 $\tau^{\text{pred}}_t = \tau_{\text{base}}(u_t) + \Delta g_\theta(X_t)$（OpenManipulator-X 上取 $K_t = 1.3\text{ N}\cdot\text{m/A}$）。由于固定线性先验与低成本齿轮舵机的非线性滞后特性失配，**直接预测**在 OpenManipulator-X 和 SO-101 上均表现更优，因此被选为默认方案。需注意，“力矩代理量”是广义控制输入的统称：在旋转关节上是力矩，在 OpenManipulator-X 移动副夹爪通道上是直线力，在 Franka 上则作为原厂仿射 PD 位置执行器的仿真控制代理量。
- **隐式耦合 vs. 显式外力耦合：** 在**隐式耦合（implicit coupling）**下，仅有 $\tau^{\text{pred}}_t$ 驱动仿真器推进状态（$s_{t+1} = F_t(s_t, \tau^{\text{pred}}_t)$），而 $\hat{f}_{\text{ext}}$ 并行接受监督、不注入物理引擎；在**显式耦合（explicit coupling）**下，预测外力作为外部载荷 $J_v(q)^\top \hat{f}_{\text{ext}}$ 施加在抓取点并与 $\tau^{\text{pred}}_t$ 共同驱动状态更新。消融实验表明，**隐式耦合**在两款低成本机械臂上精度均更高，因为显式注入外力会放大仿真器在参考系、运动学与惯量标定上的微小偏差，尤其在持续负载保持阶段更为敏感。

### 2. 带查询门控注意力的多任务 Transformer

在时刻 $t$，输入序列 $X_t = (x_{t-8}, \dots, x_t) \in \mathbb{R}^{9 \times n_f}$ 拼接了 $H_{\text{hist}}=8$ 帧历史特征与当前帧（采样率约 58.8–63.5 Hz）。每个归一化特征向量 $x_t$ 包含指令目标 $(q^{\text{cmd}}, q^{\text{cmd}}_g)$、本体感知 $(q, \dot{q}, q_g)$、执行器遥测 $(u, V, T)$ 以及跟踪误差 $(e = q^{\text{cmd}} - q,\; e_g = q^{\text{cmd}}_g - q_g)$。

经过输入线性投影和可学习位置编码 $H^{(0)}_{\text{enc}} = X_t W_{\text{in}} + P$ 后，序列送入 **4 层预归一化（Pre-LN）残差 Transformer 块**（隐层维度 $d = 192$，4 个注意力头，前馈维度 $d_{\text{ff}} = 384$，总参数量 **1.44M**）。每层注意力在输出投影前引入一个与查询相关的逐元素 Sigmoid 门控：

$$
U^{(l)} = \mathrm{LayerNorm}\big(H^{(l-1)}_{\text{enc}}\big), \qquad A^{(l)} = \Big[\mathrm{MHA}\big(U^{(l)}\big) \odot \sigma\big(U^{(l)} W^{(l)}_g\big)\Big] W^{(l)}_o,
$$

$$
Z^{(l)} = H^{(l-1)}_{\text{enc}} + A^{(l)}, \qquad H^{(l)}_{\text{enc}} = Z^{(l)} + \mathrm{FFN}^{(l)}_{\text{GELU}}\big(\mathrm{LayerNorm}(Z^{(l)})\big)。
$$

最终层归一化后经时间维度均值池化得到 $h_{\text{pool}} \in \mathbb{R}^{192}$，接入四个采用 SiLU 激活函数的 MLP 输出头：

- **力矩代理头：** $\tau^{\text{pred}} = \mathrm{MLP}_\tau(h_{\text{pool}}) \in \mathbb{R}^{n_m}$。
- **解耦的接触门控外力头：** 由共享的外力特征分别经线性层输出原始三维外力 $\hat{f}_{\text{raw}} \in \mathbb{R}^3$ 和标量接触概率 $g \in [0, 1]$，最终预测为 $\hat{f} = g \hat{f}_{\text{raw}}$。训练时接触门控标签为 $g^{\text{gt}} = \mathbb{I}[\|f^{\text{gt}}\|_2 > \epsilon]$（$\epsilon = 0.01\text{ N}$），从而有效压制自由空间运动时的外力噪声。
- **逐电机状态头：** $c = \sigma(\mathrm{MLP}_{\text{cond}}(h_{\text{pool}})) \in [0, 1]^{n_m}$。在 OpenManipulator-X 实验中，仅对关节 3（$c_3$）进行监督和评测（1 表示正常，0 表示机械受限）。

### 3. 穿过可微物理仿真的端到端训练与夹爪机构建模

训练将 NeuralActuator 嵌入 **MuJoCo MJX**（基于 JAX 与 JIT 编译；OpenManipulator-X 每帧 4 子步，SO-101 为 5 子步，Franka 为 8 子步；另外验证了基于 **NVIDIA Warp** `FeatherstoneIntegrator` 的 60 Hz / 5 子步适配）。对滚动损失 $\mathcal{L} = \sum_{k=1}^T \ell_k(s_k)$，反向模式自动微分会同时穿过物理步进与历史缓冲区的自回归依赖：

$$
\frac{d\mathcal{L}}{d\theta} = \sum_{k=1}^T \frac{\partial \ell_k}{\partial s_k}\frac{ds_k}{d\theta}, \qquad \frac{ds_{t+1}}{d\theta} = \frac{\partial F_t}{\partial s_t}\frac{ds_t}{d\theta} + \frac{\partial F_t}{\partial \tau^{\text{pred}}_t}\frac{d g_\theta(X_t)}{d\theta}。
$$

总目标函数组合了臂关节位置、夹爪滑块坐标（乘以 $\kappa_g = 1000$ 转为毫米）、三维外力（对非零外力样本赋予 $w_{\text{focal}} = 5$ 或传感器实验中的 $3$ 倍权重，微调与传感器实验取 Huber 阈值 $\beta_f = 0.15$）以及 SO-101/Franka 上的有限差分速度 Smooth L1（Huber）损失，再加上接触门控和电机状态的二元交叉熵（BCE）损失：

$$
\mathcal{L} = \lambda_{\text{joint}}\mathcal{L}_{\text{joint}} + \lambda_{\text{grip}}\mathcal{L}_{\text{grip}} + \lambda_{\text{force}}\mathcal{L}_{\text{force}} + \lambda_{\text{gate}}\mathcal{L}_{\text{gate}} + \lambda_{\text{cond}}\mathcal{L}_{\text{cond}} + \lambda_{\text{vel}}\mathcal{L}_{\text{vel}}。
$$

对于关注可微仿真梯度的研究者，论文的 **Table II** 给出了非常直观的梯度诊断：在滚动步长 $H \in \{64, 128, 256, 320, 500\}$ 范围内，仿真器输入端的梯度范数稳定保持在 $O(10^{-2})$，参数梯度相对于 $H=128$ 的余弦相似度始终 $\ge 0.96$，而 $\|\nabla_\theta \mathcal{L}\|$ 在 $H = 256\text{--}320$ 处趋于平稳。这一现象直接支撑了训练采用的**截断滚动课程（$128 \to 256 \to 320$ 步）**。采用 AdamW 与余弦退火，80 条无负载轨迹的自由运动基准在单张 RTX 4090 上约 1.5 小时即可收敛。

此外，由于 OpenManipulator-X 由一个旋转舵机通过对称曲柄滑块机构驱动两片平动夹爪（曲柄半径 $r$、连杆长 $l$、曲柄角 $\alpha$、销轴到夹爪内面偏置 $\delta$），夹爪开度满足 $a(\alpha) = 2(\sqrt{l^2 - r^2 \sin^2\alpha} + r\cos\alpha) - 2\delta$，准静态夹紧力满足 $F = T\cos\beta$ 且 $\tau = 2Tr\sin\gamma$，表明夹爪力传递与构型强相关。

需要特别区分离线评测与在线部署的因果性：**离线多步滚动评测以录制好的整段遥测序列（含实测电流 $i_t$）为条件**；而**真机在线部署是严格因果的**——每个 60 Hz 控制周期读取当前实时状态与电流 $i_t$，即时估计 $\hat{f}_t$ 供控制器生成下一步指令，随后才将 $x_t$ 写入历史缓冲区，全程不使用任何未来电流。

### 4. 神经执行数据集（NAD）

作者用两台完全相同的 5 自由度 OpenManipulator-X（臂展 380 mm，额定负载 500 g）构建主从遥操采集系统，配合刚性夹具固定的六维力/力矩传感器（取三轴平动力并转换到机器人基座系）、标准砝码（100–500 g）及同步外置 RGB 相机。每项任务采集 10 条轨迹并按 8:1:1 随机划分训练/验证/测试集，完整 NAD 共包含 **430 条独立轨迹**及配套视频：

- **OpenManipulator-X（330 条独立轨迹；实验子集总时长约 94.52 分钟）：** 包含自由运动（119,933 帧：正反向画圆、5 通道单关节扫掠、前后俯仰、空载抓取放置与举起保持）、已知砝码负载（200–500 g 实验子集 88,611 帧，完整集另含 100 g）、六轴力传感器 $\pm X, \pm Y, \pm Z$ 定向推拉及配对的同轨迹无接触对照（74,020 帧），以及在关节 3 缠绕橡皮筋制造机械受限的空载/200 g 抓取放置（49,898 帧）。
- **SO-101（100 条轨迹；65,916 帧，1,037.7 秒，约 63.5 Hz）：** 覆盖 $\{0, 200, 300, 400, 500\}\text{ g}$ 负载下的举起保持与抓取放置，以 STS3215 的有符号负载寄存器作为出力特征。
- **Franka Emika Panda（离线基准）：** 200–600 g 举起保持轨迹，采用 52 维逐帧特征（含指令力矩与电机侧状态）；由于记录的指令位姿为稀疏阶跃设定点，离线构建时采用未来记录状态的平滑代理 $\tilde{q}^{\text{cmd}}_t = 1.03 q^{\text{rec}}_{t+5}$ 替代目标位姿通道。

## 实验与主要结果

### 1. 轨迹滚动精度与无传感器外力估计

在以记录电流为条件的 OpenManipulator-X 留出测试集上，轨迹误差在长达 600 步（约 10 秒）的滚动中保持收敛：自由运动平均关节角 MAE 在 100 步时为 **2.5°–3.6°**，到 600 步时为 **2.8°–3.2°**，单指夹爪滑块 MAE 稳定在 **0.2 mm**（Table III）。三类外力感知基准表现如下：

- **六维力传感器定向接触（最高 9 N，Table IV）：** 接触轨迹的三分量外力 MAE 在 100 步为 **0.36–0.39 N**，500 步为 **0.38–0.57 N**；无接触对照轨迹预测接近零（**0.00–0.02 N**）。论文同时指出，$\le 50\text{ g}$（约 $0.5\text{ N}$）的轻负载已接近该低成本平台的噪声下限。
- **砝码负载基准（200–500 g，Table V）：** 100 / 300 / 600 步的平均外力 MAE 分别为 **0.12 N / 0.08 N / 0.11 N**。在训练未见几何形状的两个物体静态悬持测试中（真实重量 **261 g / 2.56 N** 与 **226 g / 2.21 N**），预训练模型分别预测出 **2.80 N** 和 **2.40 N**。
- **测力计推压验证（低/中/高三高度，正面与顶部方向，Table VI）：** 100 至 600 步平均三分量 MAE 为 **0.08–0.10 N**（图 1 中三条代表性正面推压曲线的接触轴力幅值 MAE 分别为 0.037 N、0.015 N 与 0.028 N）。

在 100 步砝码基准上与三种经典无传感器力估计基线的对比尤为显著（Table VII）——三种经典方法每步都直接读取**真实机器人状态**，而 NeuralActuator 仅依赖自身仿真滚动状态：

| 方法 | 状态输入 | 举起保持（200–400 g） | 抓取放置（200–500 g） | 平均外力 MAE (N) | 无接触误报率 |
| --- | --- | --- | --- | ---: | ---: |
| ID-Linear | 真实状态 | 1.37 / 1.81 / 2.30 | 0.72 / 0.95 / 1.22 / 1.47 | 1.41 | 33–59% |
| ID-Friction（Stribeck 摩擦 + 背隙） | 真实状态 | 1.06 / 1.59 / 2.15 | 0.62 / 0.82 / 1.10 / 1.31 | 1.23 | 33–59% |
| 广义动量观测器（GMO） | 真实状态 | 0.58 / 0.66 / 1.23 | 0.33 / 0.47 / 0.63 / 0.75 | 0.66 | 33–59% |
| **NeuralActuator** | **仿真滚动状态** | **0.12 / 0.20 / 0.07** | **0.24 / 0.00 / 0.19 / 0.05** | **0.12** | **~0%（0.00–0.02 N）** |

### 2. 跨平台验证、在线自适应与电机状态估计

- **SO-101（STS3215 舵机，Table X）：** 在 300–500 g 负载的 500 步滚动中，外力 MAE 为 **0.47–0.73 N**，各关节角 MAE 为 **1.53°–9.77°**（关节 3 误差最大），证明了在仅有负载寄存器的廉价机械臂上的可用性。
- **Franka Emika Panda（离线基准，Table IX）：** 在 200–600 g 举起保持上仅对垂直分量 $f_z = -mg$ 施加监督，100 步平均三分量外力 MAE 为 **0.34 N**，500 步为 **0.28 N**（各负载区间 0.26–0.42 N）。
- **少样本在线自适应（Table VIII，图 11）：** 从预训练权重出发，仅用 **12 条新轨迹**（7,810 帧）微调 70 个 epoch，总耗时 **356 秒**（约 5.1 秒/epoch），曲线级平均跟踪误差下降约 **44%**；500 步平均 J1/J2/J3/J4 误差由 **2.20° / 3.25° / 1.44° / 1.64°** 降至 **1.04° / 1.58° / 1.10° / 1.35°**，外力 MAE 由 0.23 N 略降至 0.22 N（少数无接触对照轨迹出现 0.05–0.08 N 的轻微底噪上升）。
- **电机机械受限分类（Table XI）：** 在关节 3 缠绕橡皮筋后，相同位姿指令下的电流明显升高。在 4 条留出测试轨迹（200 g 抓取放置）上，NeuralActuator 逐帧分类达到 **91.0% 准确率、84.5% 精确率、96.2% 召回率与 0.95 AUC-ROC**，明显高于 20 维手工特征随机森林（**67.1% / 0.72**）与 RBF-SVM（**59.9% / 0.62**）（需留意协议差异：NeuralActuator 在 32 条轨迹上训练并以 9 帧上下文逐帧输出，手工基线在 16 条轨迹上拟合并以 64 步滑动窗口分类）。

### 3. 消融实验、推理吞吐、下游力感知 BC 与视觉监督

核心架构与接口消融（Table XIV）清晰验证了两项关键决策：

| 设计维度 | 方案 | OMX 关节 MAE (°) | OMX 外力 MAE (N) | SO-101 关节 MAE (°) | SO-101 外力 MAE (N) |
| --- | --- | ---: | ---: | ---: | ---: |
| 力矩参数化 | **直接预测（Direct）** | **0.30 / 0.39** | – | **1.52** | **0.22** |
| 力矩参数化 | 残差预测（$K_t i + \Delta g_\theta$） | 0.49 / 0.64 | – | 1.53 | 0.38 |
| 外力耦合方式 | **隐式耦合（Implicit）** | **0.88** (0.84–0.90) | **0.06** | **2.50** | **0.22** |
| 外力耦合方式 | 显式耦合（注入 $J_v^\top \hat{f}_{\text{ext}}$） | 1.33 (1.00–1.53) | 0.08 | 6.9 (6.35–7.34) | 0.33 |

在相近参数量（约 1.14–1.44M）的 500 步架构消融（Table XV）中，查询门控 **Transformer** 的外力 MAE 低至 **0.23 N**，几乎只有 **LSTM（0.41 N）**、**MLP（0.47 N）** 和 **GRU（0.49 N）** 的一半，并在 6 项指标中的 4 项取得最佳或并列最佳（GRU 在 J2/J3 角度 MAE 上略优于 Transformer：2.08°/1.68° vs. 3.31°/2.01°）。在 RTX 5080 上（Table XII），模型仅需 **5.46M FLOPs**、**5.50 MiB** FP32 显存，平均推理延迟 **0.25 ms**（P95 **0.31 ms**），单样本吞吐 **4,019 Hz**（batch=32 达 **10,992 Hz**），远超 60 Hz 真机控制频率。

在**下游力感知模仿学习**实验（Table XIII，附录 F）中，对比策略采用完全相同的 4 层 Transformer（$d=128$，4 头），输入 8 步关节位置与夹爪开度历史，实验组额外拼接冻结的预训练 NeuralActuator 实时预测外力 $\hat{f}_t$。使用 $\{100, 200, 300, 500\}\text{ g}$ 示教训练后，在每项任务 **40 次真机试验**中，加入在线外力反馈使 **抓取放置（500 g）** 成功率从 **80% 提升到 92.5%**，**举起保持（400 g）** 成功率从 **85% 提升到 95%**。图 A21 的电流曲线揭示了原因：纯位置 BC 策略容易出现超过 **1,200 mA** 安全阈值的电流尖峰，触发舵机板载过流保护并中止执行，而力感知策略能够平稳调节动作。

最后，作者在 **视觉监督** 演示（第 IV-J 节、附录 C）中将 NeuralActuator、可微物理、正运动学与 EasyHeC 风格的可微轮廓光栅化器串联，利用 SAM3 提取的机器人掩码和固定的 VGGT 相机内参，联合优化手眼外参 $\xi \in \mathfrak{se}(3)$、NeuralActuator 权重 $\theta$ 与带正则的逐帧位姿微调 $\Delta q_i$。在单段真实视频抽取的 6 个非连续构型上优化 1,845 步（A6000 耗时 180.23 秒），软轮廓 IoU 从初始化的 **0.2589**（及仅优化机器人侧的 **0.2974**）提升至 **0.8515**。

## 优势与局限

**优势：**
- **彻底摆脱关节力矩真值监督：** 借助可微物理将位姿滚动误差反传给执行器网络，把常规运动学与舵机遥测日志转化为可用的神经执行器模型，直接打通低成本齿轮舵机的建模瓶颈。
- **高性价比的无传感器力感知：** 在数百至一千美元级硬件上以 4 kHz 速度实现 0.08–0.12 N 级外力估计与接近零的自由空间误报，免除了比整机更昂贵的腕部六维力传感器。
- **克制且透明的工程消融：** 论文如实呈现了负 $K_t$ 斜率、隐式耦合优于显式外力注入的原因，以及各平台在因果在线与离线基准间的边界，工程参考价值很高。

**局限：**
- **尚不支持反事实动作规划：** 离线滚动依赖录制的电流/负载序列，真机部署则依赖当前周期实时回传的遥测信号。由于模型尚未预测“未执行的候选指令 $q^{\text{cmd}}_t$ 会引发怎样的电流响应 $u_t$”，将其直接用于 MPC 或策略探索仍需补全一个指令-遥测响应模型。
- **仅估计末端单点三维合力：** 外力头不包含三维力矩（完整六维力旋量），无法定位连杆中段或多点接触，训练仍需外力标签，且存在约 50 g（~0.5 N）的检测噪声底限。
- **部分辅助实验边界较窄：** Franka 离线实验因原始设定点稀疏而使用了未来状态代理 $\tilde{q}^{\text{cmd}}_t = 1.03 q^{\text{rec}}_{t+5}$；电机状态分类仅验证了关节 3 缠绕橡皮筋的二分类（并非通用电机磨损/故障诊断），且训练轨迹数与决策粒度与传统基线不完全对称；视觉轮廓实验同时优化了相机外参与 $\Delta q_i$，其 IoU 提升反映联合对齐效果，尚未单独剥离出对轨迹滚动精度的增量贡献。

## 研究与工程实践启示

1. **低成本舵机接入可微仿真时，应直接抛弃线性 $K_t I$ 先验。** 高减速比传动让电流-力矩线性先验严重失真，连在其上做残差学习都会拖累精度；用历史窗口驱动的直接力矩代理更贴合真实舵机响应。
2. **用梯度范数与方向稳定性标定可微仿真的截断步长。** Table II 提供了一个实用的工程诊断范式：先统计不同滚动步长 $H$ 下的输入梯度范数与参数梯度余弦相似度，在梯度幅值进入平台期处设定课程上限（本文为 $H = 256\text{--}320$），可以兼顾长程信用分配与数值稳定。
3. **分清“遥测条件下的状态/外力估计”与“反事实动力学仿真”。** 以实时电流为条件使 NeuralActuator 立刻就能作为真机无传感器力估计器服务于模仿学习与安全防过流；若想进一步把它当作 RL 或 MPC 的反事实世界模型，则还需补建“候选指令 $\to$ 预测电流/负载”的前向模块，或直接构建不依赖实测电流的执行器动力学模型。
4. **当运动学与惯量标定存在误差时，隐式耦合往往比显式注入更稳健。** 在标定尚未达到亚毫米级完美前，让动力学代理头吸收未建模负载效应、同时用独立分支监督外力输出，能够避免把标定偏差和外力估计误差循环放大到物理步进中。

</div>

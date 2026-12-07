---
title: "[Paper Notes] Toccata: Scaling Dexterous Hand–Object Tracking with Physics Simulation Gradients"
date: 2026-12-07
permalink: /posts/2026/12/toccata-paper-notes/
excerpt: "Toccata trains a generalist single- and bimanual dexterous hand–object tracking policy in MuJoCo Warp by backpropagating through an object-conditioned contact-wrench world model with Newton–Euler integration and pre-contact signed-distance guidance, achieving higher success than PPO with up to 28x less compute and 72x faster fine-tuning across 1,944 randomized-dynamics trajectories."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - Bimanual Manipulation
  - Motion Tracking
  - World Models
  - Differentiable Physics
  - Human-to-Robot Transfer
  - Retargeting
  - Simulation
  - MuJoCo
---

<div data-lang="en" markdown="1">

## TL;DR

Physics-based tracking turns human hand–object demonstrations into physically executable robot motions, yet existing trackers face a sharp trade-off: model-free RL (such as PPO and DexMimic) scales poorly as trajectory counts and joint dimensions grow, while exact differentiable simulators suffer from vanishing gradients before touch and exploding or biased gradients at contact switches. **Toccata** shows that first-order simulation gradients survive contact-rich dexterous manipulation once contact dynamics are smoothed by a learned world model. It pairs an **object-conditioned contact-wrench world model**—which predicts contact-induced object accelerations and integrates known gravity, inertia, and rigid-body kinematics analytically via Newton–Euler equations—with a **pre-contact signed-distance (SDF) reward** that supplies spatial gradients pulling fingertips toward the object surface before contact occurs.

Evaluated in **MuJoCo Warp** on **1,944** OakInk-V2 and HOT3D trajectories across **107 rigid objects** (1,855 single-hand, 89 bimanual on 26-DoF Wuji hands) under randomized dynamics and a delayed, noisy 30 Hz simulated object tracker, Toccata reaches **52.1% SR / 50.1% Strict SR** on 50 hard bimanual tasks (**Hard-50**) vs. **46.4% / 32.9%** for PPO at roughly half the compute (**15.1 vs. 28.2 GPU-hours**), crossing PPO's final success **8.5× faster** (3.2 GPU-hours). Across nested scales from 20 to 1,425 training trajectories, Toccata consistently beats a DexMimic reimplementation in training success while reaching its final success **12×–28× sooner**, fine-tunes to unseen trajectories **72× faster**, and raises zero-shot success on unseen objects (L3) from **13.5% to 17.6%** as training data grow. A phase-resolved gradient diagnostic verifies that world-model gradients align with randomized-smoothing simulator gradients across all five contact phases (corrected cosine **0.59–0.89**), while unclipped exact gradients (SHAC on MJX) remain **<1%** and swapping backpropagation for PPO on the exact same world model loses **19 percentage points** (32.9% vs. 52.1%).

## Paper and reading version

**Toccata: Scaling Dexterous Hand–Object Tracking with Physics Simulation Gradients**, by Tianhao Zang\* (University of Maryland), Pengfei Zhou\* (National University of Singapore; InfRec), Hanyu Zhou (National University of Singapore), Haidong Huang, Shixuan Chen, and Wei Zhang (College of Information Science and Technology, Eastern Institute of Technology, Ningbo). (\*Equal contribution.) These notes cover **arXiv:2612.06199v1**, submitted December 3, 2026. [arXiv abstract](https://arxiv.org/abs/2612.06199v1) · [PDF](https://arxiv.org/pdf/2612.06199v1) · [HTML](https://arxiv.org/html/2612.06199v1)

## Motivation: overcoming the contact gradient bottleneck

In humanoid motion tracking, world-model gradients recently broke RL's compute wall: SuperMimic matched a ~21,000 GPU-hour RL tracker (SONIC) in three hours on one GPU by differentiating through a learned dynamics surrogate. Extending that paradigm to dexterous hand–object tracking—where 52 bimanual joints manipulate an unactuated rigid object—fails out of the box because contact introduces two obstacles. Before touch, the object ignores the hand, leaving zero dynamics gradient to guide fingertips toward a grasp. During manipulation, fingers continually make, break, and slip contacts, causing exact simulator gradients to bias or explode; unclipped SHAC on MuJoCo MJX stays below **1%** success, and SuperMimic transferred unchanged collapses to **11.9%** on Hard-50.

Toccata builds on a clean physical hypothesis: model-free RL copes with discontinuous contacts by averaging sampled contact modes, whereas a neural world model smooths those discontinuities analytically because a smooth function approximator cannot represent sharp mode switches. Pairing that smooth surrogate with explicit Newton–Euler rigid-body structure and a spatial pre-contact SDF term gives every joint an informative first-order signal both before and across contact.

```mermaid
flowchart TD
    A["Human HOI references (OakInk-V2 & HOT3D, 50 Hz)"] --> B["1. Collect data in MuJoCo Warp (~3,840 worlds, failure-rate settled starts, noisy actions)"]
    B --> C["FIFO Replay Buffer B (last 300 steps/world) + Noisy Reference Replays"]
    C --> D["2. Fit Contact-Wrench World Model f_w (8-step autoregressive Huber loss)"]
    D --> E["Predict hand deltas + object contact accelerations (f_hat, alpha_hat) -> Analytical Newton-Euler"]
    E --> F["3. Freeze f_w & Imagine H=16 steps (batch 2,048, noisy perception model + SDF reward)"]
    F --> G["Soft survival probability S(s_hat) + Critic V_psi bootstrap (TD-lambda)"]
    G --> H["BPTT gradient through f_w, SDF phi, and perception -> Update policy pi_theta (EMA)"]
    H --> B
```

## Core method

### 1. POMDP setup, realistic perception, and pre-contact SDF reward

Toccata trains one deterministic reference-conditioned policy $a_t = \pi_\theta(o_t, g_t)$ across $N$ retargeted 50 Hz trajectories $\tau_i = \{\hat{x}_{i,t}\}_{t=0}^{T_i}$ on one or two **Wuji hands** (20 finger joints + 6-DoF floating wrist = 26 actuated DoFs per hand; 52 bimanual). Physics runs in MuJoCo Warp with 2 ms substeps and 20 ms control intervals under per-episode randomized physics contexts $\xi$ (object mass, CoM offset, inertia, hand/table friction, joint offsets, PD gains, and actuation delays) and a 128-D PCA Basis Point Set object shape code $z \in \mathbb{R}^{128}$.

- **Observation $o_t$ and goal $g_t$:** $o_t = \bar{o}_t + \eta_t$ stacks the last **3 control steps** of proprioception per hand in the wrist heading (yaw) frame with uniform angle ($\pm 0.01\text{ rad}$) and velocity ($\pm 0.5\text{ rad/s}$) noise, plus the 3 latest object pose estimates (with ages) from a **simulated 30 Hz camera tracker** featuring **50–90 ms latency**, bias, occlusion-dependent noise, and dropouts. Goal $g_t$ carries 10 future reference frames spanning **0.02–0.64 s**, shape code $z$, and remaining frame count.
- **Residual action $a_t \in [-1, 1]^{26}$ per hand:** shifts the next reference actuator target $u_t = \hat{u}_{t+1} + \delta_{\max} \odot a_t$, with $\delta_{\max}$ bounded to **2 cm** wrist translation, **0.2 rad** wrist rotation, and one quarter of actuator saturation angle per finger joint.
- **Survival-weighted objective and shared reward:** Episodes fail ($d_t = 1$) if object translation error $E_p > 6\text{ cm}$, orientation error $E_R > 0.8\text{ rad}$, or worst wrist error $E_w > 10\text{ cm}$. Survival weight $c_{t_0}=1, c_{t+1}=c_t(1-d_{t+1})$ zeroes all reward after failure ($\gamma = 0.99$). Both Toccata and PPO share the same reward:

$$
r_{t+1} = 0.02 \left[ \sum_k w_k K(e_k^2; \sigma_k) - 0.1 \|a_t - a_{t-1}\|^2 - 2 q_{t+1}^{\text{ex}} \right], \qquad K(e^2; \sigma) = 0.7 e^{-e^2/\sigma^2} + 0.3 e^{-e^2/(25\sigma^2)},
$$

where $q^{\text{ex}}$ penalizes finger angles outside the central 90% range, and the two-scale kernel $K$ pairs a sharp precision peak ($\sigma$) with a wide $5\sigma$ basin for large deviations. Tracking terms cover object pose/velocities (position $\sigma=2\text{ cm}, w=2$; orientation $0.3\text{ rad}, w=1$; linear/angular velocities $w=0.15$ each), hand wrist and 10 keypoints (5 fingertips + 5 mid-finger joints, $\sigma = 0.1\ell_{\text{hand}}, w=1$), and a **pre-contact SDF term** ($w=1, \sigma=1\text{ cm}$): for fingertips $\mathcal{G}_t$ whose reference distance satisfies $\hat{\phi}_j < 1\text{ cm}$, it rewards matching $\phi(y_j)$ to $\max(\hat{\phi}_j, 0)$. Because $\phi(y)$ and its spatial gradient are cached on a 3D grid everywhere in space, each approaching fingertip receives a direct gradient toward the object before touch.

The policy uses an MLP goal encoder ($g_t \to 32$-D latent) and decoder (**8.8M** parameters total); critic $V_\psi$ takes privileged inputs including $\xi$ and true object pose.

### 2. Object-conditioned contact-wrench world model

Toccata trains a differentiable surrogate $\hat{s}_{t+1} = f_\omega(\hat{s}_t, u_t, \xi, z)$ (a 3-hidden-layer MLP of width **4,096**) operating in the wrist heading frame so predictions remain invariant to global room position and yaw. For the hands, $f_\omega$ directly predicts one-step deltas in finger joints, wrist pose, and velocities.

For the object, predicting the next state directly forces the network to relearn gravity, gyroscopic coupling, and rigid-body integration from scratch. Instead, $f_\omega$ outputs only the **contact-induced linear and angular accelerations** $\hat{f}_t = \hat{F}_t / m$ and $\hat{\alpha}_t = I^{-1}\hat{\tau}_t$ (from the net hand and table contact wrench $(\hat{F}_t, \hat{\tau}_t)$) together with a small pose residual $(\delta p_t, \delta r_t)$. Known rigid-body physics is integrated analytically over $\Delta t = 20\text{ ms}$:

$$
\Omega_{t+1} = \Omega_t + \Delta t \Big( R_t \hat{\alpha}_t - I_t^{-1}(\Omega_t \times I_t \Omega_t) \Big), \qquad v_{t+1}^c = v_t^c + \Delta t \big( R_t \hat{f}_t - 9.81 e_z \big),
$$

where $v^c = v + \Omega \times b$ is the center-of-mass velocity (with CoM offset $b_t$ and world-frame inertia $I_t$ rotated from $\xi$ by $q_t$, and $R_t$ rotating from the wrist heading frame to world frame), giving $v_{t+1} = v_{t+1}^c - \Omega_{t+1} \times b_{t+1}$. Pose integration blends start and end velocities ($\bar{\Omega}_t = \kappa \Omega_t + (1-\kappa)\Omega_{t+1}$, $\bar{v}_t = \kappa v_t + (1-\kappa)v_{t+1}$ with $\kappa = 0.45$ to match ten 2 ms simulator substeps under constant acceleration):

$$
q_{t+1} = \mathrm{Exp}(\Delta t \bar{\Omega}_t) \otimes q_t \otimes \mathrm{Exp}(\delta r_t), \qquad p_{t+1} = p_t + \Delta t \bar{v}_t + R_t \delta p_t.
$$

When predicted contact accelerations and pose residuals are zero, the object automatically obeys exact free-fall and gyroscopic motion. The model $f_\omega$ is fitted autoregressively on **$k=8$-step** (0.16 s) rollouts using logged actuator commands and its own feedback states, minimizing a dimension-normalized weighted Huber loss ($\beta_d = 4$ on object dimensions, $1$ otherwise) sampled from both the online replay buffer $\mathcal{B}$ and noisy **reference replays** that cover reference contact states before the policy learns to reach them.

### 3. Policy improvement via BPTT and failure-rate settled starts

During policy updates, $\omega$ is frozen and $2,048$ start states are rolled out in imagination for **$H = 16$ steps (0.32 s)** (feeding $\hat{s}_h$ through the differentiable simulated perception model with fresh observation noise $\eta_h$). Hard termination is replaced by a differentiable survival probability:

$$
S(\hat{s}) = \prod_{E \in \{E_p, E_R, E_w\}} \left[ 1 - \mathrm{sig}\!\left(\frac{E(\hat{s}) - \bar{E}}{0.04 \bar{E}}\right) \right], \qquad \hat{c}_{h+1} = \hat{c}_h S(\hat{s}_{h+1}),
$$

and $\pi_\theta$ maximizes the critic-bootstrapped imagined return with the four object reward weights **tripled** ($\tilde{r}$) and trajectory-end mask $m_h$:

$$
\hat{J}(\theta) = \mathbb{E}\left[ \sum_{h=0}^{H-1} \gamma^h \hat{c}_h m_h \tilde{r}_{h+1} + \gamma^H \hat{c}_H m_H V_\psi(\hat{s}_H) \right].
$$

Backpropagation through time differentiates $\hat{J}(\theta)$ through the Jacobians of $f_\omega$, the SDF grid $\phi$, and the perception model; gradients are clipped to unit norm and $0.1$ per entry, optimized with Adam, and evaluated via a 0.998-decay EMA. After each policy step, critic $V_\psi$ fits backward $\mathrm{TD}(\lambda)$ targets ($\lambda = 0.95$) computed on the same imagined rollouts.

Data collection runs ~3,840 parallel MuJoCo Warp environments with exploration noise $\epsilon_t \sim \mathcal{N}(0, 0.1^2 I)$ into a 300-step/world FIFO buffer. Each iteration advances worlds by 1.5 steps on average in a background thread, runs 20 Adam steps on $f_\omega$ from $\mathcal{B}$ plus 5 from reference replays, and performs 3 policy+critic updates (after 150 world-model warm-up iterations). To avoid wasting rollouts on already-mastered segments, trajectories are divided into 25-step (0.5 s) bins whose EMA failure rates $\mu_b$ are aggregated over a 4-bin look-ahead ($\tilde{\mu}_b = \sum_{j=0}^4 0.8^j \mu_{b+j}$) to form the start distribution $p_b = 0.9 \frac{\tilde{\mu}_b}{\sum \tilde{\mu}_{b'}} + \frac{0.1}{n_i}$ (BeyondMimic style). Each sampled start initializes from a **settled anchor**—holding the reference under position control for 20 steps to clear raw kinematic penetrations—while 10% of episodes begin at frame 0.

## Experiments and main results

### 1. Benchmark and evaluation protocol

Experiments span **1,944** retargeted Wuji-hand trajectories over **107 objects** from OakInk-V2 and HOT3D (1,855 single-hand, 89 bimanual): **1,425 training** trajectories (nested subsets of 20, 50, 200, 500, 1,425), **L2** (158 unseen trajectories of seen objects), **L3** (361 trajectories of 20 unseen objects), **Hard-50** (50 bimanual training tasks with $>90^\circ$ rotation and $>0.3\text{ m}$ translation), **Probe-40** (40 dev trajectories), and 20 L2 fine-tuning trajectories. Every policy is evaluated from frame 0 across 50 randomized-dynamics rollouts per trajectory with the noisy 30 Hz tracker; a rollout succeeds if it completes the trajectory with time-averaged errors $E_r < 30^\circ$, $E_t < 3\text{ cm}$, $E_j < 8\text{ cm}$, and $E_{ft} < 6\text{ cm}$ (**Strict SR** halves the two object thresholds to $15^\circ$ and $1.5\text{ cm}$). All single-GPU runs use one NVIDIA RTX PRO 5000.

### 2. Hard-50 bimanual tracking and gradient attribution (Table II)

| Method | SR ↑ (%) | Strict SR ↑ (%) | $E_r$ ↓ (rad) | $E_t$ ↓ (mm) | FastFail ↓ (%) | GPU-h ↓ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PPO | 46.4 | 32.9 | 0.171 | 11.2 | 36.4 | 28.2 |
| PPO + failure-rate starts | 42.9 | 26.8 | 0.184 | 12.1 | 35.3 | 27.6 |
| DexMimic† (value-guided resets) | 43.0 | 30.3 | 0.178 | 10.7 | 35.8 | 27.9 |
| PPO on Toccata's world model | 32.9 | 28.6 | 0.126 | 9.0 | 45.9 | 17.2 |
| SuperMimic (unchanged) | 11.9 | 7.2 | 0.212 | 11.3 | 59.7 | 12.9 |
| Toccata (direct object head, 12k iters) | 48.7 | 45.9 | 0.127 | 6.1 | 28.7 | **6.3** |
| **Toccata** | **52.1** | **50.1** | **0.120** | **5.9** | **27.6** | 15.1 |

Toccata surpasses every RL baseline at roughly half the compute and crosses PPO's final SR in **3.2 GPU-hours** (**8.5× faster**). Its margin jumps to **+17.2 pp** on Strict SR and nearly halves object translation error (5.9 vs. 11.2 mm) because backpropagating through predicted object motion rewards millimeter-level improvements that noisy scalar RL returns struggle to resolve. Two controls isolate the source of the gain: running **PPO on Toccata's identical world model, data, and starts drops 19.2 pp** to 32.9% (confirming the speedup and accuracy come from first-order gradients), while unmodified **SuperMimic** collapses to **11.9%** without the contact-wrench head, SDF term, and settled anchors.

### 3. Scaling, zero-shot generalization, and rapid fine-tuning (Table III & Fig. 4)

| $N$ | Method | Train SR ↑ (%) | Strict ↑ (%) | L2 Zero-Shot (%) | L3 Zero-Shot (%) | Total GPU-h ↓ | To Ref. SR ↓ |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 | DexMimic† | 41.9 | 29.4 | **12.1** | **18.6** | 23.1 | 22.3 |
| 20 | **Toccata** | **65.7** | **53.5** | 9.0 | 13.5 | **10.8** | **0.80 (28×)** |
| 50 | DexMimic† | 32.1 | 20.0 | **13.5** | **18.5** | 24.6 | 23.6 |
| 50 | **Toccata** | **49.1** | **39.5** | 11.7 | 15.8 | **11.7** | **0.97 (24×)** |
| 200 | DexMimic† | 26.0 | 15.4 | **14.1** | **18.8** | 58.4 | 56.2 |
| 200 | **Toccata** | **38.0** | **29.1** | 11.9 | 16.4 | **17.2** | **2.80 (20×)** |
| 500 | DexMimic† | 22.0 | 13.9 | **15.3** | **19.9** | 86.7 | 82.7 |
| 500 | SuperMimic | 14.0 | 10.5 | 12.7 | 16.6 | 30.0 | – |
| 500 | Toccata (default) | 30.7 | 22.3 | 13.8 | 16.5 | 18.8 | 5.46 (15×) |
| 500 | **Toccata + fail-rate + $H=32$** | **35.0** | **27.6** | – | – | **15.8** | **4.88 (17×)** |
| 1,425 | DexMimic† | 20.4 | 12.4 | **16.3** | **20.3** | 172.2 | 163.7 |
| 1,425 | Toccata (default) | 26.9 | 18.4 | 14.9 | 17.6 | 34.0 | 14.0 (12×) |
| 1,425 | **Toccata + fail-rate starts** | **27.9** | **18.5** | 15.1 | 17.2 | **31.4** | **13.3 (12×)** |

Toccata leads DexMimic† on training SR at every scale while hitting DexMimic†'s final SR **12×–28× sooner** (the ratio narrows at larger $N$ mainly because Toccata is charged for linear-cost reference replays, which dominate compute from $N \ge 200$ while policy updates stay cheap). Zero-shot accuracy climbs steadily with data (L2: **9.0% → 15.1%**, L3: **13.5% → 17.6%**), halving the unseen-object gap relative to DexMimic† from $N=20$ to $N=1,425$. Grouping held-out clips into novelty quintiles shows both methods concentrate zero-shot success in the least novel fifth (66% Toccata vs. 72% DexMimic† at $N=1,425$) and drop below 5% past median novelty; Toccata's remaining zero-shot gap reflects its policy only visiting states covered by its world model.

On **fine-tuning** to 20 unseen L2 trajectories (Fig. 4c), adapting the 1,425-trajectory Toccata model reaches DexMimic†'s final SR **72× faster** than fine-tuning DexMimic† (even Toccata from scratch is **33×** faster), and pretraining cuts Toccata's time to 50% SR by **2.4×** (DexMimic† never reaches 50%). Freezing the world model during fine-tuning fails completely: object prediction error stalls near **10 mm** vs. **0.7 mm** when adapted, showing that the transferable physical prior resides in both the world model and the policy.

### 4. Phase-resolved gradient diagnostic, ablations, and failure analysis (Fig. 5, Tables IV–V)

On held-out Probe-40 transitions, Toccata's world model achieves a median 8-step (0.16 s) object prediction error of **1.25 mm** and **1.4°** (12.5× better than static prediction), keeps 90th-percentile contact-switch error within **7.2 mm / 7.8°**, and keeps 95% of 32-step windows within **15 mm**. Compared with a direct object-state head at equal updates, the contact-wrench head lowers median error by **30%** and contact-switch error by **22%**.

To verify why optimization succeeds through contact, the authors compare $\nabla_{a_{0:7}}\hat{J}_H$ against a randomized-smoothing simulator gradient ($\sigma = 0.05$, 512 antithetic pairs, normalized by split-half cosine) across 128 states per contact phase (**Free, Onset, Sustained, Break, Slip**). Corrected cosine agreement stays between **0.59 and 0.89** in every phase—highest in free motion, lowest at contact break—demonstrating smooth, informative gradients without sampling. On Probe-40, exact-gradient **SHAC (MJX)** stays **<1% SR**, whereas 1-GPU Toccata reaches 8-GPU PPO's final success **19× sooner** in GPU-hours and finishes higher.

Key component ablations at $N=200$ (baseline **35.1% SR / 25.7% Strict / 40.7% FastFail**) and across start distributions (Table V) clarify what drives performance:

- **Gradients across switches carry signal:** Stopping gradients at contact switches drops SR by **-7.1 pp** (28.0%); aggressive critic takeover for large gradients ($\chi = 3$) drops **-10.9 pp** (24.2%); mixing zeroth-order gradients drops **-3.1 pp** (31.9%); dropping the critic bootstrap costs **-6.7 pp** (28.3%). Extending horizon $H$ to 32 or 64 further improves SR (e.g., +4.2 pp at $N=500$ with $H=32$) by crediting grasps whose payoff arrives after 0.32 s.
- **Physics context and realistic perception matter:** Removing physics context $\xi$ from $f_\omega$ costs **-3.9 pp** (31.2%), far more than removing shape code $z$ (**-0.8 pp**, 34.3%). Training with exact object pose (**-6.5 pp**, 28.6%) or i.i.d. pose noise (**-5.2 pp**, 29.8%) degrades evaluation under the delayed, biased, occluded tracker—confirming the value of differentiating through the perception model. Using DexMimic's 19-term reward loses **-4.9 pp** (30.2%) because contact-force and power terms are absent from $f_\omega$. Removing the SDF term + broad kernel shifts $N=200$ SR by only **-0.5 pp** because 90% of episodes start from settled anchors already near contact, concentrating SDF's effect on frame-0 grasp acquisition.
- **Direct failure-rate starts beat value-guided resets:** Across $N=50$–$500$ (Table V), BeyondMimic-style failure-rate starts achieve the best SR and fewest early failures (31.1% vs. 29.6% uniform at $N=500$). DexMimic's value-guided reset allocation performs worst at every scale (28.8%, 1.2× compute) because Toccata's critic is fitted on imagined rollouts and misestimates real simulator failure hotspots.
- **Failure diagnosis (Sec. IV-F):** Evaluating the 1,425-trajectory policy across all 1,944 trajectories reveals sharply bimodal outcomes: **48%** of trajectories never succeed and **7%** always succeed. Among failed rollouts, **98%** terminate early (**64%** within the first quarter) and **<2%** finish the clip with excessive error. Failures concentrate in early grasp acquisition under randomized dynamics—especially on HOT3D and bimanual clips.

## Strengths and limitations

**Strengths.** Toccata pairs a clean physical inductive bias (contact-wrench accelerations fed into analytical Newton–Euler equations) with unusually rigorous empirical attribution: same-network/same-simulator PPO baselines, a world-model-only PPO control proving a 19 pp gradient advantage, an exact-gradient SHAC comparison, and a phase-resolved gradient cosine diagnostic that explains *why* world-model backpropagation works across contact switches. Showing that world-model adaptation is indispensable during fine-tuning (0.7 mm vs. 10 mm error) also yields a concrete lesson for transferable dynamics priors.

**Limitations.** First, absolute success at scale remains modest: on the full 1,425-trajectory training set, SR is **27.9%** (18.5% Strict), with 48% of trajectories never succeeding and zero-shot L2/L3 (15.1% / 17.2%) still slightly trailing DexMimic† (16.3% / 20.3%) because policy coverage is bounded by world-model coverage. Second, all experiments are conducted in simulation with floating wrists (no robot arms or real-world deployment yet) and clean mocap references (OakInk-V2 / HOT3D), leaving arm kinematics, real sensor transfer, and noisy in-the-wild video reconstructions for future work. Third, the compute advantage over RL narrows at larger $N$ (28× → 12×) because reference-replay generation scales linearly with the number of trajectories.

## Takeaways for research and practice

1. **Predict contact wrenches, keep rigid-body physics analytical.** Asking an MLP to predict only contact-induced accelerations while applying exact Newton–Euler integration cuts 8-step object error by 30% (22% at contact switches) and yields cleaner policy gradients than unconstrained next-state prediction.
2. **Smooth world-model gradients beat both raw exact gradients and RL on imagined rollouts.** Learned surrogates act as sample-free contact smoothers; backpropagating through switches carries genuine signal (-7.1 pp when stopped), whereas replacing first-order gradients with PPO on the exact same world model loses 19 pp.
3. **Co-adapt the world model during fine-tuning.** When adapting to unseen trajectories or objects, a frozen dynamics model produces ~10 mm prediction drift that misleads BPTT gradients; updating both $f_\omega$ and $\pi_\theta$ together unlocks 72× faster fine-tuning.
4. **Rank start states from real simulator failures when using an imagined critic.** Because a critic fitted on imagined rollouts misjudges true simulator failure points, measuring bin-level failure rates directly in simulation outperforms value-guided reset allocation at every scale.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

基于物理仿真的轨迹跟踪能将人类手-物交互演示转化为物理可执行动作，但现有方案面临鲜明瓶颈：无模型强化学习（如 PPO、DexMimic）在高维动作空间与大数据量下算力开销急剧膨胀，而精确可微物理仿真器在接触前梯度消失、在接触切换处梯度偏置或爆炸。**Toccata** 提出并验证了一个核心洞见——只要通过学习型世界模型对接触动力学进行平滑，一阶物理仿真梯度就能稳定穿过高频接触的灵巧操作。具体而言，Toccata 构建了一个**物体条件接触力旋量（contact-wrench）世界模型**，仅由网络预测接触引起的物体加速度，再通过解析牛顿-欧拉方程积分已知重力、惯性与刚体运动学；同时引入**接触前有符号距离场（SDF）奖励**，在指尖尚未触碰物体时即提供指向物体表面的空间梯度。

在 **MuJoCo Warp** 中，作者基于 OakInk-V2 与 HOT3D 构建了覆盖 **107 个刚体**、**1,944 条轨迹**（1,855 条单手、89 条双手，采用 26 自由度 Wuji 灵巧手）的随机化动力学基准，并引入带延迟与噪声的 30 Hz 模拟相机位姿追踪器。在 50 个高难度双手任务（**Hard-50**）上，Toccata 取得 **52.1% 成功率 / 50.1% 严格成功率**，高于 PPO 的 **46.4% / 32.9%**，总算力约为后者一半（**15.1 vs. 28.2 GPU-小时**），达到 PPO 最终成功率的速度快 **8.5 倍**（3.2 GPU-小时）。在 20 至 1,425 条轨迹的多尺度扩展中，Toccata 训练集成功率全面领先复现的 DexMimic†，达到对方最终成功率的算力节省 **12×–28×**，微调到未见轨迹快 **72×**，未见物体零样本成功率（L3）随数据增长从 **13.5% 提升至 17.6%**。分阶段梯度诊断表明，世界模型梯度在全部五个接触阶段均与平滑仿真器梯度高度一致（校正余弦 **0.59–0.89**）；相比之下，未裁剪精确梯度（MuJoCo MJX 上的 SHAC）成功率 **<1%**，而在同一世界模型上将反向传播换为 PPO 会直接掉点 **19 个百分点**（32.9% vs. 52.1%）。

## 论文与阅读版本

**Toccata: Scaling Dexterous Hand–Object Tracking with Physics Simulation Gradients**，作者为 Tianhao Zang\*（马里兰大学）、Pengfei Zhou\*（新加坡国立大学；InfRec）、Hanyu Zhou（新加坡国立大学）、Haidong Huang、Shixuan Chen 与 Wei Zhang（宁波东方理工大学信息科学技术学院）。（\*共同一作。）本笔记基于 2026 年 12 月 3 日提交的 **arXiv:2612.06199v1**。[arXiv 摘要](https://arxiv.org/abs/2612.06199v1) · [PDF](https://arxiv.org/pdf/2612.06199v1) · [HTML](https://arxiv.org/html/2612.06199v1)

## 动机：突破灵巧手-物交互中的接触梯度瓶颈

在人形全身运动跟踪领域，世界模型一阶梯度已展示出突破强化学习算力墙的潜力：SuperMimic 仅用单卡 3 小时就追平了耗费约 21,000 GPU-小时的 RL 跟踪器 SONIC。但将该范式直接迁移到双灵巧手（52 个驱动关节）操纵无驱动刚体物体时，接触带来了两道直接障碍：其一，**接触前**物体不受手部运动影响，物体动力学无法给出引导手指接近的梯度；其二，**接触中**指尖频繁发生建立、断开与滑动切换，导致精确可微仿真器的梯度偏置或爆炸——MuJoCo MJX 上未裁剪的 SHAC 成功率不足 **1%**，原封不动迁移的 SuperMimic 在 Hard-50 上仅达 **11.9%**。

Toccata 的核心思路源于对平滑机制的统一认识：无模型 RL 通过采样平均多种接触模式来隐式平滑动力学，而神经网络世界模型由于无法表达尖锐的接触不连续性，天然以无采样的方式提供平滑接触景观。将这种平滑代理与解析牛顿-欧拉刚体方程、接触前 SDF 空间梯度相结合，即可在接触前与接触切换全程为每个关节提供清晰的一阶优化方向。

```mermaid
flowchart TD
    A["人类手-物参考轨迹（OakInk-V2 与 HOT3D，50 Hz）"] --> B["1. MuJoCo Warp 采样（~3,840 并行环境、失败率采样稳定锚点、加噪动作）"]
    B --> C["FIFO 回放缓冲区 B（每环境近 300 步）+ 加噪参考轨迹回放"]
    C --> D["2. 拟合接触力旋量世界模型 f_w（8 步自回归 Huber 损失）"]
    D --> E["预测手部状态增量 + 物体接触加速度 (f_hat, alpha_hat) -> 解析牛顿-欧拉积分"]
    E --> F["3. 冻结 f_w，想象 rollout H=16 步（批大小 2,048，接入感知噪声模型与 SDF 奖励）"]
    F --> G["可微存活概率 S(s_hat) + Critic V_psi 截断自举（TD-lambda）"]
    G --> H["经 f_w、SDF 场 phi 与感知模型做 BPTT -> 更新策略 pi_theta（EMA 评估）"]
    H --> B
```

## 核心方法

### 1. POMDP 建模、真实感感知模型与接触前 SDF 奖励

Toccata 在 $N$ 条重定向至 **Wuji 灵巧手**（单手 20 指关节 + 6 自由度悬浮手腕 = 26 DoF，双手 52 DoF）的 50 Hz 参考轨迹 $\tau_i = \{\hat{x}_{i,t}\}_{t=0}^{T_i}$ 上训练单个确定性参考条件策略 $a_t = \pi_\theta(o_t, g_t)$。仿真在 MuJoCo Warp 中以 2 ms 子步长、20 ms 控制周期运行。每个回合随机采样物理上下文 $\xi$（物体质量、质心偏移、惯量、手与桌面摩擦、关节零偏、PD 增益与驱动延迟），物体几何以 1,024 固定基点集（BPS）经 PCA 降维得到的 $z \in \mathbb{R}^{128}$ 编码。

- **观测 $o_t$ 与目标 $g_t$：** $o_t = \bar{o}_t + \eta_t$ 堆叠最近 **3 个控制步**的手部本体感知（在手腕偏航坐标系下表达，施加 $\pm 0.01\text{ rad}$ 角度噪声与 $\pm 0.5\text{ rad/s}$ 速度噪声），物体位姿仅来自一个**模拟 30 Hz 视觉追踪器**，包含 **50–90 ms 延迟**、系统偏置、随遮挡变化的噪声与偶发丢帧（观测存最近 3 帧估计及其帧龄）。目标 $g_t$ 包含未来 **0.02–0.64 s** 内的 10 个参考帧、形状码 $z$ 与剩余帧数。
- **残差动作 $a_t \in [-1, 1]^{26}$（每手）：** 叠加在下一参考帧驱动目标上，$u_t = \hat{u}_{t+1} + \delta_{\max} \odot a_t$，残差上限 $\delta_{\max}$ 为腕部平移 **2 cm**、腕部旋转 **0.2 rad** 及各指关节饱和角的四分之一。
- **存活加权回报与共享奖励：** 当物体平移误差 $E_p > 6\text{ cm}$、姿态误差 $E_R > 0.8\text{ rad}$ 或最大腕部误差 $E_w > 10\text{ cm}$ 时判定失败（$d_t = 1$），通过存活权重 $c_{t_0}=1, c_{t+1}=c_t(1-d_{t+1})$ 截断失败后的全部回报（$\gamma=0.99$）。Toccata 与所有 PPO 基线共用同一奖励函数：

$$
r_{t+1} = 0.02 \left[ \sum_k w_k K(e_k^2; \sigma_k) - 0.1 \|a_t - a_{t-1}\|^2 - 2 q_{t+1}^{\text{ex}} \right], \qquad K(e^2; \sigma) = 0.7 e^{-e^2/\sigma^2} + 0.3 e^{-e^2/(25\sigma^2)},
$$

其中 $q^{\text{ex}}$ 惩罚指关节超出行程中央 90% 的幅度，双尺度核 $K$ 同时兼顾 $\sigma$ 尺度的精细对齐与 $5\sigma$ 宽峰的大误差敏感度。具体跟踪项包括物体位姿与速度（位置 $\sigma=2\text{ cm}, w=2$；姿态 $0.3\text{ rad}, w=1$；线/角速度权重各 0.15）、手腕与 10 个手部关键点（5 指尖 + 5 中段关节，$\sigma = 0.1\ell_{\text{hand}}, w=1$），以及核心的**接触前 SDF 项**（$w=1, \sigma=1\text{ cm}$）：对参考轨迹中距物体表面不足 1 cm 的指尖集合 $\mathcal{G}_t$，奖励当前指尖有符号距离 $\phi(y_j)$ 匹配 $\max(\hat{\phi}_j, 0)$。由于 $\phi(y)$ 及其空间梯度预存在三维网格中并处处有定义，指尖在尚未触碰物体时即可获得直接指向接触表面的梯度。

策略由目标编码器（$g_t \to 32$ 维隐向量）与解码器 MLP 构成（共 **8.8M** 参数），Critic $V_\psi$ 接收包含 $\xi$ 与物体真值位姿的特权输入。

### 2. 物体条件接触力旋量世界模型

Toccata 学习一个可微动力学代理 $\hat{s}_{t+1} = f_\omega(\hat{s}_t, u_t, \xi, z)$（3 层宽 **4,096** 的 MLP），输入统一转换到手腕偏航坐标系以保证全局位置与朝向不变性。手部状态直接预测关节角、腕部姿态及速度的单步增量。

对物体而言，直接回归下一帧状态会迫使网络从数据中重新学习重力、陀螺效应与刚体积分。Toccata 改为让网络仅预测由手和桌面接触产生的**接触线加速度与角加速度** $\hat{f}_t = \hat{F}_t / m$、$\hat{\alpha}_t = I^{-1}\hat{\tau}_t$（对应净接触力旋量 $(\hat{F}_t, \hat{\tau}_t)$）以及微小位姿修正量 $(\delta p_t, \delta r_t)$，其余已知刚体物理在 $\Delta t = 20\text{ ms}$ 内以解析牛顿-欧拉方程积分：

$$
\Omega_{t+1} = \Omega_t + \Delta t \Big( R_t \hat{\alpha}_t - I_t^{-1}(\Omega_t \times I_t \Omega_t) \Big), \qquad v_{t+1}^c = v_t^c + \Delta t \big( R_t \hat{f}_t - 9.81 e_z \big),
$$

其中 $v^c = v + \Omega \times b$ 为质心速度（$b_t$、$I_t$ 由 $\xi$ 经 $q_t$ 旋转至世界系，$R_t$ 为腕部偏航系至世界系旋转），进而还原物体原点速度 $v_{t+1} = v_{t+1}^c - \Omega_{t+1} \times b_{t+1}$。位姿更新对起止速度按 $\kappa = 0.45$ 加权平均（$\bar{\Omega}_t = \kappa \Omega_t + (1-\kappa)\Omega_{t+1}$，$\bar{v}_t = \kappa v_t + (1-\kappa)v_{t+1}$），精确匹配常加速度下仿真器 10 个 2 ms 子步的位移：

$$
q_{t+1} = \mathrm{Exp}(\Delta t \bar{\Omega}_t) \otimes q_t \otimes \mathrm{Exp}(\delta r_t), \qquad p_{t+1} = p_t + \Delta t \bar{v}_t + R_t \delta p_t.
$$

当预测接触加速度与修正量为零时，物体自然严格遵循自由落体与刚体自旋规律。训练 $f_\omega$ 时在 **$k=8$ 步**（0.16 s）自回归窗口上输入真实日志指令 $u_0, \dots, u_{k-1}$ 并回馈自身预测，最小化维度归一化加权 Huber 损失（物体维度权重 $\beta_d=4$，其余为 1）。训练窗口混合采自在线回放缓冲区 $\mathcal{B}$ 与加噪**参考轨迹回放**，确保策略尚未学会跟踪前世界模型就覆盖参考接触区域。

### 3. 基于世界模型 BPTT 的策略优化与失败率稳定起点

策略更新阶段冻结 $\omega$，从 $\mathcal{B}$ 采样 2,048 个起始状态做 **$H = 16$ 步（0.32 s）**想象 rollout，并在每步将预测状态送入可微感知模型叠加新观测噪声 $\eta_h$。硬失败判定替换为可微存活概率：

$$
S(\hat{s}) = \prod_{E \in \{E_p, E_R, E_w\}} \left[ 1 - \mathrm{sig}\!\left(\frac{E(\hat{s}) - \bar{E}}{0.04 \bar{E}}\right) \right], \qquad \hat{c}_{h+1} = \hat{c}_h S(\hat{s}_{h+1}),
$$

策略最大化由 Critic 截断自举的想象回报（其中 Table I 的四项物体奖励权重在 $\tilde{r}$ 中**放大 3 倍**，$m_h$ 为未越界掩码）：

$$
\hat{J}(\theta) = \mathbb{E}\left[ \sum_{h=0}^{H-1} \gamma^h \hat{c}_h m_h \tilde{r}_{h+1} + \gamma^H \hat{c}_H m_H V_\psi(\hat{s}_H) \right].
$$

反向传播（BPTT）穿过 $f_\omega$、SDF 网格 $\phi$ 与感知模型的雅可比直接求得 $\nabla_\theta \hat{J}$，经单位范数与单元素 0.1 裁剪后用 Adam 更新，并以 0.998 衰减的 EMA 权重评估。每次策略更新后，Critic $V_\psi$ 在同一批想象轨迹上拟合带软存活权重的反向 $\mathrm{TD}(\lambda)$ 目标（$\lambda=0.95$）。

数据采集并行运行约 3,840 个 MuJoCo Warp 环境，执行加噪动作 $\epsilon_t \sim \mathcal{N}(0, 0.1^2 I)$ 并写入每环境 300 步的 FIFO 缓冲区。每次迭代后台平均推进每个环境 1.5 步，对 $f_\omega$ 执行 20 步缓冲区更新 + 5 步参考回放更新，随后执行 3 次策略与 Critic 更新（前 150 轮仅预热世界模型）。为把采样集中到困难阶段，每条轨迹按 25 步（0.5 s）划分为时间桶，统计各桶 EMA 失败率 $\mu_b$ 并前瞻 4 桶聚合（$\tilde{\mu}_b = \sum_{j=0}^4 0.8^j \mu_{b+j}$），按 $p_b = 0.9 \frac{\tilde{\mu}_b}{\sum \tilde{\mu}_{b'}} + \frac{0.1}{n_i}$ 抽样起点（BeyondMimic 机制）。每个采样起点从**稳定锚点（settled anchor）**初始化——先在位置控制下保持参考帧 20 步以消除原始重定向穿模——另有 10% 回合从首帧启动。

## 实验与核心结果

### 1. 基准设置与评测标准

评测覆盖 OakInk-V2 与 HOT3D 重定向后的 **1,944 条** Wuji 灵巧手轨迹（107 个物体，1,855 单手 + 89 双手）：**1,425 条训练轨迹**（嵌套子集 20 / 50 / 200 / 500 / 1,425）、**L2**（已见物体的 158 条未见轨迹）、**L3**（20 个未见物体的 361 条轨迹）、**Hard-50**（50 条大运动幅度双手训练轨迹，旋转超 $90^\circ$ 且平移超 0.3 m）、**Probe-40**（40 条诊断开发轨迹）以及 20 条 L2 微调轨迹。评测统一从第 0 帧运行每轨迹 50 次随机化动力学 rollout 并启用带延迟噪声的模拟追踪器；完成全轨迹且时间平均误差满足 $E_r < 30^\circ$、$E_t < 3\text{ cm}$、$E_j < 8\text{ cm}$、$E_{ft} < 6\text{ cm}$ 记为成功（**严格成功率 Strict SR** 将两项物体阈值减半至 $15^\circ$ 与 $1.5\text{ cm}$）。单卡实验均在一张 NVIDIA RTX PRO 5000 上完成。

### 2. Hard-50 双手任务与梯度归因对照（Table II）

| 方法 | 成功率 SR ↑ (%) | 严格成功率 ↑ (%) | $E_r$ ↓ (rad) | $E_t$ ↓ (mm) | 早期失败率 ↓ (%) | 算力 GPU-h ↓ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PPO | 46.4 | 32.9 | 0.171 | 11.2 | 36.4 | 28.2 |
| PPO + 失败率起点 | 42.9 | 26.8 | 0.184 | 12.1 | 35.3 | 27.6 |
| DexMimic†（价值引导重置） | 43.0 | 30.3 | 0.178 | 10.7 | 35.8 | 27.9 |
| 在 Toccata 世界模型上跑 PPO | 32.9 | 28.6 | 0.126 | 9.0 | 45.9 | 17.2 |
| SuperMimic（未改动） | 11.9 | 7.2 | 0.212 | 11.3 | 59.7 | 12.9 |
| Toccata（直接物体预测头，1.2 万轮） | 48.7 | 45.9 | 0.127 | 6.1 | 28.7 | **6.3** |
| **Toccata** | **52.1** | **50.1** | **0.120** | **5.9** | **27.6** | 15.1 |

Toccata 以约一半算力超越所有 RL 基线，并在 **3.2 GPU-小时**即跨过 PPO 最终成功率（快 **8.5 倍**）。在严格指标上优势扩大到 **+17.2 个百分点**，物体平移误差近乎减半（5.9 vs. 11.2 mm），因为穿过预测物体运动的一阶梯度能对毫米级误差给出明确方向，而采样标量回报很难区分微小误差差异。两组对照实验清晰锁定了增益来源：在完全相同的 Toccata 世界模型、数据与起点分布上换用 **PPO**，成功率暴跌 **19.2 个百分点**（32.9%），证明收益来自一阶梯度本身；未改动的 **SuperMimic** 缺少接触力旋量头、SDF 项与稳定锚点，仅取得 **11.9%**。

### 3. 数据规模扩展、零样本泛化与快速微调（Table III 与 Fig. 4）

| 轨迹数 $N$ | 方法 | 训练集 SR ↑ (%) | 严格 SR ↑ (%) | L2 零样本 (%) | L3 零样本 (%) | 总算力 GPU-h ↓ | 追平基线算力 ↓ |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 | DexMimic† | 41.9 | 29.4 | **12.1** | **18.6** | 23.1 | 22.3 |
| 20 | **Toccata** | **65.7** | **53.5** | 9.0 | 13.5 | **10.8** | **0.80 (28×)** |
| 50 | DexMimic† | 32.1 | 20.0 | **13.5** | **18.5** | 24.6 | 23.6 |
| 50 | **Toccata** | **49.1** | **39.5** | 11.7 | 15.8 | **11.7** | **0.97 (24×)** |
| 200 | DexMimic† | 26.0 | 15.4 | **14.1** | **18.8** | 58.4 | 56.2 |
| 200 | **Toccata** | **38.0** | **29.1** | 11.9 | 16.4 | **17.2** | **2.80 (20×)** |
| 500 | DexMimic† | 22.0 | 13.9 | **15.3** | **19.9** | 86.7 | 82.7 |
| 500 | SuperMimic | 14.0 | 10.5 | 12.7 | 16.6 | 30.0 | – |
| 500 | Toccata（默认） | 30.7 | 22.3 | 13.8 | 16.5 | 18.8 | 5.46 (15×) |
| 500 | **Toccata + 失败率起点 + $H=32$** | **35.0** | **27.6** | – | – | **15.8** | **4.88 (17×)** |
| 1,425 | DexMimic† | 20.4 | 12.4 | **16.3** | **20.3** | 172.2 | 163.7 |
| 1,425 | Toccata（默认） | 26.9 | 18.4 | 14.9 | 17.6 | 34.0 | 14.0 (12×) |
| 1,425 | **Toccata + 失败率起点** | **27.9** | **18.5** | 15.1 | 17.2 | **31.4** | **13.3 (12×)** |

在全部规模下，Toccata 训练集成功率均明显高于 DexMimic†，追平对方最终成功率所需算力减少 **12×–28×**（大 $N$ 时倍数收窄，主要由于 Toccata 计入了随轨迹数线性增长的参考回放开销，在 $N \ge 200$ 后占据算力大头，而策略更新本身依然极便宜）。零样本泛化随数据量稳步上升（L2：**9.0% → 15.1%**；L3：**13.5% → 17.6%**），未见物体与 DexMimic† 的差距随规模扩大缩减近半。按新颖度五分位划分测试集可见，两种方法的零样本成功都高度集中在最相似的前 20% 轨迹中（$N=1,425$ 时 Toccata 66%，DexMimic† 72%），超过中位新颖度后均跌破 5%；Toccata 剩余的零样本小幅差距源于其策略仅在世界模型覆盖过的状态分布上优化。

在 20 条未见 L2 轨迹的**微调实验**（Fig. 4c）中，基于 1,425 条轨迹预训练的 Toccata 追平微调版 DexMimic† 最终成功率的速度快 **72 倍**（从零训练的 Toccata 也快 **33 倍**），预训练将 Toccata 达到 50% 成功率的时间缩短 **2.4 倍**（DexMimic† 无论是否预训练均未能达到 50%）。尤为关键的是，**微调期间冻结世界模型会彻底失效**：冻结模型的物体预测误差停留在约 **10 mm**，联合微调则降至 **0.7 mm**，说明可迁移先验同时蕴含在世界模型与策略之中。

### 4. 分阶段梯度诊断、消融与失败分析（Fig. 5、Tables IV–V）

在 Probe-40 留出转移数据上，Toccata 世界模型 8 步（0.16 s）物体预测中位误差仅 **1.25 mm** 与 **1.4°**（比静止假设精确 12.5 倍），接触切换处 90 分位误差控制在 **7.2 mm / 7.8°** 以内，95% 的 32 步窗口保持在 **15 mm** 以内。在相同更新次数下，接触力旋量头相对直接物体预测头将中位误差降低 **30%**、接触切换误差降低 **22%**。

为定量检验梯度为何能穿过接触，作者在五个接触阶段（**自由运动 Free、接触建立 Onset、持续接触 Sustained、接触断开 Break、滑动 Slip**）各采样 128 个状态，将想象回报对前 8 步动作的梯度与随机平滑仿真器梯度（$\sigma=0.05$，512 组对偶采样，经半拆分余弦去噪校正）对比。五个阶段的校正余弦一致性全部维持在 **0.59–0.89**（自由运动最高、接触断开最低），印证了世界模型无需采样即可产出高质量平滑梯度。在 Probe-40 上，精确梯度基线 **SHAC（MJX）** 成功率始终 **<1%**，而单卡 Toccata 在 GPU-小时维度上比 8 卡 PPO 快 **19 倍** 追平并最终反超。

在 $N=200$ 规模上的逐项消融（基准 **35.1% SR / 25.7% Strict / 40.7% 早期失败**）及起点分布对照（Table V）揭示了各模块作用：

- **穿过接触切换的梯度包含有效信号：** 在接触切换处截断梯度使成功率下降 **7.1 pp**（28.0%）；对大梯度采取激进 Critic 接管（$\chi=3$）下降 **10.9 pp**（24.2%）；混入零阶采样梯度下降 **3.1 pp**（31.9%）；去掉 Critic 末端自举下降 **6.7 pp**（28.3%）。延长想象步长至 $H=32$ 或 $64$ 可进一步提分（如 $N=500$ 时 $H=32$ 提升 4.2 pp），为超过 0.32 s 才显现后果的抓取动作提供信用分配。
- **物理上下文与真实感感知模型至关重要：** 去掉物理上下文 $\xi$ 导致掉点 **3.9 pp**（31.2%），影响远大于去掉形状编码 $z$（仅 **-0.8 pp**，34.3%）。训练期改用真值物体位姿（**-6.5 pp**，28.6%）或独立同分布噪声（**-5.2 pp**，29.8%）在带延迟、偏置与遮挡的追踪器评测下均明显退化，证实了在想象中穿过感知模型训练的必要性。改用 DexMimic 的 19 项奖励掉点 **4.9 pp**（30.2%），因世界模型未直接预测接触力与功率项。在 $N=200$ 下单独移除 SDF 项与宽核仅降 **0.5 pp**，原因是 90% 训练回合始于已贴近接触的稳定锚点，SDF 主要作用于从第 0 帧发起的接近阶段。
- **实测失败率起点优于价值引导重置：** 从 $N=50$ 到 $500$（Table V），BeyondMimic 式失败率采样在成功率与早期失败率上均最优（$N=500$ 时 31.1% vs. 均匀采样 29.6%），而 DexMimic 价值引导重置在所有规模下最弱且最慢（28.8%，1.2× 算力），原因是 Toccata 的 Critic 在想象轨迹上拟合，容易误判真实仿真中的失败热点。
- **失败模式定位（Sec. IV-F）：** 用 1,425 轨迹策略评测全部 1,944 条轨迹呈现明显的双峰分布：**48%** 的轨迹从不成功，**7%** 始终成功。失败 rollout 中 **98%** 提前终止（**64%** 倒在前四分之一时段），完整跑完却超阈值的不足 **2%**，且 HOT3D 与双手任务失败率高于 OakInk-V2 与单手任务。可见当前主要瓶颈集中在随机化动力学下的**早期抓取建立**阶段，后期连续跟踪本身相对稳健。

## 优势与局限

**优势。** Toccata 将简洁的物理归纳偏置（接触力旋量加速度 + 解析牛顿-欧拉积分）与极具说服力的归因实验结合在一起：同网络同仿真器的 PPO 对照、证明 19 pp 梯度红利的同世界模型 PPO 消融、精确梯度 SHAC 对比以及分阶段梯度余弦诊断，完整回答了世界模型梯度穿过接触的机理。微调阶段冻结世界模型即失败（10 mm vs. 0.7 mm）的实验也清晰揭示了动力学先验的可迁移边界。

**局限。** 首先，大规模多轨迹的绝对成功率仍有较大提升空间：在全量 1,425 条训练轨迹上成功率仅 **27.9%**（严格 18.5%），近半数轨迹零成功，且零样本 L2/L3（15.1% / 17.2%）仍略低于 DexMimic†（16.3% / 20.3%），受限于策略只访问世界模型覆盖的状态域。其次，所有验证均局限于仿真中的悬浮灵巧手，尚未接入真实机械臂运动学、开展真机部署，也未面对噪声更大的野外单目视频重建参考。最后，由于参考轨迹回放的生成成本随轨迹数 $N$ 线性增长，Toccata 相对 RL 的算力优势在超大规模下有所收窄（28× 降至 12×）。

## 研究与工程实践启示

1. **预测接触力旋量，把已知刚体力学留给解析积分。** 让神经网络专注拟合难以建模的接触加速度、用精确牛顿-欧拉方程处理重力与陀螺耦合，可将 8 步物体预测误差降低 30%（接触切换处降 22%），直接换来更高质量的策略梯度。
2. **学习型世界模型的平滑一阶梯度同时优于精确梯度与想象空间 RL。** 神经网络代理天然扮演无采样接触平滑器的角色；接触切换处的梯度携带真实信号（截断掉点 7.1 pp），而在同一世界模型上改用 PPO 会白白损失 19 个百分点。
3. **跨任务微调时必须同步微调世界模型。** 面对新轨迹或新物体，冻结预训练世界模型会产生约 10 mm 的预测漂移并误导 BPTT 梯度；联合更新 $f_\omega$ 与 $\pi_\theta$ 才能释放 72 倍微调加速。
4. **当 Critic 基于想象轨迹训练时，用真实仿真失败率驱动起点采样。** 想象 Critic 对真实仿真器失效点的排序存在偏差，直接按仿真分桶失败率加权重置在所有数据规模下都更稳健且更省算力。

</div>

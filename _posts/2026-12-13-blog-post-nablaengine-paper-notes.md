---
title: "[Paper Notes] NablaEngine: Efficient Differentiable Simulation with Exact Gradients of Convex Soft-Contact Dynamics for Robotics"
date: 2026-12-13
permalink: /posts/2026/12/nablaengine-paper-notes/
excerpt: "NablaEngine is a GPU physics engine for MuJoCo's convex soft-contact dynamics that combines a one-warp-per-world forward pass, implicit differentiation of the converged contact solve with reused Cholesky factors, and bitwise collision replay via non-contracted intrinsics. On a Unitree G1 humanoid, forward simulation runs roughly 5x faster than MuJoCo Warp up to 4,096 worlds while the exact backward pass costs 0.30-0.61 of a forward step, enabling 40-parameter system identification to 0.16% error in 8 s, frictional planning, whole-body tracking policy training in under 6 minutes, and controlled stiffness tests showing how multi-step sensitivity erodes gradient gains as contacts harden."
tags:
  - Paper Notes
  - Differentiable Simulation
  - Physics Engine
  - Contact Dynamics
  - Trajectory Optimization
  - System Identification
  - Humanoid
  - In-Hand Manipulation
  - Policy Optimization
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

**NablaEngine** is a GPU differentiable physics engine aligned with MuJoCo's convex soft-contact dynamics that removes two classic bottlenecks of differentiable simulation—prohibitive backward cost and contact-model mismatch—so it can systematically test when exact contact gradients actually help robotics optimization. Its core system combines a **one-warp-per-world forward pass**, **implicit differentiation at the converged Newton iterate** (reusing stored Cholesky factors $L_H$ and $L_Q$ in a single control-step adjoint kernel), and **bitwise collision replay** built on explicitly rounded intrinsics plus dual-number GJK/EPA/clipping differentiation.

On a Unitree G1 humanoid (29 actuated joints, 502 explicit contact pairs, 20 ms control step), NablaEngine achieves **4.7–5.6×** higher forward throughput than MuJoCo Warp up to 4,096 worlds (**3.41M env-steps/s** on RTX PRO 6000), while computing exact vector-Jacobian products with respect to states, controls, and per-world physical parameters at **0.30–0.61× the cost of one forward step**. Forward velocities match float64 MuJoCo C to a median relative error of $8.5\times 10^{-7}$, and gradients match float64 central differences to $3.1\times 10^{-5}$–$4.3\times 10^{-5}$ across smooth, joint-limit, self-contact, and actuator-saturation regimes.

In downstream tasks, these exact gradients identify **40 perturbed humanoid parameters to 0.16% mean error in 8.0 s** (vs. >13% for finite differences and CMA-ES), solve 256 randomized cube-carrying scenes to **90% success in 0.62 s**, refine MPPI plans on an Allegro hand to cut in-hand reorientation error from **16.8° to 14.0°**, lift a humanoid terrain policy onto a **0.86 m platform in 16/18 trials** (vs. 0/18 without correction), and train whole-body tracking from scratch in **under 6 minutes on one A100**. Equally important is the paper's falsification-driven boundary analysis: exact gradients trail sampling when intermittent contact causes $\sim 10\,\mu\text{m}$ cost jumps across contact-set changes, and stiffening foot contacts from $\tau_c = 0.02\text{ s}$ down to $0.0025\text{ s}$ drives 10-step gradient norms up by three orders of magnitude ($39 \to 1.9\times 10^4$), collapsing identification accuracy from $<0.2\%$ to $44\%$ even while one-step gradients stay exact.

## Paper info

**NablaEngine: Efficient Differentiable Simulation with Exact Gradients of Convex Soft-Contact Dynamics for Robotics**, by Weyl Lu\*, Shaoxiong Yao†, Gao Zhu\*, Weijie Lai\*, and Yubei Chen\* (\*University of California, Davis; †University of Illinois Urbana-Champaign). Preprint: [arXiv:2612.14423](https://arxiv.org/abs/2612.14423) (v1, Dec 2026); code: [github.com/sailab-ai/NablaEngine](https://github.com/sailab-ai/NablaEngine); companion policy-learning works: $\nabla$Mimic ([arXiv:2610.41654](https://arxiv.org/abs/2610.41654)) and $\nabla$PO ([arXiv:2611.39503](https://arxiv.org/abs/2611.39503)).

## Motivation and five falsifiable hypotheses

Differentiable simulation promises to turn system identification into nonlinear least squares, planning into gradient descent, and policy learning into direct backpropagation through dynamics. In practice, robotics has leaned overwhelmingly on zeroth-order sampling—evolutionary search, MPPI/CEM, and large-batch RL—because earlier exact contact gradients suffered from three recurring obstacles:

1. **Compute and memory blow-up**: unrolling a constrained contact solver via automatic differentiation stores every iteration and runs orders of magnitude slower than forward simulation (e.g., MJX), while released versions of MuJoCo Warp have no reverse mode.
2. **Model mismatch**: existing differentiable engines either run hard LCP on CPU (Nimble), use custom or relaxed contact formulations (Brax, Dojo), or approximate dynamics with learned world models, forcing users off the simulator their robots already run in.
3. **Hostile optimization landscapes**: prior negative findings showed gradients that are flat prior to contact, discontinuous at contact switches, and erratic under high stiffness (Suh et al., 2022), motivating smoothed contact models or softened backward passes.

The authors observe that most skepticism comes from hard complementarity (LCP/NCP), quasi-static hard constraints, or stiff explicit penalty springs. **Convex soft contact with implicit integration**—MuJoCo's formulation—was noted by Suh et al. as likely to suffer less from stiffness, yet remained untested at scale with fast exact adjoints. NablaEngine removes obstacles (1) and (2) and frames its investigation around five explicitly falsifiable hypotheses (Table I):

| Hypothesis | Falsification criterion | Outcome in Section III |
| :--- | :--- | :--- |
| **H1 (Accuracy & cost)** | Next-state error exceeds float32 rounding, gradient error grows in some contact regime, or fwd + grad costs $\ge 2\times$ fwd | Median velocity error $8.5\times 10^{-7}$; VJP medians $3.1\times 10^{-5}$–$4.3\times 10^{-5}$ across regimes; backward is $0.30$–$0.61\times$ forward |
| **H2 (System ID)** | Finite differences or CMA-ES match exact-gradient parameter error at equal wall clock | 0.16% mean error vs. 13.9% (FD) and 13.4% (CMA-ES) at 8.0 s on one B300 |
| **H3 (Contact planning)** | Batched gradient-free planners on the same engine match exact gradients at equal wall clock | Carry: 90% in 0.62 s vs. 0.93–1.83 s (CMA-ES), both 100%; Push: 88.7% (fixed) / 99.2% (decaying) vs. 100% (CMA-ES / predictive sampling) — partially supported |
| **H4 (Policy learning)** | First-order policy learning takes as long as zeroth-order RL for the same control level | Humanoid stays up after 1.6 min from scratch (12 cm error at 5.6 min); $\nabla$PO reaches 6 h PPO return in 1.5 min on the same engine and GPU |
| **H5 (Stiffness regime)** | Gradient quality and task success remain invariant as contacts stiffen toward rigid | SysID error rises $<0.2\% \to 44\%$ as $\tau_c: 0.02 \to 0.0025\text{ s}$ while one-step gradients stay exact |

## Core method

### 1. Convex soft-contact dynamics and scope

A simulator step $(q^+, v^+) = P(q, v, u, \theta)$ of duration $h$ obeys generalized-coordinate rigid-body dynamics:

$$
M(q)(v^+ - v) = h\big(\tau(q, v, u) - c(q, v)\big) + J(q)^\top f,
$$

where $M$ is the mass matrix, $c$ holds Coriolis/centrifugal/gravity bias forces, $\tau$ collects actuation and passive joint forces, and $J$ is the constraint Jacobian for impulses $f$. All non-contact terms admit analytic rigid-body derivatives; the contact family dictates the smoothness and geometry of $\partial P$.

| Contact family | Contact impulse $f$ | Step map character | Typical derivative |
| :--- | :--- | :--- | :--- |
| Hard (LCP, NCP) | Complementarity $0 \le \phi \perp f_n \ge 0$, Coulomb cone | Piecewise smooth; jumps at mode switches | Implicit through LCP (Nimble) or relaxation (Dojo) |
| Quasi-dynamic convex | Cone program (Anitescu relaxation) | Quasi-static, piecewise smooth | KKT sensitivity with local smoothing |
| Penalty spring | Penetration spring with stiffness $k$ | Smooth; stiff at large $k$ | Autodiff through steps (Brax) or implicit adjoint |
| **Convex soft contact (MuJoCo)** | Minimizer of strictly convex cost $C(a)$ | Unique, continuous; recovers hard constraints as $D_e \to \infty$ | Autodiff through iterations (MJX); **NablaEngine: implicit at converged solve** |

In MuJoCo's convex soft-contact formulation, constrained acceleration $a^*$ minimizes a strictly convex piecewise-quadratic objective:

$$
C(a) = \frac{1}{2}(a - a_s)^\top M(a - a_s) + \sum_e s_e\!\big(J_e a - a_e^{\text{ref}}\big), \qquad a_s = M^{-1}(\tau - c).
$$

Each constraint row $e$ (contact normal/friction, joint limit, dry friction, equality) carries a penalty $s_e$: zero when separating, $\frac{1}{2} D_e x^2$ on an active quadratic piece, and linear where dry friction saturates. The weight $D_e$ is derived from contact impedance, and the reference acceleration $a_e^{\text{ref}} = -b_e J_e v - k_e \phi_e$ turns constraint violation into a spring–damper. NablaEngine solves this objective via Newton's method with Hessian $H = M + J_A^\top D_A J_A$ over quadratic-piece rows $A$ and an exact piecewise-quadratic line search, then applies implicit integration in velocity-dependent joint forces:

$$
Q a_{\text{adv}} = M a^*, \qquad Q = M + h\operatorname{diag}(k_v + d).
$$

A control step runs $S$ such substeps with control $u$ held constant. Here, the **exact gradient** means the equation-level adjoint of this converged step—matching the derivative of the executed computation whenever the Newton solve has converged.

### 2. One-warp-per-world forward pass and two code generators

To maximize GPU occupancy and eliminate global-memory traffic, each parallel world executes inside **one 32-thread warp**. Threads traverse the kinematic tree one depth level at a time, holding world state in shared memory while keeping the Cholesky factors of $M$, $Q$, and $H$ in registers. Whenever a Newton iteration leaves all constraint pieces unchanged, the existing Cholesky factor of $H$ is reused directly.

NablaEngine provides two specialized code generators:
- **Tree engine**: targets a single floating-base kinematic tree with hinge joints and position servos (up to 64 DoF), covering most legged humanoids and quadrupeds and delivering the headline throughput numbers.
- **Forest engine**: generalizes to multiple trees, free/hinge/slide joints, tendons, equality constraints, muscles, and activation dynamics up to 128 DoF, running within **4%** of the tree engine's step time on shared models (measured on RTX PRO 6000).

### 3. Implicit differentiation and single-kernel control-step adjoint

Recording solver iterations would explode memory bandwidth; NablaEngine differentiates the optimality condition and implicit integrator directly at the converged substep iterate. In inverse-dynamics form, the two governing residuals are:

$$
r_1 = M(q)a^* + c(q, v) - \tau(q, v, u) - J(q)^\top f(a^*, q, v) = 0,
$$

$$
r_2 = Q(q)a_{\text{adv}} - M(q)a^* = 0,
$$

with active row forces $f_e = -D_e(J_e a - a_e^{\text{ref}})$, which immediately gives $\partial r_1/\partial a = H$ and $\partial r_2/\partial a_{\text{adv}} = Q$.

During the forward pass, a compact **tape** stores per world and substep: the input state, $a^*$, $a_{\text{adv}}$, the contact table, each row's active piece, the actuator clamp mask, and the Cholesky factors $L_H$ and $L_Q$ (factorizing once more if the final Newton iteration switched a piece so $L_H$ matches the final iterate). Forward outputs are bitwise identical whether taping is on or off, and full contact geometry is omitted from the tape.

In the backward pass, **one megakernel per control step** processes all $S$ substeps in reverse. Given output cotangents, reversing the integrator yields $\bar{a}_{\text{adv}}$, followed by two cheap triangular solves reusing the taped factors:

$$
y = Q^{-1}\bar{a}_{\text{adv}} \quad (\text{via } L_Q), \qquad \bar{a}^* = M y, \qquad \lambda = H^{-1}\bar{a}^* \quad (\text{via } L_H).
$$

Every input $\xi \in \{q, v, u, \theta\}$ then accumulates $-\partial \Psi/\partial \xi$ (plus any direct path) for the scalar virtual work $\Psi = \lambda^\top r_1 + y^\top r_2$ with $\lambda$ and $y$ held fixed. Its rigid-body derivatives are evaluated in one pass through **two recursive Newton–Euler (RNE) channels**: one at $(v, a^*)$ with gravity, and one at $(0, a^* - a_{\text{adv}})$ capturing the configuration dependence of $M(q)$. Values sweep root-to-leaf and cotangents sweep leaf-to-root, where each parent pulls finished cotangents from its children, eliminating atomic operations. Inactive rows contribute zero, making the derivative exact for the executed contact mode and one-sided across mode switches.

```mermaid
flowchart TD
    IN["Inputs: (q, v, u, theta) across B parallel worlds"] --> FWD["Forward Pass (1 warp = 32 threads / world)\nKinematics, dynamics, collision, constraint rows"]
    FWD --> SOLVE["Newton Solve on C(a) + Implicit Integrator\nCholesky L_M, L_Q, L_H in registers (factor reuse)"]
    SOLVE --> OUT["Next State (q+, v+)"]
    SOLVE --> TAPE["Compact Forward Tape (per world & substep)\nstate, a*, a_adv, contact table, pieces, clamp mask, L_H, L_Q"]

    COT["Incoming Cotangents (q_bar+, v_bar+)"] --> ADJ["Single Control-Step Adjoint Kernel (reverse over S substeps)\nSolve y = Q^-1 a_adv_bar (L_Q), a*_bar = M y, lambda = H^-1 a*_bar (L_H)"]
    TAPE --> ADJ
    ADJ --> RNE["Two Lock-Free RNE Channels on Virtual Work Psi = lambda^T r1 + y^T r2\n(v, a*) with gravity & (0, a* - a_adv) for dM/dq"]
    ADJ --> REPLAY["Bitwise Collision Replay (non-contracted intrinsics)\nAnalytic primitive VJPs & Dual-Number GJK / EPA / Clipping"]
    RNE --> GRAD["Exact Gradients: q_bar, v_bar, u_bar, theta_bar"]
    REPLAY --> GRAD
```

### 4. Exact contact-geometry derivatives via bitwise replay

A contact row depends on generalized positions $q$ through both its Jacobian $J(q)$ and its contact distance, contact point, and frame. To avoid bloating the forward tape with geometric intermediates, the adjoint replays body poses and recomputes each recorded contact while differentiating the collision pipeline directly:
- **Analytic primitives** use hand-written vector-Jacobian products.
- **Convex and mesh collisions (GJK, EPA, and clipping)** are replayed over **dual numbers** once per pose direction of each geom, following the exact branches taken in the forward pass.

Achieving identical branches requires **bitwise replay**, which standard GPU compilers break because context-dependent multiply-add contraction (FMA) shifts expressions by 1 ULP between forward and backward kernels. NablaEngine writes all replayed arithmetic with **explicitly rounded intrinsics** that compilers never contract. The adjoint cross-checks every replayed contact against the tape and logs mismatches: **zero mismatches** occurred across 49,152 worlds in the accuracy corpora and across two held-out corpora on both RTX PRO 6000 and H100 GPUs.

### 5. Gradient modes and differentiable physical parameters

NablaEngine exposes two backward modes from the same tape:
- **Exact mode**: differentiates the forward pass verbatim, including saturated actuators and nearly collinear capsule axes.
- **Interface mode (for policy training)**: retains the damping term on saturated actuators and freezes contact-normal rotation on near-degenerate capsule pairs to curb sharp training spikes.

Users can also declare per-world differentiable physical parameters $\theta$: contact impedance and friction of selected pairs, joint damping, armature, dry friction, body masses, inertias, centers of mass, actuator gains, gravity, and external wrenches. Because each parameter enters $r_1$ or $r_2$ through explicit algebraic terms, its cotangent is a direct partial of $-\Psi$ accumulated across substeps—for example, joint damping receives $\bar{d}_i = -v_i\lambda_i - h y_i a_{\text{adv}, i}$. At nominal model values, a parameterized build is bitwise identical to a plain build.

## Experiments and main results

Unless noted otherwise, benchmarks use a **Unitree G1 humanoid** (29 actuated joints, 35 velocity dimensions, 502 explicit contact pairs) with a 20 ms control step composed of four 5 ms substeps and 10 Newton iterations. Accuracy is evaluated against float64 MuJoCo C (2,000 iterations, tolerance $10^{-13}$) and float64 central differences.

### 1. Fidelity, throughput, and coverage (H1)

Across 16,384 held-out humanoid tracking states, next-velocity median relative error against float64 MuJoCo C is **$8.5\times 10^{-7}$** (99th percentile $1.2\times 10^{-5}$). Increasing Newton iterations from 10 to 50 leaves the median unchanged, confirming the residual comes from float32 rounding. Only 0.57% of states exceed $10^{-3}$ error—cases where float64 MuJoCo and MuJoCo Warp themselves disagree on the active contact set.

Exact-mode VJP median relative errors against float64 central differences remain around $10^{-5}$ across all tested regimes, with **zero non-finite gradients**:
- Smooth states: $3.6\times 10^{-5}$ ($q$), $1.0\times 10^{-5}$ ($v$), $1.9\times 10^{-6}$ ($u$).
- Active joint limits: $3.8\times 10^{-5}$; self-contact: $3.1\times 10^{-5}$ (worst self-contact cotangent cosine $0.60$); saturated actuators (exact mode): $4.3\times 10^{-5}$.
- Per-world physical parameters $\theta$: $1.0\times 10^{-7}$ to $6.2\times 10^{-5}$ across all parameter fields.

Throughput benchmarks (Table III) confirm that the entire backward pass costs **less than one forward step** across RTX PRO 6000, H100, and B300:

| GPU | Worlds | Forward (ms) | Fwd + VJP (ms) | VJP / Fwd ratio | Forward env-steps/s |
| :--- | :---: | :---: | :---: | :---: | :---: |
| RTX PRO 6000 | 1,024 | 0.724 | 0.944 | 0.30× | 1.41M |
| RTX PRO 6000 | 4,096 | 1.199 | 1.780 | 0.48× | 3.41M |
| H100 | 1,024 | 0.899 | 1.192 | 0.33× | 1.14M |
| H100 | 4,096 | 1.700 | 2.730 | 0.61× | 2.41M |
| B300 | 1,024 | 0.810 | 1.094 | 0.35× | 1.26M |
| B300 | 4,096 | 1.466 | 2.348 | 0.60× | 2.79M |

On one B300 at matched world counts, NablaEngine's forward pass is **4.7–5.6× faster** than MuJoCo Warp (128 to 4,096 worlds). Forward + VJP runs **92×** (128 worlds) and **258×** (1,024 worlds) faster than reverse-mode MJX with a scan-based solver loop. Against an experimental adjoint PR for MuJoCo Warp, NablaEngine's gradient is **8.2–11.4× faster** and four orders of magnitude more accurate on development states (median position error $1.7\times 10^{-5}$ vs. $0.14$). On MuJoCo Menagerie, **57/99** scenes run unmodified and **81/99** run with 3D contact, with 14 legged robots and a 700-muscle human body verified against references.

### 2. Humanoid system identification (H2)

Forty G1 parameters (two body masses, foot contact time constant and damping ratio, plus armature, stiffness, and damping of all 12 leg joints) are perturbed by $1 \pm U(0.2, 0.5)$, generating 64 one-second contact-rich rollouts (most ending in falls). Optimizing a robust loss over 10-step multiple-shooting windows with Adam for **8.0 s** on one B300 yields a decisive margin over finite differences and batched CMA-ES:

| Method (8.0 s budget, one B300) | Mean relative error | Max relative error |
| :--- | :---: | :---: |
| **Adam, exact gradient (300 it.)** | **0.16%** (5% in 0.8 s, 1% in 1.5 s) | **1.1%** |
| Adam, central differences (48 it.) | 13.9% | 97% |
| CMA-ES (109 generations) | 13.4% | 149% |

Under encoder- and IMU-scale observation noise, body masses and actuator gains remain recoverable to **1–3%**, whereas armature and contact impedance become unidentifiable—reflecting an observability bound of the trajectories themselves.

### 3. Contact-rich planning and hybrid trajectory correction (H3)

The planning experiments test both sustained frictional contact and intermittent impact-driven contact at equal wall clock on one B300 (256 randomized 1 s open-loop scenes, 50 steps = 150 decision variables per scene, success = within 2 cm of goal):

| Planner (equal B300 wall clock) | Carry (1.95 s): success, $t_{90}$ | Push (3.47 s): success | Receding-horizon push (64 worlds) |
| :--- | :---: | :---: | :---: |
| **Adam, exact gradient (fixed step)** | **100%**, **0.62 s** | 88.7% | 93.8% (69.8 ms/plan, 5 it.) |
| **Adam, exact gradient (decaying step)** | — | 99.2% ($t_{90}=0.70\text{ s}$) | — |
| CMA-ES | 100%, $\le 1.83\text{ s}$ | **100%** | — |
| Predictive sampling | 75.8% | **100%** | **100%** (54 ms/plan) |
| MPPI | 76.2% | 96.1% | **100%** (56 ms/plan) |
| Adam, central differences | 5.1% | 12.5% | — |

The contrast between **carry** and **push** clarifies where exact gradients excel and where they stall. In cube carrying (sustained finger-pad friction), exact gradients drop mean final distance from 7.8 cm to 0.14 cm and pass 90% success in **0.62 s**, clearly outpacing CMA-ES ($0.93$–$1.83\text{ s}$) and sampling baselines—though given 10× more compute, sampling eventually reaches tighter precision ($0.017$–$0.048\text{ cm}$ vs. $0.14\text{ cm}$). In box pushing (intermittent contact), fixed-step gradient descent stalls at 88.7% while CMA-ES and predictive sampling hit 100% (with decaying steps raising gradient descent to 99.2%, mean distance 0.49 cm vs. 0.055 cm for sampling). Inspecting stalled push trajectories reveals that gradients still match float64 finite differences, yet the objective jumps within **$\sim 10\,\mu\text{m}$** whenever the active contact set changes: soft contact makes each piecewise region smooth, yet transitions across contact sets remain sharp.

Two **hybrid experiments** show how gradients complement existing policies and sampling planners:
- **Policy trajectory correction**: optimizing per-step action corrections with exact gradients enables a humanoid terrain-tracking policy to climb onto a **0.86 m platform in 16 of 18 trials**, compared with **0 of 18** for the policy alone.
- **MPPI + gradient refinement**: in model-predictive in-hand reorientation on an Allegro hand, running just **two exact-gradient steps** on the best MPPI candidate (accepted only if cost decreases) reduces orientation error from **16.8°** (best sampling-only planner) to **14.0°** (~17% reduction across 4 seeds, at 2× compute).

### 4. First-order policy learning (H4)

Through companion first-order policy optimizers ($\nabla$PO and $\nabla$Mimic, which backpropagate short rollout windows through NablaEngine similarly to SHAC), exact gradients compress humanoid and dexterous-hand training from hours to minutes:
- **40-clip humanoid tracking ($\nabla$PO)**: matches a **6-hour PPO** run's return in **1.5 minutes** on the same engine and GPU.
- **Single-clip whole-body tracking from scratch (one A100)**: on a 7 s running clip, the policy stops falling after **75 updates (1.6 min, 66 cm global error)** and reaches **12 cm error after 300 updates (5.6 min)**. On a jumping clip, it fails at 1.0 min and completes full jumps by **5.3 min**.
- **Critical role of median-relative cotangent clipping**: even with soft contact, removing per-sample clipping of action cotangents relative to the batch median leaves the humanoid standing yet unable to track (normalized return **0.66** vs. **0.91** after 1,000 updates).
- **16-joint LEAP hand cube reorientation**: training directly on MuJoCo Playground's unmodified model (success $<0.1\text{ rad}$), the gradient-trained policy evaluated in float64 MuJoCo C with observation noise achieves **5.45 goals / 50 s** (3 seeds: 5.09–5.73), vs. **2.58 goals / 50 s** (2.21–3.11) for Playground's own PPO trained in MJX. Inside Playground's MJX environment, the gap narrows to **4.97 vs. 4.10** with overlapping seed ranges.

### 5. Stiffening contact reproduces prior failures inside one simulator (H5)

To test why earlier differentiable-simulation studies reported poor optimization, the authors sweep the humanoid's foot contact time constant $\tau_c$ from MuJoCo's default $0.02\text{ s}$ down to its two-substep floor ($0.01\text{ s}$) and further via direct stiffness ($0.005\text{ s}$ and $0.0025\text{ s}$; $0.00125\text{ s}$ breaks forward stability):

| Foot contact $\tau_c$ | 1-step VJP accuracy | 10-step float64 grad norm | 8 s SysID mean error (exact grad) | Policy tracking return (clipped / unclipped) |
| :--- | :---: | :---: | :---: | :---: |
| 0.02 s (default) | Exact ($10^{-6}$–$5\times 10^{-5}$) | 39 | < 0.2% | 0.91 / 0.66 |
| 0.01 s (2-substep floor) | Exact | — | 7.1% | 0.92 / 0.66 |
| 0.005 s (direct stiff) | Exact | — | 19.6% | 0.77 / diverges (<10 updates) |
| 0.0025 s (near-rigid) | Exact (90th pct $<2\times 10^{-4}$) | $1.9\times 10^4$ | 44% (FD/CMA-ES: 11–25%) | — |

This controlled sweep isolates the real mechanism: **stiff contact degrades optimization by amplifying the true multi-step sensitivity**, while one-step gradients stay numerically exact. Below $\tau_c = 0.005\text{ s}$, exact-gradient identification falls behind finite differences and CMA-ES; in policy learning at $0.005\text{ s}$, roughly 5% of per-sample gradients exceed $10^3\times$ the batch median, causing unclipped training to diverge within 10 updates. On Suh et al.'s 1D pushing benchmark, however, convex soft contact with implicit stepping keeps first-order gradient variance **4 to 19 orders of magnitude lower** than explicit penalty contact at stiff $k$.

## Strengths and limitations

**Strengths**
- **Drop-in MuJoCo fidelity with sub-forward adjoints**: running unchanged MuJoCo models at ~5× MuJoCo Warp speed while paying only 0.30–0.61× a forward step for exact state, control, and parameter gradients removes the practicality gap that plagued earlier engines.
- **Systems rigor on bitwise replay**: explicitly eliminating FMA contraction via rounded intrinsics and verifying zero mismatches across 49,152 worlds solves a subtle GPU numerical pitfall cleanly.
- **Disciplined, falsification-first science**: the five-hypothesis framing explicitly exposes failure modes (intermittent pushing jumps, stiffness-induced sensitivity explosion, observability limits under noise) alongside strong positive results.

**Limitations**
- **Float32 tail and non-converged iterates**: float32 arithmetic produces a heavy error tail on the 0.57% of states where even float64 solvers split on contact sets; if Newton hits its iteration cap, the implicit adjoint differentiates a non-solution, and across make/break or stick/slip boundaries the gradient is strictly one-sided.
- **Feature and DoF ceiling**: ball joints, 6D contacts, weld and flex constraints, non-terrain heightfields, fluid forces, and models exceeding 128 DoF are currently unsupported.
- **Determinism and planning latency**: bitwise determinism holds across runs on an unshared GPU with fixed hardware/compiler, whereas box–box contact order can shift when another process shares the GPU; receding-horizon planning (~70 ms/plan) is still short of real-time control rates.

## Takeaways for research and practice

1. **Exactness is necessary for trust, yet compliance governs optimizability**: NablaEngine proves that a simulator's gradients can be exact to $10^{-5}$ and still fail in multi-step optimization when contact stiffness amplifies sensitivity by $10^3\times$. Effective first-order pipelines rely jointly on calibrated contact compliance, short backprop horizons, decaying step sizes, and batch-median cotangent clipping.
2. **Pair sampling with exact gradients as complementary operators**: sampling excels at jumping across $\sim 10\,\mu\text{m}$ contact-mode boundaries and global non-convexities, while exact gradients rapidly polish continuous frictional trajectories and adapt policies in seconds. Hybrid recipes—such as MPPI followed by 2 exact-gradient steps, or gradient action corrections on top of RL policies—capture both strengths cleanly.
3. **Differentiating optimality conditions beats unrolling solver loops**: for GPU physics engines, taping converged factorizations ($L_H, L_Q$) and replaying collision geometry with non-contracted arithmetic makes exact reverse mode cheaper than forward simulation, setting a clean systems blueprint for next-generation differentiable simulators.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结（TL;DR）

**NablaEngine** 是一款面向 MuJoCo 凸软接触动力学（convex soft-contact dynamics）的 GPU 可微物理引擎。它同时解决了过去可微仿真中的两大工程障碍——反向传播代价过高与接触模型不匹配，并在此基础上系统检验了“精确接触梯度究竟何时有效”。其核心架构融合了**单 warp 对应单世界（one-warp-per-world）前向计算**、**在收敛的 Newton 迭代点直接做隐式微分**（在单个控制步伴随核函数中复用 Cholesky 因子 $L_H$ 与 $L_Q$），以及**基于显式舍入内建函数与对偶数（dual-number）GJK/EPA/clipping 的按位精确碰撞重放**。

在 Unitree G1 人形机器人基准（29 个驱动关节、502 对显式接触、20 ms 控制步长）上，NablaEngine 在最多 4,096 个并行世界下的前向吞吐量达到 MuJoCo Warp 的 **4.7–5.6 倍**（RTX PRO 6000 上达 **341 万 env-steps/s**），同时针对状态、控制量与逐世界物理参数计算精确向量-雅可比积（VJP）的开销仅为**单次前向步长的 0.30–0.61 倍**。前向速度与 float64 MuJoCo C 的中位相对误差为 $8.5\times 10^{-7}$；在平滑状态、关节限位、自碰撞与执行器饱和等各类工况下，精确梯度与 float64 中心差分的中位相对误差保持在 $3.1\times 10^{-5}$–$4.3\times 10^{-5}$。

在下游任务中，该精确梯度可在 **8.0 秒内将 40 个扰动人形物理参数辨识至 0.16% 平均误差**（有限差分与 CMA-ES 均高于 13%）；在 256 个随机夹持搬运场景中 **0.62 秒达到 90% 成功率**；用两步梯度精修 MPPI 方案可将 Allegro 灵巧手的手内重定向误差从 **16.8° 降至 14.0°**；通过接触梯度搜索修正动作可将人形地形跟踪策略登上 **0.86 m 平台的成功率从 0/18 提升至 16/18**；在单张 A100 上从零训练全身跟踪策略仅需 **不到 6 分钟**。同样关键的是论文基于可证伪假设划出的能力边界：当间歇性接触切换在 $\sim 10\,\mu\text{m}$ 尺度上引发代价跳变时，纯梯度下降会落后于采样规划；而将足部接触时间常数从 $\tau_c = 0.02\text{ s}$ 调硬至 $0.0025\text{ s}$ 时，尽管单步梯度始终精确，10 步真实梯度范数会暴增三个数量级（$39 \to 1.9\times 10^4$），导致系统辨识误差从 $<0.2\%$ 恶化至 $44\%$。

## 论文信息

**NablaEngine: Efficient Differentiable Simulation with Exact Gradients of Convex Soft-Contact Dynamics for Robotics**，作者：Weyl Lu\*、Shaoxiong Yao†、Gao Zhu\*、Weijie Lai\*、Yubei Chen\*（\*加州大学戴维斯分校；†伊利诺伊大学厄巴纳-香槟分校）。预印本：[arXiv:2612.14423](https://arxiv.org/abs/2612.14423)（v1，2026 年 12 月）；代码：[github.com/sailab-ai/NablaEngine](https://github.com/sailab-ai/NablaEngine)；同系列策略学习工作：$\nabla$Mimic（[arXiv:2610.41654](https://arxiv.org/abs/2610.41654)）与 $\nabla$PO（[arXiv:2611.39503](https://arxiv.org/abs/2611.39503)）。

## 研究动机与五个可证伪假设

可微仿真一直承诺把机器人系统辨识变成最小二乘、把规划变成梯度下降、把策略学习变成沿动力学直接反传。但现实中，这三类任务几乎都被零阶采样方法主导（进化搜索、MPPI/CEM 与大规模并行强化学习），原因在于早期精确接触梯度反复暴露出三重障碍：

1. **计算与显存开销过大**：用自动微分展开约束接触求解器必须保存每一步迭代状态，速度比前向仿真慢数个数量级（如 MJX），而 MuJoCo Warp 的已发布版本尚未提供反向模式。
2. **物理模型错位**：已有可微引擎往往使用 CPU 硬 LCP（Nimble）、自定义或松弛接触模型（Brax、Dojo），或依赖近似的神经世界模型，无法直接运行机器人社区现成的 MuJoCo 模型。
3. **优化地形恶劣**：早期研究（如 Suh et al., 2022）表明接触梯度在未接触前平坦、在模式切换处不连续、在刚性接触下剧烈震荡，促使领域转向平滑接触模型或软化反向传播。

作者指出，过去对精确梯度的质疑大多建立在硬互补约束（LCP/NCP）、准静态硬约束或显式积分的刚性罚弹簧模型之上。而 MuJoCo 所采用的**凸软接触 + 隐式积分**曾被 Suh 等人推测“受刚度影响更小”，却一直缺乏高速精确伴随实现来系统验证。NablaEngine 先消除前两个工程障碍，再围绕五个带明确证伪判据的假设展开实验（Table I）：

| 假设 | 证伪条件 | 第 III 节实验结论 |
| :--- | :--- | :--- |
| **H1（精度与开销）** | 下一状态误差超过 float32 舍入、某工况梯度误差增大，或前向+反向耗时 $\ge 2\times$ 前向 | 速度中位误差 $8.5\times 10^{-7}$；各工况 VJP 中位误差 $3.1\times 10^{-5}$–$4.3\times 10^{-5}$；反向仅为前向的 $0.30$–$0.61\times$ |
| **H2（系统辨识）** | 相同耗时下，有限差分或 CMA-ES 达到与精确梯度相当的参数误差 | 单卡 B300 耗时 8.0 s：精确梯度平均误差 0.16%，有限差分 13.9%，CMA-ES 13.4% |
| **H3（接触规划）** | 相同引擎与耗时下，并行无梯度规划器追平精确梯度 | 搬运：0.62 s 达 90%（CMA-ES 需 0.93–1.83 s），均达 100%；推箱：固定步长 88.7% / 衰减步长 99.2% vs. 采样 100%（部分成立） |
| **H4（策略学习）** | 一阶梯度策略学习达到同等控制水平所需时间不短于零阶 RL | 单卡从零训练 1.6 min 即不再摔倒（5.6 min 跟踪误差降至 12 cm）；$\nabla$PO 用 1.5 min 达到同引擎同卡 PPO 6 小时的回报 |
| **H5（接触刚度）** | 将接触向刚体方向调硬时，梯度性质与任务成功率保持不变 | $\tau_c: 0.02 \to 0.0025\text{ s}$ 时辨识误差由 $<0.2\%$ 升至 $44\%$，同时单步梯度仍保持精确 |

## 核心方法

### 1. 凸软接触动力学与精确梯度定义

在广义坐标下，步长为 $h$ 的一步仿真 $(q^+, v^+) = P(q, v, u, \theta)$ 满足：

$$
M(q)(v^+ - v) = h\big(\tau(q, v, u) - c(q, v)\big) + J(q)^\top f,
$$

其中 $M$ 为质量矩阵，$c$ 为偏置力（科氏力、离心力、重力），$\tau$ 为驱动与被动关节力，$J$ 为所有接触及其他约束的雅可比矩阵，$f$ 为约束冲量。除 $f$ 之外的刚体项均存在解析导数，真正决定映射 $P$ 导数几何形态的是接触模型：

| 接触模型家族 | 接触冲量 $f$ | 步进映射特性 | 常见求导方式 |
| :--- | :--- | :--- | :--- |
| 硬接触（LCP / NCP） | 互补条件 $0 \le \phi \perp f_n \ge 0$ 与库仑摩擦锥 | 分段平滑；模式切换处跳变 | LCP 隐式求导（Nimble）或松弛模型求导（Dojo） |
| 准动态凸接触 | 锥规划（Anitescu 松弛） | 准静态、分段平滑 | 带局部平滑的 KKT 灵敏度 |
| 罚函数弹簧 | 基于穿透深度与刚度 $k$ 的弹簧力 | 光滑；大 $k$ 下刚性极强 | 穿步自动微分（Brax）或隐式伴随 |
| **凸软接触（MuJoCo）** | 严格凸代价 $C(a)$ 的唯一极小值点 | 唯一且连续；$D_e \to \infty$ 时趋近硬约束 | 展开迭代自动微分（MJX）；**NablaEngine：在收敛解处隐式求导** |

在 MuJoCo 凸软接触框架中，受约束加速度 $a^*$ 是如下严格凸分段二次代价的极小值：

$$
C(a) = \frac{1}{2}(a - a_s)^\top M(a - a_s) + \sum_e s_e\!\big(J_e a - a_e^{\text{ref}}\big), \qquad a_s = M^{-1}(\tau - c).
$$

每一条约束行 $e$（接触法向/切向摩擦、关节限位、干摩擦、等式约束）对应分段二次惩罚 $s_e$：分离时为 0，激活二次区段为 $\frac{1}{2} D_e x^2$，干摩擦饱和区为线性项。权重 $D_e$ 由接触阻抗决定，参考加速度 $a_e^{\text{ref}} = -b_e J_e v - k_e \phi_e$ 使约束违背呈现弹簧-阻尼特性。NablaEngine 采用 Newton 法求解（在二次区段约束集 $A$ 上构造 Hessian $H = M + J_A^\top D_A J_A$，配合分段二次精确线搜索），随后对速度相关关节力执行隐式积分：

$$
Q a_{\text{adv}} = M a^*, \qquad Q = M + h\operatorname{diag}(k_v + d).
$$

每个控制步包含 $S$ 个子步（期间保持控制量 $u$ 不变）。论文所称的**精确梯度**，指对该收敛步在方程层面求取伴随导数（equation-level adjoint）：一旦 Newton 求解收敛，该导数就与前向执行计算的精确导数完全一致。

### 2. 单 warp 单世界前向引擎与双代码生成器

为了最大化 GPU 线程利用并消除冗余显存读写，NablaEngine 为每个并行世界分配**一个包含 32 个线程的 warp**。线程按运动学树深度逐层遍历，世界状态常驻共享内存（shared memory），而 $M$、$Q$、$H$ 的 Cholesky 分解因子直接驻留寄存器。若相邻迭代中没有约束行切换分段，系统直接复用 $H$ 的 Cholesky 因子。

引擎内置两套专用代码生成器：
- **Tree 引擎**：面向单棵浮动基铰链树与位置伺服（最高 64 自由度），覆盖绝大多数足式与人形机器人，提供论文中的峰值吞吐表现。
- **Forest 引擎**：扩展至多棵树、自由/铰链/滑动关节、肌腱、等式约束、肌肉与激活力学，支持最高 128 自由度；在两套引擎共同支持的机器人模型上，其耗时与 Tree 引擎相差仅在 **4%** 以内（RTX PRO 6000 实测）。

### 3. 收敛步隐式微分与单核控制步伴随

为避免保存求解器所有中间迭代，反向传播直接对收敛子步的最优性条件与隐式积分方程求导。写成逆动力学残差形式：

$$
r_1 = M(q)a^* + c(q, v) - \tau(q, v, u) - J(q)^\top f(a^*, q, v) = 0,
$$

$$
r_2 = Q(q)a_{\text{adv}} - M(q)a^* = 0,
$$

其中激活行约束力 $f_e = -D_e(J_e a - a_e^{\text{ref}})$，因而天然有 $\partial r_1/\partial a = H$ 与 $\partial r_2/\partial a_{\text{adv}} = Q$。

前向过程会按世界与子步记录一条紧凑的 **tape**：输入状态、收敛加速度 $a^*$、积分加速度 $a_{\text{adv}}$、接触表、各约束行所属分段、执行器限幅掩码以及两个分解因子 $L_H$ 与 $L_Q$（若最后一步 Newton 迭代改变了约束分段，则额外分解一次以保证 $L_H$ 对应终点 Hessian）。开启与关闭 tape 时的前向输出按位完全一致，且 tape 中不存储接触几何细节。

反向阶段由**每个控制步一个大核函数（megakernel）**逆序扫过全部 $S$ 个子步。由输出余切反转积分步骤得到 $\bar{a}_{\text{adv}}$ 后，直接复用已存储的三角因子完成两次廉价求解：

$$
y = Q^{-1}\bar{a}_{\text{adv}} \quad (\text{利用 } L_Q), \qquad \bar{a}^* = M y, \qquad \lambda = H^{-1}\bar{a}^* \quad (\text{利用 } L_H).
$$

随后，任意输入 $\xi \in \{q, v, u, \theta\}$ 的梯度由冻结权重 $\lambda, y$ 下的虚功标量 $\Psi = \lambda^\top r_1 + y^\top r_2$ 给出（即 $-\partial\Psi/\partial\xi$ 加上直接路径）。刚体部分通过**两条递推牛顿-欧拉（RNE）通道**一次扫完：一条在 $(v, a^*)$（含重力）处计算，另一条在 $(0, a^* - a_{\text{adv}})$ 处捕获质量矩阵 $M(q)$ 对位形的依赖。数值自根向叶传递、余切自叶向根回传，每个父节点主动拉取已完成的子节点余切，全程无需原子操作（atomics）。未激活约束行贡献为零，因此所得导数在前向所处的接触模式下严格精确，在模式切换边界上为单侧导数。

```mermaid
flowchart TD
    IN["输入：(q, v, u, theta)，B 个并行世界"] --> FWD["前向计算（1 warp = 32 线程 / 世界）\n运动学、动力学、碰撞检测、约束行构造"]
    FWD --> SOLVE["Newton 求解 C(a) + 隐式积分\nCholesky 因子 L_M, L_Q, L_H 驻留寄存器并按需复用"]
    SOLVE --> OUT["下一时刻状态 (q+, v+)"]
    SOLVE --> TAPE["紧凑前向 Tape（逐世界、逐子步）\n输入状态、a*、a_adv、接触表、分段、限幅掩码、L_H、L_Q"]

    COT["上游传入余切 (q_bar+, v_bar+)"] --> ADJ["单控制步伴随核函数（逆序遍历 S 个子步）\n复用 L_Q/L_H 求解 y = Q^-1 a_adv_bar, a*_bar = M y, lambda = H^-1 a*_bar"]
    TAPE --> ADJ
    ADJ --> RNE["双通道无锁 RNE 求虚功导数 Psi = lambda^T r1 + y^T r2\n通道1: (v, a*) 含重力；通道2: (0, a* - a_adv) 对应 dM/dq"]
    ADJ --> REPLAY["按位精确碰撞重放（非融合舍入内建函数）\n解析几何手写 VJP + 对偶数 GJK / EPA / Clipping"]
    RNE --> GRAD["精确梯度输出：q_bar, v_bar, u_bar, theta_bar"]
    REPLAY --> GRAD
```

### 4. 按位精确碰撞重放求接触几何导数

接触约束行通过雅可比矩阵 $J(q)$ 以及接触距离、接触点与局部坐标系共同依赖广义坐标 $q$。为节省显存，伴随核函数从重放的刚体位姿出发重新计算每条已记录接触，并对碰撞算法本身求导：
- **解析图元**（如球、胶囊、平面等）采用手写 VJP；
- **凸包与网格碰撞（GJK、EPA 与裁剪 clipping）**沿每个几何体的各位姿方向使用**对偶数（dual numbers）**重放，严格复现前向分支路径。

常规 GPU 编译无法保证按位一致的重放：编译器会根据上下文将乘加合并为 FMA 指令，导致同一表达式在前向和反向核函数之间出现 1 ULP 偏差进而触发分支分歧。NablaEngine 将全部重放算术改写为**禁止收缩的显式舍入内建函数**，并在伴随核函数中将每条重放接触与 tape 逐一核对。在精度测试集的 49,152 个世界以及 RTX PRO 6000 与 H100 的两个留出测试集上，碰撞重放**零失配**。

### 5. 梯度模式与可微物理参数

基于同一份 tape，引擎提供两种梯度模式：
- **精确模式（Exact mode）**：严格对齐前向计算的导数，包括执行器饱和区与近共线胶囊轴。
- **训练接口模式（Interface mode）**：在执行器饱和时保留阻尼项，并在近退化胶囊对中冻结法向旋转，用于抑制策略训练中的极端梯度尖峰。

此外，编译时可声明逐世界可微物理参数 $\theta$，涵盖指定接触对的阻抗与摩擦、关节阻尼、电枢惯量（armature）、干摩擦、刚体质量/惯量/质心、执行器增益、重力及外力旋量。每个参数都以已知解析项进入 $r_1$ 或 $r_2$，其梯度即为 $-\Psi$ 的偏导在各子步上的累加（例如关节阻尼对应 $\bar{d}_i = -v_i\lambda_i - h y_i a_{\text{adv}, i}$）。在标称参数处，开启参数微分的构建版本与普通版本在前向输出上按位完全一致。

## 实验与主要结果

除非特别说明，实验主体采用 **Unitree G1 人形机器人**（29 个驱动关节、35 维速度、502 对显式接触），控制步长 20 ms（4 个 5 ms 子步，10 次 Newton 迭代）。精度基准为 float64 MuJoCo C（2,000 次迭代，容差 $10^{-13}$）及其 float64 中心差分。

### 1. 精度、吞吐量与模型覆盖率（H1）

在 16,384 个留出人形跟踪状态上，下一时刻速度相对 float64 MuJoCo C 的中位相对误差为 **$8.5\times 10^{-7}$**（99 分位 $1.2\times 10^{-5}$）；将 Newton 迭代次数从 10 增至 50 后中位误差不变，说明残差来源于 float32 精度舍入。仅有 0.57% 的状态误差大于 $10^{-3}$，且这些样本本身也是 float64 MuJoCo 与 MuJoCo Warp 在接触集合上出现分歧的临界状态。

精确模式 VJP 在所有接触工况下均与 float64 中心差分吻合，且**未出现任何非有限（NaN/Inf）梯度**：
- 平滑状态：位置 $3.6\times 10^{-5}$、速度 $1.0\times 10^{-5}$、控制 $1.9\times 10^{-6}$；
- 激活关节限位：$3.8\times 10^{-5}$；自碰撞：$3.1\times 10^{-5}$（最差余弦相似度 $0.60$）；执行器饱和（精确模式）：$4.3\times 10^{-5}$；
- 逐世界物理参数 $\theta$：所有参数字段的中位相对误差介于 $1.0\times 10^{-7}$ 与 $6.2\times 10^{-5}$ 之间。

速度评测（Table III）表明，在 RTX PRO 6000、H100 与 B300 三种 GPU 上，反向传播耗时均**低于单次前向步长**：

| GPU | 并行世界数 | 前向耗时 (ms) | 前向 + VJP (ms) | 反向 / 前向比值 | 前向吞吐 (env-steps/s) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| RTX PRO 6000 | 1,024 | 0.724 | 0.944 | 0.30× | 1.41M |
| RTX PRO 6000 | 4,096 | 1.199 | 1.780 | 0.48× | 3.41M |
| H100 | 1,024 | 0.899 | 1.192 | 0.33× | 1.14M |
| H100 | 4,096 | 1.700 | 2.730 | 0.61× | 2.41M |
| B300 | 1,024 | 0.810 | 1.094 | 0.35× | 1.26M |
| B300 | 4,096 | 1.466 | 2.348 | 0.60× | 2.79M |

同在单卡 B300 与相同并行规模下，NablaEngine 前向速度为 MuJoCo Warp 的 **4.7–5.6 倍**（128 至 4,096 个世界）；前向加反向比使用 scan 改写求解循环的 MJX 反向微分快 **92 倍**（128 世界）和 **258 倍**（1,024 世界）；对比 MuJoCo Warp 开源 PR 中提出的伴随实现，NablaEngine 梯度计算快 **8.2–11.4 倍**，且开发集上的位置梯度中位误差低四个数量级（$1.7\times 10^{-5}$ 对比 $0.14$）。在 MuJoCo Menagerie 的 99 个场景中，**57 个**可直接原样运行，**81 个**可在 3D 接触下运行，涵盖 14 款足式机器人与 700 块肌肉的人体模型。

### 2. 人形机器人系统辨识（H2）

实验将 G1 的 40 个物理参数（2 个连杆质量、足部接触时间常数与阻尼比，以及 12 个腿部关节的电枢惯量、刚度与阻尼）按 $1 \pm U(0.2, 0.5)$ 随机扰动，生成 64 条 1 秒长、富含接触与跌倒的轨迹。在单张 B300 上统一限定 **8.0 秒**时间预算，基于 10 步多打靶窗口（multiple-shooting）用 Adam 优化鲁棒损失：

| 方法（单卡 B300，8.0 s 预算） | 参数平均相对误差 | 参数最大相对误差 |
| :--- | :---: | :---: |
| **Adam + 精确梯度（300 轮）** | **0.16%**（0.8 s 达 5%，1.5 s 达 1%） | **1.1%** |
| Adam + 中心差分（48 轮） | 13.9% | 97% |
| CMA-ES（109 代） | 13.4% | 149% |

加入编码器与 IMU 量级的观测噪声后，质量与关节增益依然可辨识至 **1–3%**，而电枢惯量与接触阻抗无法准确恢复——这反映了轨迹本身的可观测性上限。

### 3. 接触规划与混合轨迹修正（H3）

规划实验在单卡 B300、同等墙钟时间下评估持续摩擦接触（搬运）与间歇碰撞接触（推箱）两类 1 秒开环规划（256 个随机场景，50 步共 150 个优化变量，目标 2 cm 内判为成功）：

| 规划器（同卡 B300、同等耗时） | 搬运（1.95 s）：成功率与 $t_{90}$ | 推箱（3.47 s）：成功率 | 滚动时域推箱（64 世界） |
| :--- | :---: | :---: | :---: |
| **Adam + 精确梯度（固定步长）** | **100%**，**0.62 s** | 88.7% | 93.8%（69.8 ms/次，5 步） |
| **Adam + 精确梯度（衰减步长）** | — | 99.2%（$t_{90}=0.70\text{ s}$） | — |
| CMA-ES | 100%，$\le 1.83\text{ s}$ | **100%** | — |
| Predictive sampling | 75.8% | **100%** | **100%**（54 ms/次） |
| MPPI | 76.2% | 96.1% | **100%**（56 ms/次） |
| Adam + 中心差分 | 5.1% | 12.5% | — |

**搬运**与**推箱**的对比揭示了精确梯度的适用边界。在依靠指垫持续摩擦力的立方体搬运任务中，精确梯度将平均终点距离从 7.8 cm 降至 0.14 cm，仅用 **0.62 s** 即突破 90% 成功率，显著快于 CMA-ES（$0.93$–$1.83\text{ s}$）与采样基线（不过当预算扩大至 10 倍时，采样方法最终能达到更高精度：0.017–0.048 cm 对比 0.14 cm）。而在接触断续切换的推箱任务中，固定步长梯度下降停滞在 88.7%，而 CMA-ES 与 predictive sampling 达到 100%；引入步长衰减后梯度下降升至 99.2%，最终精度仍逊于采样（0.49 cm 对比 0.055 cm）。诊断停滞样本发现：此时梯度仍与 float64 中心差分吻合，但激活接触集切换会在 **$\sim 10\,\mu\text{m}$** 的极窄范围内导致代价函数跳变——软接触保证了单个分段光滑，并未消除跨接触集切换时的突变。

两项**混合方法实验**展示了精确梯度与既有策略或采样规划的互补价值：
- **策略轨迹修正**：对人形地形跟踪策略施加逐帧动作修正的梯度搜索，使其登上 **0.86 m 平台的成功率达到 16/18**，而原策略自身为 **0/18**。
- **MPPI + 梯度精修**：在 Allegro 灵巧手手内重定向 MPC 中，仅对 MPPI 最优候选执行**两步精确梯度下降**（仅当降低代价时接受），便将姿态误差从纯采样最优的 **16.8°** 降至 **14.0°**（四颗随机种子下降低约 17%，算力开销为 2 倍）。

### 4. 一阶策略学习（H4）

结合同团队的短窗口反传一阶策略优化器（$\nabla$PO 与 $\nabla$Mimic，类似 SHAC），NablaEngine 将人形与灵巧手控制策略的训练时间从小时级压缩至分钟级：
- **40 段人形动作跟踪（$\nabla$PO）**：在相同引擎与 GPU 上，仅用 **1.5 分钟**即追平 PPO 训练 **6 小时**的回报。
- **单卡 A100 从零训练全身跟踪**：在 7 秒奔跑片段上，策略在第 **75 次更新（1.6 分钟）**停止摔倒（全局位置误差 66 cm），到第 **300 次更新（5.6 分钟）**误差收敛至 **12 cm**；在跳跃片段上，训练 1.0 分钟仍会摔倒，**5.3 分钟**即可完成整套跳跃动作。
- **按批次中位数裁剪余切的必要性**：即便在软接触下，去掉相对批次中位数的逐样本动作余切裁剪后，策略虽能站立却无法有效跟踪（1,000 次更新后归一化回报仅为 **0.66**，裁剪版本为 **0.91**）。
- **16 自由度 LEAP 灵巧手手内旋转立方体**：直接加载 MuJoCo Playground 原版模型（姿态误差 $<0.1\text{ rad}$ 记为成功并重采样目标），在带观测噪声的 float64 MuJoCo C 中评测，梯度训练策略达到 **5.45 目标 / 50 s**（三颗种子 5.09–5.73），而 Playground 在 MJX 中训练的官方 PPO 为 **2.58 目标 / 50 s**（2.21–3.11）；在 MJX 原生环境中二者差距缩小至 **4.97 对比 4.10**（种子区间有重叠）。

### 5. 调硬接触在同一仿真器内复现早期负面结论（H5）

为验证先前可微仿真研究的失败根源，作者将 G1 足部接触时间常数 $\tau_c$ 从 MuJoCo 默认的 $0.02\text{ s}$ 逐步调硬至双子步下限（$0.01\text{ s}$），并通过直接刚度形式继续压至 $0.005\text{ s}$ 与 $0.0025\text{ s}$（$0.00125\text{ s}$ 时前向失稳）：

| 足部接触时间常数 $\tau_c$ | 单步 VJP 精度 | 10 步 float64 梯度范数 | 8 s 系统辨识平均误差（精确梯度） | 策略跟踪回报（裁剪 / 未裁剪） |
| :--- | :---: | :---: | :---: | :---: |
| 0.02 s（默认） | 精确（$10^{-6}$–$5\times 10^{-5}$） | 39 | < 0.2% | 0.91 / 0.66 |
| 0.01 s（两子步下限） | 精确 | — | 7.1% | 0.92 / 0.66 |
| 0.005 s（直接刚度） | 精确 | — | 19.6% | 0.77 / <10 轮发散 |
| 0.0025 s（近刚体） | 精确（90 分位 $<2\times 10^{-4}$） | $1.9\times 10^4$ | 44%（FD/CMA-ES：11–25%） | — |

这一组控制变量实验揭示了关键机理：**刚性接触破坏优化的真正原因在于多步真实灵敏度的剧烈放大，与此同时单步梯度依然保持数值精确**。当 $\tau_c < 0.005\text{ s}$ 时，精确梯度在系统辨识上的优势被有限差分和 CMA-ES 反超；在 $0.005\text{ s}$ 的策略训练中，约 5% 的逐样本梯度超过批次中位数的 $10^3$ 倍，未裁剪训练在 10 次更新内直接发散。而在 Suh 等人的经典一维推块算例中，凸软接触加隐式步进在高刚度 $k$ 下仍将一阶梯度方差压低至显式罚接触模型的 $10^{-4}$–$10^{-19}$。

## 优势与局限性

**优势**
- **原样兼容 MuJoCo 且反向比前向更便宜**：无需改写模型即可获得 ~5× MuJoCo Warp 的前向速度，并以低于单步前向的开销拿到状态、控制与物理参数的精确梯度，直接打通了工程落地瓶颈。
- **按位精确重放的系统严谨性**：通过显式舍入内建函数消除编译器 FMA 收缩差异，在 49,152 个世界上验证了零失配，解决了 GPU 可微碰撞中隐蔽且致命的数值分歧问题。
- **高度克制的可证伪实验设计**：用五个可证伪假设明确呈现推箱停滞、刚度引发灵敏度爆炸和噪声下参数不可观测等边界，避免对可微仿真做过度宣传。

**局限性**
- **float32 长尾误差与未收敛迭代**：在 float64 求解器自身发生接触集合分歧的 0.57% 状态上，float32 前向存在重尾误差；一旦 Newton 触达迭代上限，隐式伴随求的是非收敛点的导数；跨接触建立/脱离与粘滑切换时梯度仅为单侧导数。
- **物理特性与自由度覆盖上限**：暂不支持球铰（ball joints）、6D 接触、weld/flex 约束、非地形高度场、流体力以及超过 128 自由度的模型。
- **确定性边界与规划实时性**：按位确定性仅在独占 GPU 且固定硬件/编译器版本下成立，多进程共享 GPU 时 box–box 接触顺序可能变化；滚动时域规划耗时（约 70 ms/次）尚未达到实时闭环频率。

## 对研究与工程实践的启发

1. **梯度精确不等于易于优化，接触柔度直接决定多步优化地形**：NablaEngine 清楚展示了“单步导数精确到 $10^{-5}$，多步梯度却放大 $10^3$ 倍而失效”的现象。一阶物理优化想要稳定生效，必须把适度的接触柔度、短反传窗口、步长衰减与基于批次中位数的逐样本余切裁剪作为一个整体协同设计。
2. **采样与梯度应作为互补算子联合使用**：采样善于跨越 $\sim 10\,\mu\text{m}$ 级别的离散接触集合跳变与全局非凸壁垒，精确梯度则擅长在连续摩擦模态内高速精修轨迹与在线纠偏。“MPPI + 两步梯度精修”以及“RL 策略 + 梯度动作修正”为实用接触丰富控制给出了清晰范式。
3. **对最优性条件隐式求导优于展开求解器循环**：在 GPU 可微物理引擎设计中，记录收敛后的矩阵分解因子（$L_H, L_Q$）并用非收缩算术按位重放碰撞几何，能够彻底绕开迭代展开的显存墙并把反向代价压到前向以下，为下一代可微仿真器提供了极具参考价值的系统蓝图。

</div>

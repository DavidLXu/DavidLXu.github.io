---
title: "[Paper Notes] DexEngine: Scaling Human Demonstrations into Physically Executable Whole-Robot Data"
date: 2026-12-01
permalink: /posts/2026/12/dexengine-paper-notes/
excerpt: "DexEngine turns nine human hand-object datasets into 65K physically executable bimanual arm-hand trajectories (325K episodes) across four dexterous hands by solving scene placement and branch-consistent arm IK before wrist-space residual RL."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - Bimanual Manipulation
  - Human-to-Robot Transfer
  - Retargeting
  - Reinforcement Learning
  - Simulation
  - Sim-to-Real
  - Robot Datasets
---

<div data-lang="en" markdown="1">

## TL;DR

Retargeting human hand–object demonstrations into whole-robot training data usually breaks at one of two points: kinematic retargeting ignores contact dynamics, while physics-based retargeting optimizes floating hands whose resulting wrist motions violate real arm kinematics. **DexEngine** flips the order by enforcing whole-arm feasibility *before* physics simulation. For each human clip, it searches a discretized scene-placement grid using a precomputed reachability map and dynamic-programming coarse-path IK to find a smooth, collision-free arm–hand kinematic reference. It then trains a single wrist-space residual RL policy per bundle of up to **64 clips**, resetting the arms to that precomputed reference during random starts so every rollout stays on one consistent IK branch.

Applied across nine public human hand–object datasets on an RB-Y1 bimanual robot with four dexterous hands (**Wuji 2, SharpA, Tesollo DG-5F-S, XHand Pro**), DexEngine converts 15,555 clips into **20,768 accepted hand-specific clips**, then runs zero-retraining pose augmentation and multi-appearance rendering to release **~65,000 trajectories (116 h)** and **~325,000 episodes (578 h)**. On 64 TACO clips with arms attached, DexEngine reaches **0.90 ADD-AUC** (98.4% SP-SR, 84.4% MP-SR) in **3.9 GPU-minutes/clip**—outperforming prior floating-hand RL methods while running over **10× faster**. Downstream policy evaluations show that kinematic replay and post-hoc arm attachment largely fail (0–6% success), whereas DexEngine data lift simulated success to **53%/40%** (Diffusion Policy, L0/L1) and **65%/50%** (GR00T N1.7). Mid-training GR00T N1.7 on DexEngine's embodiment-specific dataset raises simulation success to **76%/57%** and zero-shot real-robot success (with zero real training data) from **20%/0%** to **73%/27%**.

## Paper and reading version

**DexEngine: Scaling Human Demonstrations into Physically Executable Whole-Robot Data**, by Wongyun Yu, Honggeun Kim, Donguk Lee, Minchan Kim, Kyoung Whan Choe, and Minsu Cho (POSTECH and RLWRLD). These notes cover **arXiv:2611.33579v1**, submitted November 25, 2026. [arXiv abstract](https://arxiv.org/abs/2611.33579v1) · [PDF](https://arxiv.org/pdf/2611.33579v1) · [HTML](https://arxiv.org/html/2611.33579v1) · [Project page](https://wongyun-yu.github.io/dexengine/) · [Code](https://github.com/wongyun-yu/DexEngine) · [Dataset](https://huggingface.co/datasets/Wongyun/DexEngine)

## Problem formulation: feasibility first, physics second

Three gaps have kept human-to-robot pipelines from producing train-ready whole-robot datasets. Kinematic pipelines (such as UniDex and HuRo) scale easily, yet omit contact forces so replayed fingers often sink into objects or fail to lift them. Physics-based pipelines (ManipTrans, DexMachina, SPIDER, CHORD, FlashDexRetarget) enforce contact dynamics on floating hands while leaving arm reach, joint velocity limits, and self- or table-collisions unchecked. Meanwhile, arm-inclusive physics pipelines (OATH, DexMan, GNR) skip scene-placement search and scale to fewer than 1,000 demonstrations.

DexEngine formalizes whole-robot retargeting as constrained trajectory tracking over a bimanual joint sequence $Q = \{q_t\}$ (both 7-DoF arms plus dexterous hands) and a rigid scene placement $\xi = (x, y, z, \psi)$ relative to the robot base:

$$
\min_{Q, \xi} \; E = \sum_t \sum_j d\big(\hat{O}_t^j, O_t^j\big) \quad \text{s.t.} \quad Q \in \mathcal{F}(\xi),
$$

where $\hat{O}_t^j \in SE(3)$ is the demonstrated pose of object $j$ transformed by $\xi$ and retimed with the robot, $O_t^j$ is the simulated pose produced by executing $Q$, and $\mathcal{F}(\xi)$ denotes motions within joint position and velocity limits without arm penetration into the table, fixed objects, torso, or the opposite arm. Solving physics first with floating hands often drifts wrist poses outside $\mathcal{F}(\xi)$—even at DexEngine's chosen placements, attaching arms after floating-hand RL drops **26% more clips** (66% vs. 89% kept). DexEngine therefore resolves $\xi$ and a feasible reference $Q \in \mathcal{F}(\xi)$ first, then minimizes $E$ via residual RL.

```mermaid
flowchart TD
    A["9 human HOI datasets (7,899 sequences → 15,555 clips)"] --> B["Stage 1: Data preparation — z-up align, 1 object/hand split, error filter (12,944 clean)"]
    B --> C["Stage 2: Floating-hand retargeting & initial penetration repair"]
    C --> D["Reachability-map placement search (3.5 cm grid × 96 orientations, ≥80% coverage)"]
    D --> E["Branch-consistent arm IK & retiming (DP coarse path + 32 starts → 7,096 kept)"]
    E --> F["Stage 3: Physics correction — bundle ≤64 clips, wrist-space residual RL, reference-arm starts"]
    F --> G["Clip acceptance (≥10% rollouts complete → 5,192 clips/hand, 20,768 total)"]
    G --> H["Stage 4: Zero-retraining pose aug + 5× visual aug (~65K trajectories → ~325K episodes)"]
```

## Core method

### 1. Data preparation and clip filtering

Nine public MANO-annotated datasets—HOT3D, OakInk2, TACO, GRAB, ARCTIC, HRDexDB, H2O, HO-Cap, and DexCanvas—are resampled to 50 Hz and rotated into a common gravity-aligned $z$-up frame. Table planes are read from tabletop datasets or inferred from resting objects; elevated resting objects receive either a tracked lower object or an object-only support disc that does not block robot hands.

To assign clean per-hand rewards during RL, sequences longer than 15 s are split at quiet intervals into $\ge 5\text{ s}$ pieces and cut whenever a hand switches manipulated objects (preserving handovers and bimanual sharing of one object). Filtering removes tracking jumps, floating/sinking objects, clips shorter than 1 s, and clips with $>20\text{ mm}$ mean fingertip retargeting error, retaining **12,944** clean clips on average across the four hands.

### 2. Kinematic reference generation before physics

Human hands are first retargeted to floating robot hands via constrained MuJoCo keypoint optimization matching the palm pose and five fingertips (removing backward finger hyperextension on Tesollo and Wuji 2). Before placement search, near-table wrist collisions are reduced by tilting the hand up to $20^\circ$ (lifting $\le 30\text{ mm}$) around contacting fingertips, and any first-frame hand–object or hand–table penetration is removed via a 3-stage Nelder–Mead optimization (fingers only, wrist only, then joint) blended back through a short prepended lead-in.

Next, DexEngine searches a 4-DoF placement grid $\xi = (x, y, z, \psi)$ spanning $\pm 42\text{ cm}$ forward and $\pm 73.5\text{ cm}$ sideways at $3.5\text{ cm}$ resolution, 72 yaws in $2.5^\circ$ increments across $[-90^\circ, 90^\circ)$, and 1–7 heights ($7\text{ cm}$ spacing; 12 for tableless ARCTIC)—up to 541,800 candidates (928,800 for ARCTIC). Running full IK on every candidate is prohibitively slow, so DexEngine uses a two-step search:

- **Reachability-map screening:** A precomputed map per arm–hand pair stores up to four IK solutions (separated by $\ge 25^\circ$) for each $3.5\text{ cm}$ voxel and 96 farthest-point-sampled wrist orientations. A frame counts as covered if a stored solution within its $3\times 3\times 3$ neighborhood and top-3 orientations keeps arm and hand links above a lenient table margin. Candidates must cover $\ge 80\%$ of frames per active arm and keep objects on the tabletop outside a $15\text{ cm}$ torso-adjacent strip.
- **Coarse-path guided arm IK:** A 7-DoF arm has multiple IK branches; frame-by-frame IK jumps across branches, while naive sequential IK from a rest pose locks onto a branch that later hits joint limits or the table. DexEngine runs dynamic programming over stored map solutions on sparse frames (every 0.4 s) to minimize velocity-normalized joint travel, table penetration, and joint-limit proximity, then interpolates a continuous **coarse path**. Full sequential damped least-squares IK then launches 32 runs (1 starting from the coarse path plus 31 random starts), merging to up to 8 distinct trajectories and re-solving any frame that drifts $>1\text{ cm}$ from the coarse path or local $\pm 0.5\text{ rad}$ perturbations. Passing runs must stay within $30\text{ mm}$ wrist error on 99% of frames, avoid jumps ($>1\text{ rad}$ L2 or $>180^\circ$ elbow swivel in 0.5 s), and keep penetrations $\le 2\text{ mm}$. Among passing runs, the arm selects minimum elbow swivel, then both arms are checked for mutual and fixed-object clearance.

After brief arm refinement and smooth hand-separation offsets, **retiming** stretches any frame interval whose fastest arm or finger joint exceeds $1/\gamma \approx 87\%$ ($\gamma = 1.15$) of its velocity limit by $\sigma_i = \max(1, \gamma \rho_i)$ and resamples at 50 Hz, discarding clips stretched over $3\times$ (kept clips average $1.15\times$, 90th percentile $1.42\times$). Across the four hands, **7,096** clips on average pass into physics correction.

### 3. Physics correction via bundled wrist-space residual RL

Up to **$K=64$ clips** from the same dataset (sharing active arms, articulation structure, and table presence) are packed into one bundle and trained from scratch in Isaac Lab (100 Hz physics, 50 Hz policy) with PPO across 4,096 parallel environments for 1,600 iterations (~210M environment steps). Each hand has its own lightweight 2-layer, width-64, 4-head Transformer actor (over 17 structured tokens) and value head sharing one critic trunk, so each hand receives credit only for its own reward. The policy takes no clip ID, identifying clips purely from reference and object states.

Two design choices make whole-arm residual RL both fast and transferable:

- **Wrist-space residual actions with look-ahead:** At step $t$, the policy outputs an EMA-smoothed residual $u_t = (u_t^p, u_t^R, u_t^f)$ that shifts the wrist pose $\ell = 5$ frames ($0.1\text{ s}$) ahead to offset arm controller lag:

$$
p_t^* = \hat{p}_{t+\ell} + \delta_p\,\mathrm{sat}(u_t^p), \qquad R_t^* = \hat{R}_{t+\ell}\exp\!\big(\delta_R\,\mathrm{sat}(u_t^R)\big),
$$

with $\delta_p = 7\text{ cm}$ and $\delta_R = 120^\circ$. The corrected wrist pose passes through a low-pass filter (weight 0.4) into damped least-squares differential IK (damping 0.05) to produce 7-DoF arm targets driven by PD control ($K_p=900, K_d=90$) with gravity compensation and velocity lead $(K_d/K_p)\dot{\hat{q}}_{t+\ell}$. Finger residuals directly shift normalized reference joint angles without look-ahead ($\beta = 1.5$). Because observations and rewards stay in wrist/object task space without referencing arm joints, the learned policy runs directly on rigidly transformed placements with zero retraining.
- **Reference-arm resets at random starts:** Half of training rollouts start at random frames so later manipulation phases are learned early. Since a wrist pose admits multiple arm configurations, re-solving IK independently at each random frame causes $>20^\circ$ joint jumps between adjacent frames in **43%** (right) and **32%** (left) of frame pairs, destabilizing RL. Resetting the arm directly to the precomputed branch-consistent kinematic reference removes branch switching across all rollout phases.

The per-hand reward combines hand tracking (with a $2\text{ cm}$ dead-zone tolerance on fingertips so robot hands can adopt embodiment-appropriate grasps), object tracking (position, rotation, farthest surface keypoint, articulation angle; ramped from $1\times$ to $4\times$ over 75% of training), contact and force terms (contact matching, grip force with weight 10.0, grip progress, pre-grasp palm, and directional force along $\hat{a}_o + g\hat{z}$), and residual/action-rate regularizers. Early training ramps gravity up from zero and decays friction over the first 10% of iterations while tightening a sliding termination window ($-0.5\text{ s}$ to $+0.1\text{ s}$) from $10\text{ cm}/180^\circ$ down to $5\text{ cm}/90^\circ$. A clip is accepted if at least **10%** of $\ge 64$ evaluation rollouts complete from frame 0, yielding **5,192 clips per hand** on average (**20,768 total**).

### 4. Zero-retraining pose augmentation and LeRobot dataset generation

For each accepted clip, DexEngine selects the completed rollout with lowest terminal object error (filtering out the 1.0%–5.2% of trajectories with $>2\text{ cm}$ arm–arm or arm–torso penetration, since self-collision is disabled during RL exploration). To scale placement diversity cheaply, it draws alternative placements at the same height from the screening survivors, reruns arm IK and retiming, and executes the trained residual policy **without retraining**. On Wuji 2, **85.2%** of 31,272 tested variants produce valid rollouts, giving 78.0% of accepted clips at least one extra placement and 65.8% at least three.

Keeping up to 3–4 visible, farthest-point placements per clip produces **~65,000 trajectories (116 h)** across the four hands. Each trajectory is rendered under **5 appearances** (1 fixed plus 4 randomized materials, lighting, HDRI domes, and up to 3 collision-free distractors) from rectified ZED Mini stereo egocentric RGB-D ($1280\times 720$ + left depth, 30 Hz) and frontal exocentric RGB ($1920\times 1920$, 30 Hz), paired with 50 Hz joint states, absolute PD targets, object poses, per-link normal contact forces, and VLM-annotated task and phase sub-instructions (Claude Sonnet 5.5 with rule verification and Claude Opus 5.5 fallback), packaged as **~325,000 LeRobot v2.1 episodes (578 h)**.

## Experiments and main results

### 1. Retargeting accuracy, efficiency, and ablations

Evaluated on 64 two-handed TACO clips (SharpA hand, NVIDIA L40S, best of 64 rollouts for policy methods, early termination off), DexEngine dominates both floating-hand and arm-mounted regimes:

| Method | Embodiment | Clips / policy ($K$) | GPU-min / clip | ADD-AUC | SP-SR (%) | MP-SR (%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| ManipTrans | Floating hand | 1 | 122.7 | 0.63 | 70.3 | 26.6 |
| DexMachina | Floating hand | 1 | 120.0 | 0.59 | 81.2 | 0.0 |
| SPIDER | Floating hand | 1 | **2.3** | 0.62 | 78.1 | 23.4 |
| CHORD | Floating hand | 1 | 118.4 | 0.87 | 90.6 | 78.1 |
| EgoEngine | Floating hand | 1 | 6.8 | 0.56 | 65.6 | 50.0 |
| FlashDexRetarget | Floating hand | 64 | 44.7 | 0.86 | 89.1 | 71.9 |
| **DexEngine (Ours)** | Floating hand | 64 | 2.8 | **0.93** | **98.4** | **89.1** |
| **DexEngine (Ours, dataset)** | RB-Y1 arms + hand | 64 | **3.9** | 0.90 | 98.4 | 84.4 |
| **DexEngine (Ours)** | RB-Y1 arms + hand | 32 | 9.4 | 0.94 | **100.0** | 90.6 |
| **DexEngine (Ours)** | RB-Y1 arms + hand | 1 | 290.0 | **0.97** | **100.0** | **93.8** |

Even when scored by the *mean* across 64 rollouts (Table S5), arm-mounted DexEngine ($K=64$, ADD-AUC 0.83, SP-SR 86.9%, MP-SR 64.1%) still exceeds every prior floating-hand baseline. Across the full released Wuji 2 dataset (15,796 trajectories), recorded trajectories achieve **0.935 ADD-AUC**, **95.7% SP-SR**, and **94.2% MP-SR**.

Ablations isolate each pipeline mechanism:

- **Placement search & arm IK (Tables S7, E.7):** Searching placements lifts kept clips on 128 Wuji 2 samples from **1.6%** (default position) to **43.8%** in 68.7 s/clip, nearly matching exhaustive search (**45.3%**) at one-third the time (222 s/clip). On the 64 TACO clips, DexEngine's arm IK keeps **89%** of clips vs. **28%** for single-run sequential IK from rest, **70%** without the coarse path, and **59%** without selecting among runs.
- **Arm attachment in RL (Table 3, early termination on):** Wrist-space residuals with reference-arm resets reach **0.900 ADD-AUC / 85.9% SP-SR / 81.2% MP-SR**. Re-solving IK at random starts drops wrist-space RL to **0.832 / 75.0% / 71.9%** (worse than disabling random starts altogether at **0.888 / 82.8% / 79.7%**). Moving residuals to arm-joint space drops performance to **0.856 / 76.6% / 73.4%** with reference resets and collapses to **0.544 / 25.0% / 20.3%** when re-solving IK.
- **Reward and physics sensitivity (Tables S8, S9):** Dropping the contact/force reward terms produces the steepest reward-ablation decline (ADD-AUC **0.900 → 0.837**, MP-SR **81.2% → 70.3%**). Halving or doubling object mass at test time without retraining leaves MP-SR completely unchanged (**84.4%**), while halving contact friction lowers MP-SR moderately to **73.4%**.

### 2. Physics correction and mid-training for visuomotor policies

Three bimanual tasks—**Pick-and-Place (P&P)**, **Pour**, and **Sweep** (20 Wuji 2 clips per task, densely augmented up to 100 placements × 20 appearances)—evaluate Diffusion Policy (trained from scratch) and GR00T N1.7 (fine-tuned from public weights) on 100 seen-placement scenes (**L0**) and 100 held-out-placement scenes (**L1**) per task. Mid-training runs GR00T N1.7 for 100K steps on all **73,665 Wuji 2 episodes** (13.5M frames) excluding the task source sequences, then fine-tunes for 40K steps.

| Data & Policy | P&P (L0 / L1) | Pour (L0 / L1) | Sweep (L0 / L1) | Mean (L0 / L1) |
| --- | :---: | :---: | :---: | :---: |
| Kinematic replay — Diffusion Policy | 0 / 0 | 0 / 2 | 0 / 1 | 0 / 1 |
| Kinematic replay — GR00T N1.7 (≈150 passes) | 12 / 8 | 3 / 4 | 3 / 3 | 6 / 5 |
| SPIDER + arm — Diffusion Policy | 0 / 1 | 0 / 0 | 4 / 3 | 1 / 1 |
| SPIDER + arm — GR00T N1.7 (40K steps) | 4 / 5 | 2 / 1 | 2 / 2 | 3 / 3 |
| DexEngine (Ours) — Diffusion Policy | 32 / 32 | 58 / 39 | 70 / 48 | 53 / 40 |
| DexEngine (Ours) — GR00T N1.7 (40K steps) | 50 / 45 | 74 / 52 | 70 / 54 | 65 / 50 |
| **DexEngine (Ours) — GR00T N1.7 + mid (40K steps)** | **72 / 48** | **75 / 61** | **81 / 62** | **76 / 57** |

Without physics correction, fingers visibly penetrate objects by 12–18 mm in training frames and fail to establish stable grasps at test time, leaving both Diffusion Policy and GR00T near zero even after 3.5–5× more fine-tuning steps. SPIDER + arm also stalls at $\le 5\%$ because its post-hoc arm attachment misses wrist targets by $>3\text{ cm}$ in 28% of trajectories. Extending GR00T fine-tuning to ~150 passes without mid-training memorizes L0 (**82%**) while leaving L1 flat at **50%** (Table S10), confirming that mid-training primarily improves spatial generalization to held-out placements.

### 3. Zero-shot sim-to-real deployment

Deployed on a physical **RB-Y1 with two Wuji 2 hands** using **zero real-world training demonstrations** (one clip per task: alarm clock P&P, bowl-to-cup Pour, brush-to-box Sweep; 5 trials each at L0 and L1; 3D-printed green objects plus a real brush, trained with 35 visual appearances), open-loop trajectory replay succeeds in **87% (L0) / 80% (L1)** of trials, verifying physical fidelity.

| Real-Robot Method (5 trials / task / level) | P&P (L0 / L1) | Pour (L0 / L1) | Sweep (L0 / L1) | Mean (L0 / L1) |
| --- | :---: | :---: | :---: | :---: |
| Open-loop trajectory replay | 80 / 80 | 80 / 60 | 100 / 100 | 87 / 80 |
| GR00T N1.7 (sim fine-tune only) | 20 / 0 | 40 / 0 | 0 / 0 | 20 / 0 |
| **GR00T N1.7 + mid (sim mid-train + fine-tune)** | **60 / 0** | **80 / 20** | **80 / 60** | **73 / 27** |

Without DexEngine mid-training, sim-only GR00T collapses on real hardware (20% L0, 0% L1); mid-training jumps L0 success to **73%** and unlocks nonzero generalization (**27%**) on held-out placements.

## Strengths and limitations

**Strengths.** DexEngine resolves a subtle architectural contradiction in human-to-robot data engines: arm constraints must be respected *before* RL so contacts are learned inside reachable space, yet the RL policy itself should act in arm-agnostic wrist space so it remains lightweight and zero-shot reusable across new placements. The empirical proof that kinematic replay fails for visuomotor fine-tuning (0–6% vs. 53–76%) and that mid-training on simulated whole-robot human conversions transfers zero-shot to real bimanual hardware is clear and well-controlled. Releasing multi-hand, multi-view, contact-annotated LeRobot data (578 h) makes the work immediately reusable.

**Limitations.** First, clip attrition is high: only ~33% of initial clips (5,192 of 15,555) survive to final robot data. A fixed torso and base eliminate nearly half of clean clips (e.g., 97% of GRAB clips translate a wrist $\ge 2\text{ m}$), and tableless bimanual articulated manipulation (ARCTIC) passes physics correction only 14–26% of the time. Second, arm–arm and arm–torso collisions are turned off during RL training and only filtered post-hoc at a $2\text{ cm}$ penetration threshold, which leaves minor self-contact artifacts in up to 1–5% of raw rollouts before filtering. Third, closed-loop PPO training per bundle still requires substantial compute at web scale, and real-robot evaluation covers only three single-clip tasks (5 trials per level) where held-out placement success remains modest (27% L1, 0% on P&P L1).

## Takeaways for research and practice

1. **Solve embodiment kinematics before dynamics, keep RL in task space.** Checking reachability and locking a single IK branch before RL prevents floating-hand solutions from drifting out of arm workspace, while keeping residuals and observations wrist-relative unlocks free pose augmentation via re-simulation.
2. **Consistent arm resets are essential for DeepMimic-style random starts on redundant arms.** For 7-DoF manipulators, per-frame IK at random starts injects severe branch-switching noise—enough to make random starts *worse* than starting from frame 0.
3. **Kinematic retargeting is insufficient for fine-tuning dexterous visuomotor policies.** Even visually plausible trajectories with millimeter-scale finger penetration teach policies to miss physical grasps; contact-verified simulation data are necessary for fine-tuning and valuable for embodiment-specific mid-training before real deployment.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

将人类手-物交互演示重定向为全身机器人训练数据，通常会在两个环节失效：纯运动学重定向忽略接触动力学，导致手指穿模或无法真正抓取物体；基于物理的重定向大多只在悬浮手（floating hand）上优化，求出的手腕轨迹往往超出真实机械臂的可达空间或触发关节限位与碰撞。**DexEngine** 反转了这一顺序，在进入物理仿真*之前*先满足双臂运动学可行性：它利用预计算的可达性地图在网格上搜索合适的场景摆放位置，再用动态规划粗路径引导机械臂逆运动学（IK），为每段人类片段生成平滑、无碰撞且分支一致的运动学参考；随后以最多 **64 个片段**为一组，在手腕任务空间中训练残差强化学习（RL）策略，并在随机帧重置时将机械臂复位到预计算的参考构型，彻底避免 IK 分支跳变。

在 RB-Y1 双臂机器人与四款灵巧手（**Wuji 2、SharpA、Tesollo DG-5F-S、XHand Pro**）上，DexEngine 将 9 个公开人类手-物数据集的 15,555 个片段转化为 **20,768 个通过物理验证的单手型片段**，再通过免重训的位姿增强与多外观渲染生成约 **65,000 条轨迹（116 小时）**、**325,000 条 episode（578 小时）**并开源。在 64 个 TACO 片段上，即便挂载双臂，DexEngine 仍以每片段 **3.9 GPU-分钟**的开销取得 **0.90 ADD-AUC**（SP-SR 98.4%，MP-SR 84.4%），精度超过此前所有悬浮手物理重定向方法，速度较 RL 基线快 **10 倍以上**。下游视觉运动策略实验证明，纯运动学回放与事后挂臂数据几乎完全失效（成功率 0–6%），而 DexEngine 数据将仿真成功率提升至 **53%/40%**（Diffusion Policy，L0/L1）与 **65%/50%**（GR00T N1.7）；在此数据上进行具身中期训练（mid-training）后，GR00T N1.7 仿真成功率进一步升至 **76%/57%**，在零真实训练数据的真机测试中也从 **20%/0%** 跃升至 **73%/27%**。

## 论文与阅读版本

**DexEngine: Scaling Human Demonstrations into Physically Executable Whole-Robot Data**，作者为 Wongyun Yu、Honggeun Kim、Donguk Lee、Minchan Kim、Kyoung Whan Choe 与 Minsu Cho（POSTECH 与 RLWRLD）。本笔记基于 2026 年 11 月 25 日提交的 **arXiv:2611.33579v1**。[arXiv 摘要](https://arxiv.org/abs/2611.33579v1) · [PDF](https://arxiv.org/pdf/2611.33579v1) · [HTML](https://arxiv.org/html/2611.33579v1) · [项目主页](https://wongyun-yu.github.io/dexengine/) · [代码](https://github.com/wongyun-yu/DexEngine) · [数据集](https://huggingface.co/datasets/Wongyun/DexEngine)

## 问题建模：先满足运动学约束，再优化物理误差

现有从人类演示生成机器人数据的管线面临三重瓶颈：纯运动学重定向（如 UniDex、HuRo）规模大，但缺乏接触力约束，回放时手指常穿透物体或抓不起目标；基于物理的方法（ManipTrans、DexMachina、SPIDER、CHORD、FlashDexRetarget）主要针对悬浮手，忽视了机械臂的工作空间、关节速度限制和碰撞；少数包含机械臂的物理管线（OATH、DexMan、GNR）缺少场景摆放搜索，规模不足千条演示。

DexEngine 将全身重定向建模为带约束的物体轨迹跟踪问题，求解双臂与灵巧手联合轨迹 $Q = \{q_t\}$ 以及场景相对机器人基座的刚体摆放位姿 $\xi = (x, y, z, \psi)$：

$$
\min_{Q, \xi} \; E = \sum_t \sum_j d\big(\hat{O}_t^j, O_t^j\big) \quad \text{s.t.} \quad Q \in \mathcal{F}(\xi),
$$

其中 $\hat{O}_t^j \in SE(3)$ 是物体 $j$ 经摆放变换 $\xi$ 与重定时后的目标演示位姿，$O_t^j$ 是机器人在物理仿真中执行 $Q$ 产生的物体位姿，$\mathcal{F}(\xi)$ 表示满足关节位置/速度上限，且机械臂不穿透桌面、固定物体、躯干或另一条手臂的运动学可行集。若先用悬浮手做物理修正再挂接机械臂，悬浮手常会把腕部推到机械臂无法跟随的区域——即使沿用 DexEngine 选出的摆放位置，事后挂臂也会多丢弃 **26% 的片段**（保留率从 89% 降至 66%）。因此，DexEngine 选择先求解满足 $\mathcal{F}(\xi)$ 的摆放与机械臂参考轨迹，再在仿真中用残差 RL 最小化物体跟踪误差 $E$。

```mermaid
flowchart TD
    A["9 个人类手-物交互数据集（7,899 段序列 → 15,555 个片段）"] --> B["阶段 1：数据预处理 — z 轴对齐、每手单物体切分、异常过滤（保留 12,944 个）"]
    B --> C["阶段 2：悬浮手重定向与首帧穿模修复"]
    C --> D["可达性地图场景摆放搜索（3.5 cm 网格 × 96 姿态，覆盖率 ≥80%）"]
    D --> E["分支一致双臂 IK 与速度重定时（DP 粗路径 + 32 起点 → 保留 7,096 个）"]
    E --> F["阶段 3：物理修正 — ≤64 片段打包、手腕空间残差 RL、参考臂随机起点"]
    F --> G["片段验收（≥10% rollout 通关 → 每手型均留 5,192 个，共 20,768 个）"]
    G --> H["阶段 4：免重训位姿增强 + 5 倍视觉增强（~6.5 万条轨迹 → ~32.5 万条 episode）"]
```

## 核心方法

### 1. 数据预处理与片段清洗

系统统一汇总 9 个公开 MANO 标注数据集（HOT3D、OakInk2、TACO、GRAB、ARCTIC、HRDexDB、H2O、HO-Cap、DexCanvas），重采样至 50 Hz 并旋转至统一的重力 $z$ 轴朝上坐标系。桌面高度直接读取自桌面数据集或依据静止物体推断；悬空静止物体若下方无被跟踪支撑物，则放置仅与物体碰撞、不阻挡机械手的虚拟支撑圆盘。

为了在 RL 中给左右手分配清晰的专属物体奖励，长于 15 秒的序列在物体静止处切分为 $\ge 5\text{ s}$ 的子段，并在任一只手切换操作物体时切开（保留双手交接与共持同一物体的连贯片段）。随后剔除追踪跳变、物体悬空或沉入桌面、短于 1 秒及重定向后指尖平均偏差超过 20 mm 的片段，四款手型平均保留 **12,944** 个干净片段。

### 2. 物理仿真前的运动学参考生成

首先仿照 SPIDER 在 MuJoCo 中对单帧手掌与五指指尖做软约束优化，将人类 MANO 手势重定向到悬浮机械手（对 Tesollo 和 Wuji 2 移除手指反向过伸范围）。针对手腕近桌面穿模问题，先绕接触指尖倾转手部（至多 $20^\circ$，抬升 $\le 30\text{ mm}$），再用三阶段 Nelder–Mead 优化（先调手指、再调手腕、最后联合调整）消除首帧穿模，并在片段前拼接平滑导入段。

接着在 4 自由度场景摆放网格 $\xi = (x, y, z, \psi)$ 上搜索可行位姿：前后 $\pm 42\text{ cm}$、左右 $\pm 73.5\text{ cm}$（步长 $3.5\text{ cm}$）、$[-90^\circ, 90^\circ)$ 内 72 个偏航角（步长 $2.5^\circ$）及 1–7 个高度（间隔 $7\text{ cm}$，无桌面的 ARCTIC 为 12 个），最多达 541,800 个候选（ARCTIC 为 928,800）。为避免暴力 IK 开销，搜索分为两步：

- **可达性地图粗筛：** 为每种臂-手组合预先构建 $3.5\text{ cm}$ 体素 × 96 个最远点采样腕部姿态的可达性地图，每格存至多 4 组间隔 $\ge 25^\circ$ 的 IK 解。只要目标腕姿的 $3\times 3\times 3$ 邻域与最近 3 个姿态中存在满足宽松桌面高度裕度的存储解，即记为覆盖帧。候选摆放须保证每条活动臂覆盖率 $\ge 80\%$，且物体位于桌面内、远离机器人躯干前 $15\text{ cm}$ 禁区。
- **粗路径引导的分支一致双臂 IK：** 7 自由度机械臂存在多组 IK 分支，逐帧独立求解会剧烈跳变，从静止位姿单路递推又容易半途撞上限位或桌面。DexEngine 先以 0.4 秒为间隔在稀疏帧上做动态规划（DP），综合最小化速度归一化关节位移、桌面穿透与限位惩罚，插值出全局连续的**粗路径（coarse path）**；再发起 32 路阻尼最小二乘递推 IK（1 路源自粗路径首帧，31 路随机初始化），合并至多 8 条不同轨迹，对漂移超过 $1\text{ cm}$ 的帧用粗路径或 $\pm 0.5\text{ rad}$ 邻域扰动重解。合格轨迹须满足 99% 帧腕部误差 $\le 30\text{ mm}$、无单步跳变（$>1\text{ rad}$ L2 或 0.5 秒内肘部自旋 $>180^\circ$）且碰撞穿透 $\le 2\text{ mm}$；单臂选肘部自旋最小者，再联合校验双臂互碰与固定物体干涉。

经过细微臂部微调与双手分离平滑偏移后，**速度重定时（retiming）**对任一关节速度超过上限 $1/\gamma \approx 87\%$（$\gamma = 1.15$）的帧间隔按 $\sigma_i = \max(1, \gamma \rho_i)$ 拉伸并重采样至 50 Hz，剔除拉伸倍率超过 3 的片段（保留片段均值 $1.15\times$，90 分位 $1.42\times$）。四款手型平均有 **7,096** 个片段进入物理修正。

### 3. 面向打包片段的手腕空间残差 RL 物理修正

将同一数据集中配置一致的至多 **$K=64$ 个片段**打包为一组，在 Isaac Lab（100 Hz 物理步长，50 Hz 策略控制）中用 4,096 个并行环境从零跑 1,600 轮 PPO（约 2.1 亿环境步）。每只手拥有独立的 2 层、宽度 64、4 头轻量 Transformer Actor（接收 17 个结构化特征 token）与专属价值头，共享 Critic 主干，使左右手分别按自身奖励更新；策略不输入片段 ID，仅凭参考轨迹与物体状态区分任务。

使全身残差 RL 兼具高精度、高吞吐与可迁移性的两项关键机制在于：

- **带前瞻的手腕空间残差动作：** 在第 $t$ 步，策略输出经指数滑动平均平滑的残差 $u_t = (u_t^p, u_t^R, u_t^f)$，作用于提前 $\ell = 5$ 帧（$0.1\text{ s}$）的参考腕姿以抵消机械臂控制滞后：

$$
p_t^* = \hat{p}_{t+\ell} + \delta_p\,\mathrm{sat}(u_t^p), \qquad R_t^* = \hat{R}_{t+\ell}\exp\!\big(\delta_R\,\mathrm{sat}(u_t^R)\big),
$$

其中 $\delta_p = 7\text{ cm}$、$\delta_R = 120^\circ$。修正后的腕姿先经低通滤波（权重 0.4），再由阻尼最小二乘微分 IK（阻尼 0.05）转为 7 轴关节目标，由带重力补偿与速度前馈 $(K_d/K_p)\dot{\hat{q}}_{t+\ell}$ 的 PD 控制器（$K_p=900, K_d=90$）执行；手指残差直接偏移归一化参考角度（$\beta = 1.5$，不加前瞻）。由于观测和奖励均定义在手腕与物体任务空间、完全不依赖机械臂关节角，训练好的策略可直接迁移到刚体平移/旋转后的新场景摆放中，**无需重新训练**。
- **随机起点复用参考臂构型：** 一半训练 rollout 从随机帧启动（DeepMimic 机制）以加速后半段学习。由于同一腕姿对应多种冗余臂构型，若在随机起点逐帧独立重解 IK，相邻帧间会出现高达 **43%**（右臂）和 **32%**（左臂）超过 $20^\circ$ 的关节跳变，严重破坏训练。将随机起点直接复位到预计算的分支一致运动学参考，让策略在整个片段的不同阶段都面对连贯的臂部运动。

单手奖励由手部跟踪（指尖保留 $2\text{ cm}$ 容差以适应异构手型抓取）、物体跟踪（位置、姿态、最远表面关键点与铰链角，前 75% 训练期权重从 $1\times$ 线性升至 $4\times$）、接触与施力项（接触点匹配、权重 10.0 的握力项、接近进展、预抓取掌心距离以及沿参考加速度与重力合力方向 $\hat{a}_o + g\hat{z}$ 的施力项）及正则化项构成。训练前 10% 逐步拉起物体重力并衰减摩擦系数，滑动提前终止窗口（$-0.5\text{ s}$ 至 $+0.1\text{ s}$）也从 $10\text{ cm}/180^\circ$ 收紧至 $5\text{ cm}/90^\circ$。评估时从第 0 帧跑至少 64 次 rollout，通关率 $\ge 10\%$ 的片段予以验收，四款手型平均保留 **5,192 个片段**（总计 **20,768 个**）。

### 4. 免重训位姿增强与 LeRobot 数据生成

对每个验收片段选取终帧物体误差最小的通关 rollout（并筛除约 1.0%–5.2% 出现 $>2\text{ cm}$ 双臂或臂-躯干穿透的轨迹，因 RL 探索期关闭了自碰撞）。随后在同高度的粗筛候选摆放中随机采样变体，仅重跑双臂 IK 与重定时，直接运行已训练好的残差策略。在 Wuji 2 手型上，31,272 个新摆放变体中有 **85.2%** 成功产出有效轨迹，使 78.0% 的片段至少获得 1 个新摆放、65.8% 至少获得 3 个。

按最远点采样保留至多 3–4 个视野良好的摆放，共得到约 **65,000 条轨迹（116 小时）**。每条轨迹渲染 **5 种外观**（1 种固定外观 + 4 种随机材质、光照、室内 HDRI 与至多 3 个无干涉干扰物），输出标定后的 ZED Mini 头部双目 RGB-D（$1280\times 720$ + 左目深度，30 Hz）、第三视角 RGB（$1920\times 1920$，30 Hz）、50 Hz 关节状态与绝对 PD 目标动作、物体真值位姿、各连杆法向接触力，以及由 Claude Sonnet 5.5 生成、规则校验、Claude Opus 5.5 兜底的指令与分阶段子指令，最终打包为约 **325,000 条 LeRobot v2.1 格式 episode（578 小时）**。

## 实验与核心结果

### 1. 重定向精度、速度与关键消融

在 64 个双手机器人 TACO 片段上（SharpA 手型，NVIDIA L40S，策略类方法取 64 次 rollout 最佳值，评测关闭提前终止），DexEngine 在精度和效率上均领先现有管线：

| 方法 | 构型 | 单策略片段数 ($K$) | GPU-分钟 / 片段 | ADD-AUC | SP-SR (%) | MP-SR (%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| ManipTrans | 悬浮手 | 1 | 122.7 | 0.63 | 70.3 | 26.6 |
| DexMachina | 悬浮手 | 1 | 120.0 | 0.59 | 81.2 | 0.0 |
| SPIDER | 悬浮手 | 1 | **2.3** | 0.62 | 78.1 | 23.4 |
| CHORD | 悬浮手 | 1 | 118.4 | 0.87 | 90.6 | 78.1 |
| EgoEngine | 悬浮手 | 1 | 6.8 | 0.56 | 65.6 | 50.0 |
| FlashDexRetarget | 悬浮手 | 64 | 44.7 | 0.86 | 89.1 | 71.9 |
| **DexEngine (Ours)** | 悬浮手 | 64 | 2.8 | **0.93** | **98.4** | **89.1** |
| **DexEngine (Ours，数据集配置)** | RB-Y1 双臂+手 | 64 | **3.9** | 0.90 | 98.4 | 84.4 |
| **DexEngine (Ours)** | RB-Y1 双臂+手 | 32 | 9.4 | 0.94 | **100.0** | 90.6 |
| **DexEngine (Ours)** | RB-Y1 双臂+手 | 1 | 290.0 | **0.97** | **100.0** | **93.8** |

即便改按 64 次 rollout 的*均值*评测（Table S5），$K=64$ 的挂臂 DexEngine（ADD-AUC 0.83，SP-SR 86.9%，MP-SR 64.1%）依然全面高于此前所有悬浮手方法。全量 Wuji 2 录制的 15,796 条轨迹平均 ADD-AUC 达 **0.935**，满足 SP-SR 与 MP-SR 标准的比例分别为 **95.7%** 和 **94.2%**。

消融实验清晰拆解了各模块贡献：

- **摆放搜索与双臂 IK（Tables S7, E.7）：** 在 128 个 Wuji 2 样本上，默认位置仅保留 **1.6%** 片段，DexEngine 摆放搜索以每片段 68.7 秒保留 **43.8%**，逼近穷举搜索的 **45.3%** 而耗时缩短至三分之一（222 秒）。在 64 个 TACO 片段上，完整双臂 IK 保留 **89%**，远高于从静止位姿单路递推 IK（**28%**）、去掉粗路径（**70%**）及去掉多路优选（**59%**）。
- **RL 挂臂设计（Table 3，开启提前终止）：** 手腕空间残差 + 参考臂重置取得最高分（**0.900 ADD-AUC / 85.9% SP-SR / 81.2% MP-SR**）。若随机起点改用独立 IK 重解，指标跌至 **0.832 / 75.0% / 71.9%**，反不如关闭随机起点（**0.888 / 82.8% / 79.7%**）；若将残差改到 7 轴关节空间，参考重置时跌至 **0.856 / 76.6% / 73.4%**，叠加 IK 重解则崩塌至 **0.544 / 25.0% / 20.3%**。
- **奖励与物理鲁棒性（Tables S8, S9）：** 去掉接触与施力奖励项造成最大退化（ADD-AUC 从 **0.900 降至 0.837**，MP-SR 从 **81.2% 降至 70.3%**）。测试时免重训将物体质量减半或加倍，MP-SR 完全不变（**84.4%**）；将接触摩擦减半，MP-SR 仍保持 **73.4%**。

### 2. 物理修正与中期训练对视觉运动策略的影响

在 **Pick-and-Place（P&P）**、**Pour（倾倒）**与 **Sweep（清扫）**三项双臂任务上（每任务 20 个 Wuji 2 片段，密集增强至多 100 摆放 × 20 外观），论文比较了从零训练的 Diffusion Policy 与从公开权重微调的 GR00T N1.7，并在训练摆放（**L0**）与留出未见摆放（**L1**）各测 100 个物理可执行场景。中期训练（+ mid）先用排除任务源序列后的全部 **73,665 条 Wuji 2 episode**（1,350 万帧）训练 GR00T N1.7 共 10 万步，再微调 4 万步。

| 数据来源与策略 | P&P (L0 / L1) | Pour (L0 / L1) | Sweep (L0 / L1) | 均值 (L0 / L1) |
| --- | :---: | :---: | :---: | :---: |
| 纯运动学回放 — Diffusion Policy | 0 / 0 | 0 / 2 | 0 / 1 | 0 / 1 |
| 纯运动学回放 — GR00T N1.7 (≈150 轮) | 12 / 8 | 3 / 4 | 3 / 3 | 6 / 5 |
| SPIDER + 挂臂 — Diffusion Policy | 0 / 1 | 0 / 0 | 4 / 3 | 1 / 1 |
| SPIDER + 挂臂 — GR00T N1.7 (4 万步) | 4 / 5 | 2 / 1 | 2 / 2 | 3 / 3 |
| DexEngine (Ours) — Diffusion Policy | 32 / 32 | 58 / 39 | 70 / 48 | 53 / 40 |
| DexEngine (Ours) — GR00T N1.7 (4 万步) | 50 / 45 | 74 / 52 | 70 / 54 | 65 / 50 |
| **DexEngine (Ours) — GR00T N1.7 + mid (4 万步)** | **72 / 48** | **75 / 61** | **81 / 62** | **76 / 57** |

缺乏物理修正的运动学回放数据在训练帧中存在 12–18 mm 的手指穿模，即便多微调 3.5–5 倍步数，GR00T 成功率仍停留在 5–6%。SPIDER + 挂臂在 28% 的轨迹中腕部误差超过 3 cm，策略成功率同样不超过 5%。若不做中期训练而把 DexEngine 微调拉长至约 150 轮，GR00T 只会把 L0 拟合到 **82%**，而 L1 停滞于 **50%**（Table S10），说明中期训练的核心价值在于提升对未见摆放的空间泛化能力。

### 3. 零真实数据真机部署

在配备两只 Wuji 2 灵巧手的真实 **RB-Y1** 机器人上，使用**零条真实遥操作数据**进行评测（每任务 1 个片段：闹钟抓放、碗向杯倾倒、刷子清扫盒面；物体多为绿色 3D 打印件加一把真实刷子，微调使用 35 种视觉外观；L0/L1 各 5 次试验）。先将仿真录制轨迹直接开环回放，L0/L1 成功率分别达到 **87% / 80%**，验证了轨迹本身的物理可迁移性。

| 真机评测方法（每任务每档 5 次试验） | P&P (L0 / L1) | Pour (L0 / L1) | Sweep (L0 / L1) | 均值 (L0 / L1) |
| --- | :---: | :---: | :---: | :---: |
| 仿真轨迹开环回放 | 80 / 80 | 80 / 60 | 100 / 100 | 87 / 80 |
| GR00T N1.7（仅仿真微调） | 20 / 0 | 40 / 0 | 0 / 0 | 20 / 0 |
| **GR00T N1.7 + mid（仿真中期训练 + 微调）** | **60 / 0** | **80 / 20** | **80 / 60** | **73 / 27** |

未经 DexEngine 中期训练的纯仿真微调策略在真机上基本失效（L0 20%，L1 0%）；加入中期训练后，L0 跃升至 **73%**，未见摆放 L1 也实现 **27%** 的零样本迁移。

## 优势与局限

**优势。** DexEngine 巧妙化解了全身人类数据转化中的耦合矛盾：先在物理仿真前锁定可达场景摆放与一致的机械臂 IK 分支，保证接触优化始终落在全身可行域内；同时将 RL 动作与观测保持在无臂关节依赖的手腕任务空间，从而实现 64 片段共享策略的高吞吐与免重训位姿增强。论文通过严格对照证明了物理修正对微调灵巧策略的必要性，并开源 578 小时含双目深度、多视角与接触力标注的多手型 LeRobot 数据集，具备很高的工程复现价值。

**局限。** 首先，人类演示转化为机器人数据的损耗依然较大：15,555 个片段最终仅保留约三分之一（每手型均约 5,192 个）。固定躯干与底盘的工作空间限制筛掉了近半数干净片段（如 GRAB 中 97% 的片段手腕移动超过 2 米），无桌面的双手铰接操作（ARCTIC）物理修正通过率仅 14–26%。其次，RL 探索阶段关闭了双臂间与臂-躯干自碰撞，仅在录制后按 $2\text{ cm}$ 阈值事后过滤，仍有 1–5% 原始轨迹需剔除。最后，闭环 PPO 打包训练在更大网络视频规模下算力成本依然偏高，且真机测试仅覆盖三个单片段任务（每档 5 次试验），未见摆放的真机泛化（L1 27%，抓放 0%）仍有明显提升空间。

## 对研究与工程的启发

1. **先定全身运动学，再在任务空间做物理残差修正。** 在 RL 前先通过可达性地图与全局粗路径锁定单条 IK 分支，既能避免悬浮手方案事后挂臂大量报废，又能让学得的腕部残差策略零重训复用于新摆放增强。
2. **冗余机械臂的随机帧初始化必须保证分支一致。** 对 7 自由度双臂系统而言，随机起点逐帧独立求 IK 会引入剧烈的分支跳变噪声，导致随机起点训练反而弱于仅从首帧启动。
3. **纯运动学重定向不足以支撑灵巧手微调。** 视觉上看似合理、但存在毫米级穿模的运动学回放会让策略学不到有效抓持动力学；经过物理验证的全身交互数据既是下游微调的基础，也能通过大规模具身中期训练显著缩小 sim-to-real 泛化鸿沟。

</div>

---
title: "[Paper Notes] DexRetargetBench: Physical Human-to-Robot Retargeting Benchmark for Dexterous Hand–Object Interaction"
date: 2026-12-07
permalink: /posts/2026/12/dexretargetbench-paper-notes/
excerpt: "DexRetargetBench standardizes physics-based human-to-robot dexterous retargeting across 50 tasks from 5 datasets (ARCTIC, OakInk2, TACO, HOT3D, DexterHand), evaluating isolated closed-loop controller processes over a Unix socket on sealed MuJoCo/MJWarp physics with tracking, action-quality, and efficiency metrics."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - Retargeting
  - Human-to-Robot Transfer
  - Benchmark
  - Simulation
  - MuJoCo
  - Bimanual Manipulation
---

<div data-lang="en" markdown="1">

## TL;DR

Physics-based human-to-robot (H2R) retargeting converts human hand–object demonstrations into physically grounded robot trajectories, offering a scalable route to dexterous manipulation data. Until now, comparing methods has been nearly impossible: every paper picks its own clip subset and playback speed (ranging from **0.5× to 2×**), invents custom object masses and friction coefficients, evaluates on different hands and simulators (Isaac Gym/Sim, Genesis, MuJoCo Warp), and defines its own success threshold. **DexRetargetBench** (`h2r-bench`, Suite **v0.4**) fixes all six axes inside sealed, content-hashed task packages so that score differences reflect algorithmic differences.

Suite v0.4 curates **50 original-speed (30 Hz) tasks**—10 each from **ARCTIC, OakInk2, TACO, HOT3D, and DexterHand**—covering bimanual, multi-object, articulated, and in-hand interactions on a unified embodiment (**two 22-DoF Sharpa Wave hands** on free-floating virtual wrists, `vw_free_sharpa_wave`). To keep methods independent of the benchmark's dependencies while eliminating evaluation loopholes, every method trains or plans in its own repository and connects an external **controller process** over a local Unix socket (`h2r-evaluation-v2`) to an authoritative **MuJoCo / MJWarp** physics server (via **UniSim**). The socket protocol accepts only an initial robot pose and per-step joint targets—with zero reset, force-injection, or scene-edit primitives—and scores closed-loop rollouts across **Tracking Accuracy** (per-frame 5 cm / 30° success rate and ADD-AUC10), **Action Quality** (kinematic acceleration/jerk, contact chattering rate, and contact force fluctuation), and **Efficiency** (wall-clock synthesis time relative to clip duration). Publicly launched on December 6, 2026, the open leaderboard pairs self-evaluated submissions with maintainer re-runs of network-disabled Docker controller images.

## Benchmark release and sources

**DexRetargetBench: A benchmark for physical human-to-robot retargeting of dexterous hand–object interaction**, maintained by Mingrui Yu (UC Berkeley), Yufei Jia (Tsinghua University), Changhao Wang (Stanford University), Yongpeng Jiang (Tsinghua University), Shuqi Zhao (UC Berkeley), and Yixiao Wang (UC Berkeley). These notes cover the public **Suite v0.4** release (`suite/v0.4`, launched December 6, 2026) and the `h2r-bench` documentation and configuration specifications (no standalone arXiv manuscript was published alongside this initial release). [Project page](https://dexretargetbench.github.io/) · [Code (`h2r-bench`)](https://github.com/DexRetargetBench/h2r-bench) · [Documentation](https://github.com/DexRetargetBench/h2r-bench/blob/main/docs/README.md) · [UniSim](https://github.com/unilabsim/unisim)

## Motivation: why existing H2R retargeting results cannot be compared

DexRetargetBench explicitly frames retargeting as **data synthesis**: there are no held-out test splits and no zero-shot generalization requirement. A method receives each task ahead of time and may optimize, plan, or run per-task RL on it; the sole question is whether the resulting closed-loop controller makes the robot move the object along the human demonstration under faithful physics.

A cross-paper audit compiled by the maintainers shows how severely prior evaluations diverged across every experimental variable:

| Method (Venue) | Demonstrations & Playback | Object Physics | Robot Hand & Actuation | Physics Engine | Success Criterion |
| --- | --- | --- | --- | --- | --- |
| **ManipTrans** (CVPR 2025) | ~80 OakInk2 clips (list unreleased), 1× | 200 kg/m³ (≤0.5 kg), μ=2.0 | 1–2× Inspire (12-DoF), force wrist, μ=4.0 | PhysX (Isaac Gym) | Every frame ≤5.8 cm / 87° (obj) & 5.7–8.6 cm (tips) |
| **DexMachina** (ICML 2026) | 7 ARCTIC clips, **2× speed** | Custom part masses, default μ | 2× Inspire / Allegro / XHand / Schunk | Genesis | Per-part ADD-AUC; no thresholded SR |
| **SPIDER** (IROS 2026) | Different sets per baseline; ARCTIC **2×**, GigaHands **1.67×** | Copied per baseline or 1000 kg/m³, μ=1.0 | Inspire or 5 hands, floating wrist | PhysX, Genesis, MJWarp | ADD-AUC up to 10 cm |
| **ConTrack** (ECCV 2026) | 13 clips (GRAB, ARCTIC, DexterHand), 1× | 200 kg/m³, μ=2.0 | XHand on xArm7, μ=2.0 | PhysX (Isaac Sim) | Progress before 10 cm / 1 rad drift |
| **CHORD** (CoRL 2026) | 60 of 1,831 clips (4 datasets), **0.5× speed** | 0.3 kg rigid, ArtiGrasp parts, default μ | 2× Sharpa Wave, force/torque wrist, μ=2.0 | PhysX (Isaac Sim) | ≤15 cm / 40° (plus borrowed AUC/SR) |
| **FlashCHORD** (with CHORD) | Same as CHORD, **0.5× speed** | Same masses, μ=1.0 | 2× Sharpa Wave, joint-PD wrist, μ=1.0 | MJWarp (Newton) | Every frame ≤10 cm / 0.5 rad (obj) & 15 cm (wrist) |
| **ReGrind** (CoRL 2026) | 2 demos (ARCTIC scissors **0.59×**, screwdriver 1×) | Custom assets, μ≈1.0 | 1× LEAP (scaled objs) or WUJI (gains ×400) | PhysX (Isaac Sim) | Task events (lift/open/close or full turn) |
| **FlashDexRetarget** (arXiv 2026) | 50 clips (TACO, OakInk2, HOT3D), 1× | 800 kg/m³ (0.05–0.5 kg), μ=2.0 | 2× XHand or Sharpa Wave, μ=2.0 | PhysX (Isaac Sim) | ≤3 cm / 30° or ≤10 cm / 0.5 rad |
| **DexRetargetBench** (v0.4) | **50 clips across 5 datasets, 1× speed** | **Fixed per task**, μ=[1.0, 0.005, 0.0001] | **2× Sharpa Wave** (`vw_free_sharpa_wave`), vendor dynamics | **MuJoCo / MJWarp** (UniSim) | **Per-frame ≤5 cm surface, ≤30° orient/hinge** |

Slowing clips to 0.5× lowers required accelerations, while raising hand friction to 2.0–4.0 or scaling gains makes unstable grasps stick artificially. Even when a new paper re-runs a baseline, it usually does so on its own simulator, hand model, or tolerance. DexRetargetBench resolves this by locking the data, robot, physics backend, and scoring behind a strict process boundary.

```mermaid
flowchart TD
    A["5 Raw Human Datasets (ARCTIC, OakInk2, TACO, HOT3D, DexterHand)"] --> B["Unified Preprocessing: 30 Hz reference, CoACD hulls, quality/rest/collision checks"]
    B --> C["Sealed Task Package (task_id hash): demo + vw_free_sharpa_wave + compiled MJCF"]
    C --> D["Method Side (own repo, Python env, simulator): reads task via NumPy-only h2r_io"]
    D --> E["Method Pipeline: IK, reference processing, RL / planning / trajectory opt"]
    E --> F["External Controller Process (or Docker image for submission)"]
    C --> G["Authoritative Physics Server (MuJoCo CPU / MJWarp GPU via UniSim, 300 Hz)"]
    F -- "Unix Socket (h2r-evaluation-v2): initial pose + joint targets only" --> G
    G -- "Closed-loop observations at method's control_dt_s" --> F
    G --> H["Bench Rollout Record (30 Hz grid + normal contact forces + seed disturbance)"]
    H --> I["3-Axis Scoring: Tracking Accuracy / Action Quality / Processing Efficiency"]
```

## Core design and evaluation protocol

### 1. Decoupled socket architecture and structural invariants

Baseline retargeting codebases rely on mutually incompatible Python versions, physics engines, and RL stacks; porting them into a monolithic benchmark repository would both stall adoption and distort original implementations. DexRetargetBench separates responsibilities across a local Unix domain socket using a length-prefixed JSON protocol (`h2r-evaluation-v2`):

1. **Task distribution via `h2r_io`:** Methods install only a standalone NumPy/stdlib package (`h2r_io`) to load sealed task directories—30 Hz MANO hand and object reference trajectories, kinematics URDF, compiled scene MJCF, and frame-0 object states—and handle all IK, training, or planning inside their own repositories.
2. **Lockstep closed-loop rollout:** The bench server sends `hello` (task hashes, joint lists, physics step, readable bodies, evaluation episodes/seeds). The controller replies with `start` (artifact binding with SHA-256 hash, requested observation bodies/contacts, chosen integer-multiple `control_dt_s`, and per-episode `initial_robot` poses). The server then loops `frames` → `step` across all seeds in lockstep until `frames.done`.
3. **Anti-cheating by construction:** The protocol exposes no reset, external-force, state-teleport, or early-termination messages. Waiting on the controller freezes simulation time (bounded by `timeout_s = 120 s`), and every method is recorded on an identical **30 Hz** physical grid regardless of its internal control frequency.

### 2. Sealed packages, Suite v0.4 tasks, and unified robot physics

Every demo, robot, task, and suite package receives a deterministic recipe hash computed from its source inputs and versioned configuration (`suites/v0.4/`), while sealing built files by hash to reject silent tampering. Preprocessing converts all five datasets into one common format—shifting table tops to a standard height of `0.75 m` above a `z = 0` floor, running CoACD convex decomposition (up to 24 hulls, 64 vertices/hull), and gating admission on `readiness.json` (endpoint support verification, FK/scene checks, and optional penetration/rest checks). Every object frame also carries neighbor-residual pose/velocity reliability warnings without deleting frames from scoring.

Suite v0.4 (`suite_id: 06935051...`) fixes **50 tasks** (10 per dataset, original 1× speed) tagged across four interaction attributes—**Bimanual (39)**, **Multi-object (19)**, **Articulated (11)**, and **In-hand (13)**:

| Dataset | Tasks | Dominant Interaction Profile | Duration Range | Examples |
| --- | ---: | --- | ---: | --- |
| **ARCTIC** | 10 | Bimanual articulated operation (`ba`: 10) | 21.2–29.6 s | Box, laptop, microwave, waffle iron, phone |
| **OakInk2** | 10 | Everyday two-object tasks (`bm`: 8, `bmi`: 1, `mai`: 1) | 5.5–27.4 s | Multi-object assembly, pouring, repositioning |
| **TACO** | 10 | Bimanual tool-on-object (`bm`: 8, `bmi`: 1, `b`: 1) | 2.8–6.6 s | Tool striking, pouring, scooping |
| **HOT3D** | 10 | Bimanual single rigid object (`b`: 10) | 3.5–13.7 s | Pick, inspect, hand-over of everyday objects |
| **DexterHand** | 10 | Single-hand in-hand reorientation (`i`: 10) | 19.97 s each | Cuboid, cylinder, plate, prism, ring |

Physics and actuation parameters are identical for every method in v0.4:
- **Simulator & contact:** Nominal **300 Hz** physics step on MuJoCo (CPU) or MJWarp (GPU) through UniSim; uniform MuJoCo default friction `[1.0, 0.005, 0.0001]` across objects, table, supports, and robot with `condim = 4` (sliding and torsional friction active; rolling disabled).
- **Robot (`vw_free_sharpa_wave`):** Two **22-DoF Sharpa Wave** hands with vendor finger dynamics (`actuator_ctrl_limited = true`, `gravcomp = 1`) mounted on free-floating virtual wrists controlled via UniSim's SE(3) spring-damper pose servo (translation $k_p = 300\text{ N/m}$, damping ratio $1.0$, carriage mass $2.0\text{ kg}$; rotation $k_p = 20\text{ N}\cdot\text{m/rad}$, damping ratio $1.0$, inertia $0.20\text{ kg}\cdot\text{m}^2$; unconstrained wrist force/torque). Unused hands on single-hand tasks remain present in the scene and must stay clear without being scored.
- **Initialization & termination:** Objects start at reference frame 0 with zero velocity and no warm-up. Initial robot poses penetrating deeper than **2 cm** (`max_penetration_m = 0.02`) across any collision pair (including self-collision) immediately fail as `initial_collision`. Episodes terminate early (`object_deviation`) if a scored free-root object drifts past **1.0 m** from its reference; crashes, timeouts, and rejected starts remain in all metric denominators.

### 3. Evaluation conditions (`sim`, `sim-dr`, `method-sim`)

DexRetargetBench distinguishes three modes whose condition identities (`mode`, backend, physics step, initialization, disturbance, DR, termination) are enforced against accidental mixing during aggregation:

- **`sim` (ranked leaderboard condition):** Nominal task physics over 10 seeds (`0–9`) plus a mandatory weak seeded piecewise-constant disturbance on every free object (`hold_s = 1/30 s`, linear acceleration $\sigma = 0.1\text{ m/s}^2 \approx 1\%\,g$, angular $\sigma = 0.3\text{ rad/s}^2$). Its purpose is breaking ties between deterministic seeds and exposing brittle trajectories that succeed only by numerical coincidence.
- **`sim-dr` (optional robustness suite):** Layers 10 shared, seed-synchronized perturbations on top of `sim`: per-tick observation noise, per-episode constant observation and finger-encoder zero bias, observation lag ($[0, 1/30]\text{ s}$), action lag ($\{0, 1/60\}\text{ s}$), hand–object and object–table friction scaling ($\times [0.75, 1.25]$ sliding), object mass ($\times [0.9, 1.1]$), inertia ($\times [0.85, 1.15]$), CoM shift (up to 5% AABB / 1 cm), actuator gain/damping/frictionloss/armature variations, and sparse lifted-object force/torque impulses (every $1\text{–}5\text{ s}$, duration $1/30\text{ s}$, up to $4.905\text{ m/s}^2$ / $15\text{ rad/s}^2$).
- **`method-sim` (unranked diagnostic):** Imports trajectories rolled out inside the method's own training simulator (same artifact hash, 1× speed, zero initial velocity, no assistance) and computes the exact same metrics. Comparing `method-sim` against `sim` separates intrinsic retargeting difficulty from sim-to-sim transfer loss.

### 4. Three-axis metrics

All metrics aggregate equally across cases within each seed and report mean ± sample SD across seeds:

1. **Tracking Accuracy:**
   - **SR (`success_rate_pct`, ↑):** Percentage of all declared trajectories that run cleanly to completion and satisfy at *every* scored frame: per-object mean surface-point error $\le 5\text{ cm}$ (hinged objects evaluated as one object), per-part orientation error $\le 30^\circ$, and per-hinge angle error $\le 30^\circ$.
   - **AUC10-All / AUC10-SR (↑):** Mean over frames of $\max(1 - d / 10\text{ cm}, 0)$, where $d$ is mean surface-point distance across all scored parts; missing or invalid frames score 0 in `AUC10-All`, while `AUC10-SR` averages over successful rollouts.
   - **Auxiliary tracking errors (↓, successful rollouts):** Surface position error (cm), surface velocity error (m/s), object body origin error (cm), object orientation error ($^\circ$), and articulation joint error ($^\circ$).
2. **Action Quality (complete rollouts):**
   - **Kinematic smoothness (↓):** RMS acceleration and jerk across wrist translation, wrist rotation, finger joints, and unified hand keypoints (combining wrist and finger motion into one scale).
   - **Contact quality (bench-measured normal forces):** **Contact Chattering Rate (CCR, ↓)** counts brief finger–object touches or dropouts lasting $33.3\text{–}200\text{ ms}$ per finger-second; **Contact Force Fluctuation (↓)** measures frame-to-frame force derivative normalized by mean loaded force. To stop reward hacking, two unranked **context** metrics accompany them: **Contact Coverage (%)** (so touching less cannot disguise low CCR) and **Grip Force / Object Weight** (so excessive squeezing cannot mask high force fluctuation).
3. **Efficiency:**
   - **Processing Time (`synthesis_time_ratio`, s/s or ×, ↓):** Author-reported wall-clock preparation and training time (logged via `time-stage`) divided by human clip duration, reported alongside GPU specs and checkpoint-hash verification counts.

## Leaderboard protocol and current status

The official leaderboard tracks comparison group **`v0.4-sim-mujoco`** (Suite v0.4, `vw_free_sharpa_wave`, `sim`, MuJoCo CPU, seeds `0–9`, all 50 tasks). To submit, authors open a GitHub issue with a frozen result release, build-time records, read-only model artifacts, and a **Docker controller image** executed without network access as a non-root user (`controller --socket <path> --case <case_id> --method <name>`). Submissions initially appear as **self-evaluated** once format checks pass, and upgrade to **bench-evaluated** after maintainers re-run the container across all 50 tasks and the authors confirm the reproduced scores (entries without an accepted re-run within four weeks are removed). Third-party reproductions with public code are explicitly welcome and labeled as such.

At the time of this writing (immediately following the December 6, 2026 public launch), the benchmark infrastructure, 50 tasks, interactive 3D/video viewer, and submission pipeline are live, while the v0.4 leaderboard (`entries: []`) is freshly open for the first frozen submissions.

## Strengths and limitations

**Strengths:**
- **Solves a real comparability bottleneck:** Fixing demonstrations, playback speed, object/hand physics, simulator, and per-frame criteria simultaneously eliminates the hidden knobs (0.5× slow-down, μ=4.0, unclipped wrist gains) that currently make H2R retargeting papers impossible to rank.
- **Pragmatic process-isolation engineering:** Keeping methods in their own repos and communicating via a tiny `h2r_io` client plus Unix socket avoids dependency hell while enforcing strict physical-evaluation invariants structurally.
- **Thoughtful physical-quality diagnostics:** Combining strict per-frame surface thresholds with smoothness (jerk), contact chattering (CCR), force fluctuation, context metrics (coverage, grip force), and `method-sim` vs. `sim` comparison catches visually implausible or physics-exploiting controllers that pass coarse pose thresholds.
- **Verifiable leaderboard governance:** Recipe-hashed packages, sealed metric specs, mandatory pre-declaration of denominators, and Docker-based maintainer re-runs set a high reproducibility bar.

**Limitations (several documented candidly in `docs/dev/design.md`):**
- **Confounded transfer gap:** Because methods train in their own simulators (e.g., Isaac Sim or Genesis) and are scored on MuJoCo/MJWarp, sim-to-sim transfer loss enters the main `sim` score alongside algorithmic quality (partially mitigated by inspecting `method-sim` and training via UniSim).
- **No grasp-similarity or human-likeness metric:** Tracking metrics score object motion and action smoothness/contact stability, leaving open whether the robot preserves the human's contact locations or grasp taxonomy.
- **Single embodiment so far:** Suite v0.4 evaluates only free-floating virtual wrists (`vw_free_sharpa_wave`) with unbounded wrist force/torque; real arm kinematics, torque-limited wrists, and diverse 4-/5-finger hands remain future suite extensions (though the schema already supports arms, torsos, and mobile bases).
- **Evaluation caveats:** `sim-dr` cross-method comparisons are confounded by differing training-time DR; MJWarp GPU rollouts are not bit-exact deterministic; force-pulse gating depends on when a method lifts the object; and the v0.4 leaderboard does not yet include published baseline scores at launch.

## Takeaways for research and practice

1. **Always check playback speed, friction, and wrist actuation before comparing H2R retargeting papers.** The benchmark's audit table is a sharp reminder that 0.5× playback speed, μ=2–4 friction, or boosted wrist/finger gains can swing apparent retargeting success far more than algorithmic changes.
2. **Use `method-sim` alongside `sim` as a diagnostic pair.** When adapting a PhysX or Genesis retargeting pipeline to MuJoCo/MJWarp, logging `method-sim` under identical 5 cm / 30° surface metrics immediately reveals whether failures originate in retargeting/RL optimization or in cross-simulator contact transfer.
3. **Design contact-aware objectives for CCR and force fluctuation, not just object pose error.** High-frequency finger tapping and excessive grip force can easily track an object trajectory in simulation while producing unusable data for real-world imitation learning; pairing smoothness penalties with contact stability is essential for downstream policy training.
4. **Build UniSim-aligned training setups early if targeting DexRetargetBench.** Because `vw_free_sharpa_wave`'s floating-root SE(3) pose servo (`configure_floating_root_servo`) and MuJoCo/MJWarp physics are directly exposed through UniSim, aligning training physics with the bench eliminates avoidable sim-to-sim degradation.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

基于物理的人类到机器人（H2R）重定向旨在将人类手物交互演示转化为符合物理规律的机器人动作轨迹，是规模化生产灵巧操作数据的重要路径。然而该领域长期面临难以横向比较的困境：每篇论文都自行挑选演示片段与播放倍率（从 **0.5× 到 2×** 不等）、自行设定物体质量与摩擦系数、采用不同灵巧手与仿真引擎（Isaac Gym/Sim、Genesis、MuJoCo Warp），并定义各自不同的成功判据。**DexRetargetBench**（代码库 `h2r-bench`，套件 **v0.4**）将这六个维度全部固化进基于内容哈希封装的任务包中，使评测分数差异真正反映算法本身差异。

Suite v0.4 从 **ARCTIC、OakInk2、TACO、HOT3D、DexterHand** 五大数据集各精选 10 条原始倍速（30 Hz）演示，共计 **50 个任务**，覆盖双手协同、多物体、铰接体与手内重定位四类交互，并统一到同一机器人形态（双自由浮腕 **22 自由度 Sharpa Wave 灵巧手**，`vw_free_sharpa_wave`）。为避免依赖冲突同时从结构上杜绝作弊，各方法留在各自代码库完成训练或规划，评测时仅启动一个外部 **控制器进程**，通过本地 Unix Socket（`h2r-evaluation-v2` 协议）与基准方权威的 **MuJoCo / MJWarp** 物理服务器（基于 **UniSim**）进行闭环交互。协议中完全不包含重置、施加外力或修改场景的指令，控制器只能提交初始姿态与每步目标关节指令。评测从 **跟踪精度**（逐帧 5 cm / 30° 成功率与 ADD-AUC10）、**动作质量**（加速度/加加速度平滑度、接触抖动率 CCR 与接触力波动）及 **计算效率**（相对人类片段时长的合成耗时倍率）三个维度打分。项目已于 2026 年 12 月 6 日公开上线，排行榜采用“作者自测上榜 + 维护者无网 Docker 容器复测认证”机制。

## 基准发布与信息来源

**DexRetargetBench: A benchmark for physical human-to-robot retargeting of dexterous hand–object interaction**，由 Mingrui Yu（UC Berkeley）、Yufei Jia（清华大学）、Changhao Wang（斯坦福大学）、Yongpeng Jiang（清华大学）、Shuqi Zhao（UC Berkeley）与 Yixiao Wang（UC Berkeley）维护。本笔记基于 2026 年 12 月 6 日公开的 **Suite v0.4** 发布版（tag `suite/v0.4`）以及 `h2r-bench` 官方文档与配置文件整理（本次首发尚未附带独立 arXiv 论文）。[项目主页](https://dexretargetbench.github.io/) · [代码库 (`h2r-bench`)](https://github.com/DexRetargetBench/h2r-bench) · [文档索引](https://github.com/DexRetargetBench/h2r-bench/blob/main/docs/README.md) · [UniSim](https://github.com/unilabsim/unisim)

## 动机：为什么现有物理重定向结果无法直接对比

DexRetargetBench 明确将物理重定向定位为 **数据合成问题**：评测没有留出集，也不要求零样本泛化。方法可以提前拿到全部任务并进行单任务优化、规划或强化学习训练，唯一目标是在统一闭环物理环境中让机械手驱动物体复现人类演示的运动轨迹。

维护者梳理了近期代表性工作的评测配置，直观展示了各论文在六个维度上的严重分叉：

| 方法（发表） | 演示数据与倍速 | 物体物理参数 | 机械手与驱动 | 物理引擎 | 成功判据 |
| --- | --- | --- | --- | --- | --- |
| **ManipTrans**（CVPR 2025） | ~80 条 OakInk2（未公开列表），1× | 密度 200 kg/m³（≤0.5 kg），μ=2.0 | 1–2 只 Inspire（12-DoF），力驱动浮腕，μ=4.0 | PhysX (Isaac Gym) | 逐帧物体 ≤5.8 cm / 87° 且指尖 ≤5.7–8.6 cm |
| **DexMachina**（ICML 2026） | 7 条 ARCTIC，**2× 加速** | 自定部件质量，默认 μ | 双手 Inspire / Allegro / XHand / Schunk | Genesis | 分部件 ADD-AUC；无阈值成功率 |
| **SPIDER**（IROS 2026） | 随基线更换子集；ARCTIC **2×**、GigaHands **1.67×** | 沿用各基线或自定 1000 kg/m³、μ=1.0 | Inspire 或 5 款手，浮腕 | PhysX / Genesis / MJWarp | 10 cm 内 ADD-AUC |
| **ConTrack**（ECCV 2026） | 13 条（GRAB、ARCTIC、DexterHand），1× | 密度 200 kg/m³，μ=2.0 | xArm7 + XHand，μ=2.0 | PhysX (Isaac Sim) | 偏离 10 cm 或 1 rad 前的进度 |
| **CHORD**（CoRL 2026） | 1,831 条中取 60 条对比，**0.5× 降速** | 刚体统一 0.3 kg，ArtiGrasp 部件，默认 μ | 双 Sharpa Wave，力/力矩浮腕，μ=2.0 | PhysX (Isaac Sim) | ≤15 cm / 40°（对比沿用他文 AUC/SR） |
| **FlashCHORD**（随 CHORD 代码） | 同 CHORD，**0.5× 降速** | 同 CHORD 质量，μ=1.0 | 双 Sharpa Wave，关节 PD 浮腕，μ=1.0 | MJWarp (Newton) | 逐帧物体 ≤10 cm / 0.5 rad 且腕 ≤15 cm |
| **ReGrind**（CoRL 2026） | 2 条演示（ARCTIC 剪刀 **0.59×**，螺丝刀 1×） | 自定义物体资产，μ≈1.0 | 单 LEAP（放大物体）或 WUJI（增益 ×400） | PhysX (Isaac Sim) | 任务事件完成（抓起开合/旋转一圈） |
| **FlashDexRetarget**（arXiv 2026） | 50 条（TACO、OakInk2、HOT3D），1× | 密度 800 kg/m³（0.05–0.5 kg），μ=2.0 | 双 XHand 或 Sharpa Wave，μ=2.0 | PhysX (Isaac Sim) | ≤3 cm / 30° 或 ≤10 cm / 0.5 rad |
| **DexRetargetBench**（v0.4） | **5 大数据集共 50 条，1× 原速** | **逐任务固定**，μ=[1.0, 0.005, 0.0001] | **双 Sharpa Wave**（`vw_free_sharpa_wave`），原厂动力学 | **MuJoCo / MJWarp**（UniSim） | **逐帧表面误差 ≤5 cm、姿态/铰链 ≤30°** |

将演示降速到 0.5× 会大幅降低动态加速度门槛，而把摩擦系数调高到 2.0–4.0 或倍增 PD 增益会让原本打滑的抓握强行吸附。即便后续论文复现基线，也往往更换了引擎、手型或容差。DexRetargetBench 通过强隔离的物理评测边界一次锁定全部变量。

```mermaid
flowchart TD
    A["5 个原始人类手物数据集（ARCTIC / OakInk2 / TACO / HOT3D / DexterHand）"] --> B["统一预处理：30 Hz 参考轨迹、CoACD 凸分解、质量/静置/穿透准入检查"]
    B --> C["内容哈希封装的任务包（task_id）：演示 + vw_free_sharpa_wave + 编译 MJCF"]
    C --> D["方法侧（自有仓库/环境/仿真器）：通过仅依赖 NumPy 的 h2r_io 读取任务"]
    D --> E["完整重定向流水线：IK、参考处理、RL / 规划 / 轨迹优化"]
    E --> F["外部控制器进程（提交排行榜时打包为无网 Docker 镜像）"]
    C --> G["基准方权威物理服务器（MuJoCo CPU / MJWarp GPU via UniSim，300 Hz）"]
    F -- "Unix Socket（h2r-evaluation-v2）：仅提交初始姿态与关节目标" --> G
    G -- "按方法选定的 control_dt_s 回传闭环观测" --> F
    G --> H["权威仿真记录（统一 30 Hz 采样网格 + 基准侧法向接触力 + 种子扰动）"]
    H --> I["三轴评分：跟踪精度 / 动作质量 / 合成效率"]
```

## 核心设计与评测协议

### 1. 解耦式 Socket 架构与结构性不变量

不同重定向基线依赖互不兼容的 Python 版本、仿真后端和强化学习框架，将其硬塞进同一代码库既难维护，又容易改变原方法语义。DexRetargetBench 通过本地 Unix Socket（`h2r-evaluation-v2` 协议，4 字节大端长度前缀 + UTF-8 JSON）实现进程级解耦：

1. **轻量级任务读取（`h2r_io`）：** 方法侧只需安装零重型依赖的 `h2r_io`（仅依赖 NumPy 与标准库），即可读取经哈希校验的 30 Hz MANO 手部与物体参考轨迹、运动学 URDF、编译好的场景 MJCF 及第 0 帧物体状态，并在自有仓库内完成 IK、训练或规划。
2. **多随机种子锁步闭环：** 服务端先发 `hello`（含任务哈希、关节与控制模式定义、仿真步长、可读刚体与评估种子列表）；客户端回复 `start`（携带权重 SHA-256 绑定信息、需读取的刚体/接触传感器、自定义整数倍控制周期 `control_dt_s` 以及每个 episode 的 `initial_robot` 初始位姿）；随后以 `frames` → `step` 循环锁步推进全部种子直至结束。
3. **架构级防作弊：** 协议层面彻底移除重置、外力注入、修改物体状态或提前结束等接口；等待控制器响应时不推进物理时钟（单次超时上限 `timeout_s = 120 s`），且无论各方法控制频率如何，所有轨迹都在统一的 **30 Hz** 物理网格上由基准侧独立记录与评分。

### 2. 封装任务包、Suite v0.4 任务集与统一物理设定

Demo、Robot、Task 与 Suite 均依据输入文件内容与版本化配置（`suites/v0.4/`）计算确定性配方哈希，保证不同机器构建出完全一致的 ID，并对已构建文件加签校验以拒绝静默篡改。预处理管线将五个数据集统一到同一桌面高度（`0.75 m`，地面 `z = 0`），使用 CoACD 进行凸分解（每物体最多 24 个凸包、单凸包最多 64 顶点），并通过 `readiness.json` 审查端点支撑、正运动学及穿透/静置条件；每帧物体还会附带基于邻帧残差的位姿/速度可靠性标记（仅作告警供方法侧参考，绝不跳过评分）。

Suite v0.4（`suite_id: 06935051...`）锁定了 **50 个原始倍速任务**（每数据集 10 个），涵盖 **双手交互（39）**、**多物体（19）**、**铰接物体（11）** 与 **手内操作（13）** 四类属性：

| 数据集 | 任务数 | 主要交互特征 | 时长范围 | 代表任务 |
| --- | ---: | --- | ---: | --- |
| **ARCTIC** | 10 | 双手操作铰接物体（`ba`: 10） | 21.2–29.6 s | 盒子、笔记本、微波炉、华夫饼机、翻盖手机 |
| **OakInk2** | 10 | 日常双物体协同（`bm`: 8、`bmi`: 1、`mai`: 1） | 5.5–27.4 s | 多物体装配、倾倒、协同调整 |
| **TACO** | 10 | 一手持工具操作另一手持物体（`bm`: 8、`bmi`: 1、`b`: 1） | 2.8–6.6 s | 工具敲击、倒取、舀取 |
| **HOT3D** | 10 | 双手操作单个刚体物体（`b`: 10） | 3.5–13.7 s | 日常刚体抓取、查看与交接 |
| **DexterHand** | 10 | 单手手内重定位刚体（`i`: 10） | 均为 19.97 s | 长方体、圆柱、薄板、棱柱、圆环 |

v0.4 为所有方法固定同一物理与机器人参数：
- **引擎与接触：** 默认 **300 Hz** 物理步进，通过 UniSim 运行在 MuJoCo（CPU）或 MJWarp（GPU）上；物体、桌面、支撑物与机械手统一采用 MuJoCo 默认摩擦 `[1.0, 0.005, 0.0001]` 且 `condim = 4`（启用滑动与扭转摩擦，关闭滚动摩擦）。
- **机器人（`vw_free_sharpa_wave`）：** 双手各为 **22 自由度 Sharpa Wave 灵巧手**，保留原厂手指动力学（开启控制限幅 `actuator_ctrl_limited = true` 与重力补偿 `gravcomp = 1`），腕部挂载于自由浮腕关节并由 UniSim 的 SE(3) 弹簧阻尼位姿伺服驱动（平动 $k_p = 300\text{ N/m}$、阻尼比 $1.0$、载具质量 $2.0\text{ kg}$；转动 $k_p = 20\text{ N}\cdot\text{m/rad}$、阻尼比 $1.0$、惯量 $0.20\text{ kg}\cdot\text{m}^2$，无力/力矩上限）。单手任务中未参与的一侧手仍保留在场景中，需自行避让且不计入评分。
- **初始化与提前终止：** 物体从第 0 帧参考位姿静止启动，无预热阶段；若方法提交的初始姿态在任意启用碰撞对（含自碰撞）产生超过 **2 cm** 的穿透（`max_penetration_m = 0.02`），该局立即判负（`initial_collision`）。仿真中若被评分自由物体的根刚体在记录网格上偏离参考超过 **1.0 m**，基准侧触发提前终止（`object_deviation`）；所有崩溃、超时与无效初始化均保留在指标分母中。

### 3. 三种评测条件（`sim`、`sim-dr`、`method-sim`）

基准将模式、后端、步长、初始化规则、扰动、域随机化与终止阈值打包为唯一条件标识，聚合阶段严禁跨条件混算：

- **`sim`（排行榜主评测条件）：** 在标称物理上运行 10 个种子（`0–9`），并对每个自由物体施加不可关闭的微弱分段常值随机扰动（分段时长 `1/30 s`，线加速度 $\sigma = 0.1\text{ m/s}^2 \approx 1\%\,g$，角加速度 $\sigma = 0.3\text{ rad/s}^2$），用于区分确定性控制器的不同种子并暴露靠巧合过关的脆弱轨迹。
- **`sim-dr`（可选鲁棒性测试）：** 在 `sim` 基础上叠加 10 项跨方法同步采样的域随机化，包括每步观测白噪声、每局常值观测/指关节编码器零偏、观测延迟（$[0, 1/30]\text{ s}$）、动作延迟（$\{0, 1/60\}\text{ s}$）、手物及物桌摩擦倍率（滑动 $\times [0.75, 1.25]$）、物体质量（$\times [0.9, 1.1]$）、惯量（$\times [0.85, 1.15]$）与质心偏移（最多 5% 包围盒 / 1 cm）、执行器刚度/阻尼/关节摩擦/电枢倍率，以及物体离桌后的稀疏冲击力/力矩脉冲（每 $1\text{–}5\text{ s}$ 一次、持续 $1/30\text{ s}$、上限 $4.905\text{ m/s}^2$ / $15\text{ rad/s}^2$）。
- **`method-sim`（非排名诊断模式）：** 允许方法导出其在自有训练仿真器中无辅助、原速、零初速跑出的完整轨迹（需匹配相同权重哈希），用同一套公共指标打分。将 `method-sim` 与 `sim` 并排对比，可清晰区分“算法自身未学好”和“跨仿真器 sim-to-sim 迁移掉点”。

### 4. 三大核心指标体系

所有指标在单种子内对各任务等权平均，最终跨种子汇总为均值 ± 样本标准差：

1. **跟踪精度（Tracking Accuracy）：**
   - **SR（`success_rate_pct`，↑）：** 全部声明轨迹中完整有效且**每一评分帧**均满足以下条件的比例：每个物体的平均表面点距离 $\le 5\text{ cm}$（铰接体按整体计）、每个部件姿态误差 $\le 30^\circ$、每个铰链关节角误差 $\le 30^\circ$。
   - **AUC10-All / AUC10-SR（↑）：** 10 cm 阈值下的 ADD 精度曲线下面积，即对所有帧取 $\max(1 - d / 10\text{ cm}, 0)$ 的均值（$d$ 为所有评分部件表面点平均距离）；`AUC10-All` 将缺失/无效帧记为 0，`AUC10-SR` 仅在成功轨迹上统计。
   - **辅助误差（↓，仅成功轨迹）：** 表面点位置误差（cm）、表面点速度误差（m/s）、部件原点位置误差（cm）、部件姿态误差（°）与铰链角误差（°）。
2. **动作质量（Action Quality，全部完整轨迹）：**
   - **运动平滑度（↓）：** 腕部平动/转动、手指关节以及手部统一关键点（综合腕部与手指）的 RMS 加速度与加加速度（jerk）。
   - **接触稳定性（基于基准侧记录的法向接触力）：** **接触抖动率（CCR，↓）** 统计每根手指每秒发生 $33.3\text{–}200\text{ ms}$ 短暂接触或脱落的频次；**接触力波动（↓）** 衡量受力手指相邻帧接触力变化率除以平均受力。为防止刷分，指标同时展示两项非排名**参考上下文**：**接触覆盖率（%）**（避免少接触换低抖动）与 **握持力/物重比**（避免暴力死攥换低归一化力波动）。
3. **合成效率（Efficiency）：**
   - **处理耗时倍率（`synthesis_time_ratio`，s/s 或 ×，↓）：** 由 `time-stage` 记录、作者申报的成功构建（预处理与训练）挂钟时间除以人类演示片段时长，并附带 GPU 型号与权重哈希核验数量。

## 排行榜治理机制与当前进展

官方排行榜当前主分组为 **`v0.4-sim-mujoco`**（Suite v0.4、`vw_free_sharpa_wave`、`sim` 条件、MuJoCo CPU 后端、种子 `0–9`、全部 50 个任务）。提交者需通过 GitHub Issue 提供冻结的结果发布包、训练耗时记录、只读模型权重以及一个以非 root 身份、断网运行的 **Docker 控制器镜像**（命令格式 `controller --socket <path> --case <case_id> --method <name>`）。通过格式核验后条目以 **self-evaluated（自测）** 身份上榜；随后由维护者在全部 50 个任务上复跑容器，经作者确认后升级为 **bench-evaluated（基准认证）**（若四周内未完成确认则下架）。榜单同样欢迎第三方提交开源复现并明确标注复现者。

截至本文撰写时（2026 年 12 月 6 日公开上线次日），50 个任务、交互式 3D/视频浏览器与评测提交基础设施均已就绪，v0.4 主榜单（`entries: []`）正等待首批冻结结果的提交。

## 优势与局限

**优势：**
- **直击领域不可比痛点：** 同步锁定演示片段、原速播放、物/手物理参数、仿真引擎与逐帧表面判据，清除了此前论文中普遍存在的隐性调参空间（如 0.5× 降速、μ=4.0、放大增益）。
- **克制而扎实的系统工程设计：** 用轻量级 `h2r_io` 加 Unix Socket 保持各方法代码库独立，同时在协议层彻底阻断重置、外力与状态作弊，兼具易接入性与评测刚性。
- **贴近数据可用性的多维指标：** 除严格的 5 cm / 30° 逐帧表面精度外，还引入加加速度、接触抖动率（CCR）、力波动、接触覆盖/握持力上下文及 `method-sim` 对照，能够有效筛掉“物体轨迹对了但动作高频抽搐、无法供下游真机/策略学习”的投机解。
- **高复现标准的榜单治理：** 配方哈希封包、先声明分母后跑实验、Docker 断网容器复跑验证构成完整闭环。

**局限（部分已在 `docs/dev/design.md` 中坦诚列出）：**
- **存在跨仿真器迁移混杂项：** 许多基线在 Isaac Sim 或 Genesis 中训练，却在 MuJoCo/MJWarp 上评测，主分 `sim` 同时包含了算法能力与 sim-to-sim 迁移损耗（需结合 `method-sim` 或基于 UniSim 训练来拆解）。
- **尚未衡量抓握语义保真度：** 当前指标聚焦物体运动精度与接触平滑性，尚未评估机器人是否复现了人类演示的手指接触部位与抓握构型。
- **当前仅覆盖单一浮腕形态：** Suite v0.4 仅提供无力矩上限的自由浮腕双 Sharpa Wave 手，尚未纳入真实机械臂运动学约束、力矩受限腕部以及多款 4/5 指异构手（尽管架构已预留机械臂、躯干与移动底盘定义）。
- **若干细节限制：** 各基线训练期 DR 策略不同使 `sim-dr` 横向对比存在混杂；MJWarp GPU 接触求解无法保证逐比特确定性；离桌门控脉冲触发时机取决于方法何时抬起物体；且首发阶段尚无已跑完并冻结的官方基线成绩可供直接参考。

## 研究与工程实践启示

1. **读 H2R 物理重定向论文时，优先核对倍速、摩擦系数与腕部驱动。** DexRetargetBench 的跨论文对照表清楚表明，0.5× 慢放、μ=2–4 或大幅调高 PD 增益对成功率的影响常常超过算法本身创新。
2. **用 `method-sim` 与 `sim` 成对诊断迁移瓶颈。** 若已有工作基于 PhysX 或 Genesis，先把自有仿真轨迹导出到 `method-sim` 用统一 5 cm / 30° 指标打分，再跑 `sim`，能迅速区分问题出在策略优化还是跨引擎接触动力学差异。
3. **面向数据合成的重定向优化需显式约束接触平滑与握持力。** 仅追逐物体位姿误差容易催生高频拍打（高 CCR）或极端夹持力，提前在奖励/目标函数中纳入关节加加速度与接触力平滑项，能同时提升榜单动作质量与下游模仿学习数据质量。
4. **若计划针对该基准研发新方法，尽早接入 UniSim 对齐物理与浮腕伺服。** `vw_free_sharpa_wave` 的 SE(3) 浮腕伺服参数与 MuJoCo/MJWarp 后端均可直接经由 UniSim 复用，训练端对齐可省去大量无谓的 sim-to-sim 掉点。

</div>

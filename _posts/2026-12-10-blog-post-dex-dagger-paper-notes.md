---
title: "[Paper Notes] Dex-DAgger: Correcting Dexterous Hand Policies with a Compliant Active Leader Glove"
date: 2026-12-10
permalink: /posts/2026/12/dex-dagger-paper-notes/
excerpt: "Dex-DAgger enables remote compliant human-in-the-loop DAgger for multi-fingered dexterous hands using a 16-DoF kinematically matched active leader glove that tracks the running policy and renders joint-space policy-intention and environment-contact torques, raising post-trained GR00T 2 average end-to-end success on six real-robot tasks from 0.29 to 0.69 in one 20-episode round."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - In-Hand Manipulation
  - Long-Horizon Manipulation
  - Imitation Learning
  - Interactive Imitation Learning
  - DAgger
  - Teleoperation
  - Force Feedback
  - Bimanual Manipulation
  - Exoskeleton
---

<div data-lang="en" markdown="1">

## TL;DR

Interactive imitation learning (DAgger) fixes compounding errors by collecting human corrections at on-policy states, yet collecting usable corrections on multi-fingered dexterous hands remains difficult. Hard takeovers replace the running policy's target with the human's pose, leaving the operator blind to what the policy intends to do and creating sharp command jumps at intervention onset or hand-back that drop grasped tools or inject incompatible motion strategies. **Dex-DAgger** solves this with **remote compliant DAgger** paired with a **16-DoF kinematically matched active leader glove** built for the 22-DoF SharpaWave robot hand.

While the policy executes autonomously, the glove tracks the policy's joint target $q_\pi$ directly through a fixed joint map (avoiding retargeting), so any intervention begins within **~1.3° RMS** of the active command. Once the operator intervenes, the policy keeps running in the background while a 100 Hz joint-space impedance controller renders two virtual spring torques at the glove: **policy-intention feedback** $\tau_\pi$ pulling toward $q_\pi$, and **environment-contact feedback** $\tau_c$ proportional to the follower's tracking lag $q_{\text{cmd}} - q$. Operators steer smooth, local deltas around the policy's own strategy, feel object contact without dedicated tactile sensors, and ease back toward $q_\pi$ before hand-back—cutting hand-back RMS error over all 22 joints to **3.19°** (versus **10.12°** for takeover DAgger on the identical glove and **10.33°** for a passive glove). Across **six real-robot tasks** (tool use, in-hand reorientation, and precise insertion) on a dual-arm Tianji Marvin M6 with SharpaWave hands, **one round of 20 corrective episodes per task** lifts a post-trained **GR00T 2** world-action model from **0.29 to 0.69** average end-to-end success (+0.20 to +0.60 across all nine criteria), outperforming 20 matched teleoperated demonstrations (**0.30**), passive-glove corrections (**0.36**), and synchronized takeover DAgger (**0.48**).

## Paper and reading version

**Dex-DAgger: Correcting Dexterous Hand Policies with a Compliant Active Leader Glove**, by Alvin Zhu (NVIDIA; UC Berkeley), Mengda Xu (NVIDIA), Yifan Hou (NVIDIA), Shenli Yuan (NVIDIA), Ken Goldberg (UC Berkeley), Pieter Abbeel (UC Berkeley), Linxi "Jim" Fan† (NVIDIA), and Yuke Zhu† (NVIDIA; UT Austin). (†Equal advising.) These notes cover **arXiv:2612.10550v1**, dated December 7, 2026. [arXiv abstract](https://arxiv.org/abs/2612.10550) · [PDF](https://arxiv.org/pdf/2612.10550) · [Project page](https://research.nvidia.com/labs/gear/dex-dagger/)

## Motivation: why dexterous hand policies break conventional DAgger

Gripper policies have scaled rapidly through behavior cloning and human-in-the-loop (HiL) corrections, while multi-fingered dexterous policies stay fragile in contact-rich, long-horizon skills such as rotating a screwdriver in hand or separating a single card from a deck. Fixing a failing dexterous grasp requires stepping in mid-contact and nudging only the offending joints while leaving the rest of the grasp intact.

Existing correction paradigms leave a specific gap when applied remotely to high-DoF hands:

- **Hard takeover (e.g., HG-DAgger, DexHiL):** Transfers full command authority to the human. Misalignment between the human's pose and the policy's target causes sudden command steps, and once the human takes over, the policy's intended trajectory disappears, making it easy to introduce an incompatible strategy that 20 corrective episodes cannot absorb.
- **Kinesthetic compliant correction (e.g., CR-DAgger, ReDex):** Keeps the policy active while the human physically pushes the robot, conveying policy intention through compliance. However, pushing individual joints on a moving multi-fingered hand is impractical and puts the operator's hands inside the policy's camera views.
- **Remote shared control (e.g., BlenDAgger, DexCap, Hand-in-the-Loop):** Blends human deltas with policy actions to soften transitions, yet passive capture devices cannot drive the operator's hand or render haptic feedback of policy intention and contact forces.
- **Reverse teleoperation (e.g., RoboCopilot, HACTS, DITTO-X):** Synchronizes an actuated leader to the robot during autonomous execution to eliminate onset jumps, yet reverts to a standard takeover once the human intervenes, dropping policy-intention feedback during the correction and leaving large command gaps at hand-back.

Dex-DAgger bridges this gap by bringing compliant correction off the robot and onto a kinematically matched remote leader glove: the running policy continuously informs the operator through joint-space impedance throughout the entire intervention.

```mermaid
flowchart TD
    A["Running Policy pi_theta(o(t)) -> joint target q_pi in R^16"] --> B{"Control mode m(t)"}
    B -- "m = 0: Autonomous Execution" --> C["Robot hand executes q_cmd = q_pi"]
    C --> D["Active glove tracks q_pi via fixed joint map (tau_fb = 0)"]
    B -- "m = 1: Human Intervention (button toggle)" --> E["Robot hand executes q_cmd = q_glove (0.66 s gain ramp-down)"]
    E --> F["Robot follower measured joint pose q(t)"]
    A --> G["Policy-intention torque: tau_pi = -K(q_glove - q_pi) - D(dq_glove - dq_pi)"]
    F --> H["Environment-contact torque: tau_c = -K_c(q_cmd - q) with free-space deadband"]
    G --> I["100 Hz Glove Impedance Controller renders tau_fb = tau_pi + tau_c"]
    H --> I
    I --> J["Operator applies local delta, then eases back toward q_pi until tau_pi subsides"]
    J --> K["Record (o(t), q_cmd) into D_corr -> Weighted retraining on D_0 U D_corr (4x / 0.5x)"]
```

## Core method

### 1. Leader–follower synchronization on policy targets

All hand control signals live in $\mathbb{R}^{16}$, representing the 16 actuated joints paired one-to-one between the active glove and the 22-DoF SharpaWave hand (expressed directly in robot joint coordinates). At time $t$, let $q_\pi(t) = [\pi_\theta(o(t))]_{\text{hand}}$ be the latest policy joint target, $q_{\text{glove}}(t)$ the glove configuration, and $q(t)$ the measured robot joint configuration. A binary button-toggled mode $m(t) \in \{0, 1\}$ switches the robot hand's command source:

$$
q_{\text{cmd}}(t) =
\begin{cases}
q_\pi(t), & m = 0 \text{ (policy execution)}, \\
q_{\text{glove}}(t), & m = 1 \text{ (intervention)}.
\end{cases}
$$

During autonomous execution ($m = 0$), the robot tracks $q_\pi$ and the glove servos track $q_\pi$ with zero feedback torque. Crucially, the glove synchronizes to the **policy target** $q_\pi$ (leaving the measured angle $q$ for contact sensing). Under object contact, a robot finger stops at the object surface while $q_\pi$ penetrates deeper; that penetration gap $q_\pi - q$ is precisely what produces grasping force through the hand's low-level position controller. Tracking $q$ would start the intervention at the unloaded surface angle and abruptly release grip pressure, whereas tracking $q_\pi$ hands control to the human with the exact applied command intact.

During intervention ($m = 1$), the policy continues updating $q_\pi(t)$ from live observations, while the robot hand follows $q_{\text{cmd}} = q_{\text{glove}}$ directly. The six robot joints outside the glove (five joints of the little finger plus thumb MP abduction) stay excluded from intervention: the policy keeps commanding the little finger and the rest of the dual-arm robot, while the thumb MP abduction joint holds its last commanded angle.

### 2. Joint-space compliance: policy-intention and contact feedback

During an intervention, a 100 Hz joint-space impedance controller on the glove renders two virtual spring forces simultaneously.

First, **policy-intention feedback** connects the glove configuration to the moving policy target through a virtual spring–damper:

$$
\tau_\pi = -K e - D \dot{e}, \qquad e = q_{\text{glove}} - q_\pi, \qquad \dot{e} = \dot{q}_{\text{glove}} - \dot{q}_\pi,
$$

where $K, D \in \mathbb{R}^{16 \times 16}$ are virtual stiffness and damping matrices tuned per operator. The stiffness term creates a restoring torque that communicates where the policy wants each joint to move, so the operator scales correction magnitude through physical effort. Because the damping term acts on relative velocity $\dot{e}$, moving in sync with the policy incurs no drag. Because $\pi_\theta$ keeps evaluating live observations, the spring equilibrium shifts continuously as the corrected grasp enters new states, keeping interventions as smooth local deltas around the policy's own trajectory.

Second, **environment-contact feedback** reflects object resistance from joint encoder lag alone, requiring no contact detector or fingertip tactile sensors:

$$
\tau_c = -K_c (q_{\text{cmd}} - q),
$$

where $K_c \in \mathbb{R}^{16 \times 16}$ sets the reflection stiffness and a small position deadband filters normal free-space tracking error. In free air, $q \approx q_{\text{cmd}}$ and $\tau_c \approx 0$. Once an object blocks a robot finger, $q_{\text{cmd}} - q$ grows smoothly from zero as the operator flexes further, rendering proportional resistance at the glove joint while still allowing the operator to press harder into the grasp.

The total rendered glove torque blends both components:

$$
\tau_{\text{fb}} =
\begin{cases}
0, & m = 0, \\
\tau_\pi + \tau_c = -K e - D \dot{e} - K_c (q_{\text{cmd}} - q), & m = 1.
\end{cases}
$$

Notice how the two torques interact across contact regimes (Fig. 3): if the policy targets too deep into an object, $\tau_\pi$ pulls inward while $\tau_c$ pushes back; if the policy stops short of gripping or releases too early, both torques resist the correction; and even when the operator holds $e \approx 0$ on an object, $\tau_c$ remains active so the operator feels the sustained grasp force. When an intervention starts, $K$ and $D$ ramp smoothly down from tracking gains to roughly **60%** of tracking values over **0.66 s**, giving the operator a soft transition that still pulls back toward $q_\pi$ whenever human effort relaxes.

### 3. Smooth hand-back protocol

Both mode transitions step the robot command by the residual error $e = q_{\text{glove}} - q_\pi$. Synchronization minimizes $e$ at intervention onset. At hand-back, the policy-intention spring $\tau_\pi$ guides the operator to ease off gradually until the restoring torque subsides, bringing $q_{\text{glove}}$ back into agreement with $q_\pi$ before pressing the button to return control. Without this restoring torque, a takeover leaves an arbitrary command gap between the human's final pose and the policy's live prediction, causing a sudden jump that dislodges finger-supported objects such as a rotating screwdriver.

### 4. Kinematically matched 16-DoF active leader glove

The custom wearable leader glove is mechanically matched to 16 of the 22 joints of the **SharpaWave** robot hand—four joints each on the thumb (CMC roll, CMC flexion, MP, IP) and the index, middle, and ring fingers (MCP abduction, MCP flexion, PIP, DIP).

| Hardware Component | Specification |
| --- | --- |
| Actuated DoFs | 16 joints: thumb, index, middle, ring (4 joints each) |
| Target robot hand | 22-DoF SharpaWave (matches 16 joints; excludes 5 little-finger joints and thumb MP abduction) |
| Flexion transmission | Dorsal remote-center-of-motion (RCM) linkages aligning rotation centers to finger joints |
| Actuators | 16 × DYNAMIXEL XM335-T323-T servos |
| Bus & interface | TTL at 4 Mbaud via U2D2 and U2D2 Power Hub Board |
| Total mass | ≈ 900 g |
| Control law & rate | Joint-space impedance ($\tau_\pi + \tau_c$) at 100 Hz |

Mounting **remote-center-of-motion (RCM) linkages** above the fingers places each glove flexion axis directly at the anatomical finger joint center shared with the SharpaWave kinematic model. This one-to-one kinematic match yields three system properties: (1) policy targets map directly to glove servo setpoints through a fixed joint map (accounting only for abduction/MCP-flexion axis ordering), holding the operator's full finger posture aligned with the robot hand; (2) feedback torques render joint by joint in the policy's own coordinates; and (3) logged commands $q_{\text{cmd}}$ serve directly as action labels in the policy's native action space without lossy fingertip retargeting.

### 5. Corrective data aggregation and weighted retraining

During each collection rollout (Algorithm 1), the base policy parameters $\theta_0$ remain fixed and every timestep logs $(o(t), q_{\text{cmd}}(t))$—recording $q_{\text{glove}}$ during intervention windows (preserving the command-state offset that generates real contact forces) and $q_\pi$ during autonomous segments. As a scale reference, one recorded corrective episode of *In-hand screwdriving* spans 135 s with ten interventions lasting 2–9 s each (40 s total, 30% of the episode).

After collecting one round $\mathcal{D}_{\text{corr}}$ of **20 corrective episodes per task**, the dataset is aggregated with the initial teleoperated demonstrations $\mathcal{D}_0$ and the policy is retrained via weighted imitation learning:

$$
\theta_1 \in \arg\min_\theta \; \mathbb{E}_{(o, a) \sim p_w(\mathcal{D}_0 \cup \mathcal{D}_{\text{corr}})} \big[\ell(\pi_\theta(o), a)\big].
$$

Relative to initial demonstration steps (weight **1.0**), sampler $p_w$ weights timesteps inside human intervention windows by **4.0** (adapting CR-DAgger's 4× oversampling across the full intervention window) and autonomous policy-executed steps inside corrective episodes by **0.5** (following IWR/Sirius intervention re-weighting). The base policy $\pi_\theta$ is **GR00T 2**, a world-action model post-trained separately per task on $\mathcal{D}_0$, and every compared method uses the exact same training recipe.

## Experiments and main results

### 1. Hardware platform, six dexterous tasks, and baselines

All experiments run on a **Tianji Marvin M6** dual-arm robot fitted with two **SharpaWave** hands. Initial datasets $\mathcal{D}_0$ come from conventional teleoperation without the active glove: **80 episodes** for *In-hand screwdriving* and **50 episodes** for each of the remaining five tasks.

1. **In-hand screwdriving** (*Screw 1*, *Screw 2*): Pick a screwdriver from a stand, tighten two toy-car screws by rotating the tool solely between the fingers (no external support), and return the tool. Scored per screw (tip inserted and tightened until <1 thread remains).
2. **Cut & tape paper** (*Cutting*, *Taping*): Hold a paper strip with one hand, cut a piece with scissors using the other, and tape the cut piece onto a block.
3. **Reorient & fasten bolt** (*IHR + insertion*, *Fasten*, plus isolated *Screwing only*): Rotate a bolt in hand, insert it into a toy airplane, and screw it in.
4. **Separate & insert card**: Pick cards from a deck, shuffle away extra cards so exactly one remains, and insert that single card into a box slot.
5. **Card dealing**: Support a deck with one hand while the other fans, isolates one card, and deals it onto the table (multi-card grabs fail).
6. **Battery insertion**: Pick a battery from the table, align it with a compartment, and press it into place.

Every method adds **20 episodes per task** (one round) and is evaluated over **20 trials per bar** (10 trials × 2 inference seeds) following the GR00T 2 dexterous post-training protocol:

- **Base policy:** GR00T 2 post-trained on $\mathcal{D}_0$.
- **Matched quantity:** $\mathcal{D}_0$ plus 20 new conventional teleoperated demonstrations (weighted equally at 1.0).
- **Passive corrections:** Active glove with all actuators powered off (keeping the exact same kinematic joint map, removing synchronization and force feedback), weighted identically to Dex-DAgger. Both absolute and relative position mappings were tested.
- **Takeover DAgger:** Identical active glove with full policy synchronization and contact torque $\tau_c$, setting $\tau_\pi = 0$ during intervention (matching reverse-teleoperation systems like RoboCopilot, HACTS, and DITTO-X on equal hardware).
- **Dex-DAgger (ours):** Full remote compliant DAgger with synchronization, $\tau_\pi$, and $\tau_c$.

### 2. Main policy success rates (Figure 6 & Figure 7c)

| Task / Criterion | Base Policy | Matched Qty (+20 Demos) | Passive Corrections | Takeover DAgger | **Dex-DAgger (Ours)** | Gain vs. Base |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| In-hand screwdriving — Screw 1 | 0.30 | 0.25 | n/c | n/c | **0.75** | +0.45 |
| In-hand screwdriving — Screw 2\* | 0.05 | 0.05 | n/c | n/c | **0.45** | +0.40 |
| Cut & tape paper — Cutting | 0.20 | 0.30 | n/c | 0.55 | **0.80** | +0.60 |
| Cut & tape paper — Taping\* | 0.10 | 0.15 | n/c | 0.30 | **0.55** | +0.45 |
| Reorient & fasten bolt — IHR + insertion | 0.35 | 0.30 | n/c | 0.50 | **0.70** | +0.35 |
| Reorient & fasten bolt — Fasten\* | 0.20 | 0.20 | n/c | 0.30 | **0.60** | +0.40 |
| Separate & insert card\* | 0.30 | 0.30 | 0.50 | 0.65 | **0.80** | +0.50 |
| Card dealing\* | 0.40 | 0.30 | 0.60 | 0.75 | **0.85** | +0.45 |
| Battery insertion\* | 0.70 | 0.80 | 0.65 | 0.80 | **0.90** | +0.20 |
| **Average end-to-end (6 tasks, \*)** | **0.29** | **0.30** | **0.36** | **0.48** | **0.69** | **+0.40** |
| *Isolated stage: Bolt screwing only (Fig. 7c)* | *0.70* | *0.75* | *n/c* | *0.60* | ***0.90*** | *+0.20* |

*Note: `n/c` denotes tasks where usable corrective episodes could not be collected. In the 6-task average, each task enters via its final end-to-end criterion (\*), and any `n/c` entry is credited at $\max(\text{Base}, \text{Matched})$.*

Four experimental findings stand out:

1. **Large single-round gains over matched demonstrations:** One round of 20 Dex-DAgger episodes improves every criterion by **+0.20 to +0.60**, pushing average end-to-end success from **0.29 to 0.69**. Adding 20 fresh open-loop demonstrations barely moves the needle (**0.30** vs. **0.29**, staying within 0.10 of the base policy on every criterion), confirming that on-policy state coverage matters far more than raw episode count.
2. **Active synchronization and force feedback unlock collectability:** With actuators disabled (Passive), absolute mapping jumps at intervention onset and disturbs the scene, while relative mapping traps the operator against workspace limits (e.g., preventing pinch closure). Three expert operators spent roughly an hour each attempting *Cut & tape paper* and *Reorient & fasten bolt* without completing a single usable passive rollout, and *In-hand screwdriving* was equally uncollectable. Even on the three collectable tasks, Passive gains only +0.20 on card separation/dealing (22/40 combined vs. **33/40** for Dex-DAgger) and slightly hurts *Battery insertion* (0.65 vs. 0.70).
3. **Compliant policy-intention feedback beats synchronized takeover on identical hardware:** On the seven criteria where Takeover DAgger is collectable, Dex-DAgger wins every single one by **+0.10 to +0.30** (**104/140** trials vs. **77/140** for Takeover). On *In-hand screwdriving*, Takeover fails during collection (`n/c`) because hand-back command steps knock the finger-supported screwdriver out of the hand.
4. **Why takeover can actively hurt performance (Fig. 7):** On the isolated *Screwing only* stage of *Reorient & fasten bolt*, Takeover DAgger **degrades** the policy below the base checkpoint (**0.60** vs. **0.70**), whereas Dex-DAgger climbs to **0.90**. Overlaid thumb-CMC trajectories explain why: once free of $\tau_\pi$, the human executes screwing with their own turning cadence (adding an extra turn compared with the policy) and hands back with a large residual gap, injecting a competing strategy too broad to learn from 20 episodes. Under Dex-DAgger, the virtual spring keeps the operator riding the policy's own turns, enlarging amplitude only where the policy falls short and returning to $q_\pi$ before hand-back.

### 3. Command-step error at intervention start and hand-back (Table 2)

In an isolated screwing study across **5 human operators × 5 episodes each**, the authors measure the RMS command step $\|e\|_{\text{RMS}}$ between $q_{\text{glove}}$ and $q_\pi$ at both mode switches:

| Scope & Method | Start of Intervention RMS (deg) | Hand-Back RMS (deg) | Hand-Back Per-Joint Min–Max (deg) |
| --- | ---: | ---: | ---: |
| **All 22 robot hand joints** | | | |
| Passive corrections | 5.31 ± 1.22 | 10.33 ± 1.44 | 0–32.23 |
| Takeover DAgger | **1.23 ± 0.27** | 10.12 ± 1.59 | 0–47.12 |
| **Dex-DAgger (ours)** | 1.32 ± 0.48 | **3.19 ± 0.52** | **0–11.05** |
| **16 glove-actuated joints** | | | |
| Passive corrections | 6.23 ± 1.43 | 12.11 ± 1.69 | 0.041–32.23 |
| Takeover DAgger | **1.44 ± 0.32** | 11.87 ± 1.87 | 0.042–47.12 |
| **Dex-DAgger (ours)** | 1.54 ± 0.56 | **3.74 ± 0.61** | **0.033–11.05** |

The table cleanly separates the two mechanisms: **synchronization** shrinks the onset jump by **~4×** (from 5.31° to 1.23°–1.32°), while **policy-intention compliance** shrinks the hand-back jump by **>3×** (from 10.12° to 3.19° across all 22 joints, and from a worst-joint spike of **47.12°** down to **11.05°**). The unactuated thumb MP abduction joint shifts by only **0.42°** on average when released at hand-back.

### 4. Qualitative task-level corrections

Across all six tasks, successful interventions consist of targeted, small finger adjustments right at the failure state: restabilizing or regrasping the screwdriver between turns (*In-hand screwdriving*); spreading the index and middle fingers to stop loose scissor handles from slipping (+0.60 gain on *Cutting*) and shifting the tape pinch to the broader side of the index finger with a brief press-slide (*Taping*); fixing middle-finger under-rotation and starting finger alignment on *Reorient & fasten bolt*; adding a slight thumb rotation and shuffle to shed extra cards plus an angle tweak at the slot (*Separate & insert card*); moderating thumb fanning force (*Card dealing*); and correcting insertion angle (*Battery insertion*).

## Strengths and limitations

**Strengths.** Dex-DAgger isolates a genuinely important physical mechanism in interactive imitation learning—rendering both *policy intention* and *contact torque* remotely in joint space—and validates it with a clean apples-to-apples ablation. Comparing Takeover DAgger on the **same synchronized, force-reflecting active glove** removes hardware confounding and proves that policy-intention feedback alone accounts for +0.21 average end-to-end success (0.69 vs. 0.48), a 3× smaller hand-back step, and the difference between uncollectable and 0.75/0.45 success on unsupported in-hand tool rotation. The 16-DoF RCM-linkage glove itself is also practical (~900 g, off-the-shelf DYNAMIXEL servos, zero retargeting, planned open-source release).

**Limitations.** First, evaluation covers **one DAgger round** (20 episodes/task, 20 trials/bar) on a single robot embodiment and a single base policy class (GR00T 2), and baselines are matched by episode count while omitting human collection time. Second, compliance inherently biases operators toward local deltas around the current policy; recovering from a globally wrong strategy forces the operator to fight $\tau_\pi$, and the paper does not ablate the stiffness trade-off between policy adherence and correction freedom (nor report fixed $K, D, K_c$ values, since gains were tuned per operator). Third, contact feedback $\tau_c = -K_c(q_{\text{cmd}} - q)$ relies solely on joint tracking lag, so light contacts that do not noticeably deflect a joint go unfelt. Fourth, kinematic matching couples each glove build to one specific robot hand (here SharpaWave), omits six joints (little finger and thumb MP abduction), and restricts interventions to the hand alone while the policy continues driving the arms.

## Takeaways for research and practice

1. **Synchronize leaders to the policy *target* $q_\pi$, never the measured pose $q$.** Under contact, the gap $q_\pi - q$ creates the grasp force; tracking $q$ silently unloads the fingers the instant an operator takes over.
2. **Keep policy-intention compliance active during interventions to prevent strategy drift and hand-back shocks.** Even with synchronized hardware and contact force reflection, hard takeovers invite operators to execute their own multi-step habits (degrading bolt screwing from 0.70 to 0.60) and leave >10° RMS / 47° peak hand-back jumps that drop unsupported tools.
3. **Joint-level kinematic matching eliminates retargeting noise in bidirectional loops.** When an exoskeleton shares rotation centers with the follower hand, policy targets, torque feedback, and recorded DAgger action labels all live in one coordinate frame, making single-finger local edits feasible mid-grasp.
4. **On-policy corrective episodes strongly dominate extra open-loop demos for dexterous VLA/WAM post-training.** Adding 20 targeted compliant corrections with 4× intervention oversampling raised GR00T 2 success by +0.40, whereas 20 extra teleoperated demonstrations added only +0.01.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

人机协同的交互式模仿学习（DAgger）通过在策略访问的在轨状态采集人类纠偏来缓解误差累积，但将其应用到多指灵巧手时面临极高门槛。传统的**硬接管（takeover）**直接用人类姿态覆盖策略指令，操作员既感知不到策略原本打算做什么，又容易在介入或交还控制权（hand-back）的瞬间产生剧烈指令跳变——轻则引入与原策略冲突的动作风格，重则直接把手指夹持的工具弹飞。**Dex-DAgger** 提出**远程柔顺 DAgger（remote compliant DAgger）**框架，并配套设计了一套与 22 自由度 SharpaWave 灵巧手运动学一一匹配的 **16 自由度主动主手手套（active leader glove）**。

在策略自主执行期间，主动手套通过固定关节映射直接同步跟踪策略目标 $q_\pi$（全程无需重定向），确保每次人工介入的起始误差稳定在 **~1.3° RMS** 以内。操作员按键介入后，策略仍在后台实时推理，手套上的 100 Hz 关节空间阻抗控制器同步渲染两项虚拟弹簧力矩：**策略意图反馈** $\tau_\pi$（将手套拉向 $q_\pi$）与**环境接触反馈** $\tau_c$（正比于从手指令与实测关节角之差 $q_{\text{cmd}} - q$）。操作员由此能够顺着策略原有节奏施加平滑的局部微调，在无专用触觉传感器的情况下感知物体接触阻力，并在交还前缓缓放松、令手套回到 $q_\pi$ 附近——将全部 22 关节的交还 RMS 误差压缩至 **3.19°**（同款手套上的硬接管 DAgger 为 **10.12°**，被动手套为 **10.33°**）。在配备双 SharpaWave 灵巧手的双臂 Tianji Marvin M6 真机上覆盖工具使用、手内旋转与精密插接的 **6 项任务** 中，每任务仅采集 **一轮 20 条纠偏轨迹**，即可将后训练的 **GR00T 2** 世界-动作模型平均端到端成功率从 **0.29 提升至 0.69**（全部 9 项指标提升 +0.20 至 +0.60），大幅领先等量新增遥操作演示（**0.30**）、被动手套纠偏（**0.36**）以及同硬件同步硬接管 DAgger（**0.48**）。

## 论文与阅读版本

**Dex-DAgger: Correcting Dexterous Hand Policies with a Compliant Active Leader Glove**，作者为 Alvin Zhu（NVIDIA；UC Berkeley）、Mengda Xu（NVIDIA）、Yifan Hou（NVIDIA）、Shenli Yuan（NVIDIA）、Ken Goldberg（UC Berkeley）、Pieter Abbeel（UC Berkeley）、Linxi "Jim" Fan†（NVIDIA）与 Yuke Zhu†（NVIDIA；UT Austin）。（†共同指导。）本笔记基于 2026 年 12 月 7 日发布的 **arXiv:2612.10550v1**。[arXiv 摘要](https://arxiv.org/abs/2612.10550) · [PDF](https://arxiv.org/pdf/2612.10550) · [项目主页](https://research.nvidia.com/labs/gear/dex-dagger/)

## 动机：为什么灵巧手策略让传统 DAgger 失效

二指夹爪策略已通过行为克隆与人类在环（HiL）纠偏取得显著进展，但多指灵巧手在长时程、强接触任务（如手内转螺丝刀、从牌堆搓出单张扑克）上仍极易失稳。修复一个即将失败的灵巧抓握，需要操作员在持续接触中介入，仅微调出错的少数关节，同时维系其余手指的稳定支撑。

现有四类人工纠偏接口在远程灵巧手场景下各自存在结构短板：

- **硬接管（如 HG-DAgger、DexHiL）：** 将控制权完全切给人类。人手与机械手位姿不对齐会导致介入跳变；接管后策略意图完全消失，操作员极易用自己的习惯动作替代策略原路径，引入 20 条纠偏数据难以消化的策略分布偏移。
- **本体示教式柔顺纠偏（如 CR-DAgger、ReDex）：** 策略继续运行，人类直接推搡机械臂/手指，借助柔顺力感知策略意图。但在运动中的多指灵巧手上直接拨动单根手指的单个关节难以操作，且人手会直接闯入策略相机视野造成视觉分布偏移。
- **远程共享控制（如 BlenDAgger、DexCap、Hand-in-the-Loop）：** 将人类增量与策略动作融合以缓和切换，但被动动捕手套既无法跟随策略运动，也无法向人手输出策略意图或接触力反馈。
- **反向遥操作（如 RoboCopilot、HACTS、DITTO-X）：** 在自主执行阶段让主动主手同步跟随机器人，从而消除介入瞬间的跳变；但一旦操作员接管，策略便退出控制环，纠偏全程丢失策略意图引导，交还控制权时仍留下巨大的指令断层。

Dex-DAgger 将柔顺纠偏从机器人本体迁移到与从手运动学匹配的主动主手手套上，使运行中的策略在整个介入区间内持续通过关节空间阻抗与人类“力对话”。

```mermaid
flowchart TD
    A["后台持续运行策略 pi_theta(o(t)) -> 策略目标 q_pi in R^16"] --> B{"控制模式 m(t)"}
    B -- "m = 0：自主执行" --> C["灵巧手直接执行 q_cmd = q_pi"]
    C --> D["主动手套经固定关节映射同步跟踪 q_pi（tau_fb = 0）"]
    B -- "m = 1：人工介入（按键切换）" --> E["灵巧手执行 q_cmd = q_glove（0.66 s 增益平滑衰减）"]
    E --> F["读取灵巧手实测关节角 q(t)"]
    A --> G["策略意图力矩：tau_pi = -K(q_glove - q_pi) - D(dq_glove - dq_pi)"]
    F --> H["环境接触力矩：tau_c = -K_c(q_cmd - q)（含自由空间死区）"]
    G --> I["100 Hz 手套关节空间阻抗控制器渲染 tau_fb = tau_pi + tau_c"]
    H --> I
    I --> J["操作员施加局部增量，交还前缓松回靠 q_pi 直至 tau_pi 消退"]
    J --> K["记录 (o(t), q_cmd) 写入 D_corr -> 在 D_0 U D_corr 上加权微调（4x / 0.5x）"]
```

## 核心方法

### 1. 基于策略目标的主从指令与同步机制

本节所有关节信号均为 $\mathbb{R}^{16}$ 向量，对应主动手套与 22 自由度 SharpaWave 灵巧手一一配对的 16 个关节（直接以机器人关节坐标系表达）。在时刻 $t$，记策略最新输出的手部目标为 $q_\pi(t) = [\pi_\theta(o(t))]_{\text{hand}}$，手套关节角为 $q_{\text{glove}}(t)$，机器人实测关节角为 $q(t)$。由按键切换的二值模式 $m(t) \in \{0, 1\}$ 决定从手指令来源：

$$
q_{\text{cmd}}(t) =
\begin{cases}
q_\pi(t), & m = 0 \text{（策略自主执行）}, \\
q_{\text{glove}}(t), & m = 1 \text{（人工纠偏介入）}.
\end{cases}
$$

在自主执行阶段（$m=0$），策略直接驱动灵巧手，手套伺服同步跟踪 $q_\pi$ 且不渲染力反馈。一个关键工程细节在于：手套同步跟踪的是**策略目标 $q_\pi$**，留待实测角 $q$ 用于接触力映射。原因是接触状态下物体会挡住手指前进，使得 $q_\pi$ 深入物体内部，正是这段 $q_\pi - q$ 的位置差通过底层位置伺服产生抓握力。如果手套跟随实测角 $q$，介入瞬间发送的指令就会退回到物体表面，导致夹持力骤降、物体滑落；跟随 $q_\pi$ 则能让人类以完全相同的施力指令无感接手。

介入期间（$m=1$），策略仍依据实时观测持续更新 $q_\pi(t)$，而灵巧手直接跟踪 $q_{\text{cmd}} = q_{\text{glove}}$。手套未覆盖的 6 个机器人关节（小指 5 个关节 + 拇指掌指外展 MP abduction）不参与纠偏：策略继续控制小指及双臂其余部分，拇指 MP 外展关节保持介入前最后一次指令角度。

### 2. 关节空间柔顺控制：策略意图反馈与接触力反馈

介入期间，运行在 **100 Hz** 的手套关节空间阻抗控制器同时渲染两项虚拟弹簧力矩。

第一项为**策略意图反馈（policy-intention feedback）**，在手套当前姿态与实时策略目标之间建立虚拟弹簧-阻尼器：

$$
\tau_\pi = -K e - D \dot{e}, \qquad e = q_{\text{glove}} - q_\pi, \qquad \dot{e} = \dot{q}_{\text{glove}} - \dot{q}_\pi,
$$

其中 $K, D \in \mathbb{R}^{16 \times 16}$ 为按操作员手感与力量单独标定的虚拟刚度与阻尼矩阵。刚度项产生随偏差增大的回复力矩，以触觉方式实时告知操作员策略想往哪动，人类通过施加对抗力控制纠偏幅度；阻尼项作用于相对速度 $\dot{e}$，跟随策略同步运动时不会受到额外阻力。随着纠偏把机器人带入新状态，后台策略不断更新 $q_\pi$，虚拟弹簧的平衡点随之平滑移动，从而保证每次介入都保持为贴近策略原轨的平滑增量。

第二项为**环境接触反馈（contact feedback）**，仅凭关节位置偏差映射从手接触阻力，无需接触检测器或指尖触觉传感器：

$$
\tau_c = -K_c (q_{\text{cmd}} - q),
$$

其中 $K_c \in \mathbb{R}^{16 \times 16}$ 为接触映射刚度，并设置小幅位置死区以滤除自由空间内的正常跟踪误差。自由运动时 $q \approx q_{\text{cmd}}$，$\tau_c$ 趋近于零；一旦手指触及物体受阻，$q_{\text{cmd}} - q$ 从零连续增大，手套随之输出阻止继续深入的阻力，同时关节保持可屈曲状态——人类若继续弯曲手指，指令进一步压入物体表面，机械手夹持力与反馈阻力 $\tau_c$ 按比例同步增大。

手套最终输出的合反馈力矩为：

$$
\tau_{\text{fb}} =
\begin{cases}
0, & m = 0, \\
\tau_\pi + \tau_c = -K e - D \dot{e} - K_c (q_{\text{cmd}} - q), & m = 1.
\end{cases}
$$

两项力矩在不同接触工况下自然耦合（Fig. 3）：当策略目标压得过深时，$\tau_\pi$ 向内拉而 $\tau_c$ 向外顶；当策略夹得不够紧或过早松手时，两项力矩同向对抗纠偏；即便操作员在接触物体时将手套维持在 $e \approx 0$，$\tau_c$ 仍持续存在，使人手清晰感知当前握持力。介入开始时，$K$ 与 $D$ 会在 **0.66 s** 内从跟踪增益平滑线性下降到约 **60%**，使手套柔和变软：操作员可以轻松压过回复力实施纠偏，一松手则自动回靠策略目标。

### 3. 平滑交还控制权（Hand-Back）

介入起始与结束两次切换都会给从手带来大小为 $e = q_{\text{glove}} - q_\pi$ 的指令阶跃。介入起始靠同步机制将 $e$ 压小；结束交还则依赖 $\tau_\pi$ 的回复引导：操作员按规范先缓慢撤力，待感受到策略意图回复力矩基本消退、手套姿态与 $q_\pi$ 重新吻合后再按键交还。相比之下，缺乏回复力矩的硬接管在交还时会留下显著指令断层，在手内旋转等仅靠手指悬空托举物体的场景中极易直接打飞工具。

### 4. 运动学匹配的 16 自由度主动主手手套

团队围绕 **22 自由度 SharpaWave 灵巧手** 定制了穿戴式主动外骨骼手套，驱动拇指（CMC roll、CMC flexion、MP、IP）以及食指、中指、无名指（MCP abduction、MCP flexion、PIP、DIP）各 4 个关节，共 16 自由度。

| 硬件模块 | 规格参数 |
| --- | --- |
| 驱动自由度 | 16 关节：拇指、食指、中指、无名指各 4 自由度 |
| 匹配灵巧手 | 22 自由度 SharpaWave（一对一匹配 16 关节；不含小指 5 关节与拇指 MP 外展） |
| 屈曲传动机构 | 指背远心机构（RCM linkages），将输出连杆旋转中心对齐至手指真实关节中心 |
| 执行器 | 16 × DYNAMIXEL XM335-T323-T 舵机 |
| 通信与供电 | TTL 4 Mbaud 总线，经 U2D2 与 U2D2 Power Hub Board 连接 |
| 整机质量 | ≈ 900 g |
| 柔顺控制与频率 | 关节空间阻抗控制（$\tau_\pi + \tau_c$），运行频率 100 Hz |

安装于指背的 **远心机构（RCM linkages）** 使手套各屈曲关节与机械手共享旋转中心。这种关节级运动学匹配带来三项直接收益：（1）策略关节目标通过固定映射表直接转为手套舵机设定值（仅调整外展与 MCP 屈曲轴序），使人手整根手指姿态与机器人保持一致；（2）反馈力矩在统一关节坐标系下逐关节渲染；（3）记录下的指令 $q_{\text{cmd}}$ 直接落入策略原生动作空间，省去指尖重定向的失真与换算，使操作员能在维持现有抓握的前提下仅调整单根手指。

### 5. 纠偏数据聚合与加权微调

在每条采集轨迹（Algorithm 1）中，基础策略参数 $\theta_0$ 保持冻结，每步存储观测与实际发给灵巧手的指令 $(o(t), q_{\text{cmd}}(t))$——介入区间记录 $q_{\text{glove}}$（保留产生接触力的指令-状态偏差），自主区间记录 $q_\pi$。以一条 135 s 的 *In-hand screwdriving* 纠偏轨迹为例，其中包含 10 次时长 2–9 s 的介入，合计 40 s（占全长 30%）。

每任务采集一轮 **20 条纠偏轨迹** $\mathcal{D}_{\text{corr}}$ 后，与初始遥操作演示 $\mathcal{D}_0$ 合并重训策略：

$$
\theta_1 \in \arg\min_\theta \; \mathbb{E}_{(o, a) \sim p_w(\mathcal{D}_0 \cup \mathcal{D}_{\text{corr}})} \big[\ell(\pi_\theta(o), a)\big].
$$

采样分布 $p_w$ 相对初始演示步长（权重 **1.0**），将纠偏轨迹中**人工介入窗口内的步长权重设为 4.0**（参考 CR-DAgger 的 4 倍重采样并扩展至整个介入窗口），将纠偏轨迹中**策略自主执行步长的权重设为 0.5**（沿用 IWR / Sirius 的介入重加权思路）。基础策略 $\pi_\theta$ 采用分任务在 $\mathcal{D}_0$ 上后训练的 **GR00T 2** 世界-动作模型，所有对比方法严格共用同一套训练配置。

## 实验与核心结果

### 1. 真机平台、六项任务与基线设置

所有实验部署在搭载双 **SharpaWave** 灵巧手的 **Tianji Marvin M6** 双臂机器人上。初始数据集 $\mathcal{D}_0$ 由常规遥操作（无主动手套）采集：*In-hand screwdriving* 为 **80 条**，其余 5 项任务各 **50 条**。

1. **In-hand screwdriving（手内拧螺丝）**（*Screw 1*、*Screw 2*）：从架上拿起螺丝刀，仅靠手指悬空支撑并手内旋转拧紧玩具车上的两颗螺丝（插准槽口并拧至剩余不足一圈螺纹），再放回工具架。
2. **Cut & tape paper（剪纸贴胶带）**（*Cutting*、*Taping*）：一手扶纸条，另一手持剪刀剪下一段，再将该纸片用胶带粘到积木块上。
3. **Reorient & fasten bolt（手内转螺栓并紧固）**（*IHR + insertion*、*Fasten*，另单独评测 *Screwing only*）：手内调整螺栓朝向，插入玩具飞机螺孔并旋紧。
4. **Separate & insert card（搓牌插槽）**：从牌堆拿起纸牌，通过手内搓动甩掉多余纸牌直至手内仅剩一张，并精准插入盒体细缝。
5. **Card dealing（双手法发单牌）**：一手托牌堆，另一手拨散并分离出单张纸牌发到桌面（多抓或多发均判失败）。
6. **Battery insertion（装电池）**：从桌面拾起电池，对准电池仓并按压到位。

每种方法每任务均额外加入 **20 条轨迹**（一轮迭代），按 GR00T 2 灵巧手评测协议每项指标执行 **20 次真机测试**（2 个推理随机种子 × 各 10 次）：

- **Base policy：** 仅在 $\mathcal{D}_0$ 上后训练的 GR00T 2。
- **Matched quantity：** $\mathcal{D}_0$ 加上 20 条常规遥操作新增演示（采样权重同初始演示为 1.0）。
- **Passive corrections：** 关闭主动手套全部电机以模拟被动动捕手套（保留完全相同的运动学关节映射以排除重定向干扰，去掉同步与力反馈），同时测试绝对与相对位置映射。
- **Takeover DAgger：** 在**同一套主动手套**上采集，保留策略同步跟踪与接触力反馈 $\tau_c$，仅在介入时置 $\tau_\pi = 0$（等价于在同硬件上复现 RoboCopilot / HACTS / DITTO-X 的同步硬接管范式）。
- **Dex-DAgger（本文）：** 完整启用同步跟踪、策略意图反馈 $\tau_\pi$ 与接触反馈 $\tau_c$。

### 2. 主实验成功率对比（Figure 6 与 Figure 7c）

| 任务 / 评测指标 | Base Policy | Matched Qty (+20 演示) | Passive Corrections | Takeover DAgger | **Dex-DAgger (本文)** | 相对 Base 增益 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| In-hand screwdriving — Screw 1 | 0.30 | 0.25 | n/c | n/c | **0.75** | +0.45 |
| In-hand screwdriving — Screw 2\* | 0.05 | 0.05 | n/c | n/c | **0.45** | +0.40 |
| Cut & tape paper — Cutting | 0.20 | 0.30 | n/c | 0.55 | **0.80** | +0.60 |
| Cut & tape paper — Taping\* | 0.10 | 0.15 | n/c | 0.30 | **0.55** | +0.45 |
| Reorient & fasten bolt — IHR + insertion | 0.35 | 0.30 | n/c | 0.50 | **0.70** | +0.35 |
| Reorient & fasten bolt — Fasten\* | 0.20 | 0.20 | n/c | 0.30 | **0.60** | +0.40 |
| Separate & insert card\* | 0.30 | 0.30 | 0.50 | 0.65 | **0.80** | +0.50 |
| Card dealing\* | 0.40 | 0.30 | 0.60 | 0.75 | **0.85** | +0.45 |
| Battery insertion\* | 0.70 | 0.80 | 0.65 | 0.80 | **0.90** | +0.20 |
| **六任务平均端到端成功率（\*）** | **0.29** | **0.30** | **0.36** | **0.48** | **0.69** | **+0.40** |
| *独立阶段：Bolt screwing only（Fig. 7c）* | *0.70* | *0.75* | *n/c* | *0.60* | ***0.90*** | *+0.20* |

*注：`n/c` 表示该条件下无法采出可用纠偏轨迹。六任务均值取每个任务的最终端到端指标（\*），无法采集的任务按 $\max(\text{Base}, \text{Matched})$ 计入。*

核心实验结论集中在四点：

1. **一轮在轨纠偏远胜等量开环演示：** 仅 20 条 Dex-DAgger 纠偏即可令全部 9 项指标提升 **+0.20 至 +0.60**，平均端到端成功率从 **0.29 跃升至 0.69**。相比之下，额外增加 20 条常规遥操作演示几乎原地踏步（**0.30** vs. **0.29**，所有指标相对 Base 波动均在 0.10 以内），说明覆盖策略真实访问的失败状态远比单纯堆演示数量有效。
2. **主动同步与力反馈决定高难任务能否采集：** 关闭手套电机（Passive）后，绝对映射在介入瞬间跳变搅乱场景，相对映射则因人手空间受限容易顶到死点（例如无法合拢捏持）。三位专家操作员在 *Cut & tape paper* 和 *Reorient & fasten bolt* 上各自尝试约一小时，仍未能采出一条有效轨迹，*In-hand screwdriving* 同样不可采集。即便在可采集的三项任务上，被动纠偏在两项纸牌任务上合计仅成功 22/40 次（Dex-DAgger 为 **33/40**），在 *Battery insertion* 上甚至略低于基线（0.65 vs. 0.70）。
3. **同硬件下柔顺意图反馈全面领先硬接管：** 在 Takeover DAgger 可采集的全部 7 项指标上，Dex-DAgger 逐项领先 **+0.10 至 +0.30**（总成功次数 **104/140** vs. **77/140**）。在工具全靠手指悬空托举的 *In-hand screwdriving* 上，硬接管交还时的指令跳变会直接把螺丝刀弹落，完全无法完成采集（`n/c`）。
4. **硬接管为何反而会拉低已有能力（Fig. 7）：** 在从已插入螺栓起步的独立 *Screwing only* 测试中，Takeover DAgger 反而把基础策略从 **0.70 拉低至 0.60**，而 Dex-DAgger 升至 **0.90**。叠加拇指 CMC 轨迹曲线揭示了根因：硬接管脱离 $\tau_\pi$ 约束后，操作员按自己的节拍拧转（比策略多拧了一圈）并在交还时留下明显位姿断层，把一套与原策略迥异的新策略混入仅 20 条的微调集中。反观 Dex-DAgger，虚拟弹簧让人手始终贴合策略自身的旋拧周期，只在策略幅度不足处适度放大，并在交还前顺滑回落至 $q_\pi$。

### 3. 介入起始与交还瞬间的指令阶跃误差（Table 2）

作者在拧螺丝独立测试中统计了 **5 名人类操作员 × 每人 5 条轨迹** 在介入起始与交还控制权瞬间的关节 RMS 偏差 $\|e\|_{\text{RMS}}$：

| 统计范围与方法 | 介入起始 RMS 误差（deg） | 交还瞬间 RMS 误差（deg） | 交还单关节极值范围（deg） |
| --- | ---: | ---: | ---: |
| **灵巧手全部 22 关节** | | | |
| Passive corrections | 5.31 ± 1.22 | 10.33 ± 1.44 | 0–32.23 |
| Takeover DAgger | **1.23 ± 0.27** | 10.12 ± 1.59 | 0–47.12 |
| **Dex-DAgger（本文）** | 1.32 ± 0.48 | **3.19 ± 0.52** | **0–11.05** |
| **手套驱动的 16 关节** | | | |
| Passive corrections | 6.23 ± 1.43 | 12.11 ± 1.69 | 0.041–32.23 |
| Takeover DAgger | **1.44 ± 0.32** | 11.87 ± 1.87 | 0.042–47.12 |
| **Dex-DAgger（本文）** | 1.54 ± 0.56 | **3.74 ± 0.61** | **0.033–11.05** |

两组数字精准拆解了两个核心机制的独立贡献：**策略同步跟踪**将介入起始跳变缩小约 **4 倍**（5.31° → 1.23°–1.32°）；**策略意图柔顺反馈**将交还瞬间跳变缩小 **3 倍以上**（22 关节均值 10.12° → 3.19°，最差单关节峰值从 **47.12°** 压低至 **11.05°**）。未被手套控制的拇指 MP 外展关节在交还释放时平均仅跳变 **0.42°**。

### 4. 分任务失败模式与纠偏行为分析

六项任务的实际纠偏几乎全部表现为失败临界点上的精细手指微调：*In-hand screwdriving* 在每轮旋拧后抓握失稳时及时稳握或小幅换指；*Cut & tape paper* 通过张开食指与中指稳住松动的剪刀指环（*Cutting* 取得全场最大 +0.60 增益），贴胶带时将捏持点移向接触面更大的食指侧腹并补一段短促按压滑动；*Reorient & fasten bolt* 修正中指欠转与旋拧起始指位偏差；*Separate & insert card* 加入轻微拇指旋转与搓牌动作剥离多余纸牌，并在入槽前微调卡片角度；*Card dealing* 抑制拨牌时拇指用力过猛导致的掉牌或多张黏连；*Battery insertion* 修正按入电池仓时的微小偏角。

## 优势与局限

**优势。** Dex-DAgger 精准抓住交互式灵巧手学习中的关键物理环节——在远程关节空间同时渲染**策略意图**与**接触阻力**——并给出了极具说服力的等硬件对照。让 Takeover DAgger 运行在**同一副带同步跟踪与接触力反馈的主动手套**上，彻底剥离了硬件差异，证明仅策略意图反馈一项就带来 +0.21 的端到端成功率提升（0.69 vs. 0.48）、3 倍以上交还误差缩减，以及手内拧螺丝从“无法采集”到 0.75 / 0.45 成功率的质变。整套 16 自由度 RCM 主动手套重约 900 g、全部采用商用 DYNAMIXEL 舵机且计划开源硬件与代码，工程复现路径清晰。

**局限。** 第一，当前评测仅覆盖**一轮纠偏**（每任务 20 条轨迹、每项 20 次真机评测）、单一机器人与单一策略家族（GR00T 2），且基线按轨迹条数对齐而未对比人类实际采集耗时。第二，柔顺意图反馈天生偏向围绕原策略做局部小改；若基础策略整体方案彻底错误，操作员必须持续对抗 $\tau_\pi$，论文亦未系统消融刚度 $K$ 在“贴合策略”与“纠偏自由度”之间的权衡（增益按操作员个体调节，未公开固定标称值）。第三，接触力反馈 $\tau_c = -K_c(q_{\text{cmd}} - q)$ 仅依赖关节跟踪滞后，对于不足以引起明显关节偏离的轻柔触碰无法形成有效力觉提示。第四，运动学一对一匹配使手套绑定到特定灵巧手（SharpaWave），换手需重新设计机械连杆；同时当前版本未覆盖小指与拇指 MP 外展，且仅纠偏手部关节、机械臂仍完全由策略接管。

## 研究与工程实践启示

1. **主动主手同步跟踪必须锚定策略目标 $q_\pi$，规避直接跟随实测关节角 $q$。** 接触任务中的抓握力来源于 $q_\pi - q$ 的穿透误差；若主手只镜像 $q$，介入瞬间会立刻卸载手指压力并导致物体滑落。
2. **介入全程保持策略意图柔顺力，防止操作员策略漂移与交还冲击。** 即使硬件已具备主从同步与接触力反馈，硬接管仍会诱发人类按自身习惯重写动作节拍（把拧螺栓成功率从 0.70 拖累至 0.60），并留下超过 10° RMS / 47° 峰值的交还跳变，直接破坏悬空手内操作。
3. **关节级运动学匹配能消除双向闭环中的重定向噪声。** 当外骨骼与从手共享旋转中心，策略目标、力矩反馈与采集到的 DAgger 动作标签天然处于同一关节坐标系，使操作员能在维持既有抓握的情况下只微调单根手指。
4. **在灵巧手 VLA / 世界-动作模型后训练中，在轨柔顺纠偏的样本效率远高于新增开环演示。** 配合介入窗口 4 倍重采样，20 条 Dex-DAgger 纠偏将 GR00T 2 平均成功率推高 +0.40，而同等数量的常规遥操作演示仅带来 +0.01 变化。

</div>

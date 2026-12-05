---
title: "[Paper Notes] UHAS: Cross-Embodiment Robot Manipulation via a Unified Hand Action Space"
date: 2026-12-05
permalink: /posts/2026/12/uhas-paper-notes/
excerpt: "UHAS parameterizes dexterous hand actions as 15-D radial and azimuthal deformations of a normalized canonical sphere and maps them to Allegro, LEAP, Shadow, and MANO hands at 150 Hz via Cascade Inverse Kinematics, enabling multi-hand RL, zero-shot cross-hand transfer, and real-world cube reorientation."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - In-Hand Manipulation
  - Cross-Embodiment
  - Unified Action Space
  - Reinforcement Learning
  - Sim-to-Real
  - Inverse Kinematics
---

<div data-lang="en" markdown="1">

## TL;DR

Dexterous manipulation policies are usually locked to a single hand's joint topology and actuator parameterization, blocking data sharing and policy transfer across 4-finger and 5-finger hands. **UHAS (Unified Hand Action Space)** reformulates hand control as geometric deformations of a **normalized canonical unit sphere** placed inside the grasping workspace. From any hand URDF, UHAS automatically builds a hand-specific sphere ($r = 2l/\pi$), projects spherical coordinates $(\theta, \phi)$ onto the interior palm and finger surfaces as configuration-invariant correspondences, and parameterizes actions via **5 driving planes × 2 radial driving vectors** (**15 continuous dimensions** of $\Delta\theta$ and $\Delta r$). To execute actions in real time without iterative numerical solvers, the authors introduce **Cascade Inverse Kinematics (CIK)**, which decomposes joints into **lateral** (solved in $O(1)$ via a precomputed lookup table) and **encompassing** (solved sequentially in a single proximal-to-distal 1D pass), running at up to **150 Hz**. Paired with normalized 2-point-per-finger observations in the same sphere frame, a single RL policy operates directly across heterogeneous hands.

Evaluated on Isaac Lab in-hand cube reorientation across **Allegro (4F), LEAP (4F), Shadow (5F), and MANO (5F)**, single-hand UHAS policies outperform joint-space PPO on every embodiment (**99.1%–99.8%** success; **9.6–9.9** average consecutive reorientations out of 10), and a single **Multi-Hand** policy matches embodiment-specific models (**98.7%–99.5%**; **9.2–9.8** consecutive). Under leave-one-hand-out **zero-shot transfer**, UHAS reaches **95.3% / 7.7** on Allegro, **95.5% / 7.7** on LEAP, **85.7% / 4.4** on Shadow, and **98.1% / 8.9** on MANO, and recovers **95.8%–96.3%** across unseen hands after just **500 finetuning iterations** (vs. ~4,500 from scratch). On physical hardware (10 trials, AprilTag cube tracking at 20 Hz), every UHAS variant outperforms the joint-space baseline on LEAP (**2.0** single-hand, **1.1** multi-hand, **0.9** zero-shot vs. **0.6** baseline), and reaches **2.1** consecutive reorientations on Allegro (single-hand and multi-hand; **0.8** zero-shot), while highlighting a substantial remaining sim-to-real gap.

## Paper and reading version

**Cross-Embodiment Robot Manipulation via a Unified Hand Action Space**, by Luis Felipe Casas, Robert Teal, Keval Shah, Abhijit Tadepalli, Wanxin Jin, and Yu Xiang (Intelligent Robotics and Vision Lab, UT Dallas; Intelligent Robotics and Interactive Systems Lab, Arizona State University). These notes cover **arXiv:2607.03570v1**, dated July 3, 2026. [arXiv abstract](https://arxiv.org/abs/2607.03570v1) · [PDF](https://arxiv.org/pdf/2607.03570v1) · [Project page](https://irvlutd.github.io/UHAS/)

## Motivation: abstracting diverse hand kinematics onto a shared sphere

Existing cross-embodiment efforts typically rely on per-robot action heads, learned latent actions, or canonical joint mappings, while geometric correspondence methods such as D(R,O) Grasp and RobotFingerPrint (RFP) focus primarily on static grasp synthesis. UHAS extends the canonical sphere idea into a **closed-loop manipulation action space**: despite differing finger counts, link lengths, and joint axes, multi-finger hands interact with in-hand objects through coordinated radial squeezing and lateral sweeping around an object-centered workspace. Expressing both observations and actions on a scale-normalized unit sphere decouples policy learning from hardware kinematics, handing embodiment translation to a deterministic, real-time IK layer.

```mermaid
flowchart TD
    A["Hand URDF (open-hand pose)"] --> B["Automatic Sphere Creation: r = 2l/pi, +z palm normal, +x middle finger, unit-scale normalize"]
    B --> C["Surface Correspondence: sample sphere (theta, phi) and project onto interior palm & finger mesh"]
    C --> D["Offline CIK Prep: classify lateral vs encompassing joints + build lateral LUT (q_lat -> theta_tip)"]
    E["Sphere Observations: 2 normalized points/finger (mid + tip pos & vel) + object/goal state"] --> F["Shared PPO Policy ([512, 512, 256, 128] ELU MLP)"]
    F --> G["15-D Sphere Deformation Action: 5 driving planes (Delta_theta) + 2 vectors/plane (Delta_r in [-2, 2])"]
    G --> H["2D Interpolation on Canonical Sphere (discard r < 0 -> full finger closure)"]
    H --> I["Cascade IK (up to 150 Hz): O(1) Lateral LUT -> Proximal-to-Distal 1D Encompassing Cascade"]
    D --> I
    I --> J["Target Joint Positions q for Allegro / LEAP / Shadow / MANO"]
```

## Core method

### 1. Automatic sphere creation and surface correspondence

Given a hand URDF in an open-hand pose (fingers extended, fingertip normals aligned with the palm normal), UHAS locates the palm center by averaging finger root positions and computes the mean palm-to-fingertip distance $l$. The canonical sphere radius is set to:

$$
r = \frac{2l}{\pi},
$$

so the sphere spans roughly a $90^\circ$ arc from palm center to fingertips. Its center sits at distance $r$ along the outward palm normal ($+z$), with $+x$ pointing along the middle finger and $+y$ fixed by the right-hand rule. Dividing all distances by $r$ maps every hand into a scale-invariant **unit sphere**.

Next, points sampled uniformly over the sphere with spherical coordinates $(\theta, \phi)$ (azimuth and polar angle) and outward normals are projected onto nearby points on the interior palm and finger surfaces. These $(\theta, \phi)$ labels attach permanently to the hand geometry across arbitrary joint configurations, creating a configuration-invariant correspondence field between the canonical sphere and each hand's surface.

### 2. Compact 15-D sphere deformation action space

With the sphere's north pole anchored to the palm frame, UHAS parameterizes surface deformations solely through azimuthal shifts $\Delta\theta$ and radial shifts $\Delta r$ using sparse control primitives:

- **Driving planes ($\Delta\theta$):** Five planes through the sphere center aligned with the fingertips control lateral bending. For 4-finger hands (Allegro, LEAP), an extra driving plane is duplicated at the ring-finger azimuth so all policies share a fixed 5-plane layout; before interpolation, the ring and pinky plane commands are averaged.
- **Driving vectors ($\Delta r$):** Each plane holds **2 control points** at equally spaced polar angles $\phi = 60^\circ$ and $\phi = 120^\circ$, with radial displacements in $[-2, 2]$, yielding $5 + 2 \times 5 = \mathbf{15}$ continuous actions. Full-surface $\Delta\theta$ is interpolated across neighboring driving planes, followed by 2D $(\theta, \phi)$ interpolation for $\Delta r$.
- **Negative-radius fast closure:** Before running IK, sphere points whose deformed radius becomes negative ($r < 0$) are discarded, and any encompassing joint with no remaining reachable points is commanded to its fully closed limit. Allowing negative $\Delta r$ substantially improves dynamic cube reposing by enabling rapid finger closure.

### 3. Cascade Inverse Kinematics (CIK)

Iterative numerical IK is too slow for high-frequency multi-finger RL and deployment. CIK exploits the spherical geometry to solve each finger independently in a single forward pass at up to **150 Hz**:

1. **Automatic joint classification (offline):** Sweeping each joint in the open-hand URDF (with partial finger flexion if the axis points toward the fingertip) classifies joints into **lateral joints** (dominantly shifting fingertip azimuth $\theta$) and **encompassing joints** (dominantly changing radial distance $r$ and polar angle $\phi$).
2. **Lateral lookup table ($O(1)$ online):** Offline, each lateral joint is swept across its full range while re-solving encompassing joints on the undeformed sphere to record $q_{\text{lateral}} \mapsto \theta_{\text{fingertip}}$. Online, target $\theta_{\text{fingertip}} = \theta_{\text{initial}} + \Delta\theta$ directly retrieves $q_{\text{lateral}}$ in constant time.
3. **Proximal-to-distal encompassing cascade:** With lateral joints fixed, each encompassing joint $i$ along a finger chain transforms the target deformed-sphere points of link $i$ and its descendants into joint $i$'s local frame via forward kinematics and computes a single 1D angle placing those correspondences onto the deformed surface—no iterative optimization required.

### 4. Homogeneous observations, PPO training, and real-world system ID

To remove joint-space discrepancies from observations as well, UHAS discretizes each finger into 7 evenly spaced points, retains **2 points per finger** (midpoint and fingertip; ring finger duplicated for 4-finger hands), and computes their FK positions plus Jacobian linear and angular velocities in the canonical sphere frame normalized by $r$, combined with cube pose/velocities, goal orientation difference, and previous actions.

Policies use RSL-RL PPO (`[512, 512, 256, 128]` ELU actor-critic, $\text{lr} = 5\times 10^{-4}$ adaptive, $\gamma=0.99$, $\lambda=0.95$, trained on one NVIDIA A5000 GPU) with Isaac Lab's cube-reposing reward augmented by small joint-regularization penalties to prevent exploiting lateral joints alone:

$$
r = w_d d + w_r r_{\text{rot}} + w_{\text{lat}} p_{\text{lat}} + w_{\text{rad}} p_{\text{rad}} + b_{\text{success}} + p_{\text{fall}},
$$

with $w_d = -10.0$, $w_r = 1.0$, $b_{\text{success}} = 250$ (within $0.1\text{ rad}$), $p_{\text{fall}} = -100$, $w_{\text{lat}} = -0.016$, and $w_{\text{rad}} = -0.004$. Domain randomization perturbs object scale/mass/friction, robot mass/friction/armature/effort/stiffness/damping, hand inclination ($15^\circ \pm 5^\circ$), and driving-vector angle ($\pm 15^\circ$).

For real-world deployment on LEAP and Allegro (20 Hz control loop; 24-tag `tag36h11` AprilTag cube tracked by 1–2 RealSense IR cameras at 60 Hz), the authors switch to an **asymmetric actor-critic** (position-only actor, full-velocity critic) and perform hardware **system identification** on LEAP's current-based position control, discovering that LEAP servos behave as nearly undamped actuators ($K_p \approx 0.0786\text{ N}\cdot\text{m/rad}$ and $K_d \approx 0.0014\text{ N}\cdot\text{m/(rad/s)}$ per 100 motor units), enforce internal velocity limits, and required custom 3D-printed reinforcement mounts for loose finger and thumb roots.

## Experiments and main results

### 1. Single-hand, multi-hand, and leave-one-out zero-shot transfer (Table 1)

Evaluated over 1,000 parallel Isaac Lab environments (10 sequential target orientations per episode, 30 s per target; reported as **Success Rate % / Avg Consecutive Reorientations**):

| Test Hand | Single-Hand UHAS | Joint Control (Baseline) | Multi-Hand UHAS (All 4) | Zero-Shot UHAS (Leave-1-Out) |
| --- | ---: | ---: | ---: | ---: |
| Allegro (4F) | **99.1 / 9.6 ± 1.7** | 98.5 / 9.2 ± 2.2 | **99.2 / 9.5 ± 1.9** | 95.3 / 7.7 ± 3.4 |
| LEAP (4F) | **99.7 / 9.8 ± 1.1** | 98.6 / 9.3 ± 1.2 | 99.1 / 9.5 ± 1.9 | 95.5 / 7.7 ± 3.5 |
| Shadow (5F) | **99.3 / 9.6 ± 1.6** | 98.0 / 9.1 ± 1.9 | 98.7 / 9.2 ± 2.3 | 85.7 / 4.4 ± 3.7 |
| MANO (5F) | **99.8 / 9.9 ± 1.0** | 99.6 / 9.8 ± 1.4 | 99.5 / 9.8 ± 1.2 | 98.1 / 8.9 ± 2.6 |

Single-hand UHAS consistently beats raw joint-space PPO on both accuracy and stability, a single Multi-Hand policy stays within 0.6 pp of specialists across all four hands, and zero-shot leave-one-out transfer exceeds 95% success on three of the four hands.

### 2. Cross-morphology (4F ↔ 5F), one-to-many asymmetry, and rapid finetuning

- **4-finger vs. 5-finger transfer (Table 2):** Training on 5-finger hands (Shadow + MANO) transfers zero-shot to 4-finger **Allegro (66.2% / 1.9)** and **LEAP (80.8% / 3.7)**. Training on 4-finger hands (Allegro + LEAP) transfers even better to 5-finger **Shadow (83.2% / 4.0)** and **MANO (95.0% / 7.6)**, because duplicating the ring-finger plane maps cleanly to 5-finger execution.
- **One-to-many transfer asymmetry (Appendix Table 12):** Training on a single hand reveals strong workspace asymmetry. **LEAP** (largest joint range of motion) transfers best zero-shot (**95.3 / 7.8** Allegro, **87.0 / 4.7** MANO, **65.8 / 1.8** Shadow), while **Allegro** overfits to its lateral joints (**55.4 / 1.1** LEAP, **8.7 / 0.1** Shadow, **17.5 / 0.0** MANO). Between the two 5-finger hands, **Shadow → MANO** achieves **97.6 / 8.7**, whereas **MANO → Shadow** drops to **36.2 / 0.5**.
- **500-iteration finetuning (Table 3):** Finetuning for 500 iterations (~9× less than ~4,500 from scratch) lifts unseen-hand performance to **96.3 / 8.1** (Allegro), **96.2 / 8.0** (LEAP), and **95.8 / 7.8** (Shadow, up from 85.7 / 4.4).

### 3. Design ablations (Tables 4, 9, 10, 11)

- **Driving vectors per plane (Table 4):** 2 vectors achieves **98.7% / 9.3** in the shortest convergence time (**4.5 h** to 90% of max consecutive score on one A5000), vs. 1 vector (**98.0% / 8.8**, 5.3 h), 3 vectors (**99.5% / 9.6**, 6.5 h), and 4 vectors (**98.1% / 9.1**, 5.5 h).
- **Observation points per finger (Table 9):** 2 points (midpoint + fingertip, **98.7% / 9.3**, 4.5 h) matches 3–4 points (**99.0%–99.1%**, 4.7–4.8 h) at lower cost.
- **Driving planes (Table 10):** Merging ring and pinky into **4 planes** matches 5 planes on cube reposing (Shadow zero-shot **86.9 / 4.8** vs. **85.7 / 4.4**) since the pinky contributes little here, whereas **3 planes fails to converge**.
- **Domain randomization (Table 11):** Randomizing PD gains, effort limits, object scale, and driving-vector angle boosts Shadow zero-shot (**80.1 / 3.6 → 85.7 / 4.4**) and MANO (**97.1 / 8.4 → 98.1 / 8.9**), with a slight dip on Allegro (**96.7 / 8.2 → 95.3 / 7.7**).

### 4. Real-world sim-to-real deployment (Tables 5 & 13)

Across 10 independent continuous trials per method on physical **LEAP** and **Allegro** hands (reporting mean consecutive reorientations before cube drop):

| Platform | Joint Control (Baseline) | UHAS Zero-Shot | UHAS Multi-Hand | UHAS Single-Hand |
| --- | ---: | ---: | ---: | ---: |
| **LEAP Hand** (Table 5) | 0.6 *(max 2)* | 0.9 *(max 4)* | 1.1 *(max 5)* | **2.0** *(max 6)* |
| **Allegro Hand** (Table 13) | – | 0.8 *(max 2)* | **2.1** *(max 8)* | **2.1** *(max 4)* |

All UHAS variants beat joint-space control on LEAP, and multi-hand UHAS ties single-hand UHAS on Allegro (2.1 mean, up to 8 consecutive turns). Still, the drop from ~9.5 in simulation to 0.8–2.1 on real hardware—plus LEAP's lower multi-hand score (1.1 vs. 2.0) due to more conservative cross-hand motions—underscores the hardware sensitivity of agile in-hand manipulation.

## Strengths and limitations

**Strengths:**
- **Clean, geometry-first unified action space:** Parameterizing actions on a hand-normalized unit sphere with a 15-D deformation field works seamlessly across 4-finger and 5-finger hands while outperforming joint-space PPO even in single-hand settings.
- **Real-time deterministic CIK (150 Hz):** Replacing iterative numerical IK with a lateral LUT plus 1D proximal-to-distal encompassing cascade removes the usual runtime bottleneck of geometric retargeting.
- **Valuable hardware transparency:** Appendix D's LEAP system-ID numbers (nearly undamped servos, real $K_p/K_d$, serial packet drops, mechanical loosening) and Appendix F's one-to-many asymmetry table provide immediately actionable insights for dexterous-hand practitioners.

**Limitations:**
- **Single-task evaluation:** Experiments cover only in-hand cube reorientation with an unmounted hand and AprilTag pose tracking; grasping arbitrary geometries, wrist-arm coordination, tool use, and vision/tactile policies remain untested.
- **Large sim-to-real gap and PD sensitivity:** Despite SysID, asymmetric actor-critic, and expanded DR, real-world mean consecutive reorientations stay at **0.8–2.1** (high variance, many 0-turn trials), and performance remains sensitive to PD gains and reward weights.
- **Morphology and non-spherical workspace limits:** Transfer degrades significantly across finger counts (5F → Allegro drops to 66.2% / 1.9), and a single sphere anchored at the palm may restrict tasks requiring independent fingertip pinch far outside a spherical workspace or non-anthropomorphic grippers.
- **Minor table ambiguity:** Table 3's caption describes starting from a policy trained solely on MANO, while its "Zero-shot" reference numbers (95.3 / 95.5 / 85.7) match Table 1's leave-one-out multi-hand zero-shot column (whereas Table 12 reports MANO-only one-to-many zero-shot as 33.0 / 31.0 / 36.2).

## Takeaways for research and practice

1. **Unified geometric action spaces can help even single-hand RL.** Moving from raw 16–24 DoF joint commands to a structured 15-D sphere deformation space improved both convergence and consecutive stability over joint-space PPO on all four hands—acting as a useful morphological inductive bias.
2. **Source-hand workspace determines one-to-many transfer.** If you must train on one hand before transferring, pick the embodiment with the **largest workspace and ROM** (here LEAP) or train across multiple hands with lateral-joint regularization; narrow-ROM or quirk-heavy hands (like Allegro's lateral joints) overfit and collapse on unseen morphologies.
3. **Never trust spec-sheet PD gains on low-cost dexterous hands.** LEAP's current-based position mode behaved nearly undamped with vastly different effective $K_p/K_d$, and serial communication + mechanical slack dominated real-world failure modes far more than IK compute.
4. **Negative-radius clipping is a practical trick for geometric controllers.** Letting a smooth geometric deformation space overshoot into $r < 0$ and mapping that to full finger closure gives continuous RL policies the "snap" needed for dynamic contact transitions without enlarging the action space.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

灵巧手操作策略通常强绑定于特定机械手的关节拓扑与动作维度，导致 4 指与 5 指灵巧手之间难以共享数据或迁移策略。**UHAS（Unified Hand Action Space，统一手部动作空间）** 将灵巧手动作抽象为放置在抓取工作空间内的**归一化标准单位球面**的几何形变。给定任意机械手 URDF，UHAS 自动构建手专属球面（半径 $r = 2l/\pi$），将球面坐标 $(\theta, \phi)$ 投影到手掌与手指内表面作为构型不变的稠密对应关系，并用 **5 个驱动平面 × 每平面 2 个径向驱动向量**（共 **15 维连续动作** $\Delta\theta, \Delta r$）参数化球面形变。为免去耗时迭代的数值逆解，作者提出 **级联逆运动学（Cascade Inverse Kinematics, CIK）**，将手部关节自动划分为**侧向关节**（离线查表 $O(1)$ 求解）和**包络关节**（沿手指链由近到远单遍 1D 顺序求解），最高运行频率达 **150 Hz**。结合同一球面坐标系下每指 2 点的齐次观测表示，单个 RL 策略即可直接跨多款异构灵巧手运行。

在 Isaac Lab 手内方块重定位（in-hand cube reorientation）基准上覆盖 **Allegro（4 指）、LEAP（4 指）、Shadow（5 指）与 MANO（5 指）** 四款灵巧手：单手 UHAS 策略在全部四款手上均优于关节空间 PPO 基线（成功率 **99.1%–99.8%**，平均连续重定位 **9.6–9.9** 次/满 10 次）；单个 **多手共享（Multi-Hand）** 策略几乎追平单手专家（**98.7%–99.5%**，**9.2–9.8** 次）。在留一法 **零样本跨手迁移** 中，UHAS 在 Allegro、LEAP、Shadow、MANO 上分别取得 **95.3% / 7.7**、**95.5% / 7.7**、**85.7% / 4.4** 与 **98.1% / 8.9**；在未见手上仅微调 **500 次迭代**（从零训练需约 4,500 次）即可恢复至 **95.8%–96.3%**。真机部署中（10 次独立测试，20 Hz 控制 + AprilTag 追踪），所有 UHAS 变体在 LEAP 手上均超过关节空间基线（单手 **2.0**、多手 **1.1**、零样本 **0.9** vs. 基线 **0.6**），在 Allegro 手上单手与多手均达 **2.1** 次（零样本 **0.8**），同时也暴露出明显的 sim-to-real 差距。

## 论文与阅读版本

**Cross-Embodiment Robot Manipulation via a Unified Hand Action Space**，作者 Luis Felipe Casas、Robert Teal、Keval Shah、Abhijit Tadepalli、Wanxin Jin、Yu Xiang（得克萨斯大学达拉斯分校 IRVL；亚利桑那州立大学 IRIS）。本笔记基于 **arXiv:2607.03570v1**（2026 年 7 月 3 日）。[arXiv 摘要](https://arxiv.org/abs/2607.03570v1) · [PDF](https://arxiv.org/pdf/2607.03570v1) · [项目主页](https://irvlutd.github.io/UHAS/)

## 动机：将异构灵巧手运动学抽象到共享球面

现有的跨本体灵巧手方案通常依赖多动作头、学习隐空间动作或标准关节映射，而 D(R,O) Grasp、RobotFingerPrint（RFP）等几何对应方法主要服务于静态抓取合成。UHAS 将“标准球面对应”进一步推进为**闭环操作动作空间**：尽管不同灵巧手在指节数、连杆长度与关节轴向上差异很大，手内操作本质上都是围绕物体中心工作空间的协同径向包络与侧向拨动。将观测与动作统一表达在尺度归一化的单位球面上，即可把策略学习与底层硬件解耦，把本体适配交给确定性的实时 CIK 控制器。

```mermaid
flowchart TD
    A["机械手 URDF（张开手姿态）"] --> B["自动构建球面：r = 2l/pi，+z 沿掌心法向，+x 沿中指方向，按 r 归一化为单位球"]
    B --> C["表面对应关系：球面均匀采样 (theta, phi) 并投影至手掌与手指内表面"]
    C --> D["离线 CIK 准备：自动划分侧向/包络关节 + 构建侧向查表 (q_lat -> theta_tip)"]
    E["齐次球面观测：每指 2 归一化点（中点+指尖位置与速度）+ 物体/目标状态"] --> F["共享 PPO 策略（[512, 512, 256, 128] ELU MLP）"]
    F --> G["15 维球面形变动作：5 个驱动平面 (Delta_theta) + 每平面 2 个驱动向量 (Delta_r in [-2, 2])"]
    G --> H["标准球面二维插值（丢弃 r < 0 点 -> 触发对应关节全闭合）"]
    H --> I["级联逆运动学 CIK（最高 150 Hz）：O(1) 侧向查表 -> 近端到远端 1D 包络级联"]
    D --> I
    I --> J["输出 Allegro / LEAP / Shadow / MANO 目标关节角 q"]
```

## 核心方法

### 1. 自动构建标准球面与表面对应关系

给定处于张开姿态（手指伸直、指尖法向近似平行于掌心法向）的机械手 URDF，UHAS 对各指根位置求平均得到掌心中心，并计算掌心到指尖的平均距离 $l$。标准球面半径定义为：

$$
r = \frac{2l}{\pi},
$$

使球面从掌心到指尖大致覆盖 $90^\circ$ 圆弧。球心沿掌心外法向（$+z$）偏置距离 $r$，使球体恰好落入自然抓取工作空间；$+x$ 对齐中指方向，$+y$ 由右手定则确定。所有坐标除以 $r$ 归一化为单位球面，彻底消除手掌尺寸差异。

随后在球面上均匀采样点并计算球坐标 $(\theta, \phi)$（方位角与极角）及外法向，将其投影至手掌与手指内表面的最近点。这些 $(\theta, \phi)$ 标签永久附着在手部网格上，在任意关节构型下保持不变，从而建立不同灵巧手之间统一的球面坐标域。

### 2. 紧凑的 15 维球面形变动作空间

由于球面北极刚性锚定在掌心坐标系上，UHAS 仅通过方位角偏移 $\Delta\theta$ 与径向伸缩 $\Delta r$ 参数化形变：

- **驱动平面（$\Delta\theta$）：** 共 5 个过球心的驱动平面，初始方位角与各指尖对齐，控制手指侧向摆动。对 4 指手（Allegro、LEAP），在无名指方位额外复制 1 个驱动平面以维持 5 平面统一维度；插值前先对无名指与小指平面的动作取平均。
- **驱动向量（$\Delta r$）：** 每个平面在极角 $\phi = 60^\circ$ 和 $\phi = 120^\circ$ 处设 **2 个控制点**，径向位移范围 $[-2, 2]$，总计 $5 + 2 \times 5 = \mathbf{15}$ 维连续动作。全表面 $\Delta\theta$ 在相邻驱动平面间插值得到，$\Delta r$ 在 $(\theta, \phi)$ 参数空间二维插值重建。
- **负半径快速闭合技巧：** 调用 CIK 前，丢弃形变后径向坐标 $r < 0$ 的球面点；若某个包络关节不再有可达对应点，则直接指令其运动到完全闭合限位。附录 B 指出，允许负径向形变显著提升了高动态方块旋转性能，使策略能够果断快速合拢手指。

### 3. 级联逆运动学（Cascade Inverse Kinematics, CIK）

传统迭代数值 IK 在高频灵巧操作中开销过大。CIK 利用球面结构将各手指解耦为单遍前向计算，最高可达 **150 Hz**：

1. **自动关节分类（离线）：** 在张开手 URDF 中逐关节全范围扫掠（若转轴指向指尖则先微曲其余关节），主要改变指尖方位角 $\theta$ 的归为**侧向关节（lateral joints）**，主要改变径向距离 $r$ 与极角 $\phi$ 的归为**包络关节（encompassing joints）**。
2. **侧向查表映射（在线 $O(1)$）：** 离线均匀扫掠每个侧向关节，并在未形变参考球面上求解包络关节，记录 $q_{\text{lateral}} \mapsto \theta_{\text{fingertip}}$ 映射表。在线由 $\theta_{\text{fingertip}} = \theta_{\text{initial}} + \Delta\theta$ 直接 $O(1)$ 查表得到目标侧向关节角。
3. **由近到远包络级联：** 固定侧向关节后，沿每根手指的运动链从近端到远端依次求解每个包络关节 $i$——利用已求得的父关节做正运动学，将节点 $i$ 及其子孙连杆对应的目标形变球面点转入局部坐标系，单步 1D 求解即可将对应点贴合到目标球面上，全程无迭代优化。

### 4. 齐次观测、PPO 训练与真机系统辨识

为使观测空间同样跨本体兼容，UHAS 将每根手指离散为 7 个等距点，仅保留**中点与指尖 2 个点**（4 指手复制无名指观测），经正运动学与雅可比计算它们在球面坐标系中按 $r$ 归一化的位置、线速度与角速度，连同物体位姿/速度、目标四元数差和上一帧动作输入策略。

策略使用 RSL-RL PPO（`[512, 512, 256, 128]` ELU MLP，自适应学习率 $5\times 10^{-4}$，$\gamma=0.99, \lambda=0.95$，单张 NVIDIA A5000 训练），在 Isaac Lab 原生方块重定位奖励基础上增加侧向与包络关节位置正则项，防止策略只靠特定手的侧向关节投机：

$$
r = w_d d + w_r r_{\text{rot}} + w_{\text{lat}} p_{\text{lat}} + w_{\text{rad}} p_{\text{rad}} + b_{\text{success}} + p_{\text{fall}},
$$

其中 $w_d=-10.0, w_r=1.0, b_{\text{success}}=250$（$0.1\text{ rad}$ 容差内），$p_{\text{fall}}=-100, w_{\text{lat}}=-0.016, w_{\text{rad}}=-0.004$。域随机化覆盖物体尺度/质量/摩擦、机械手质量/摩擦/电枢/力矩上限/刚度/阻尼、手掌倾角（$15^\circ \pm 5^\circ$）及驱动向量角度（$\pm 15^\circ$）。

面向真机部署（LEAP 与 Allegro，20 Hz 控制频率；3D 打印方块 6 面共贴 24 个 `tag36h11` AprilTag，1–2 台 RealSense 60 Hz 红外追踪），作者改用**非对称 Actor-Critic**（Actor 仅看位置，Critic 看全状态含速度），并对 LEAP 手做了硬件**系统辨识**：发现其电流式位置控制几乎无阻尼（每 100 电机单位对应等效 $K_p \approx 0.0786\text{ N}\cdot\text{m/rad}$、$K_d \approx 0.0014\text{ N}\cdot\text{m/(rad/s)}$），内部速度限幅明显，且存在串口丢包与指根松动，最终还专门 3D 打印了食/中/无名指根加固底座与拇指固定件。

## 实验与主要结果

### 1. 单手、多手共享与留一法零样本迁移（Table 1）

在 1,000 个并行 Isaac Lab 环境中评测（每回合连续挑战 10 个目标姿态，单个目标限时 30 秒；格式为 **成功率 % / 平均连续重定位次数**）：

| 测试灵巧手 | 单手 UHAS | 关节空间控制（基线） | 多手共享 UHAS（4 手合训） | 零样本 UHAS（留一法） |
| --- | ---: | ---: | ---: | ---: |
| Allegro（4 指） | **99.1 / 9.6 ± 1.7** | 98.5 / 9.2 ± 2.2 | **99.2 / 9.5 ± 1.9** | 95.3 / 7.7 ± 3.4 |
| LEAP（4 指） | **99.7 / 9.8 ± 1.1** | 98.6 / 9.3 ± 1.2 | 99.1 / 9.5 ± 1.9 | 95.5 / 7.7 ± 3.5 |
| Shadow（5 指） | **99.3 / 9.6 ± 1.6** | 98.0 / 9.1 ± 1.9 | 98.7 / 9.2 ± 2.3 | 85.7 / 4.4 ± 3.7 |
| MANO（5 指） | **99.8 / 9.9 ± 1.0** | 99.6 / 9.8 ± 1.4 | 99.5 / 9.8 ± 1.2 | 98.1 / 8.9 ± 2.6 |

单手 UHAS 在四款手上全面领先原生关节空间 PPO；单套多手共享策略与单手专家差距不到 0.6 个百分点；留一法零样本迁移在三款手上超过 95% 成功率。

### 2. 跨指节形态（4 指 ↔ 5 指）、一对多不对称性与快速微调

- **4 指与 5 指跨形态迁移（Table 2）：** 仅在 5 指手（Shadow + MANO）上训练后零样本测 4 指手，Allegro 达 **66.2% / 1.9**，LEAP 达 **80.8% / 3.7**；反过来仅在 4 指手（Allegro + LEAP）上训练后零样本测 5 指手，Shadow 达 **83.2% / 4.0**，MANO 高达 **95.0% / 7.6**。
- **一对多迁移的显著不对称性（附录 Table 12）：** 单手训练容易过拟合源手特有的运动学捷径：例如 Allegro 策略过度依赖其强侧向关节，迁移到 Shadow（**8.7% / 0.1**）和 MANO（**17.5% / 0.0**）几乎失效。相反，关节活动范围最大的 **LEAP** 作为源手泛化最强（Allegro **95.3 / 7.8**、MANO **87.0 / 4.7**、Shadow **65.8 / 1.8**）；同为 5 指的 **Shadow → MANO** 达 **97.6 / 8.7**，而 **MANO → Shadow** 仅 **36.2 / 0.5**。
- **500 步快速微调（Table 3）：** 仅用约 1/9 的训练预算（500 步 vs. 从零约 4,500 步）微调，即可将未见手表现拉升至 Allegro **96.3 / 8.1**、LEAP **96.2 / 8.0**、Shadow **95.8 / 7.8**（原零样本 85.7 / 4.4）。

### 3. 关键消融实验（Tables 4, 9, 10, 11）

- **每平面驱动向量数（Table 4）：** 2 个向量在单卡 A5000 上收敛最快（**4.5 小时**达到 90% 满分目标，**98.7% / 9.3**）；1 个向量灵活度不足反而更慢（**98.0% / 8.8**，5.3 小时），3 个向量略高（**99.5% / 9.6**）但需 6.5 小时，4 个向量收益回落（**98.1% / 9.1**）。
- **每指观测点数（Table 9）：** 2 个点（中点+指尖，**98.7% / 9.3**，4.5 小时）与 3–4 个点（**99.0%–99.1%**，4.7–4.8 小时）基本持平且最省计算。
- **驱动平面数（Table 10）：** 合并无名指与小指为 **4 平面** 在方块重定位上与 5 平面几乎无差异（Shadow 零样本甚至微升至 **86.9 / 4.8** vs. **85.7 / 4.4**），因为该任务很少用到小指；而降至 **3 平面则无法收敛**。
- **域随机化作用（Table 11）：** 随机化 PD 增益、力矩上限、物体尺度与驱动向量极角显著改善形态差异更大手的零样本迁移（Shadow **80.1 / 3.6 → 85.7 / 4.4**，MANO **97.1 / 8.4 → 98.1 / 8.9**），Allegro 略有微降（96.7/8.2 → 95.3/7.7）。

### 4. 真机 Sim-to-Real 部署（Tables 5 & 13）

在真实 **LEAP** 与 **Allegro** 手上各做 10 次连续试验（统计方块掉落前的平均连续重定位次数）：

| 物理平台 | 关节空间控制（基线） | UHAS 零样本 | UHAS 多手共享 | UHAS 单手专训 |
| --- | ---: | ---: | ---: | ---: |
| **LEAP Hand**（Table 5） | 0.6 *（最高 2）* | 0.9 *（最高 4）* | 1.1 *（最高 5）* | **2.0** *（最高 6）* |
| **Allegro Hand**（Table 13） | – | 0.8 *（最高 2）* | **2.1** *（最高 8）* | **2.1** *（最高 4）* |

LEAP 上全部 UHAS 变体均超过关节空间基线，Allegro 上多手共享策略与单手策略打平（均值 2.1，单次最高连续 8 次）。但与仿真中 9.5+ 的表现相比真机仍存在明显落差（且多手模型在 LEAP 上因动作偏保守弱于单手模型：1.1 vs. 2.0）。

## 优势与局限

**优势：**
- **几何直观且高效的统一动作接口：** 将 16–24 维异构关节空间压缩到 15 维单位球面形变，天然兼容 4 指与 5 指手，甚至在单手训练中也全面优于原生关节空间 PPO。
- **确定性实时 CIK（150 Hz）：** 离线侧向查表 + 单遍近端到远端 1D 包络级联彻底绕开了迭代数值 IK 的延迟瓶颈。
- **扎实的硬件工程披露：** 附录 D 公开了 LEAP 手近乎无阻尼的实测 $K_p/K_d$、串口丢包、结构松动与加固方案，附录 F 揭示了一对多迁移的工作空间不对称性，对一线灵巧手工程极具参考价值。

**局限：**
- **任务覆盖单一：** 实验仅验证了固定腕部的手内方块重定位（且依赖 AprilTag 追踪），尚未测试多物体抓取、臂手协同、工具操作或纯视觉/触觉闭环策略。
- **真机 Sim-to-Real 差距仍较大：** 即使做了系统辨识、非对称 Actor-Critic 和强化域随机化，真机平均连续次数仍只有 **0.8–2.1** 且方差大，策略对底层 PD 增益和奖励权重依然高度敏感。
- **跨指节与非球形任务边界：** 5 指到 4 指零样本迁移仍有明显掉点（5F → Allegro 为 66.2% / 1.9）；以掌心为锚点的单球面抽象对超出球形工作空间的精细指尖对捏或非拟人夹爪也可能受限。
- **Table 3 表述存在轻微歧义：** 正文与表注写“从仅在 MANO 上训练的策略起步微调”，但表 3 的“Zero-shot”参照列数字（95.3 / 95.5 / 85.7）实际对应 Table 1 的多手留一法零样本结果（附录 Table 12 中仅用 MANO 训练的一对多零样本结果为 33.0 / 31.0 / 36.2）。

## 研究与工程实践启示

1. **几何统一动作空间即便对单手 RL 也是极好的归纳偏置。** 在全部四款灵巧手上，15 维球面形变都比原始关节空间 PPO 具有更高的成功率和连续稳定性，说明结构化的几何动作参数化能显著降低探索难度。
2. **一对多跨手迁移时，源手应优先选工作空间和关节行程最大的形态。** LEAP（最大 ROM）作为源手泛化能力远强于 Allegro；训练阶段对侧向关节施加小权重正则也能有效抑制“手专属捷径”。
3. **低成本灵巧手做 Sim-to-Real 绝不能直接照搬厂商手册的 PD 参数。** LEAP 电流位置模式的实际等效刚度/阻尼与标称值差异巨大，且串口延迟和结构形变往往比算法推理更快成为真机瓶颈。
4. **允许负半径溢出映射为“全闭合”是几何控制器的实用技巧。** 在不增加动作维度的前提下，通过丢弃 $r < 0$ 球面点触发全闭合，为平滑几何动作空间补上了动态手内操作所需的爆发力。

</div>

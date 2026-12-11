---
title: "[Paper Notes] Caging in Time: A Framework for Robust Object Manipulation under Uncertainties and Limited Robot Perception"
date: 2026-12-12
permalink: /posts/2026/12/caging-in-time-paper-notes/
excerpt: "Caging in Time relaxes classical caging from a cage that is complete at every instant to a cage that is complete across space-time: a single robot switches contacts so that a propagated set of all possible object states always stays inside a moving geometric or energy-based cage, yielding verified open-loop pushing, ball balancing, and ball catching on a Franka arm without real-time feedback or exact object models."
tags:
  - Paper Notes
  - Robot Manipulation
  - Caging
  - Non-Prehensile Manipulation
  - Uncertainty
  - Open-Loop Control
  - Control Barrier Functions
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

**Caging in Time** relaxes the classical requirement that a cage must enclose an object completely at every instant. The paper asks for completeness across **space-time**: at every step, one robot picks one action whose effect keeps the *entire set of possible object states* inside a moving cage region. Uncertainty is carried by a **Potential State Set (PSS)** $\mathcal{Q}_t$, which is propagated through a conservative motion model, and a sequence of actions is accepted once every step satisfies $\mathcal{Q}_{t+1} \subset \mathcal{S}^{t+1}_{\text{cage}}$. A verified sequence then runs fully open loop, and the object's tracking error is bounded by the cage size.

The authors instantiate the idea twice. Quasi-static **planar pushing** uses a geometry-based cage, a single line pusher, and objects of unknown shape bounded by a circle. Dynamic **ball balancing and catching** on a tilting plate uses an energy-based cage over position and velocity, with a CBF–CLF quadratic program choosing the tilt rate. On a Franka Panda, the open-loop pusher traces ten loops of a figure-eight with 10.09 mm average error, matches a perfect-perception P-controller, and keeps that accuracy when the P-controller collapses under sensing noise and lag. The balancing policy never dropped the ball across 20 trials per trajectory, caught 20/20 balls released from a slope, and 13/20 human tosses.

## Paper info

**Caging in Time: A Framework for Robust Object Manipulation under Uncertainties and Limited Robot Perception**, by Gaotian Wang\*, Kejia Ren\*, Andrew S. Morgan, and Kaiyu Hang (Rice University and The AI Institute; \*equal contribution). Published in *The International Journal of Robotics Research* 44(14), 2025, DOI [10.1177/02783649251343926](https://doi.org/10.1177/02783649251343926). Preprint: [arXiv:2410.16481](https://arxiv.org/abs/2410.16481); video: [YouTube](https://www.youtube.com/watch?v=Ag_jTzazuSM). These notes follow arXiv v4.

## Core idea: collapse a cage along the time axis

Classical caging traps an object so that it has no collision-free path to infinity, and it then moves the cage to move the object. The guarantee is attractive because it ignores friction, mass, and exact pose. The price is hardware: forming a complete cage needs several robots, widely distributed contacts, or special robot and object geometry.

The paper's intuition sits between two extremes. If a robot could touch the object everywhere at once, the object would be fully caged. If a robot could touch it at one point but relocate that point infinitely fast, it would produce an equivalent virtual cage. Caging in Time works in the middle: one or a few contacts at a time, relocated fast enough *when needed*. In the paper's pushing illustration, a ring of pusher bars moves an object around a circle, yet at any moment only one bar actually touches the object. Collapsing those active bars across time recovers the full cage; unrolling them in time executes the same task with a single pusher.

## Formalism

### From object closure to a set of possible states

Traditional caging defines the object's free C-space $\mathcal{C}_{\text{free}}$, the component reachable from the current configuration $\mathcal{C}^{\text{obj}}_{\text{free}}$, and the component connected to a configuration at infinity $\mathcal{C}^{\infty}_{\text{free}}$. The object is caged iff $\mathcal{C}^{\text{obj}}_{\text{free}} \neq \emptyset$ and $\mathcal{C}^{\text{obj}}_{\text{free}} \cap \mathcal{C}^{\infty}_{\text{free}} = \emptyset$.

Caging in Time moves from configurations to a general state space $\mathcal{S}_{\text{obj}}$, which may include velocity. Because the true state is unknown, the object is represented by its PSS $\mathcal{Q}_t \subset \mathcal{S}_{\text{obj}}$, the set of every state it could be in. For each $q_t$, the allowed motions $\mathcal{V}_{q_t}$ live in the tangent space $T_{q_t}\mathcal{S}_{\text{obj}}$, and the robot action $u$ shapes them through $\mathcal{V}_{q_t} = U(q_t, u)$; a pusher, for example, removes motions that would penetrate it. The **motion bundle** collects all state–motion pairs,

$$
\mathcal{QV}_t = \{(q_t, v_t) \mid q_t \in \mathcal{Q}_t,\ v_t \in U(q_t, u_t)\},
$$

and a single-state transition $q_{t+1} = \pi(q_t, v_t)$ lifts to a set-valued propagation $\mathcal{Q}_{t+1} = \Pi(\mathcal{QV}_t)$.

### Definition and verification

Given a time-varying cage region $\mathcal{S}^t_{\text{cage}}$, Caging in Time holds iff for every $t = 0, \dots, T-1$ there exists $u_t \in \mathcal{U}$ such that

$$
\mathcal{Q}_{t+1} = \Pi\big(\{(q_t, v_t) \mid q_t \in \mathcal{Q}_t,\ v_t \in U(q_t, u_t)\}\big) \subset \mathcal{S}^{t+1}_{\text{cage}}.
$$

The guarantee runs in one direction. The definition does not promise that a caging action sequence exists. Once a sequence is verified, the object is guaranteed to stay inside the moving cage without any sensing. Moving the cage center along a reference path makes the object follow that path with error at most the cage radius. Verification also includes a hardware **feasibility** check on each $u_t$: outside the quasi-static regime the object keeps moving while the robot repositions, so the switch has to be fast enough for the real arm.

```mermaid
flowchart TD
    A["Initial PSS Q0 (observed once)"] --> B["Move cage region to next waypoint"]
    B --> C["Select action u_t (heuristic search or CBF-CLF QP)"]
    C --> D{"Action feasible on hardware?"}
    D -- no --> X["Reject sequence"]
    D -- yes --> E["Build motion bundle and propagate PSS through Pi"]
    E --> F{"Q_t+1 inside S_cage?"}
    F -- no --> X
    F -- yes --> G{"Last step?"}
    G -- no --> B
    G -- yes --> H["Verified sequence, execute fully open loop"]
```

A useful side effect: classical cage verification requires topological path-connectivity checks that become hard for partial cages. Here the robot can, in principle, place contacts wherever needed, so verification reduces to set containment.

## Instantiation 1: quasi-static pushing with a geometric cage

**State and cage.** The object's unknown shape is replaced by a bounding circle of radius $r$, which shrinks the state from $SE(2)$ to a 2D position $q_t = (x_t, y_t)$. A circle $\mathcal{S}^t_A$ of radius $R$ is placed around the target waypoint, so the cage region in state space is a concentric circle of radius $R - r$, called the cage size. Moving its center along the waypoint list makes the object trace the trajectory within $R - r$.

**Actions.** The robot carries a fixed-length line pusher. Each of the $K$ candidate actions places the pusher tangent to $\mathcal{S}^t_A$ at angle $\theta_k = 2k\pi/K$ and pushes $d_{\text{push}}$ toward the center.

**Conservative motion model.** If the bounding circle is farther than $r + d_{\text{push}}$ from the pusher, the object does not move. Otherwise let $d_{\text{con}} \le d_{\text{push}}$ be the pusher travel after contact. Quasi-static force balance gives $F_{\text{push}} = F_{\text{friction}}$, and the pushing work bounds the friction loss, so $\lVert \Delta q_t \rVert \le d_{\text{con}}$. A Peshkin-distance analysis bounds the sideways slip along the pusher by $d_{\text{con}}/2$. In the pusher frame (rotated by $R(u_t)$), every possible displacement lies in a half-ellipse:

$$
\mathcal{V}_{q_t} = \left\{ R(u_t)\begin{pmatrix}\Delta x \\ \Delta y\end{pmatrix} \;\middle|\; \frac{(\Delta x)^2}{d_{\text{con}}^2} + \frac{(\Delta y)^2}{(d_{\text{con}}/2)^2} \le 1,\ \Delta x \le 0 \right\}.
$$

This model needs no friction coefficient, mass, or true contour. It only needs a bounding radius and quasi-static motion.

**Discretized propagation.** The PSS is stored as a binary image centered on the moving cage. Each PSS pixel is pushed through every discretized motion in $\mathcal{V}_{q_t}$, and the union becomes $\mathcal{Q}_{t+1}$. The union of bounding circles over the PSS gives the Potential Object Area (POA), which is what a camera would see as "where the object could be".

**Action selection.** If the current PSS already fits in the next cage, no push is issued. Otherwise each candidate is scored without propagation by $h_k = \lambda_1 S^k_{\text{out}} + \lambda_2 (d^k_{\text{out}})^2$, where $S^k_{\text{out}}$ is the POA area behind the pusher and $d^k_{\text{out}}$ the farthest POA distance behind it. Among the top five, the one closest to the previous push angle is chosen, which limits pusher reorientation on the real arm. The heuristic only speeds up search; the containment check still certifies the result. Under quasi-static motion the object stays still while the arm repositions, so feasibility holds trivially.

## Instantiation 2: dynamic ball balancing with an energy cage

**State and PSS.** A ball rolls without slipping on an $n$-dimensional plate ($n = 1$ or $2$) of half-length $l$. All modelling happens in the non-inertial plate frame, with state $q_t = (x_t, \dot{x}_t) \in \mathbb{R}^{2n}$. The PSS is the support of a density, $\mathcal{Q}_t = \{q_t \mid p(q_t) > 0\}$.

**Energy cage.** A geometric cage on position is insufficient once velocity matters, so the cage is defined by energy:

$$
\mathcal{S}^t_{\text{cage}} = \{q_t \mid E(q_t, g_\theta, a_p) < E_{\max}(g_\theta, a_p)\},\quad E = E_k(\dot{x}_t) + E_{ve}(x_t) + E_p(x_t, g_\theta, a_p),
$$

where $E_k$, $E_{ve}$, and $E_p$ are kinetic, virtual elastic, and potential energy in the plate frame, and $g_\theta$, $a_p$ are the gravity and pseudo-acceleration induced by plate tilt and plate acceleration. $E_{\max}$ is the energy of a ball resting at the plate edge: any state above it could leave the plate, even if it is currently on it.

**Probabilistic propagation.** The plate follows a fixed translational trajectory; the control is the tilt rate $u_t = d\theta$. Uncertainty in mass, plate acceleration, and rolling friction enters as Gaussians; because the acceleration is linear in them, $\ddot{x}_t \sim \mathcal{N}(\mu_{\ddot{x}}, \Sigma_{\ddot{x}})$. The density is propagated on a $2n$-dimensional grid,

$$
\mathcal{I}_{t+1}(q_{t+1}) \mathrel{+}= \mathcal{I}_t(q_t)\, p(\ddot{x}_t), \qquad q_{t+1} = (x_t + \dot{x}_t \Delta t,\ \dot{x}_t + \ddot{x}_t \Delta t),
$$

then normalized and thresholded at about $10^{-3}$. The authors argue that this grid avoids the cost growth of sampling-based caging analysis over long horizons.

**CBF as the cage, CLF as the objective.** The barrier is the energy margin of the worst state in the PSS, $h(\mathcal{Q}_t) = E_{\max} - \max_{q_t \in \mathcal{Q}_t} E(q_t)$. The Lyapunov term rewards low expected energy (ball near the center) and high entropy (a well-spread belief): $V(\mathcal{Q}_t) = \sum \mathcal{I}_t(q_t) E(q_t) - k_S\, S(\mathcal{Q}_t)$. With dynamics $\ddot{x} = f + g u$, each step solves, via OSQP,

$$
\min_{d\theta,\, \delta}\ (d\theta)^2 + \lambda \delta^2 \quad \text{s.t.}\quad L_f h + L_g h\, d\theta + \alpha(h) \ge 0,\quad L_f V + L_g V\, d\theta + cV \le \delta,\quad d\theta_{\min} \le d\theta \le d\theta_{\max},
$$

where the tilt-rate bounds come from the arm's torque limits. The barrier keeps the whole PSS inside the energy cage, the relaxed CLF condition steers it toward the center, and the box constraint makes feasibility part of the optimization.

## Experiments and main results

All experiments use a Franka Emika Panda, and every run is open loop. AprilTags and OpenCV tracking serve only for recording and error measurement. Per-step computation on one CPU thread is $26.2 \pm 8.5$ ms for pushing and $67.3 \pm 12.6$ ms for ball balancing, although the sequences are computed offline.

**Pushing (100 mm pusher, $r = 25$ mm, $d_{\text{push}} = 20$ mm, 3D-printed shapes).**

- *Cage settings.* Sweeping cage size $R - r \in \{10, 20, 30, 40\}$ mm and $K \in \{16, 32, 64, 128\}$ on a circular path, error grows with cage size and shrinks with more candidate actions. One sequence per setting was replayed on five different objects; all trajectories stayed inside their cages, and objects driven by the same sequence drifted in similar patterns, which suggests the action sequence matters more than the shape.
- *Necessity.* On ten consecutive figure-eight loops with a heart-shaped object, Caging in Time keeps 10.09 mm average error, while a naive pusher aligned with the path loses the object after a few steps.
- *Against closed loop.* A P-controller with perfect perception has accuracy similar to Caging in Time. Adding Gaussian position noise (2–8 mm) or a 50% chance of reading a 0.5 s or 1 s stale position degrades it sharply, producing random wander under noise and sinusoidal oscillation under lag; the open-loop method is unaffected by construction.
- *In-task perturbation.* While tracing "RICE", a human swaps in different objects mid-task. Tracking continues as long as the new object lands inside the current PSS.

**Dynamic tasks (tennis ball, 6.6 cm diameter; 16 cm plate with a guide rail for $n = 1$).**

- *Sensitivity.* At a mean initial velocity of 0.8 m/s, the tolerable initial-velocity spread rises to 0.2 m/s once the end-effector angular-acceleration limit exceeds 20 rad/s². With the Franka's roughly 25 rad/s², the authors size their tasks to initial speeds up to 0.9 m/s with spread below 0.15 m/s.
- *Balancing.* Tracing "RICE" gives $20.12 \pm 5.66$ mm ball-to-center error; four figure-eight loops give $26.59 \pm 7.54$ mm. The ball stayed on the plate in all 20 trials of each. The figure-eight has larger mean error because the plate is almost always accelerating.
- *Catching.* Balls released down a slope ($0.84 \pm 0.12$ m/s) are caught 20/20. Human tosses that land on the plate ($0.93 \pm 0.28$ m/s) are caught 13/20, consistent with the velocity spread exceeding the pre-configured tolerance. A camera only triggers the start of the fixed sequence.
- *Shape uncertainty.* The same open-loop sequence balances four YCB plastic fruits along "RICE" in all 10 trials; the authors note that irregular shapes roll less freely, which helps.
- *Higher dimension.* On a 16 × 16 cm plate without a rail ($n = 2$, 4D state), the ball stayed on the plate in 10/10 runs, with visibly larger deviations.

## Strengths and limitations

The main strength is a clean, checkable certificate: robustness becomes a planning-time containment test over a set of states, and the same definition covers geometric cages and energy cages, quasi-static and dynamic tasks. The pushing model is pleasantly minimal: a bounding radius plus two inequalities from quasi-static mechanics replace friction coefficients and shape models. Replaying a single sequence on many objects, and surviving object swaps mid-task, shows the practical value of reasoning over sets.

The limitations are mostly the ones the authors state. Motion models, cage regions, and parameters are hand-derived per task, and only perception uncertainty is modelled; action-execution errors and unexpected environment contacts are outside the model. The definition offers no existence guarantee, and the chosen action strategies (a heuristic for pushing, a QP for balancing) are not optimal. Accuracy is traded for robustness: tracking error is bounded by the cage size, which here is centimetre scale. The grid-based PSS scales exponentially with state dimension, and the largest demonstration is a 4D state; full $SE(3) \times se(3)$ in-hand manipulation, discussed in the applications section, would need a different representation. Finally, the dynamic catching setup still relies on a camera trigger and a hand-coded retreat motion.

## Takeaways

Caging in Time reframes robustness as a property of an **action sequence acting on a belief set**, a line that runs from sensorless part orienting (Erdmann and Mason, Goldberg) through funnels, LQR trees, and set-based control. Its specific contribution is to put that idea in caging language, which makes "keep every possible state inside a moving region" both intuitive and verifiable for contact-rich tasks.

The implementation guidelines also point to an obvious bridge to learning. The propagation $\Pi$ could come from a learned world model or diffusion model that outputs conservative state sets, and the action selector could be an RL policy, with the containment check kept as a certificate layer. For dexterous and in-hand manipulation, where occlusion routinely breaks perception, a time-distributed cage formed by finger gaiting, sliding, and rolling is a natural supplement to closed-loop policies. The cage size remains the central design dial, trading the precision of a tight cage against the uncertainty a loose cage can absorb.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**Caging in Time** 放宽了传统 caging 的要求：传统上笼子必须在每一个时刻都把物体完全围住，这篇论文只要求笼子在**时空**上完整。每一步，单个机器人选一个动作，使得物体*所有可能状态构成的集合*都落在一个移动的笼子区域内。不确定性由**潜在状态集（Potential State Set, PSS）** $\mathcal{Q}_t$ 表示，经过一个保守的运动模型向前传播；只要每一步都满足 $\mathcal{Q}_{t+1} \subset \mathcal{S}^{t+1}_{\text{cage}}$，这条动作序列就通过验证。验证后的序列完全开环执行，物体的跟踪误差上界就是笼子大小。

作者给出两个实例。准静态**平面推动**使用几何笼子：一根直线推杆，物体形状未知，只用包围圆近似。动态**倾斜托盘上的平衡球与接球**使用位置–速度空间里的能量笼子，由 CBF–CLF 二次规划求解托盘倾角变化率。在 Franka Panda 上，开环推动连续十圈跟踪 ∞ 形轨迹，平均误差 10.09 mm；精度与感知完美的 P 控制器相当，而 P 控制器一旦遇到感知噪声和延迟就明显崩坏。平衡任务每条轨迹 20 次试验球从未掉落，斜坡滚落的球 20/20 接住，人手抛球 13/20 接住。

## 论文信息

**Caging in Time: A Framework for Robust Object Manipulation under Uncertainties and Limited Robot Perception**，作者 Gaotian Wang\*、Kejia Ren\*、Andrew S. Morgan、Kaiyu Hang（Rice University 与 The AI Institute；\*同等贡献）。发表于 *The International Journal of Robotics Research* 44(14)，2025，DOI [10.1177/02783649251343926](https://doi.org/10.1177/02783649251343926)。预印本：[arXiv:2410.16481](https://arxiv.org/abs/2410.16481)；视频：[YouTube](https://www.youtube.com/watch?v=Ag_jTzazuSM)。本笔记基于 arXiv v4。

## 核心思想：把笼子沿时间轴折叠

传统 caging 把物体困住，使它不存在通往无穷远处的无碰撞路径，然后通过移动笼子来移动物体。这种保证不依赖摩擦、质量和精确位姿，因此很有吸引力；代价落在硬件上：构成完整的笼子需要多台机器人、分布很广的接触点，或者特殊的机器人与物体几何形状。

论文的直觉位于两个极端之间。如果机器人能同时接触物体的每一处，物体自然被完全困住；如果机器人每次只接触一点，却能以无限快的速度切换接触位置，同样能形成一个等效的虚拟笼子。Caging in Time 工作在两者之间：每次只有一个或少数几个接触，并在*需要时*足够快地切换。论文的推动示意图中，一圈推杆沿圆形路径推动物体，但任何时刻真正接触物体的只有一根。把这些起作用的推杆沿时间折叠起来，就还原出完整的笼子；把它们在时间上展开，就能只用一根推杆完成同样的任务。

## 形式化

### 从物体闭合到可能状态集合

传统 caging 定义物体的自由构型空间 $\mathcal{C}_{\text{free}}$、从当前构型可达的连通分量 $\mathcal{C}^{\text{obj}}_{\text{free}}$，以及与无穷远构型相连的分量 $\mathcal{C}^{\infty}_{\text{free}}$。物体被困住当且仅当 $\mathcal{C}^{\text{obj}}_{\text{free}} \neq \emptyset$ 且 $\mathcal{C}^{\text{obj}}_{\text{free}} \cap \mathcal{C}^{\infty}_{\text{free}} = \emptyset$。

Caging in Time 把构型推广到一般状态空间 $\mathcal{S}_{\text{obj}}$，其中可以包含速度。由于真实状态未知，物体用 PSS $\mathcal{Q}_t \subset \mathcal{S}_{\text{obj}}$ 表示，即它可能处于的全部状态。对每个 $q_t$，允许的运动 $\mathcal{V}_{q_t}$ 位于切空间 $T_{q_t}\mathcal{S}_{\text{obj}}$ 中，机器人动作 $u$ 通过 $\mathcal{V}_{q_t} = U(q_t, u)$ 改变它们，例如推杆会去掉那些穿透推杆的运动方向。**运动丛（motion bundle）** 汇集所有状态–运动对：

$$
\mathcal{QV}_t = \{(q_t, v_t) \mid q_t \in \mathcal{Q}_t,\ v_t \in U(q_t, u_t)\},
$$

单状态转移 $q_{t+1} = \pi(q_t, v_t)$ 由此提升为集合值传播 $\mathcal{Q}_{t+1} = \Pi(\mathcal{QV}_t)$。

### 定义与验证

给定随时间变化的笼子区域 $\mathcal{S}^t_{\text{cage}}$，Caging in Time 成立当且仅当对每个 $t = 0, \dots, T-1$，都存在 $u_t \in \mathcal{U}$ 使得

$$
\mathcal{Q}_{t+1} = \Pi\big(\{(q_t, v_t) \mid q_t \in \mathcal{Q}_t,\ v_t \in U(q_t, u_t)\}\big) \subset \mathcal{S}^{t+1}_{\text{cage}}.
$$

这个保证是单向的。定义本身并不承诺一定存在满足条件的动作序列；一旦某条序列通过验证，物体在没有任何感知的情况下也必然留在移动的笼子里。让笼子中心沿参考路径移动，物体就会跟着走，误差不超过笼子半径。验证还包括对每个 $u_t$ 的硬件**可行性**检查：离开准静态假设后，机器人重新定位期间物体仍在运动，切换必须快到真实机械臂能做到。

```mermaid
flowchart TD
    A["初始 PSS Q0（只观测一次）"] --> B["把笼子区域移到下一个路径点"]
    B --> C["选择动作 u_t（启发式搜索或 CBF-CLF QP）"]
    C --> D{"硬件上可行吗？"}
    D -- 否 --> X["拒绝该序列"]
    D -- 是 --> E["构造运动丛，用 Pi 传播 PSS"]
    E --> F{"Q_t+1 在 S_cage 内吗？"}
    F -- 否 --> X
    F -- 是 --> G{"最后一步？"}
    G -- 否 --> B
    G -- 是 --> H["序列通过验证，完全开环执行"]
```

一个有用的副产品：传统的笼子验证需要拓扑意义上的路径连通性检查，对部分笼子（partial cage）尤其困难。这里机器人原则上可以在任何需要的位置放置接触，验证因此简化为集合包含判断。

## 实例一：准静态推动与几何笼子

**状态与笼子。** 用半径为 $r$ 的包围圆替代物体的未知形状，状态由 $SE(2)$ 简化为二维位置 $q_t = (x_t, y_t)$。在目标路径点周围放一个半径为 $R$ 的圆 $\mathcal{S}^t_A$，于是状态空间里的笼子区域是半径为 $R - r$ 的同心圆，称为笼子大小。让圆心沿路径点移动，物体就会在 $R - r$ 的误差内跟踪轨迹。

**动作。** 机器人末端装一根定长直线推杆。$K$ 个候选动作中的每一个都把推杆放在角度 $\theta_k = 2k\pi/K$ 处、与 $\mathcal{S}^t_A$ 相切，然后朝圆心推进 $d_{\text{push}}$。

**保守运动模型。** 如果包围圆到推杆的距离大于 $r + d_{\text{push}}$，物体不动。否则记 $d_{\text{con}} \le d_{\text{push}}$ 为推杆接触后的行程。准静态受力平衡给出 $F_{\text{push}} = F_{\text{friction}}$，推力做功大于摩擦耗散，于是 $\lVert \Delta q_t \rVert \le d_{\text{con}}$。再用 Peshkin 距离分析，沿推杆方向的侧滑不超过 $d_{\text{con}}/2$。在推杆坐标系（旋转 $R(u_t)$）下，所有可能位移落在一个半椭圆内：

$$
\mathcal{V}_{q_t} = \left\{ R(u_t)\begin{pmatrix}\Delta x \\ \Delta y\end{pmatrix} \;\middle|\; \frac{(\Delta x)^2}{d_{\text{con}}^2} + \frac{(\Delta y)^2}{(d_{\text{con}}/2)^2} \le 1,\ \Delta x \le 0 \right\}.
$$

这个模型不需要摩擦系数、质量或真实轮廓，只需要包围半径和准静态假设。

**离散化传播。** PSS 存成一张以移动笼子为中心的二值图像。每个 PSS 像素与 $\mathcal{V}_{q_t}$ 中每个离散化运动组合，其并集就是 $\mathcal{Q}_{t+1}$。PSS 上所有包围圆的并集称为潜在物体区域（Potential Object Area, POA），对应相机视角下"物体可能在哪儿"。

**动作选择。** 如果当前 PSS 已经能放进下一步的笼子，就不推。否则对每个候选动作打分，打分不需要做传播：$h_k = \lambda_1 S^k_{\text{out}} + \lambda_2 (d^k_{\text{out}})^2$，其中 $S^k_{\text{out}}$ 是推杆背后的 POA 面积，$d^k_{\text{out}}$ 是推杆背后 POA 的最远距离。在得分前五的候选里选与上一步推动角度最接近的一个，以减少真实机械臂上推杆的重新定向。启发式只用来加速搜索，结果仍由集合包含检查来认证。准静态下物体在机械臂重新定位时保持静止，可行性自动满足。

## 实例二：动态平衡球与能量笼子

**状态与 PSS。** 小球在 $n$ 维托盘（$n = 1$ 或 $2$，半长 $l$）上纯滚动。所有建模都在非惯性的托盘坐标系中进行，状态 $q_t = (x_t, \dot{x}_t) \in \mathbb{R}^{2n}$。PSS 取概率密度的支撑集：$\mathcal{Q}_t = \{q_t \mid p(q_t) > 0\}$。

**能量笼子。** 一旦涉及速度，只约束位置的几何笼子就不够了，因此笼子用能量定义：

$$
\mathcal{S}^t_{\text{cage}} = \{q_t \mid E(q_t, g_\theta, a_p) < E_{\max}(g_\theta, a_p)\},\quad E = E_k(\dot{x}_t) + E_{ve}(x_t) + E_p(x_t, g_\theta, a_p),
$$

其中 $E_k$、$E_{ve}$、$E_p$ 分别是托盘坐标系下的动能、虚拟弹性势能和势能，$g_\theta$、$a_p$ 是托盘倾斜和托盘加速度引起的等效重力与惯性加速度。$E_{\max}$ 取小球静止在托盘边缘时的能量：能量超过它的状态，即使此刻还在托盘上，也有可能滚出去。

**概率传播。** 托盘沿固定的平移轨迹运动，控制量是倾角变化率 $u_t = d\theta$。质量、托盘加速度和滚动摩擦的不确定性以高斯形式进入；加速度对它们是线性的，所以 $\ddot{x}_t \sim \mathcal{N}(\mu_{\ddot{x}}, \Sigma_{\ddot{x}})$。概率密度在 $2n$ 维网格上传播：

$$
\mathcal{I}_{t+1}(q_{t+1}) \mathrel{+}= \mathcal{I}_t(q_t)\, p(\ddot{x}_t), \qquad q_{t+1} = (x_t + \dot{x}_t \Delta t,\ \dot{x}_t + \ddot{x}_t \Delta t),
$$

之后归一化，并把低于约 $10^{-3}$ 的概率截断为零。作者认为这种网格表示避免了基于采样的 caging 分析在长时域上的计算量膨胀。

**CBF 作笼子，CLF 作目标。** 屏障函数取 PSS 中最坏状态的能量裕度 $h(\mathcal{Q}_t) = E_{\max} - \max_{q_t \in \mathcal{Q}_t} E(q_t)$。Lyapunov 项奖励较低的期望能量（球靠近中心）和较高的熵（信念分布足够分散）：$V(\mathcal{Q}_t) = \sum \mathcal{I}_t(q_t) E(q_t) - k_S\, S(\mathcal{Q}_t)$。在动力学 $\ddot{x} = f + g u$ 下，每一步用 OSQP 求解：

$$
\min_{d\theta,\, \delta}\ (d\theta)^2 + \lambda \delta^2 \quad \text{s.t.}\quad L_f h + L_g h\, d\theta + \alpha(h) \ge 0,\quad L_f V + L_g V\, d\theta + cV \le \delta,\quad d\theta_{\min} \le d\theta \le d\theta_{\max},
$$

其中倾角变化率的上下界来自机械臂的力矩限制。屏障约束把整个 PSS 留在能量笼子里，松弛的 CLF 条件把它往中心推，盒约束把可行性直接纳入优化。

## 实验与主要结果

全部实验使用 Franka Emika Panda，且每次运行都是开环的；AprilTag 和 OpenCV 跟踪只用于录制与误差评估。单 CPU 线程上每步计算耗时：推动 $26.2 \pm 8.5$ ms，平衡球 $67.3 \pm 12.6$ ms，不过动作序列是离线计算的。

**推动实验（100 mm 推杆，$r = 25$ mm，$d_{\text{push}} = 20$ mm，3D 打印的各种形状）。**

- *笼子参数。* 在圆形路径上扫描笼子大小 $R - r \in \{10, 20, 30, 40\}$ mm 与 $K \in \{16, 32, 64, 128\}$：笼子越大误差越大，候选动作越多误差越小。每组参数只生成一条序列，在五个不同物体上回放；所有轨迹都留在各自的笼子里，同一序列驱动的不同物体偏移模式相似，说明动作序列的影响大于物体形状。
- *必要性。* 心形物体连续跑十圈 ∞ 形轨迹，Caging in Time 平均误差 10.09 mm；沿路径方向对齐的朴素推动几步之后就失去对物体的控制。
- *与闭环对比。* 感知完美时，P 控制器的精度与 Caging in Time 相当。加入 2–8 mm 高斯位置噪声，或以 50% 概率读到 0.5 s / 1 s 前的旧位置后，P 控制器明显变差：噪声下轨迹随机游走，延迟下出现正弦振荡。开环方法从构造上就不受影响。
- *任务中扰动。* 追踪 "RICE" 时，操作者中途随机换成别的物体。只要新物体落在当前 PSS 内，跟踪就能继续。

**动态实验（网球，直径 6.6 cm；$n = 1$ 时使用带导轨的 16 cm 托盘）。**

- *敏感性分析。* 平均初速度 0.8 m/s 时，末端角加速度上限超过 20 rad/s² 后，可容忍的初速度不确定范围升至 0.2 m/s。Franka 约为 25 rad/s²，作者据此把任务设计在初速度不超过 0.9 m/s、不确定范围低于 0.15 m/s。
- *平衡。* 追踪 "RICE" 时球到托盘中心的误差为 $20.12 \pm 5.66$ mm；∞ 形轨迹跑四圈为 $26.59 \pm 7.54$ mm。两者各 20 次试验，球都没有掉。∞ 形轨迹平均误差更大，因为托盘几乎一直在加速。
- *接球。* 从斜坡滚下的球（$0.84 \pm 0.12$ m/s）20/20 接住。人手抛到托盘上的球（$0.93 \pm 0.28$ m/s）13/20 接住，与速度散布超出预设容差一致。相机只负责触发固定序列的开始。
- *形状不确定性。* 同一条开环序列沿 "RICE" 平衡四种 YCB 塑料水果，10 次试验全部成功；作者也指出不规则形状本身不易滚动，这一点有帮助。
- *更高维度。* 在没有导轨的 16 × 16 cm 托盘上（$n = 2$，4 维状态），10/10 次球留在托盘上，偏差明显更大。

## 优势与局限

最大的优势是一个干净、可检查的证书：鲁棒性变成规划阶段对状态集合的包含测试，而且同一个定义覆盖几何笼子与能量笼子、准静态与动态任务。推动模型非常精简：一个包围半径加上两条来自准静态力学的不等式，就替代了摩擦系数和形状模型。一条序列在多个物体上回放、中途换物体仍能继续，展示了基于集合推理的实际价值。

局限大多是作者自己列出的。运动模型、笼子区域和参数都需要针对每个任务手工推导，而且只建模了感知不确定性，执行误差和意外的环境接触不在模型内。定义不保证解的存在，所用的动作选择策略（推动用启发式，平衡用 QP）也不是最优的。鲁棒性是用精度换来的：跟踪误差的上界是笼子大小，这里是厘米量级。基于网格的 PSS 随状态维度指数增长，最大的演示是 4 维状态；应用部分讨论的完整 $SE(3) \times se(3)$ 手内操作需要换一种表示。此外，动态接球仍依赖相机触发和一段硬编码的后撤动作。

## 启发与思考

Caging in Time 把鲁棒性重新表述为**作用在信念集合上的动作序列**所具有的性质，这条思路可以追溯到无传感器零件定向（Erdmann 与 Mason、Goldberg），并延续到 funnel、LQR trees 和基于集合的控制。它的独特贡献是用 caging 的语言来表达这个想法，让"把每个可能状态都留在一个移动区域里"在接触丰富的任务中既直观又可验证。

论文的实现指南也指向一座通往学习方法的桥。传播函数 $\Pi$ 可以来自输出保守状态集合的学习型世界模型或扩散模型，动作选择可以交给强化学习策略，同时保留集合包含检查作为认证层。在灵巧操作和手内操作中，遮挡经常让感知失效；由手指换步、滑动和滚动构成的时间分布式笼子，可以很自然地补充闭环策略。笼子大小始终是核心设计旋钮：紧的笼子换来精度，松的笼子能吸收更多不确定性。

</div>

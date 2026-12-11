---
title: "[Paper Notes] PhysDuo: Learning Self and Pairwise Contact Dynamics for Compositional Multi-Object Simulation"
date: 2026-12-11
permalink: /posts/2026/12/physduo-paper-notes/
excerpt: "PhysDuo factorizes neural rigid-body simulation into a timestep-conditioned self-dynamics flow model and a momentum-constrained pairwise contact model trained strictly on one- and two-object trajectories, then sequentially composes contact responses to generalize zero-shot to scenes with up to 1,219 objects."
tags:
  - Paper Notes
  - World Models
  - Physics Simulation
  - Neural Simulation
  - Flow Matching
  - Point Cloud
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

**PhysDuo** bridges classical physics engines and learned neural simulators by adopting the compositional factorization of rigid-body mechanics. Existing neural simulators learn contact directly from multi-object training scenes, where combinatorial growth in contact configurations limits generalization across object counts. PhysDuo trains a **timestep-conditioned self-dynamics model** on single-object trajectories (`Single`) and freezes it to train a **shared pairwise contact model** on two-object collisions (`Pair`).

Both models predict $K=4$ surface anchor residuals scaled by $(\Delta t)^2$ and an object-level angular-velocity residual scaled by $\Delta t$, then recover exact rigid transforms through Kabsch alignment. The pairwise model couples translational updates through a mass-weighted linear-momentum projection and activates updates through a learned binary contact gate. At multi-object inference, geometric continuous collision detection orders candidate contacts along self-predicted trajectories, and pairwise responses sequentially revise object states so later contacts reflect earlier updates. Trained solely on one- and two-object data, PhysDuo outperforms HOPNet, RigidFormer, and PhysiFormer on zero-shot MOVi-A, MOVi-B, and MOVi-S benchmarks across multiple simulation strides, achieves near-zero interpenetration and low momentum error, and scales zero-shot to stacked scenes with up to **1,219 rigid bodies**.

## Paper and reading version

**PhysDuo: Learning Self and Pairwise Contact Dynamics for Compositional Multi-Object Simulation**, by Zhuoman Liu†, Shufan Sun, Chen Wang, Yin Yang, Jiatao Gu, and Lingjie Liu\* (University of Pennsylvania and University of Utah), 2026. Project page: [zhuomanliu.github.io/PhysDuo](https://zhuomanliu.github.io/PhysDuo), paper PDF: [Google Drive](https://drive.google.com/file/d/1pC3ZvEuJxpflOoRO1yV7QmsAeYdwTrLU/view?usp=sharing), code: [github.com/zhuomanliu/PhysDuo](https://github.com/zhuomanliu/PhysDuo), dataset: [huggingface.co/datasets/zmliu1122/physduo](https://huggingface.co/datasets/zmliu1122/physduo).

## Motivation: why multi-object training does not scale cleanly

Classical rigid-body engines handle arbitrary object counts because their equations are defined per object and per contact. Neural simulators based on graph networks (such as FIGNet and HOPNet), implicit shapes (SDF-Sim), or transformers (RigidFormer, PhysiFormer) learn contact directly from multi-object scenes. As the number of objects increases, the space of simultaneous and chained contact configurations expands rapidly, making comprehensive training coverage hard to achieve.

Factorizing a neural simulator into single-body and pairwise primitives faces two structural difficulties. First, rigid collisions create abrupt velocity discontinuities, making the underlying trajectory piecewise smooth; a fixed-interval predictor must account for both contact timing within $\Delta t$ and the resulting state jump. Second, contacts in multi-body scenes are interdependent: resolving one impact changes the velocities of both bodies and alters downstream collisions. Summing independently predicted pairwise residuals misses these cascading dependencies.

## Core method

### 1. State representation and compositional factorization

Each scene contains $N$ rigid objects. Object $i$ at time $t$ is represented by $s_t^i = (x_t^i, \omega_t^i)$, where $x_t^i \in \mathbb{R}^{P \times 3}$ is a surface point cloud ($P = 128$) and $\omega_t^i \in \mathbb{R}^3$ is its angular velocity. Given a rolling history $H_t^i$ of at most $H = 8$ recent states, physical parameters $c_i$, and physical timestep $\Delta t$, PhysDuo decomposes one simulation step into independent self-motion prediction followed by sequential pairwise composition:

$$
\tilde{s}_{t+1}^i = f_\theta(H_t^i, c_i, \Delta t), \qquad
\{\hat{s}_{t+1}^i\}_{i=1}^N = \mathcal{S}\!\left(\{\tilde{s}_{t+1}^i\}_{i=1}^N,\, g_\phi,\, \{H_t^{ij}, c_i, c_j\}_{i<j},\, \Delta t\right).
$$

Here $f_\theta$ models single-object motion under gravity and floor contact, $g_\phi$ is a shared pairwise contact model operating on joint motion histories $H_t^{ij}$, and $\mathcal{S}$ applies $g_\phi$ sequentially across detected contacts.

### 2. Stage I: Timestep-conditioned self-dynamics

The self-dynamics model adapts a 12-block causal PointST-DiT backbone (feature dimension 512, 8 attention heads) for conditional next-state prediction via **conditional flow matching**. Spatial attention encodes intra-object geometry, while causal temporal attention with rotary positional embeddings (RoPE) encodes history. The physical timestep enters through a learned embedding of $\log(\Delta t / \Delta t_{\text{ref}})$ with $\Delta t_{\text{ref}} = 0.0417\,\text{s}$ (stride $s = 10$). The flow-matching interpolation time $\tau \in (0, 1)$ is distinct from $\Delta t$; inference starts from Gaussian noise at $\tau = 1$ and performs four Euler denoising steps to reach $\tau = 0$.

To enforce exact rigidity while reducing prediction dimensionality, PhysDuo selects $K = 4$ surface anchors $\{a_k\}_{k=1}^K$ via farthest-point sampling on the initial point cloud $x_0$ and keeps those indices fixed throughout rollout. Anchor positions are predicted as $(\Delta t)^2$-scaled residuals around linear extrapolation $x_{t+1}^{\text{ext}} = x_t + (x_t - x_{t-1})$, and an object-level head predicts a $\Delta t$-scaled angular-velocity residual:

$$
q_{t+1, k} = x_{t+1, a_k}^{\text{ext}} + (\Delta t)^2 r_k, \qquad
\hat{\omega}_{t+1} = \omega_t + \Delta t\, r_\omega.
$$

Kabsch alignment fits the rigid transform $(R_t, t_t)$ between $\{x_{t, a_k}\}$ and $\{q_{t+1, k}\}$ and transforms all $P$ points via $\hat{x}_{t+1, p} = R_t x_{t, p} + t_t$.

Stage I trains on `Single` for 40,000 steps using four loss terms:

$$
\mathcal{L}_{\text{self}} = \mathcal{L}_{\text{FM}} + \lambda_R \mathcal{L}_R + \lambda_\omega \mathcal{L}_\omega + \lambda_{\text{cons}} \mathcal{L}_{\text{cons}}.
$$

Here $\mathcal{L}_{\text{FM}}$ is the flow-matching MSE on $(x_\tau - \hat{x}_{t+1})/\tau$ against $\epsilon - x_{t+1}$. Letting $\phi_t$ and $\hat{\phi}_t$ denote Kabsch rotation vectors from $x_t$ to ground-truth $x_{t+1}$ and predicted $\hat{x}_{t+1}$, $\mathcal{L}_R$ and $\mathcal{L}_\omega$ supervise $\hat{\phi}_t / \Delta t$ and $\hat{\omega}_{t+1}$ against $\phi_t / \Delta t$. The consistency term $\mathcal{L}_{\text{cons}}$ aligns the centered predicted cloud $\hat{x}_{t+1}^c$ with $R_\omega x_t^c$ normalized by $(a_t \Delta t)^2$, where $R_\omega$ integrates the detached $\hat{\omega}_{t+1}$ over $\Delta t$ and $a_t$ is the RMS point radius.

### 3. Stage II: Momentum-constrained pairwise contact dynamics

With $f_\theta$ frozen, the pairwise contact model $g_\phi$ (feature dimension 256, 8 attention heads) takes point positions, self-predicted displacements, angular velocities, and physical parameters for a pair $(i, j)$. Three attention stages process intra-object geometry, cross-object joint interaction, and temporal transition between current and latest predicted states. Pooled features for each object decode $K = 4$ timestep-scaled anchor displacement residuals $d_{o,k}^{ij}$ (scaled by $(\Delta t)^2$) and an angular-velocity residual $\Delta \omega_o^{ij}$ (scaled by $\Delta t$).

To reflect Newton's third law (equal and opposite contact impulses), PhysDuo projects out the mass-weighted mean translational residual $b_{ij}$ across the two objects:

$$
b_{ij} = \frac{m_i \bar{d}_i^{ij} + m_j \bar{d}_j^{ij}}{m_i + m_j}, \qquad
\tilde{d}_{o,k}^{ij} = d_{o,k}^{ij} - b_{ij},\quad o \in \{i, j\},
$$

where $\bar{d}_o^{ij} = \frac{1}{K}\sum_{k=1}^K d_{o,k}^{ij}$. This guarantees $m_i(\bar{d}_i^{ij} - b_{ij}) + m_j(\bar{d}_j^{ij} - b_{ij}) = 0$.

A separate contact head predicts a contact probability $\pi_{ij}$ that is binarized into a contact gate $\gamma_{ij} \in \{0,1\}$ during both training (with a straight-through estimator) and inference. For each detected pair, gated residuals update the latest available anchors and angular velocities:

$$
q_{o,k}^{ij} = x_{a_k}^{o,\text{cur}} + \gamma_{ij} \tilde{d}_{o,k}^{ij}, \qquad
\omega_o^{\text{new}} = \omega_o^{\text{cur}} + \gamma_{ij} \Delta \omega_o^{ij},
$$

followed by Kabsch alignment to update the full rigid pose immediately.

Stage II trains on `Pair` for 15,000 steps with unrolled autoregressive feedback (contact-updated states are fed back into histories). Training optimizes:

$$
\mathcal{L}_{\text{pair}} = \lambda_x \mathcal{L}_x + \lambda_g \mathcal{L}_{\text{gate}} + \lambda_v \mathcal{L}_{\Delta v} + \lambda_{\Delta\omega} \mathcal{L}_{\Delta\omega}.
$$

Specifically, $\mathcal{L}_x$ is bounding-box-normalized point MSE, $\mathcal{L}_{\text{gate}}$ is class-weighted BCE against geometric contact/near-contact or excess-interpenetration labels $y_{ij}$, and $\mathcal{L}_{\Delta v}, \mathcal{L}_{\Delta\omega}$ apply smooth-$L_1$ loss ($\beta = 0.02$) on contact-active pairs against momentum-projected linear velocity targets $\Delta v_o^*$ and angular velocity targets $\Delta \omega_o^*$ relative to the frozen self-predictions. Both stages use AdamW (learning rate $10^{-4}$ with cosine decay, weight decay $10^{-2}$) on two H800 GPUs, accumulating gradients across $s \in \{1, 5, 10\}$ for an effective batch size of 384. Pairwise training applies collision-biased window sampling to 75% of samples (25% pre-impact, 50% impact, 25% post-impact) and uniform sampling to the remaining 25%.

### 4. Collision-aware sequential composition at inference

At multi-object inference, every object is first advanced independently by $f_\theta$ over $\Delta t$. Parameter-free continuous collision detection checks rigid-motion interpolations between current and self-predicted states using object collision meshes, returning interacting pairs ordered by estimated time of impact. Each pair is processed sequentially by $g_\phi$, updating both objects' states in place before subsequent pairs are evaluated. The final states are appended to each object's rolling history of length $H = 8$.

## Experiments and main results

`Single` and `Pair` are generated from MOVi-B assets in Kubric/PyBullet, while zero-shot multi-object evaluation uses MOVi-A (3 shapes), MOVi-B (11 shapes), and MOVi-S (spheres only), each containing 3–10 objects. Models are rolled out independently at strides $s \in \{1, 5, 10\}$ ($\delta t \approx 0.00417\,\text{s}$) and evaluated on geometry accuracy (position RMSE, orientation RMSE, 0.1 m volumetric IoU) alongside ground-truth-free physical plausibility metrics: pairwise volume **penetration (%)** and **normalized momentum error** (measuring deviation of group momentum change from gravity and admissible Coulomb-friction floor impulses).

- **Zero-shot multi-object transfer (`Pair`-trained → MOVi-A/B/S, Table 1):** At frame 100 and $s = 1$, PhysDuo reaches **0.271 / 0.229 / 0.211 m** position RMSE and **78.0% / 76.7% / 81.8%** vIoU on MOVi-A / B / S, well ahead of RigidFormer (0.656 / 0.457 / 0.523 m; 44.7% / 44.2% / 48.9% vIoU), HOPNet (0.578 / 0.524 / 0.560 m; 29.4% / 26.7% / 27.2% vIoU), and PhysiFormer (>1.65 m; <4% vIoU). At frames 200 and 300, PhysDuo keeps the lowest position RMSE and highest vIoU at $s=1$ across all three datasets.
- **Physical plausibility:** At $s=1$, frame 100 on MOVi-A/B/S, PhysDuo reduces penetration to **0.01% / 0.00% / 0.01%** and momentum error to **0.0006 / 0.0005 / 0.0004**, roughly an order of magnitude below RigidFormer (0.0066 / 0.0047 / 0.0057) and two orders below HOPNet and PhysiFormer. Low penetration holds through frame 400 (0.01% across all three MOVi sets at $s=1$).
- **Multi-stride consistency:** Across $s \in \{1, 5, 10\}$, PhysDuo maintains nearly constant position accuracy and vIoU while requiring $10\times$ fewer rollout steps at $s = 10$ (e.g., MOVi-A frame 100 position RMSE is 0.271, 0.237, and 0.233 m; vIoU is 78.0%, 79.4%, and 79.2%). On `Pair` itself (Table 2), RigidFormer achieves lower orientation and position RMSE at frames 200–300, while PhysDuo maintains lower penetration (0.00–0.02% vs 0.11–1.21%) and lower momentum error, and widens its geometry advantage substantially once evaluated on multi-object MOVi scenes.
- **In-distribution MOVi-trained comparison (Appendix Table C):** When contact models are trained directly on MOVi splits, PhysDuo still attains the highest vIoU at frame 100 across datasets and strides and the lowest penetration and momentum error at $s=1$ over every interval. RigidFormer tracks ground-truth poses more closely at later frames (200–400), accompanied by higher penetration and momentum violations.
- **Extreme zero-shot scaling:** Without additional training, the `Single`+`Pair` checkpoints simulate spheres striking stacked brick walls and domino arrays with **46** (varying impactor mass), **119**, **361**, and **1,219 rigid bodies**, capturing mass-dependent impact responses and multi-body collapse cascades.
- **Key ablations ($s = 10$, Table 3 & Table A):**
  - *Self-dynamics (`Single`, frame 200):* Removing consistency loss $\mathcal{L}_{\text{cons}}$ causes the largest drop (vIoU 58.4% → 43.1%, pos RMSE 0.064 → 0.143 m). Removing $\mathcal{L}_R$ drops vIoU to 47.7%, and removing anchor aggregation (`w/o anchors`) drops vIoU to 34.4%. Using $K = 4$ anchors and $H = 8$ history frames outperforms $K = 8$ and $H \in \{2, 4, 16\}$.
  - *Pairwise contact (`Pair`, frame 100 → 200):* Removing $g_\phi$ degrades pos RMSE from 0.156 → 0.497 m (frame 100) and 0.607 → 2.208 m (frame 200). Removing the contact gate $\gamma_{ij}$ more than doubles frame-100 pos RMSE (0.156 → 0.356 m, vIoU 57.4% → 35.0%). Dropping $\Delta \omega_o^{ij}$ or $\mathcal{L}_{\text{gate}}$ lowers frame-100 vIoU below 40% (39.2% and 38.3%). Removing collision-aware revision reduces vIoU from 57.4% to 54.9% at frame 100 and from 18.6% to 16.5% at frame 200.

## Strengths and limitations

PhysDuo's primary strength is its architectural alignment with rigid-body physics. Splitting dynamics into a frozen single-body flow model and a momentum-projected, gated pairwise contact model removes the combinatorial data burden of multi-object training while keeping rigid geometry exact through Anchor–Kabsch reconstruction. Evaluating ground-truth-free penetration and momentum conservation alongside trajectory RMSE also clarifies an important distinction for generative simulators: trajectories that diverge slightly from one ground-truth branch can still stay physically faithful.

Several limitations remain. First, the formulation covers rigid bodies only and does not model deformable or articulated objects. Second, collision detection and time-of-impact ordering still depend on known object collision meshes, so the pipeline combines learned dynamics with classical geometric collision queries. Third, orientation error accumulates over long rollouts (exceeding $100^\circ$ by frames 300–400), and sequential pair processing introduces order sensitivity when multiple simultaneous contacts occur in tightly packed stacks. Finally, when abundant in-distribution multi-object training data is available, end-to-end scene models like RigidFormer can track long-horizon ground-truth coordinates more tightly, trading off physical consistency.

## Takeaways

PhysDuo offers a clean blueprint for building scalable physical world models: put continuous free-space dynamics into a timestep-conditioned generative primitive, isolate discontinuous contact interactions into a momentum-constrained pairwise residual module, and let lightweight geometric broad/narrow-phase collision ordering handle composition across arbitrary object counts. For robotics and embodied simulation, decoupling reusable physics primitives from scene cardinality suggests that data collection can concentrate on rich single- and two-body contact coverage—including diverse shapes, friction, and mass ratios—to unlock zero-shot scaling to cluttered multi-object environments.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**PhysDuo** 借用了经典刚体物理引擎的组合分解思想，在神经网络仿真器中将多物体动力学拆解为两个可复用原语。现有神经仿真器通常直接在多物体场景中学习接触，但随着物体数量增加，接触组合呈爆炸式增长，难以靠训练数据穷举。PhysDuo 先在单物体轨迹（`Single`）上训练一个**时间步条件化的自运动模型**，随后冻结该模型，仅在双物体碰撞数据（`Pair`）上训练一个**共享的成对接触模型**。

两个模型均预测按 $(\Delta t)^2$ 缩放的 $K=4$ 个表面锚点残差以及按 $\Delta t$ 缩放的物体级角速度残差，再通过 Kabsch 对齐严格恢复刚体位姿。成对接触模型引入质量加权的线动量投影约束平动响应，并用学习得到的二值接触门控决定是否激活更新。在多物体推理阶段，无参数的连续碰撞检测沿自运动预测轨迹确定碰撞对及先后顺序，成对接触响应按序原地更新物体状态，使后续碰撞能够感知先前交互的结果。仅用单物体和双物体数据训练，PhysDuo 在零样本多物体基准 MOVi-A/B/S 和多种仿真步长上显著优于 HOPNet、RigidFormer 与 PhysiFormer，同时保持极低穿透率和动量误差，并可零样本扩展至包含 **1,219 个刚体**的堆叠坍塌场景。

## 论文信息

**PhysDuo: Learning Self and Pairwise Contact Dynamics for Compositional Multi-Object Simulation**，作者为 Zhuoman Liu†、Shufan Sun、Chen Wang、Yin Yang、Jiatao Gu 和 Lingjie Liu\*（宾夕法尼亚大学、犹他大学），2026 年。项目主页：[zhuomanliu.github.io/PhysDuo](https://zhuomanliu.github.io/PhysDuo)，论文 PDF：[Google Drive](https://drive.google.com/file/d/1pC3ZvEuJxpflOoRO1yV7QmsAeYdwTrLU/view?usp=sharing)，代码：[github.com/zhuomanliu/PhysDuo](https://github.com/zhuomanliu/PhysDuo)，数据集：[huggingface.co/datasets/zmliu1122/physduo](https://huggingface.co/datasets/zmliu1122/physduo)。

## 动机：为什么直接在多物体场景训练难以扩展

经典刚体物理引擎能够自然处理任意数量的物体，原因在于其动力学方程按“单个物体”与“单次接触”分别建模。基于图网络（如 FIGNet、HOPNet）、隐式形状（SDF-Sim）或 Transformer（RigidFormer、PhysiFormer）的神经仿真器通常直接在多物体训练场景中学习接触响应。当场景物体数量上升时，同时碰撞与连锁碰撞的组合空间急剧膨胀，训练数据很难充分覆盖。

将神经仿真器拆解为单物体与成对原语面临两个核心挑战。第一，刚体碰撞会导致线速度与角速度发生突变，使真实轨迹仅满足分段光滑；固定时间步预测器需要同时刻画步长 $\Delta t$ 内碰撞何时发生以及状态如何跳变。第二，多物体接触彼此耦合：解决一次碰撞会立刻改变相关物体的运动，进而影响它们后续与其他物体的接触。若独立预测所有成对残差后直接叠加，在密集或连续碰撞场景下就会失效。

## 核心方法

### 1. 状态表示与组合式分解

考虑包含 $N$ 个刚体的场景，物体 $i$ 在时刻 $t$ 的状态表示为 $s_t^i = (x_t^i, \omega_t^i)$，其中 $x_t^i \in \mathbb{R}^{P \times 3}$ 为表面点云（$P = 128$），$\omega_t^i \in \mathbb{R}^3$ 为角速度。给定最多包含 $H = 8$ 帧的滑动状态历史 $H_t^i$、物理参数 $c_i$ 与仿真时间步长 $\Delta t$，PhysDuo 将单步仿真拆分为独立的自运动预测与按序执行的成对接触组合：

$$
\tilde{s}_{t+1}^i = f_\theta(H_t^i, c_i, \Delta t), \qquad
\{\hat{s}_{t+1}^i\}_{i=1}^N = \mathcal{S}\!\left(\{\tilde{s}_{t+1}^i\}_{i=1}^N,\, g_\phi,\, \{H_t^{ij}, c_i, c_j\}_{i<j},\, \Delta t\right).
$$

其中 $f_\theta$ 负责重力与地面接触下的单物体运动预测，$g_\phi$ 为共享参数的成对接触模型，输入双物体联合历史 $H_t^{ij}$，而组合算子 $\mathcal{S}$ 按碰撞时间顺序依次调用 $g_\phi$ 更新状态。

### 2. 第一阶段：时间步条件化的自运动模型

自运动模型基于 12 层因果 PointST-DiT 骨干（特征维度 512，8 个注意力头），通过**条件流匹配（Conditional Flow Matching）**进行下一时刻状态预测。空间注意力捕捉单物体内部几何结构，带旋转位置编码（RoPE）的因果时间注意力建模运动历史。物理步长 $\Delta t$ 通过 $\log(\Delta t / \Delta t_{\text{ref}})$ 的可学习嵌入注入网络，其中基准步长 $\Delta t_{\text{ref}} = 0.0417\,\text{s}$（对应步幅 $s = 10$）。流匹配插值时间 $\tau \in (0, 1)$ 与物理步长 $\Delta t$ 相互独立；推理时从 $\tau = 1$ 的高斯噪声出发，执行 4 步欧拉去噪到达 $\tau = 0$。

为了兼顾严格刚体约束与低维输出，PhysDuo 在初始点云 $x_0$ 上用最远点采样选取 $K = 4$ 个表面锚点 $\{a_k\}_{k=1}^K$ 并在整个仿真过程中固定索引。模型在线性外推 $x_{t+1}^{\text{ext}} = x_t + (x_t - x_{t-1})$ 基础上预测按 $(\Delta t)^2$ 缩放的锚点位置残差，并由物体级分支预测按 $\Delta t$ 缩放的角速度残差：

$$
q_{t+1, k} = x_{t+1, a_k}^{\text{ext}} + (\Delta t)^2 r_k, \qquad
\hat{\omega}_{t+1} = \omega_t + \Delta t\, r_\omega.
$$

随后通过 Kabsch 对齐求解从 $\{x_{t, a_k}\}$ 到 $\{q_{t+1, k}\}$ 的最优刚体变换 $(R_t, t_t)$，并对全部 $P$ 个表面点应用 $\hat{x}_{t+1, p} = R_t x_{t, p} + t_t$，从构造上杜绝非刚体形变。

第一阶段在 `Single` 数据集上训练 40,000 步，总损失函数包含四项：

$$
\mathcal{L}_{\text{self}} = \mathcal{L}_{\text{FM}} + \lambda_R \mathcal{L}_R + \lambda_\omega \mathcal{L}_\omega + \lambda_{\text{cons}} \mathcal{L}_{\text{cons}}.
$$

其中 $\mathcal{L}_{\text{FM}}$ 为流匹配速度场 $(x_\tau - \hat{x}_{t+1})/\tau$ 与 $\epsilon - x_{t+1}$ 之间的均方误差；令 $\phi_t$ 与 $\hat{\phi}_t$ 分别为 $x_t$ 到真值 $x_{t+1}$ 及预测 $\hat{x}_{t+1}$ 的 Kabsch 旋转向量，$\mathcal{L}_R$ 和 $\mathcal{L}_\omega$ 分别用 $\phi_t / \Delta t$ 监督 $\hat{\phi}_t / \Delta t$ 和 $\hat{\omega}_{t+1}$；一致性损失 $\mathcal{L}_{\text{cons}}$ 将去中心化点云预测 $\hat{x}_{t+1}^c$ 与由停止梯度的 $\hat{\omega}_{t+1}$ 积分得到的旋转结果 $R_\omega x_t^c$ 对齐（以 $(a_t \Delta t)^2$ 归一化，$a_t$ 为当前点云到质心的均方根半径）。

### 3. 第二阶段：动量约束的成对接触动力学

冻结自运动模型 $f_\theta$ 后，成对接触模型 $g_\phi$（特征维度 256，8 个注意力头）输入物体对 $(i, j)$ 的点位置、自运动预测位移、角速度与物理参数。网络通过三阶段注意力依次建模物体内部几何、跨物体联合交互，以及当前状态与最新预测状态之间的时间演化。两个物体各自池化特征后，经共享解码头输出 $K = 4$ 个锚点位移残差 $d_{o,k}^{ij}$（按 $(\Delta t)^2$ 缩放）和物体级角速度残差 $\Delta \omega_o^{ij}$（按 $\Delta t$ 缩放）。

受牛顿第三定律（作用力与反作用力等大反向）启发，PhysDuo 对双物体平动残差施加质量加权零和投影：

$$
b_{ij} = \frac{m_i \bar{d}_i^{ij} + m_j \bar{d}_j^{ij}}{m_i + m_j}, \qquad
\tilde{d}_{o,k}^{ij} = d_{o,k}^{ij} - b_{ij},\quad o \in \{i, j\},
$$

其中 $\bar{d}_o^{ij} = \frac{1}{K}\sum_{k=1}^K d_{o,k}^{ij}$。该投影严格满足 $m_i(\bar{d}_i^{ij} - b_{ij}) + m_j(\bar{d}_j^{ij} - b_{ij}) = 0$，保证平动接触响应的线动量守恒。

此外，接触门控头根据双物体联合特征预测接触概率 $\pi_{ij}$，在训练（结合直通估计器 STE）与推理阶段均二值化为接触门控 $\gamma_{ij} \in \{0, 1\}$。对每个检测到碰撞的物体对，门控后的残差直接修正当前最新预测状态：

$$
q_{o,k}^{ij} = x_{a_k}^{o,\text{cur}} + \gamma_{ij} \tilde{d}_{o,k}^{ij}, \qquad
\omega_o^{\text{new}} = \omega_o^{\text{cur}} + \gamma_{ij} \Delta \omega_o^{ij},
$$

再经 Kabsch 对齐立即更新刚体位姿。

第二阶段在 `Pair` 数据集上训练 15,000 步，采用展开式自回归训练（将接触更新后的状态写回历史窗口）。损失函数为：

$$
\mathcal{L}_{\text{pair}} = \lambda_x \mathcal{L}_x + \lambda_g \mathcal{L}_{\text{gate}} + \lambda_v \mathcal{L}_{\Delta v} + \lambda_{\Delta\omega} \mathcal{L}_{\Delta\omega}.
$$

其中 $\mathcal{L}_x$ 为按物体包围盒尺度归一化的点云位置 MSE；$\mathcal{L}_{\text{gate}}$ 用加权二元交叉熵监督接触门控（当真值存在接触/近接触，或预测穿透大于真值时标签 $y_{ij} = 1$）；$\mathcal{L}_{\Delta v}$ 与 $\mathcal{L}_{\Delta\omega}$ 在正样本碰撞对上使用 smooth-$L_1$（$\beta = 0.02$）监督相对于冻结自预测的动量投影线速度增量 $\Delta v_o^*$ 与角速度增量 $\Delta \omega_o^*$。两阶段均采用 AdamW 优化器（初始学习率 $10^{-4}$、余弦衰减、权重衰减 $10^{-2}$），在两张 H800 GPU 上对步幅 $s \in \{1, 5, 10\}$ 做梯度累积（有效 batch size 为 384）。成对训练对 75% 的样本采用碰撞偏置窗口采样（碰撞前 25%、碰撞中 50%、碰撞后 25%），其余 25% 均匀采样。

### 4. 碰撞感知的顺序组合推理

多物体推理时，每一步先由 $f_\theta$ 并行预测全部 $N$ 个物体的独立自运动。随后利用无参数的几何连续碰撞检测，在当前状态与自运动预测状态的刚体插值路径上检测潜在碰撞对，并按估计碰撞时间（time-of-impact）排序。系统按序对每个候选对调用 $g_\phi$，每次响应都立即覆盖更新参与物体的状态，因此后续碰撞对的判定与预测会自动基于更新后的最新状态执行。最终所有物体状态写入各自长度为 $H = 8$ 的历史窗口，进入下一步自回归推进。

## 实验与主要结果

作者基于 Kubric/PyBullet 与 MOVi-B 资产构建了单物体数据集 `Single` 和双物体碰撞数据集 `Pair`，并在包含 3–10 个物体的多物体基准 MOVi-A（3 种几何形状）、MOVi-B（11 种形状）与 MOVi-S（纯球体）上测试零样本泛化能力。实验在步幅 $s \in \{1, 5, 10\}$（基础帧间隔 $\delta t \approx 0.00417\,\text{s}$）下独立展开，评价指标涵盖几何精度（位置 RMSE、姿态 RMSE、0.1 m 网格体素 IoU）以及无需真值轨迹的物理合理性指标——成对体积**穿透率（%）**与**归一化动量误差**（衡量交互物体组的动量变化与重力、库仑摩擦容许地面冲量之间的偏差）。

- **双物体训练到多物体零样本迁移（表 1）：** 仅在 `Pair` 上训练并在 MOVi-A/B/S 上零样本测试，在 $s = 1$、第 100 帧处，PhysDuo 取得 **0.271 / 0.229 / 0.211 m** 位置 RMSE 和 **78.0% / 76.7% / 81.8%** vIoU，大幅领先 RigidFormer（0.656 / 0.457 / 0.523 m；vIoU 44.7% / 44.2% / 48.9%）、HOPNet（0.578 / 0.524 / 0.560 m；vIoU 29.4% / 26.7% / 27.2%）和 PhysiFormer（位置误差超过 1.65 m、vIoU 低于 4%）。到第 200 和 300 帧时，PhysDuo 在 $s = 1$ 下依然在全部三个数据集上保持最低位置误差与最高 vIoU。
- **物理合理性：** 在 $s = 1$、第 100 帧的 MOVi-A/B/S 上，PhysDuo 的穿透率低至 **0.01% / 0.00% / 0.01%**，动量误差为 **0.0006 / 0.0005 / 0.0004**，较 RigidFormer（0.0066 / 0.0047 / 0.0057）低约一个数量级，较 HOPNet 和 PhysiFormer 低两个数量级。即使滚推至第 400 帧，$s = 1$ 下的穿透率仍维持在 0.01%。
- **多步长一致性：** 在 $s \in \{1, 5, 10\}$ 之间切换时，PhysDuo 的位置精度与 vIoU 保持高度稳定，而 $s = 10$ 仅需 $s = 1$ 十分之一的推理步数（例如 MOVi-A 第 100 帧位置 RMSE 分别为 0.271、0.237、0.233 m，vIoU 为 78.0%、79.4%、79.2%）。在 `Pair` 本身测试集上（表 2），RigidFormer 在第 200–300 帧的位置和姿态 RMSE 略低，但 PhysDuo 持续保持更低的穿透率（0.00–0.02% 对比 0.11–1.21%）与动量误差，且迁移到多物体 MOVi 场景时几何优势迅速拉开。
- **分布内 MOVi 直接训练对比（附录表 C）：** 当各方法直接在 MOVi 训练集上训练接触模型时，PhysDuo 在第 100 帧的所有数据集与步幅下仍取得最高 vIoU，并在 $s = 1$ 的全部时间区间保持最低穿透率与动量误差；RigidFormer 在后期帧（200–400）更贴近真值坐标，但伴随更高的物体穿透和动量违背。
- **极端零样本规模扩展：** 无需任何额外训练，仅用 `Single` 与 `Pair` 训练的权重即可仿真小球撞击积木墙与多米诺阵列，规模覆盖 **46**（不同撞击球质量）、**119**、**361** 乃至 **1,219 个刚体**，准确呈现不同质量与初速度引发的连锁坍塌动力学。
- **关键消融实验（$s = 10$，表 3 与附录表 A）：**
  - *自运动模型（`Single`，第 200 帧）：* 去掉旋转一致性损失 $\mathcal{L}_{\text{cons}}$ 导致最大退化（vIoU 从 58.4% 降至 43.1%，位置 RMSE 从 0.064 升至 0.143 m）；去掉 $\mathcal{L}_R$ 使 vIoU 降至 47.7%；去掉锚点聚合（`w/o anchors`）使 vIoU 跌至 34.4%。$K = 4$ 锚点与 $H = 8$ 历史长度在长程展开中优于 $K = 8$ 及 $H \in \{2, 4, 16\}$。
  - *成对接触模型（`Pair`，第 100 → 200 帧）：* 移除 $g_\phi$ 使位置 RMSE 从 0.156 升至 0.497 m（第 200 帧从 0.607 升至 2.208 m）；移除接触门控 $\gamma_{ij}$ 使第 100 帧位置误差翻倍以上（0.156 → 0.356 m，vIoU 57.4% → 35.0%）；去掉角速度残差 $\Delta \omega_o^{ij}$ 或门控监督 $\mathcal{L}_{\text{gate}}$ 均使第 100 帧 vIoU 跌破 40%（39.2% 与 38.3%）；去掉碰撞感知修正使第 100/200 帧 vIoU 分别降至 54.9% 与 16.5%。

## 优势与局限

PhysDuo 的最大优势在于模型结构与刚体物理规律高度对齐。通过将动力学拆分为冻结的单体流匹配模型与动量约束、门控控制的成对接触模型，系统摆脱了多物体训练数据的组合爆炸，同时借助 Anchor–Kabsch 重建严格保持刚体几何。论文在轨迹误差之外引入无真值依赖的穿透率与动量误差指标，也点明了生成式物理仿真评估的关键维度：即便多步轨迹因混沌敏感性与单条真值略有分叉，其运动本身依然可以保持高度物理自洽。

该框架目前仍有几项明确局限。首先，建模对象仅限刚体，尚未涵盖柔体形变或关节链条物体。其次，连续碰撞检测与碰撞先后排序依然依赖显式碰撞网格，整个管线属于“学习动力学 + 经典几何碰撞查询”的混合设计。再次，长程展开中的旋转漂移依然明显（第 300–400 帧姿态误差普遍超过 $100^\circ$），且在密集堆叠或同时多点接触场景下，顺序逐对更新会引入交互顺序敏感性。此外，当分布内多物体训练数据充足时，端到端多物体模型（如 RigidFormer）在后期帧的真值轨迹拟合上仍有优势，只是以牺牲穿透率和动量守恒为代价。

## 启发与思考

PhysDuo 为构建可扩展的物理世界模型提供了一条清晰路线：用时间步条件化的生成原语承担平滑的自由空间动力学，将非光滑接触突变隔离进带守恒投影和门控的成对残差模块，再由轻量级几何碰撞排序负责任意规模的组合推理。对于机器人操作与具身仿真而言，这种“物理原语与场景物体数解耦”的范式意味着数据采集可以集中投入到高质量的单体与双体接触覆盖（例如丰富的几何形状、摩擦与质量比），从而以可控数据成本获得面向杂乱多物体环境的零样本泛化能力。

</div>

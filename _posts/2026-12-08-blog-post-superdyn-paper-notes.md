---
title: "[Paper Notes] SuperDyn: Preserving Thin Structures in Superquadric Decompositions of Deforming Objects"
date: 2026-12-08
permalink: /posts/2026/12/superdyn-paper-notes/
excerpt: "SuperDyn adapts feed-forward superquadric decomposition networks (SuperFlex and SuperDec) to deforming obstacles without adding network components—combining interior-weighted occupancy supervision, region-balanced input sampling, a 32-primitive budget without sparsity penalty, and single-keyframe Kabsch rigid propagation—roughly doubling Thin-Structure Recall (0.90 vs. 0.44) and lifting ST-RRT* planning success to 95.1% at 8–56x less storage than convex decomposition."
tags:
  - Paper Notes
  - Superquadrics
  - 3D Shape Decomposition
  - Collision Proxies
  - Motion Planning
  - Navigation
  - 3D Vision
  - Simulation
---

<div data-lang="en" markdown="1">

## TL;DR

Collision proxies for deforming obstacles such as animals and humans must be compact, fast to build, temporally consistent, and faithful to **thin parts** (limbs, tails, ears, tusks) that move fastest and sweep the most free space. Approximate convex decomposition (**CoACD**, **V-HACD**, **Thul et al.**) captures thin parts reliably yet costs seconds to minutes per frame and orders of magnitude more storage; rig-based **Skinning Capsules** still miss extremities; and feed-forward superquadric networks (**SuperDec**, **SuperFlex**) decompose frames independently while systematically dropping thin structures—a failure that volumetric IoU barely registers. Across 2,211 space–time RRT\* planning scenarios, **54%–86%** of first collisions on invalid paths happen in thin regions that occupy only **~19%** of the object surface.

**SuperDyn** introduces both a diagnostic metric (**Thin-Structure Recall, TSR**) and a general, architecture-agnostic recipe that adapts existing feed-forward superquadric networks (**SuperFlex** and **SuperDec**) to deforming objects without adding network modules. It fixes the three causes of missed thin parts via **interior-weighted occupancy supervision**, **region-balanced input sampling**, and an expanded **32-primitive budget without sparsity regularization**, then decomposes a single keyframe (optionally refined once with 400-step TTO) and propagates each primitive rigidly across the sequence via closed-form **Kabsch alignment**. On **DeformingThings4D (DT4D)** and zero-shot **Objaverse**, SuperDyn roughly doubles TSR over SuperFlex (**0.90 vs. 0.44** on DT4D; **0.91 vs. 0.43** on Objaverse). In dynamic obstacle planning, SuperDyn reaches **94.8% (feed-forward)** and **95.1% (+TTO)** success—well ahead of the best primitive baseline (**83.7%**) and rig-driven capsules (**87.1%**), lifting SuperDec from **70.6% to 93.8%**, cutting thin-region collisions by **~4×**, and matching convex decomposition at **8–56× less storage** and **>5× faster construction**.

## Paper and reading version

**SuperDyn: Preserving Thin Structures in Superquadric Decompositions of Deforming Objects**, by Nir Tevet (Technion) and Yoni Kasten (Technion; NVIDIA Research). These notes cover **arXiv:2611.39972v1**, submitted November 29, 2026. [arXiv abstract](https://arxiv.org/abs/2611.39972v1) · [PDF](https://arxiv.org/pdf/2611.39972v1) · [HTML](https://arxiv.org/html/2611.39972v1) · [Project page](https://superdyn.github.io/)

## Motivation: why IoU misses the collisions that break planning

Standard 3D shape abstraction benchmarks prioritize volumetric IoU and Chamfer distance, where omitting a thin tusk or tail shifts the score by only a couple of points. In collision checking around dynamic obstacles, that omission is catastrophic: a planner treats uncovered space as free and routes directly through sweeping limbs or tails.

To quantify thin-part coverage directly, the authors define **Thin-Structure Recall (TSR)** using 3D morphological opening on a 256-voxel grid. Given the ground-truth solid $G$, predicted primitive union $P$, and a structuring ball $B_r$ of radius $r = 0.01D$ (where $D$ is the bounding-box diagonal, isolating parts thinner than ~2% of object size), the thin-structure region $T_r$, its recall $\text{TSR}_r$, and the accompanying **excess volume** ratio are:

$$
T_r = G \setminus (G \circ B_r), \qquad \text{TSR}_r = \frac{|T_r \cap P|}{|T_r|}, \qquad \text{ExcessVol./GT} = \frac{|P \setminus G|}{|G|}.
$$

Always pairing TSR with excess volume prevents trivial inflation (a bounding box scores $\text{TSR}=1$). Across all evaluated methods and ablations on DT4D, **TSR correlates strongly with motion-planning success (Pearson $r = 0.96$; $r = 0.95$–$0.99$ across $\rho \in \{0.005, 0.01, 0.02\}$)**, whereas **IoU correlates only moderately ($r = 0.49$)**. Within-method logistic regression over 24,095 single-obstacle paths confirms that each 10-point drop in TSR multiplies GT-collision odds by **1.26×** (95% CI 1.11–1.42) even after controlling for method, room, IoU, and excess volume.

```mermaid
flowchart TD
    A["Deforming Mesh Sequence (Keyframe i + Target Frames j)"] --> B["Region-Balanced Sampling: 32 FPS Anchors -> Equal 128 pts/region (N=4,096)"]
    B --> C["Feed-Forward Superquadric Net (SuperFlex or SuperDec, K=32 tokens, no L_SPS)"]
    D["Training / TTO Supervision: 75% Outside + 12.5% Near-Surface Inside + 12.5% Interior Queries"] --> C
    C --> E["Keyframe Primitives theta_k (scale, shape, taper, bend, pose, existence) + Assignments A"]
    E --> F["Optional Single-Keyframe TTO (400 Adam steps, fixed weights & assignments)"]
    F --> G["Per-Primitive Rigid Propagation: Kabsch Alignment (Delta_R, Delta_t) from Keyframe i -> Frame j"]
    G --> H["Temporally Consistent Dynamic Collision Proxy (fixed primitive shapes & IDs, ~54 KiB/clip)"]
```

## Core method

### 1. Fixing the three causes of missed thin parts

Feed-forward superquadric networks (SuperFlex with tapering $\tau$ and bending $\beta$; SuperDec with undeformed superquadrics) predict $K$ candidate primitives $\theta_k = (s_k, \epsilon_k, \tau_k, \beta_k, R_k, t_k, e_k)$ and a soft point-to-primitive assignment matrix $A \in \mathbb{R}^{N\times K}$. Thin structures disappear because they receive too few input points, too few volumetric loss queries, and too few primitives. SuperDyn corrects each bottleneck without modifying network architecture:

- **Region-balanced input sampling:** Global FPS distributes points uniformly over surface area, starving narrow appendages. SuperDyn selects $L = 32$ anchor vertices via FPS, partitions vertices by nearest anchor, and draws $N/L = 128$ points uniformly per region ($N = 4,096$). Smaller-area thin regions receive higher point density during both training and inference, which is decisive for keeping thin parts covered under test-time optimization (TTO).
- **Interior-weighted occupancy supervision:** Uniform unit-cube occupancy queries in SuperFlex rarely hit slender limbs. SuperDyn draws **75%** of occupancy queries outside the mesh, **12.5%** inside near the surface, and **12.5%** across the interior (4,096 queries per training step; 100,000 fixed queries during TTO). For networks trained without occupancy loss (SuperDec), fine-tuning applies the SuperFlex loss with these queries.
- **Expanded primitive budget without sparsity penalty:** Part queries are doubled from **16 to 32** by appending sinusoidal positional encodings for indices 16–31 (preserving all pretrained ShapeNet/DT4D weights), and the sparsity regularizer $\mathcal{L}_{\text{SPS}}$ is removed so primitives stay available for extremities while existence scores ($e_k > 0.5$) still prune unused candidates.

Models fine-tune on DT4D for 350k Adam steps (batch size 16, $\text{lr} = 3\times 10^{-5}$ halved at 230k and 270k, random yaw augmentation). When TTO is enabled (`SuperDyn+TTO`), refinement runs **once per sequence** on the keyframe for **400 Adam steps** (capturing 95.4% of 1,000-step keyframe IoU gain and 100% of clip-averaged IoU) while keeping network weights and point-to-part assignments fixed.

### 2. Single-keyframe temporally consistent rigid propagation

Independent per-frame decomposition causes primitive IDs, counts, and shapes to flicker across frames. SuperDyn decomposes a single keyframe $i$, hard-assigns each surface point $n$ to $\hat{k}_n = \arg\max_k A_{nk}$ (defining $I_k = \{n : \hat{k}_n = k\}$), tracks each sampled surface point across frames via fixed triangle barycentric coordinates, and computes a closed-form **Kabsch rigid transform** directly from keyframe $i$ to every target frame $j$:

$$
(\Delta R_k^{i\to j}, \Delta t_k^{i\to j}) = \arg\min_{R \in SO(3),\, t \in \mathbb{R}^3} \sum_{n \in I_k} \big\| R x_n^{(i)} + t - x_n^{(j)} \big\|_2^2,
$$

updating each primitive's pose via $R_k^{(j)} = \Delta R_k^{i\to j} R_k^{(i)}$ and $t_k^{(j)} = \Delta R_k^{i\to j} t_k^{(i)} + \Delta t_k^{i\to j}$ while keeping $(s_k, \epsilon_k, \tau_k, \beta_k)$ constant. Because every frame aligns directly to the keyframe, sequential drift never accumulates. When correspondences are corrupted or unavailable (Sec. S15), replacing standard Kabsch with **Huber-weighted IRLS** ($\delta = 0.01D$, 12 iterations) withstands extreme outliers, and **per-primitive point-to-plane ICP** eliminates correspondence requirements altogether.

## Experiments and main results

### 1. Geometric reconstruction on DT4D and zero-shot Objaverse (Tables 1 & S6)

Training uses 56 DT4D characters (1,660 clips); evaluation uses 44 unseen DT4D characters (200 clips, 9,981 frames) and zero-shot transfer to 100 animated Objaverse characters (99 valid for SuperDyn; 1 Velociraptor clip had an FPS region with <128 points). Hausdorff distances are in $10^{-2}D$; size and build time are amortized per frame:

| Method | DT4D $\text{TSR}_{0.01}$ ↑ | DT4D Exc. (%) ↓ | DT4D HD ↓ | Objaverse $\text{TSR}_{0.01}$ ↑ | Objaverse Exc. (%) ↓ | Size (KiB/f) ↓ | Time (ms/f) ↓ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SuperDyn (feed-forward)** | **0.90** | 54.29 | **7.03** | **0.91** | 201.47 | 1.55 | **1.76** |
| **SuperDyn (SuperDec)** | 0.87 | 65.39 | 7.24 | 0.89 | 236.03 | 1.52 | 1.79 |
| SuperFlex (fine-tuned) | 0.44 | 30.87 | 8.82 | 0.43 | 116.15 | 1.77 | 803.30 |
| SuperDec | 0.29 | 23.83 | 9.34 | 0.33 | 106.85 | 1.77 | 11.00 |
| **SuperDyn + TTO** | **0.89** | 24.18 | **6.65** | 0.84 | **65.31** | **1.55** | 203.61 |
| **SuperDyn (SuperDec) + TTO** | 0.87 | 28.61 | 6.67 | 0.82 | 92.63 | 1.52 | 76.50 |
| SuperFlex + TTO | 0.51 | **14.71** | 8.10 | 0.54 | 69.81 | 1.77 | 3,660 |
| Skinning Capsules ($K=32$) | 0.63 | 44.93 | 11.25 | 0.61 | 225.79 | 2.95 | 23,400 |
| V-HACD (16) | 0.86 | 23.26 | 7.04 | 0.88 | 99.94 | 24.67 | 1,580 |
| Thul et al. (32) | **0.99** | 27.27 | 6.60 | **1.00** | 96.28 | 164.66 | 6,590 |
| CoACD (16) | **0.99** | 37.99 | 7.98 | **1.00** | 141.16 | 187.58 | 99,300 |

Dilating `SuperFlex+Kabsch+TTO` to match SuperDyn's exact excess volume yields only **~0.72 TSR** (and **~0.52** at SuperDyn+TTO's excess volume) vs. **0.90 / 0.89** for SuperDyn (Fig. 4), proving the gain comes from genuine thin-part allocation. On out-of-domain Objaverse, feed-forward excess volume jumps across all learned methods (201% for SuperDyn; 116% for SuperFlex), and keyframe TTO becomes essential: `SuperDyn+TTO` cuts excess volume to **65.31%** (below SuperFlex+TTO's 69.81%) while achieving the **lowest Hausdorff distance of any method (5.78; $\text{HD}_{\text{GT}\to p}=3.96$)**—including CoACD and Thul et al.—at **59–101× less storage** and **73.9 ms/frame** (vs. 20–93 s/frame).

### 2. Robot motion planning around deforming obstacles (Table 2)

Evaluated with OMPL **ST-RRT\*** for a 0.25 m spherical robot (max 3 m/s) across four synthetic rooms with 1–2 animated DT4D obstacles (737 valid room–clip pairs × 3 seeds = **2,211 scenarios/method**), validated offline against linearly interpolated ground-truth meshes:

| Method | Success (%) ↑ | Storage (KiB/seq) ↓ | Invalid GT ↓ | Thin Contacts ↓ |
| --- | ---: | ---: | ---: | ---: |
| **SuperDyn (feed-forward)** | **94.80** | 54.06 | **84** | 69 |
| **SuperDyn (SuperDec)** | 93.80 | 53.91 | 86 | 72 |
| SuperDec | 70.60 | 34.25 | 633 | 356 |
| SQ | 78.38 | 26.93 | 399 | 273 |
| **SuperDyn + TTO** | **95.07** | 54.06 | 84 | 66 |
| **SuperDyn (SuperDec) + TTO** | 94.93 | 53.91 | 86 | 63 |
| SuperDyn (16 tokens, +TTO) | 94.08 | **27.90** | 95 | 75 |
| SuperFlex + TTO | 83.72 | 38.45 | 355 | 284 |
| Skinning Capsules (32) | 87.06 | 145.24 | 262 | 194 |
| V-HACD (16 / 32) | 93.08 | 425.86 / 659.13 | 149 | 81 / 83 |
| Thul et al. (16 / 32) | 95.30 / 95.34 | 1,803 / 2,634 | 83 / 87 | 58 / 60 |
| CoACD (8 / 16) | **97.38 / 97.47** | 2,070 / 3,037 | **35 / 44** | **30 / 33** |

SuperDyn beats every primitive baseline by **+11.4 pp** (95.1% vs. 83.7%), cuts thin-region collisions by **~4×** (66–69 vs. 284), outperforms rig-driven Skinning Capsules (**87.1%**) and V-HACD (**93.1%**), and matches Thul et al. (**95.3%**) at **33–49× less storage**. Inflating `SuperFlex+TTO` with an oracle uniform safety margin peaks at just **91.5%** (at 5 cm, Sec. S14), because uniform dilation enlarges already-covered torsos and blocks passages while leaving missed extremities exposed.

### 3. Cumulative ablations and correspondence robustness (Tables 3 & S12)

- **Component complementarity (Table 3):** Expanding SuperFlex+Kabsch to 32 tokens without $\mathcal{L}_{\text{SPS}}$ lifts feed-forward TSR from **0.44 → 0.70**, yet TTO collapses it back to **0.52** (despite achieving the highest IoU of **0.85** and lowest excess volume of 7.2%, planning drops to **86.5%**). Adding **interior-weighted occupancy queries** boosts feed-forward TSR to **0.90** (TTO **0.80**), and adding **region-balanced sampling** preserves TSR through TTO at **0.89** (**95.1%** planning)—whereas region-balanced sampling alone without interior queries stalls at **0.56** after TTO. Even at the original **16-token budget**, SuperDyn reaches **0.87 TSR (+TTO)** and **94.1% planning success** at half the storage (**27.9 KiB**).
- **Correspondence noise & ICP fallback (Sec. S15, Table S12):** Independent Gaussian jitter and 5% RMS independent drift barely move planning success (93.2%). Under **40% random surface outliers**, raw Kabsch collapses from 94.8% to **54.1%**, whereas **Huber-weighted IRLS** holds **92.5%** (TSR 0.86, cutting thin-primitive rotation error from $71^\circ$ to $6.5^\circ$). Under **spatially correlated drift** ($\ell = 5\% D$, 5% RMS—coherent limb shifts that cannot average out), TSR drops to 0.62 and planning to **86.2%**. Removing correspondences completely via **per-primitive Huber point-to-plane ICP** preserves **0.80 TSR** and **87.5%** planning success (~2.1 s/frame unoptimized single-core CPU), with failures concentrated on fast dance clips.

## Strengths and limitations

**Strengths.** SuperDyn identifies an overlooked failure mode in learned 3D collision proxies, backs it with a clear geometric metric (TSR) strongly predictive of downstream planning ($r=0.96$ vs. $0.49$ for IoU), and solves it with minimal, architecture-free training and sampling changes that transfer cleanly from SuperFlex to SuperDec. The supplementary analysis—testing matched-excess dilation, oracle safety margins, correlated correspondence drift, and correspondence-free ICP—is unusually thorough and honest.

**Limitations.** First, rigid propagation assumes clean point correspondences; coherent limb-level tracking drift ($\ell = 5\% D$) degrades TSR sharply (0.91 → 0.62), and correspondence-free ICP drops accuracy on fast motions while adding ~2 s/frame CPU cost. Second, **single-keyframe decomposition** misses parts occluded or touching the torso in frame 0 (e.g., hands pressed against the body or folded wings that open later get bound to torso primitives and detach uncovered). Third, fixed-shape rigid primitives struggle with **strongly bending bodies** (worms) and **broad paper-thin sheets** (butterfly wings accumulate persistent excess volume). Fourth, feed-forward excess volume is elevated—especially under domain shift (201% on Objaverse)—requiring keyframe TTO in tight passages, and planning evaluation is currently limited to 2D planar navigation of a spherical robot around known obstacle animations.

## Takeaways for research and practice

1. **Stop trusting volumetric IoU alone for collision proxies.** A model that maximizes IoU (0.85) and tight fit (7.2% excess volume) still failed 13.5% of planning runs by dropping thin limbs; always evaluate **Thin-Structure Recall** alongside excess volume.
2. **Uniform safety margins fail to substitute for thin-part coverage.** Padding an incomplete proxy widens covered bulk and closes narrow corridors long before it rescues a missing tail or arm.
3. **Pair interior-weighted occupancy queries with region-balanced point sampling.** Interior queries teach feed-forward networks to allocate primitives to thin parts; region-balanced sampling ensures test-time refinement preserves them instead of shrinking onto the torso.
4. **Use Huber-weighted Kabsch by default for real-world trackers.** Replacing least-squares Kabsch with 12-step Huber IRLS costs almost nothing on clean data while preserving >92% planning success even under 40% outlier correspondences.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

面向动物、人体等形变障碍物的物理仿真与机器人运动规划，需要同时满足紧凑存储、快速构建、时序一致以及**忠实覆盖细长薄结构**（四肢、尾巴、耳朵、象牙等——它们往往运动最快、扫过最多自由空间）的碰撞代理（collision proxy）。近似凸分解（**CoACD**、**V-HACD**、**Thul et al.**）覆盖率高，但构建耗时达秒至分钟级且存储体积大 8–56 倍；绑定骨骼的 **Skinning Capsules** 仍会漏掉大量末端细部；而前馈超二次曲面分解网络（**SuperDec**、**SuperFlex**）虽轻量快速，却逐帧独立预测且系统性遗漏薄结构——常规体积 IoU 几乎察觉不到这一缺陷。在 2,211 组时空 RRT\* 规划场景中，无效路径首次碰撞有 **54%–86%** 落在仅占物体表面积 **约 19%** 的薄结构区域。

**SuperDyn** 提出专门衡量薄结构覆盖率的指标 **Thin-Structure Recall（TSR）**，并给出一种**不增加任何网络组件**的通用改造方案，可直接适配 **SuperFlex** 与 **SuperDec** 等前馈超二次曲面网络。它针对薄结构漏检的三重根源分别引入**内部加权占据监督**、**区域均衡输入采样**以及**去掉稀疏惩罚的 32 基元预算**，随后仅对单个关键帧做分解（可选一次性 400 步关键帧 TTO 微调），并基于点对应关系用闭式 **Kabsch 刚体对齐**将每个基元刚性传播至整个序列。在 **DeformingThings4D（DT4D）** 与零样本 **Objaverse** 上，SuperDyn 将 TSR 相对 SuperFlex 近似翻倍（DT4D **0.90 vs. 0.44**，Objaverse **0.91 vs. 0.43**）；在动态障碍物规划中达到 **94.8%（纯前馈）** 与 **95.1%（+TTO）** 成功率，大幅领先最佳基元基线（**83.7%**）和骨骼胶囊（**87.1%**），将 SuperDec 从 **70.6% 提升至 93.8%**，薄区碰撞减少约 **4 倍**，在存储缩小 **8–56 倍**、构建提速 **5 倍以上**的前提下追平近似凸分解。

## 论文与阅读版本

**SuperDyn: Preserving Thin Structures in Superquadric Decompositions of Deforming Objects**，作者为 Nir Tevet（以色列理工学院 Technion）与 Yoni Kasten（Technion；NVIDIA Research）。本笔记基于 2026 年 11 月 29 日提交的 **arXiv:2611.39972v1**。[arXiv 摘要](https://arxiv.org/abs/2611.39972v1) · [PDF](https://arxiv.org/pdf/2611.39972v1) · [HTML](https://arxiv.org/html/2611.39972v1) · [项目主页](https://superdyn.github.io/)

## 动机：为什么体积 IoU 掩盖了致命的规划碰撞

传统三维形状抽象主要看体积 IoU 与 Chamfer 距离，漏掉一根细长尾巴或象牙对整体体积占比影响微乎其微。但在动态避障规划中，规划器会把代理漏盖的区域当作可通行空间，直接规划出穿过摆动肢体或象牙的碰撞路径。

为了直接量化薄结构覆盖率，作者在 256 体素网格上借助三维形态学开运算定义 **Thin-Structure Recall（TSR）**。设真值实体为 $G$、预测基元并集为 $P$、结构球 $B_r$ 半径为 $r = 0.01D$（$D$ 为包围盒对角线，筛出厚度小于物体尺寸约 2% 的部件），薄结构区域 $T_r$、召回率 $\text{TSR}_r$ 及配套的**多余体积比（Excess Volume）**定义为：

$$
T_r = G \setminus (G \circ B_r), \qquad \text{TSR}_r = \frac{|T_r \cap P|}{|T_r|}, \qquad \text{ExcessVol./GT} = \frac{|P \setminus G|}{|G|}.
$$

将 TSR 与多余体积并列报告可避免通过盲目膨胀刷分。在 DT4D 全部对比方法与消融变体上，**TSR 与规划成功率高度强相关（Pearson $r = 0.96$；$\rho \in \{0.005, 0.01, 0.02\}$ 下 $r = 0.95$–$0.99$）**，而 **IoU 仅呈中等相关（$r = 0.49$）**。对 24,095 条单障碍物路径做的组内逻辑回归表明，在控制方法、房间、IoU 与多余体积后，TSR 每下降 10 个百分点，真实碰撞几率仍上升 **1.26 倍**（95% CI 1.11–1.42）。

```mermaid
flowchart TD
    A["形变网格序列（关键帧 i + 目标帧 j）"] --> B["区域均衡采样：32 个 FPS 锚点 -> 每区等量采 128 点（共 N=4,096）"]
    B --> C["前馈超二次曲面网络（SuperFlex 或 SuperDec，K=32 token，移除 L_SPS）"]
    D["训练 / TTO 占据监督：75% 外部 + 12.5% 近表面内部 + 12.5% 深层内部查询"] --> C
    C --> E["输出关键帧基元参数 theta_k（尺度、形状、锥化、弯曲、位姿、存在度）与点归属矩阵 A"]
    E --> F["可选单关键帧 TTO 微调（400 步 Adam，固定网络权重与点归属）"]
    F --> G["逐基元刚体传播：由关键帧 i 到目标帧 j 闭式 Kabsch 对齐 (Delta_R, Delta_t)"]
    G --> H["时序一致动态碰撞代理（固定基元形状与 ID，约 54 KiB/序列）"]
```

## 核心方法

### 1. 针对薄结构漏检三重根源的无改架构方案

前馈超二次曲面网络（带锥化 $\tau$ 与弯曲 $\beta$ 的 SuperFlex，以及无局部形变的 SuperDec）输出 $K$ 个候选基元 $\theta_k = (s_k, \epsilon_k, \tau_k, \beta_k, R_k, t_k, e_k)$ 与软归属矩阵 $A \in \mathbb{R}^{N\times K}$。薄结构容易丢失，源于输入点数少、体积查询点少、可用基元少。SuperDyn 在不改动网络结构的前提下逐一修复：

- **区域均衡输入采样（Region-balanced sampling）：** 全局 FPS 按表面积均匀布点，细部极易采样不足。SuperDyn 先用 FPS 在关键帧选出 $L = 32$ 个锚点将网格分区，再从每个区域均匀抽取 $N/L = 128$ 个点（共 $N = 4,096$）。面积小的薄结构区域因此获得更高点密度，这在推理期测试时优化（TTO）中对守住薄结构起决定性作用。
- **内部加权占据监督（Interior-weighted occupancy supervision）：** SuperFlex 在单位立方体均匀采占据查询点，命中细肢的概率极低。SuperDyn 改为 **75%** 采在物体外部、**12.5%** 采在物体内部近表面、**12.5%** 采在物体深层内部（训练每样本 4,096 点；TTO 固定 10 万点），强制网络覆盖薄区。对于原本无占据损失的 SuperDec，微调时直接接入带该采样的 SuperFlex 损失函数。
- **扩大基元预算并移除稀疏惩罚：** 沿用正弦位置编码为第 16–31 号 part token 扩容，将基元槽位从 **16 翻倍至 32**（完整保留预训练权重），同时移除偏向少量基元的稀疏项 $\mathcal{L}_{\text{SPS}}$，仅靠存在分数（$e_k > 0.5$）关断多余基元。

训练在 DT4D 上运行 35 万步 Adam（批大小 16，学习率 $3\times 10^{-5}$ 在 23 万与 27 万步减半，加随机偏航增强）。启用 `SuperDyn+TTO` 时仅对关键帧执行一次 **400 步 Adam**（达到 1,000 步关键帧 IoU 增益的 95.4% 及全序列均值 IoU 的 100%），网络权重与点归属保持冻结。

### 2. 单关键帧分解与闭式 Kabsch 时序刚体传播

逐帧独立分解会导致基元编号、数量和形状剧烈抖动。SuperDyn 仅分解关键帧 $i$，按 $\hat{k}_n = \arg\max_k A_{nk}$ 确定每个基元覆盖的点集 $I_k = \{n : \hat{k}_n = k\}$，利用固定三角重心坐标追踪各采样点在目标帧 $j$ 的位置，对每个基元直接从关键帧 $i$ 到帧 $j$ 求解闭式 **Kabsch 刚体变换**：

$$
(\Delta R_k^{i\to j}, \Delta t_k^{i\to j}) = \arg\min_{R \in SO(3),\, t \in \mathbb{R}^3} \sum_{n \in I_k} \big\| R x_n^{(i)} + t - x_n^{(j)} \big\|_2^2,
$$

按 $R_k^{(j)} = \Delta R_k^{i\to j} R_k^{(i)}$、$t_k^{(j)} = \Delta R_k^{i\to j} t_k^{(i)} + \Delta t_k^{i\to j}$ 更新基元位姿，同时锁定尺度、形状指数、锥化与弯曲参数。由于每帧都直接对齐关键帧，误差不会沿时间轴累积。若真实场景中点对应含噪或缺失（附录 S15），可替换为 **Huber 加权 IRLS**（$\delta=0.01D$，12 轮迭代）抵抗外点，或采用无对应关系的**逐基元点对面 ICP**。

## 实验与核心结果

### 1. DT4D 重建与 Objaverse 零样本泛化（Tables 1 与 S6）

训练使用 DT4D 的 56 个角色（1,660 段序列）；测试使用完全未见的 44 个 DT4D 角色（200 段，9,981 帧）及 100 个 Objaverse 动画角色做零样本评测（SuperDyn 有效 99/100，1 例迅猛龙因某 FPS 邻域不足 128 点失败）。Hausdorff 距离单位为 $10^{-2}D$，体积与耗时均摊到单帧：

| 方法 | DT4D $\text{TSR}_{0.01}$ ↑ | DT4D 多余体积 (%) ↓ | DT4D HD ↓ | Objaverse $\text{TSR}_{0.01}$ ↑ | Objaverse 多余体积 (%) ↓ | 存储 (KiB/帧) ↓ | 耗时 (ms/帧) ↓ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SuperDyn（纯前馈）** | **0.90** | 54.29 | **7.03** | **0.91** | 201.47 | 1.55 | **1.76** |
| **SuperDyn（SuperDec）** | 0.87 | 65.39 | 7.24 | 0.89 | 236.03 | 1.52 | 1.79 |
| SuperFlex（微调版） | 0.44 | 30.87 | 8.82 | 0.43 | 116.15 | 1.77 | 803.30 |
| SuperDec | 0.29 | 23.83 | 9.34 | 0.33 | 106.85 | 1.77 | 11.00 |
| **SuperDyn + TTO** | **0.89** | 24.18 | **6.65** | 0.84 | **65.31** | **1.55** | 203.61 |
| **SuperDyn（SuperDec）+ TTO** | 0.87 | 28.61 | 6.67 | 0.82 | 92.63 | 1.52 | 76.50 |
| SuperFlex + TTO | 0.51 | **14.71** | 8.10 | 0.54 | 69.81 | 1.77 | 3,660 |
| Skinning Capsules ($K=32$) | 0.63 | 44.93 | 11.25 | 0.61 | 225.79 | 2.95 | 23,400 |
| V-HACD (16) | 0.86 | 23.26 | 7.04 | 0.88 | 99.94 | 24.67 | 1,580 |
| Thul et al. (32) | **0.99** | 27.27 | 6.60 | **1.00** | 96.28 | 164.66 | 6,590 |
| CoACD (16) | **0.99** | 37.99 | 7.98 | **1.00** | 141.16 | 187.58 | 99,300 |

即使将 `SuperFlex+Kabsch+TTO` 逐步膨胀至与 SuperDyn 相同的多余体积，其 TSR 也只能到 **~0.72**（对齐 SuperDyn+TTO 多余体积时仅 **~0.52**），远低于 SuperDyn 的 **0.90 / 0.89**（Fig. 4），证明收益来自真正的薄结构分配。在跨分布 Objaverse 上，所有纯前馈方法的多余体积都会膨胀（SuperDyn 升至 201%，SuperFlex 升至 116%），此时关键帧 TTO 尤为关键：`SuperDyn+TTO` 将多余体积压回 **65.31%**（低于 SuperFlex+TTO 的 69.81%），并以 **5.78** 取得**全场最低 Hausdorff 距离**（$\text{HD}_{\text{GT}\to p}=3.96$，优于 CoACD 与 Thul et al.），存储缩减 **59–101 倍**，单帧构建仅需 **73.9 ms**（凸分解需 20–93 秒）。

### 2. 形变障碍物环境中的机器人运动规划（Table 2）

在 4 个合成房间（含 1–2 个 DT4D 动态障碍物，共 737 组有效配对 × 3 种子 = **2,211 组场景/方法**）中，使用 OMPL **ST-RRT\*** 为半径 0.25 m、限速 3 m/s 的平面球形机器人规划路径，并与线性插值后的原始网格离线核验碰撞：

| 方法 | 规划成功率 (%) ↑ | 序列存储 (KiB) ↓ | 真实碰撞路径数 ↓ | 薄区首碰次数 ↓ |
| --- | ---: | ---: | ---: | ---: |
| **SuperDyn（纯前馈）** | **94.80** | 54.06 | **84** | 69 |
| **SuperDyn（SuperDec）** | 93.80 | 53.91 | 86 | 72 |
| SuperDec | 70.60 | 34.25 | 633 | 356 |
| SQ | 78.38 | 26.93 | 399 | 273 |
| **SuperDyn + TTO** | **95.07** | 54.06 | 84 | 66 |
| **SuperDyn（SuperDec）+ TTO** | 94.93 | 53.91 | 86 | 63 |
| SuperDyn（16 token，+TTO） | 94.08 | **27.90** | 95 | 75 |
| SuperFlex + TTO | 83.72 | 38.45 | 355 | 284 |
| Skinning Capsules (32) | 87.06 | 145.24 | 262 | 194 |
| V-HACD (16 / 32) | 93.08 | 425.86 / 659.13 | 149 | 81 / 83 |
| Thul et al. (16 / 32) | 95.30 / 95.34 | 1,803 / 2,634 | 83 / 87 | 58 / 60 |
| CoACD (8 / 16) | **97.38 / 97.47** | 2,070 / 3,037 | **35 / 44** | **30 / 33** |

SuperDyn 超越所有基元基线 **+11.4 pp**（95.1% vs. 83.7%），将薄区首碰减少约 **4 倍**（66–69 vs. 284），同时领先骨骼胶囊（**87.1%**）与 V-HACD（**93.1%**），以 **33–49 倍更低存储**追平 Thul et al.（**95.3%**）。若给 `SuperFlex+TTO` 额外加统一安全裕度，在测试集上挑出最优裕度（5 cm）也最高只能到 **91.5%**（附录 S14），因为统一膨胀会先把已覆盖躯干扩胖并堵死通道，却补不上缺失的肢体末端。

### 3. 累积消融与点对应鲁棒性（Tables 3 与 S12）

- **模块互补性（Table 3）：** 在 SuperFlex+Kabsch 上仅扩到 32 token 并删去 $\mathcal{L}_{\text{SPS}}$，前馈 TSR 升至 **0.70**，但 TTO 会把它拉回 **0.52**（尽管其 IoU 达全场最高的 **0.85**、多余体积低至 7.2%，规划成功率却仅 **86.5%**）。叠加上**内部加权占据监督**后，前馈 TSR 跃升至 **0.90**（TTO 为 **0.80**）；再加**区域均衡采样**，TTO 后的 TSR 稳稳守在 **0.89**（规划 **95.1%**）。若只加区域均衡采样而不用内部占据监督，TTO 后仍停留在 **0.56**，印证两者严格互补。即便维持原版 **16 token 预算**，SuperDyn+TTO 仍取得 **0.87 TSR** 与 **94.1% 规划成功率**，且存储减半至 **27.9 KiB**。
- **对应误差与无对应 ICP（附录 S15、Table S12）：** 独立高斯抖动与 5% RMS 独立漂移对规划影响很小（93.2%）。面对 **40% 表面随机外点**，标准 Kabsch 规划成功率从 94.8% 暴跌至 **54.1%**，而 **Huber 加权 IRLS** 保持 **92.5%**（TSR 0.86，最薄三分位基元旋转误差从 $71^\circ$ 压至 $6.5^\circ$）。面对**空间相关漂移**（$\ell = 5\%D$、5% RMS，即整条肢体一致偏移，无法在基元内平均抵消），TSR 降至 0.62、规划降至 **86.2%**。彻底去掉点对应改用**逐基元 Huber 点对面 ICP**，可保留 **0.80 TSR** 与 **87.5%** 规划成功率（未优化单核约 2.1 s/帧），主要丢分集中在快速舞蹈片段。

## 优势与局限

**优势。** SuperDyn 精准点破了学习型碰撞代理在常规重建指标下的盲区，用与下游规划高度相关的 **TSR** 指标（$r=0.96$ vs. IoU $0.49$）将问题定量化，并用零额外网络模块的简洁方案同时赋能 SuperFlex 与 SuperDec。附录中针对等体积膨胀、最优安全裕度、空间相关对应漂移与无对应 ICP 的对照实验非常扎实克制。

**局限。** 第一，刚体传播依赖跨帧点对应；面对整条肢体一致漂移（$\ell = 5\%D$）时 TSR 明显下滑（0.91 → 0.62），无对应 ICP 在高速复杂动作上掉点且单核需 ~2 秒/帧。第二，**单关键帧分解**无法利用后续帧信息：若首帧中手紧贴躯干或翅膀收拢，它们会与躯干共享基元，后续张开时便失去覆盖。第三，固定形状的刚体基元难以贴合**大幅弯曲的软体**（如蠕虫）和**大面积极薄片状物**（如蝴蝶翅膀会残留显著多余体积）。第四，纯前馈版本在跨域场景（如 Objaverse 多余体积 201%）仍偏胖，窄通道场景需启用关键帧 TTO；此外规划基准目前局限于二维平面球形机器人与已知障碍物轨迹。

## 研究与工程实践启示

1. **评估碰撞代理绝不能只看体积 IoU。** 消融中 IoU 最高（0.85）、贴合最紧（多余体积 7.2%）的变体反而因漏掉细长肢体导致规划失败率升至 13.5%；应当把 **Thin-Structure Recall** 与多余体积作为标配联合指标。
2. **统一安全裕度救不了漏检的细长部件。** 盲目外扩不完整代理会先把狭窄通行走廊堵死，远不如在几何表征阶段直接分配基元覆盖末端。
3. **内部加权占据监督与区域均衡采样需要成对使用。** 前者驱动网络把基元分给薄区，后者保证测试时优化阶段不会因为躯干点数占优而把薄区基元缩回主干。
4. **接入真实点追踪或场景流时，默认采用 Huber 加权 Kabsch。** 12 步 Huber IRLS 在干净数据上几乎零损耗，却能在高达 40% 错误对应下将规划成功率守在 92.5%。

</div>

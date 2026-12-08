---
title: "[Paper Notes] DexNDF: Object-Aware Geometric Dexterous Hand Priors"
date: 2026-12-08
permalink: /posts/2026/12/dexndf-paper-notes/
excerpt: "DexNDF learns a lightweight (4.06M, 5.6 ms/call) cross-embodiment, object-aware Riemannian neural distance field over revolute dexterous robot hands on the product torus (S^1)^J—combining score-direction supervision, object-geometry grasp pooling, adaptive tempered geodesic projection (ATGP), and FK-aligned zero-shot adapters to improve denoising, pose generation, grasping, RL imitation, and MPC across six training hands and an unseen Sharpa hand."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - Grasping
  - Neural Distance Fields
  - Representation Learning
  - Cross-Embodiment
  - Imitation Learning
  - Reinforcement Learning
  - Model Predictive Control
  - Simulation
---

<div data-lang="en" markdown="1">

## TL;DR

Reusable hand-pose priors can regularize dexterous grasping, RL imitation, and sampling-based MPC, yet existing priors break down on robotic hands for three reasons: human priors (NRDF, HaNDF) over-parameterize 1-DoF hinge joints as 3-DoF ball-joint quaternions on $(S^3)^J$ and bind to one skeleton; sparse per-object robot demonstrations corrupt naive nearest-neighbor distance targets with false negatives; and diffusion priors (like G-HOP) cost tens of seconds and >17 GB VRAM per query, ruling them out inside parallel RL or MPC loops. **DexNDF** models internal finger articulation across heterogeneous robot hands as a shared, object-conditioned, energy-based Riemannian neural distance field (**4.06M** parameters, **5.6 ms/call**, **182,756 poses/s**, **0.08 GB** VRAM).

DexNDF rests on four tightly linked ideas: (1) **TorusHand**, embedding each 1-DoF revolute joint directly onto the product torus $\mathcal{M}_e = (S^1)^{J_e}$ with closed-form tangent projection, Exp/Log maps, and zero off-axis drift; (2) **object-geometry grasp pooling and hard-negative sampling** using a 64-D DeepSDF shape code $z_O$, paired with **score-direction matching** derived from an Eikonal score identity; (3) **Adaptive Tempered Geodesic Projection (ATGP)**, unifying deterministic denoising ($\beta \to \infty$) and diverse pose generation (finite $\beta$); and (4) **zero-shot transfer** to an unseen hand (Sharpa) by freezing the shared field and training only a lightweight MLP adapter via fingertip forward-kinematics correspondences—requiring zero target-hand interaction data. Across six training hands (**Inspire RH56, Allegro v4, XHand, Shadow**, plus **Inspire F1 / Allegro v5** on HRDexDB) and the unseen **Sharpa** hand, DexNDF cuts unseen-object denoising error by ~4° over HaNDF (**15.3° vs. 19.2°** $d_{\text{NN}}$), boosts **ManipTrans RL imitation** by **+5.20 pp** (57.8% → **63.0%**; **+6.6 pp** zero-shot on Sharpa), raises **SPIDER MPC** tracking by **+6.55 pp** (21.4% → **28.0%**), and lifts **DRO-Grasp / CEDex** grasp hold rates by **+5.70 / +4.20 pp**.

## Paper and reading version

**DexNDF: Object-Aware Geometric Dexterous Hand Priors**, by Zuhao Liu and Tolga Birdal (Imperial College London). These notes cover **arXiv:2612.06306v1**, submitted December 3, 2026. [arXiv abstract](https://arxiv.org/abs/2612.06306v1) · [PDF](https://arxiv.org/pdf/2612.06306v1) · [HTML](https://arxiv.org/html/2612.06306v1) · [Project page](https://circle-group.github.io/research/DexNDF/)

## Motivation: a fast, manifold-native, cross-embodiment hand prior

Robot hands differ sharply in link counts, joint limits, and degrees of freedom (12 DoF on Inspire and XHand, 16 on Allegro, 22 on Shadow), while the subset of plausible finger articulations shifts with object shape. Existing generative priors fall short when embedded inside control loops: VAEs distort joint geometry through nonlinear decoders and require inner-loop optimization to project poses, while 3D diffusion priors like G-HOP need dozens of denoising steps or expensive score distillation (**31.5–309.5 s/call**). Meanwhile, quaternion neural distance fields designed for SMPL/MANO ball joints introduce off-axis rotational drift when applied to 1-DoF hinge actuators.

DexNDF keeps the prior's scope deliberately modular (Sec. S1.2): it models **internal hand articulation** invariant to global wrist pose, supplying a fast single-pass plausibility score and analytic geodesic correction while leaving global wrist placement and physical contact constraints to downstream task rewards, MPC costs, or grasp optimizers.

```mermaid
flowchart TD
    A["Hand Joint Angles theta in [-pi, pi)^J"] --> B["TorusHand Embedding: x_j = [cos(theta_j), sin(theta_j)] on (S^1)^J"]
    B --> C["Embodiment-Specific MLP Adapter A_e -> Latent h_e (RMS-aligned via L_align)"]
    D["3D Object Mesh -> 64-D DeepSDF Code z_O (Linear Projection W z_O)"] --> E["Shared 8-Layer Predictor g_psi(h_e + W z_O) -> Geodesic Distance f_Phi (4.06M params)"]
    C --> E
    F["Training Supervision: Object-Pooled Grasp Set P_K(O) + Hard Negatives -> L_dist + L_dir + L_align"] --> E
    E --> G["Inference via ATGP: Tempered Riemannian Gradient g_beta -> Distance-Scaled Exp Map + Joint Clip"]
    G --> H["Downstream: Denoising / Pose Gen / Grasping (DRO-Grasp, CEDex) / RL (ManipTrans) / MPC (SPIDER)"]
    I["Unseen Hand e' (Sharpa): FK Fingertip Alignment -> Train Adapter A_e' Only (Frozen g_psi)"] --> E
```

## Core method

### 1. TorusHand: minimal Riemannian manifold for revolute robot hands

A mechanical hinge joint rotating by $\theta_j \in [-\pi, \pi)$ about a fixed axis $k_j \in S^2$ generates a 1D subgroup of $SO(3)$ isomorphic to $S^1$. To avoid both scalar wrap-around discontinuities and quaternion off-axis drift, **TorusHand** embeds a $J$-joint hand directly on the flat Clifford $J$-torus $\mathcal{M} = (S^1)^J \subset \mathbb{R}^{2J}$ via $x_j = [\cos\theta_j, \sin\theta_j]^\top$, with unit tangent $\xi_{x_j} = [-\sin\theta_j, \cos\theta_j]^\top$. Every Riemannian operator has a cheap closed-form expression per joint:

$$
\Pi_{x_j}(g_j) = (\xi_{x_j}^\top g_j)\,\xi_{x_j}, \qquad \mathrm{Exp}_{x_j}(v_j) = \cos(\omega_j) x_j + \sin(\omega_j) \xi_{x_j}, \qquad \mathrm{Log}_{x_j}(x'_j) = \mathrm{atan2}(\xi_{x_j}^\top x'_j,\, x_j^\top x'_j)\,\xi_{x_j},
$$

where $\omega_j = \xi_{x_j}^\top v_j$, inducing the intrinsic geodesic distance $d_{\mathcal{M}, p}^p(x, x') = \sum_{j=1}^J \arccos(x_j^\top x'_j)^p$.

### 2. Energy-based distance field, Eikonal score identity, and ATGP

DexNDF predicts the unsigned geodesic distance $f_\Phi(x \mid O, e) = g_\psi(A_e(x) + W z_O)$ to the valid articulation submanifold $\mathcal{S}_e(O) = \{x \in \mathcal{M}_e \mid f_\Phi(x \mid O, e) = 0\}$, where $A_e : \mathcal{M}_e \to \mathbb{R}^D$ is a lightweight embodiment adapter, $z_O \in \mathbb{R}^{64}$ is a DeepSDF object code, and $g_\psi$ is a shared 8-layer conditional MLP (**4.06M** parameters total). Interpreting $f_\Phi$ as an energy on compact $\mathcal{M}_e$ defines the tempered Gibbs–Boltzmann density $p_\beta(x \mid O, e) = Z(\beta, O, e)^{-1}\exp(-\beta f_\Phi(x \mid O, e))$. Outside the cut locus, the exact distance field obeys the **Eikonal Score Identity**:

$$
\|\mathrm{grad}_x f_\Phi(x \mid O, e)\|_x = 1, \qquad \mathrm{grad}_x \log p_\beta(x \mid \cdot) = -\beta\,\mathrm{grad}_x f_\Phi(x \mid \cdot) = \beta\,\frac{\mathrm{Log}_x(x^\star)}{d_{\mathcal{M}_e}(x, x^\star)}.
$$

As $\beta \to \infty$, the tempered measure concentrates onto $\mathcal{S}_e(O)$ (MAP projection); for finite $\beta$, it explores multiple plausible grasp modes. **Adaptive Tempered Geodesic Projection (ATGP)** unifies denoising and generation in one distance-scaled update (followed by per-joint limit clipping):

$$
g_\beta^t = \Pi_{x_t}\!\left(\nabla_x f_\Phi(x_t \mid O, e) + \sqrt{\frac{2}{\beta}}\,\xi_t\right), \qquad x_{t+1} = \mathrm{Exp}_{x_t}\!\big(-\eta_t f_\Phi(x_t \mid O, e)\, g_\beta^t\big), \qquad \xi_t \sim \mathcal{N}(0, I_{2J_e}).
$$

Scaling step size by predicted distance $f_\Phi$ takes bold geodesic moves far from the manifold and damped fine steps near $\mathcal{S}_e(O)$, converging in 100 steps vs. 500 for fixed-step sampling.

### 3. Object-aware pooling, training objectives, and zero-shot adaptation

Single-object manipulation logs observe only a thin slice of feasible grasps $G_O$, causing standard nearest-neighbor supervision to mislabel valid unseen grasps as negatives. DexNDF resolves this by pooling grasps across $O$ and its $K$ nearest neighbors $\mathcal{N}_K(O)$ in DeepSDF latent space ($d_{\text{obj}}(O, O') = \|z_O - z_{O'}\|_2$):

$$
P_K(O) = G_O \cup \bigcup_{O' \in \mathcal{N}_K(O)} G_{O'}, \qquad \mathcal{L}(\Phi) = \mathcal{L}_{\text{dist}}(\Phi) + \gamma \mathcal{L}_{\text{dir}}(\Phi) + \lambda \mathcal{L}_{\text{align}}(\Phi).
$$

- **Distance regression ($\mathcal{L}_{\text{dist}}$):** $L_1$ loss against $d_{\text{NN}}^{\text{Obj}}(x, O) = \min_{x' \in P_K(O)} d_{\mathcal{M}_e}(x, x')$ over on-manifold grasps, wrapped Gaussian tangent perturbations $\mathrm{Exp}_{x_0}(v)$, and **geometry-guided hard negatives** constructed by finger recombination and fingertip retargeting from donor grasps on objects strictly outside $\mathcal{N}_K(O)$.
- **Score direction matching ($\mathcal{L}_{\text{dir}}$):** directly supervises the Riemannian gradient direction via cosine alignment $1 - \frac{\langle -\mathrm{grad}_x f_\Phi,\, \mathrm{Log}_x(x^\star) \rangle_x}{\|\mathrm{grad}_x f_\Phi\|_x \|\mathrm{Log}_x(x^\star)\|_x}$ (using analytic second-order mixed derivatives through the lightweight MLP), suppressing spurious stationary points in high-dimensional joint spaces.
- **Cross-embodiment latent alignment ($\mathcal{L}_{\text{align}}$):** aligns each hand's RMS-normalized latent $\tilde{h}_e = h_e / \|h_e\|_{\text{rms}}$ (prior to object fusion) toward the mean latent $\bar{h}$ of matched-$d_{\text{NN}}^{\text{Obj}}$ grasps retrieved from geometrically nearest objects across other hands—requiring no paired cross-hand demonstrations on identical objects.
- **Zero-shot transfer to an unseen hand $e' \notin \mathcal{E}$:** freezes $g_\psi$ and all known adapters, matches unseen-hand configurations to known hands by aligning 3D fingertip positions via forward kinematics, and trains only a lightweight adapter $A_{e'}$ with $\mathcal{L}_{\text{adapt}}(A_{e'}) = \mathbb{E}[\|\tilde{h}_{e'} - \bar{h}\|_2]$.

For **RL imitation** and **MPC**, DexNDF enters as a contact-gated projection reward/cost using $T$-step geodesic projection (5 steps in RL, taking 5.6 ms):

$$
r = r_{\text{task}} + w\, g\, \exp\!\big(-k\, d_{\mathcal{M}}(x_t, x_{t+T})\big),
$$

where $g$ is the contact gate, $w$ the prior weight, and $k$ the decay rate.

## Experiments and main results

### 1. Datasets, denoising, and pose generation on unseen objects (Tables 1 & 2)

The main 4-hand field trains on **296K** contact-filtered poses ($\ge 2$ fingers within 6 mm of the object, subsampled to 12 Hz, $\le 300$ poses/object) across **1,431 objects** from DexManipNet (Inspire: 269k), SPIDER (Allegro: 12.6k, XHand: 11.7k), and CMapDataset (Shadow: 3.1k), tested on **37K poses across 167 strictly disjoint unseen objects**.

- **Denoising (Table 1, 1,000 poses/hand, 20°–80° RMS noise):** DexNDF outperforms per-hand quaternion NRDF, HaNDF, and VAE-based HMP on every embodiment and metric—averaging **$d_{\text{NN}} = 15.3^\circ$** (vs. $19.2^\circ$ HaNDF, $21.2^\circ$ HMP, $21.7^\circ$ NRDF), **$\Delta q = 21.4^\circ$** (vs. $25.3^\circ$), and **MPJPE = 13.7 mm** (vs. 15.9 mm).
- **Pose generation (Table 2, 20 poses/test object):** Sweeping ATGP inverse temperature $\beta$ traces a clean fidelity–diversity Pareto curve: **ATGP ($\beta=130$)** achieves the best distribution match (**FID = 1.4** vs. 13.3 for HaNDF-sampling, 11.1 HaNDF, 5.3 G-HOP) and strong diversity (**APD = 1.95 cm** vs. 1.43 cm HaNDF-sampling, 0.52 cm G-HOP), while **ATGP ($\beta=300$)** achieves the best fidelity (**$d_{\text{NN}} = 16.5^\circ$**, APD 1.54 cm, FID 8.0).
- **Efficiency vs. diffusion (Table S4):** 5-step DexNDF runs in **5.6 ms/call** (**182,756 poses/s**, **0.08 GB** VRAM) vs. G-HOP's **31.5 s / 309.5 s** (1 / 10 SDS steps, **17.1 GB** VRAM)—over **5,600× faster**.

### 2. Downstream manipulation: RL imitation, MPC, and dexterous grasping (Tables 3, 4 & 5)

| Downstream Task & Method | Inspire | Allegro | XHand | Shadow | Mean / Gain |
| --- | ---: | ---: | ---: | ---: | ---: |
| **RL Imitation (ManipTrans, HOT3D+HOI4D, SR %)** | 64.8 | 59.6 | 57.8 | 48.8 | 57.8 |
| ManipTrans + AMP | 68.2 | 63.5 | 56.9 | 49.6 | 59.5 (+1.7) |
| ManipTrans + NRDF | 66.7 | 63.0 | 59.1 | 50.6 | 59.9 (+2.1) |
| **ManipTrans + DexNDF** | **70.6** | **65.0** | **61.6** | **54.7** | **63.0 (+5.20 pp, $p=0.008$)** |
| **MPC Tracking (SPIDER, HOT3D, SR % / AUC)** | 19.6 / 54.0 | 25.0 / 62.7 | 19.6 / 58.0 | – | 21.4% |
| SPIDER + NRDF | 21.4 / 53.4 | 25.0 / 64.0 | 23.2 / 56.7 | – | 23.2% |
| **SPIDER + DexNDF** | **26.8 / 56.4** | **30.4 / 65.3** | **26.8 / 58.8** | – | **28.0% (+6.55 pp, $p=0.038$)** |
| **Grasping (HRDexDB, Hold % — Allegro v5 / Inspire F1)** | 41.5 *(F1)* | 44.9 *(v5)* | – | – | DRO-Grasp base |
| **DRO-Grasp + DexNDF** | **46.1** *(F1)* | **51.7** *(v5)* | – | – | **+5.70 pp** (95% CI > 0) |
| CEDex base | 56.6 *(F1)* | 64.2 *(v5)* | – | – | CEDex base |
| **CEDex + DexNDF** | **62.2** *(F1)* | **67.0** *(v5)* | – | – | **+4.20 pp** (95% CI > 0) |

Across all three control tasks, lower manifold distance $d_{\text{NN}}$ tracks higher physical task success consistently—making DexNDF an effective proxy signal for physical plausibility. Note that for ManipTrans on unseen objects, the authors disabled ManipTrans's pretrained stage-1 imitator and missing-contact failure rule (lifting the baseline from 19.9% to 65.2% on unseen objects, Table S7) so comparisons test against the strongest baseline.

### 3. Zero-shot transfer to unseen Sharpa hand & key ablations (Tables 6, S6, S8–S16)

- **Zero-shot Sharpa transfer (no Sharpa interaction data):** Denoising lowers $d_{\text{NN}}$ from **27.7° → 22.9°**, $\Delta q$ **30.8° → 26.6°**, and MPJPE **18.4 → 14.6 mm** (vs. NRDF-ZS at 27.0° / 30.2° / 17.9 mm). Plugging the frozen shared field + FK-trained Sharpa adapter directly into **RL imitation** raises Sharpa success from **43.1% → 49.7%** (**+6.6 pp**, $p = 0.042$, 95% CI `[+0.6, +13.3]`).
- **Representation & loss ablations (Tables S8, S10, S14, S15):** Dropping score-direction supervision $\mathcal{L}_{\text{dir}}$ causes the largest single denoising drop (**15.3° → 16.7°** $d_{\text{NN}}$; MPJPE 13.7 → 14.5 mm), while $\ell_1$, $\ell_2$, $1-\cos$, and $(1-\cos)^2$ variants all tie (~15.3°). Replacing TorusHand with quaternions degrades DexNDF to **16.2°**, while plugging TorusHand into NRDF and HaNDF improves both baselines by ~2.2° (19.4° and 17.0°), still behind full DexNDF (15.3°). Compared with normalized scalar angles, TorusHand cuts ATGP ($\beta=130$) FID from **3.8 to 1.4**.
- **Object pooling, joint training, & alignment (Tables S9, S11, S12, S13):** Object-pooled reference grasps lift within-/cross-category object discrimination win rates from **55.3% / 72.3% to 62.4% / 81.0%** and more than double generation diversity (APD 0.19 → 0.43 cm). Joint 4-hand training slightly beats four independent single-hand fields (**15.3° vs. 15.5°**), removing $\mathcal{L}_{\text{align}}$ degrades zero-shot Sharpa denoising (**22.9° → 24.1°**), and projection-based RL reward edges out direct scalar distance reward (**63.0% vs. 62.0%**).

## Strengths and limitations

**Strengths.** DexNDF strikes a rare balance between geometric rigor and control-loop practicality. Modeling hinge hands on $(S^1)^J$ with closed-form Riemannian operators removes quaternion drift, score-direction supervision cleans up high-dimensional projection gradients, and the 4.06M MLP runs >5,600× faster than diffusion SDS—making it genuinely usable inside 4K-env IsaacLab RL and MuJoCo MPC. The zero-shot Sharpa RL gain (+6.6 pp without target-hand demonstrations) and thorough paired statistical tests make the cross-embodiment claims convincing.

**Limitations.** First, all evaluations remain in simulation (IsaacLab and MuJoCo), with no real-robot hardware validation yet. Second, DexNDF models **wrist-invariant internal articulation only**; it cannot suggest global approach poses or contact locations on its own and relies on downstream tracking/contact objectives for wrist placement. Third, the 4-hand training pool is heavily skewed toward Inspire (269k vs. 3.1k Shadow poses), and HRDexDB grasping (Allegro v5 / Inspire F1) still trained a separate dedicated 2-hand field instead of zero-shot adapting the main 4-hand checkpoint. Finally, zero-shot adapter training relies on 3D fingertip FK alignment, which assumes anthropomorphic finger correspondences across source and target hands.

## Takeaways for research and practice

1. **Match the manifold to the actuators.** For mechanical 1-DoF revolute robot hands, the flat product torus $(S^1)^J$ beats both scalar joint angles (no boundary kinks, 2.7× better FID) and $(S^3)^J$ quaternions (no off-axis drift, ~2° better $d_{\text{NN}}$ even on baseline NDFs).
2. **Supervise gradient directions, never scalar distances alone.** Adding analytic score-direction matching ($\mathcal{L}_{\text{dir}}$) delivers the single biggest denoising gain in high-dimensional joint spaces, regardless of whether cosine, $\ell_1$, or $\ell_2$ direction loss is chosen.
3. **Pool grasps across geometrically similar objects to fight data sparsity.** Building $P_K(O)$ from DeepSDF neighbors removes false-negative corruption in sparse robot datasets, sharpening object-conditioned separation and doubling pose diversity.
4. **Compact NDFs are practical drop-in priors for RL and MPC.** A 4M-parameter distance field executing 5 geodesic projection steps in 5.6 ms gives consistent +4–6.5 pp manipulation gains where diffusion priors are orders of magnitude too slow.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

可复用的手部姿态先验能够有效约束灵巧抓取、强化学习模仿与采样型 MPC，但现有先验在机械灵巧手上普遍水土不服：面向人手的先验（NRDF、HaNDF）把 1 自由度铰链关节过度参数化为 $(S^3)^J$ 球关节四元数，且强绑定单一骨架；单物体机器人抓取演示高度稀疏，直接用最近邻距离监督会产生大量假阴性扭曲；扩散类先验（如 G-HOP）单次调用耗时数十至数百秒、显存超 17 GB，根本无法嵌入大规模并行 RL 或 MPC 循环。**DexNDF** 提出一种跨本体、物体感知、基于能量的黎曼神经距离场，以极轻量级网络（**4.06M** 参数、单次调用 **5.6 ms**、吞吐 **182,756 poses/s**、峰值显存 **0.08 GB**）对异构灵巧手的内部手指构型建模。

DexNDF 由四项紧密耦合的设计构成：（1）**TorusHand**，将每个 1 自由度转动关节直接嵌入乘积环面 $\mathcal{M}_e = (S^1)^{J_e}$，提供闭式切空间投影与指数/对数映射并彻底消除离轴漂移；（2）基于 64 维 DeepSDF 物体编码 $z_O$ 的**几何近邻抓取池化与难负样本构造**，结合由 Eikonal 分数恒等式导出的**分数方向匹配损失**；（3）**自适应退火测地投影（ATGP）**，用逆温度 $\beta$ 统一确定性去噪（$\beta \to \infty$）与多样化姿态采样（有限 $\beta$）；（4）**未见灵巧手零样本迁移**——冻结共享距离场，仅用指尖正运动学对应关系训练轻量 MLP 适配器即可适配未见手（Sharpa），无需目标手交互数据。在六款训练手（**Inspire RH56、Allegro v4、XHand、Shadow**，以及 HRDexDB 上的 **Inspire F1 / Allegro v5**）和未见 **Sharpa** 手上，DexNDF 在未见物体去噪上较 HaNDF 将 $d_{\text{NN}}$ 降低约 4°（**15.3° vs. 19.2°**），将 **ManipTrans RL 模仿**平均成功率提升 **+5.20 pp**（57.8% → **63.0%**；Sharpa 零样本 **+6.6 pp**），将 **SPIDER MPC** 追踪提升 **+6.55 pp**（21.4% → **28.0%**），并将 **DRO-Grasp / CEDex** 抓持保持率分别提升 **+5.70 / +4.20 pp**。

## 论文与阅读版本

**DexNDF: Object-Aware Geometric Dexterous Hand Priors**，作者为 Zuhao Liu 与 Tolga Birdal（帝国理工学院 Imperial College London）。本笔记基于 2026 年 12 月 3 日提交的 **arXiv:2612.06306v1**。[arXiv 摘要](https://arxiv.org/abs/2612.06306v1) · [PDF](https://arxiv.org/pdf/2612.06306v1) · [HTML](https://arxiv.org/html/2612.06306v1) · [项目主页](https://circle-group.github.io/research/DexNDF/)

## 动机：面向控制闭环的快速、流形原生跨本体手部先验

不同灵巧手在连杆拓扑、关节限位与自由度上差异极大（Inspire 与 XHand 为 12 DoF，Allegro 为 16 DoF，Shadow 为 22 DoF），合理手指构型又随物体几何剧烈变化。现有生成先验很难直接放进控制循环：VAE 的非线性解码器会扭曲关节空间度量，姿态投影还需内层优化；3D 扩散先验（如 G-HOP）依赖多步去噪或高方差分数蒸馏，单次调用耗时 **31.5–309.5 秒**；面向 SMPL/MANO 球关节的四元数神经距离场应用到机械单轴铰链上则会出现离轴旋转漂移。

DexNDF 刻意保持清晰的模块化边界（附录 S1.2）：它专门建模**对全局腕部位姿不变的内部手指构型**，在单次前向中给出合理性评分并支持解析测地修正；全局腕部定位与物理接触约束交给下游任务奖励、MPC 代价或抓取优化器共同完成。

```mermaid
flowchart TD
    A["机械手关节角 theta in [-pi, pi)^J"] --> B["TorusHand 嵌入：x_j = [cos(theta_j), sin(theta_j)] 位于 (S^1)^J"]
    B --> C["本体专属 MLP 适配器 A_e -> 隐向量 h_e（经 L_align 做 RMS 归一化对齐）"]
    D["3D 物体网格 -> 64 维 DeepSDF 编码 z_O（线性投影 W z_O）"] --> E["共享 8 层条件预测器 g_psi(h_e + W z_O) -> 测地距离 f_Phi（4.06M 参数）"]
    C --> E
    F["训练监督：物体几何池化抓取集 P_K(O) + 难负样本 -> L_dist + L_dir + L_align"] --> E
    E --> G["ATGP 推理：退火黎曼梯度 g_beta -> 距离自适应 Exp 映射 + 关节限位裁剪"]
    G --> H["下游任务：去噪 / 姿态生成 / 抓取（DRO-Grasp、CEDex）/ RL（ManipTrans）/ MPC（SPIDER）"]
    I["未见手 e'（Sharpa）：指尖正运动学对齐 -> 仅训练适配器 A_e'（冻结 g_psi）"] --> E
```

## 核心方法

### 1. TorusHand：面向转动副灵巧手的极简黎曼流形

机械铰链关节绕固定轴 $k_j \in S^2$ 旋转 $\theta_j \in [-\pi, \pi)$，构成同构于单位圆 $S^1$ 的 $SO(3)$ 一维子群。为同时规避标量角度的周期跳变和四元数的离轴漂移，**TorusHand** 通过 $x_j = [\cos\theta_j, \sin\theta_j]^\top$ 将 $J$ 关节灵巧手直接嵌入平坦 Clifford $J$-环面 $\mathcal{M} = (S^1)^J \subset \mathbb{R}^{2J}$（单位切向量 $\xi_{x_j} = [-\sin\theta_j, \cos\theta_j]^\top$），所有黎曼算子均具备逐关节闭式解：

$$
\Pi_{x_j}(g_j) = (\xi_{x_j}^\top g_j)\,\xi_{x_j}, \qquad \mathrm{Exp}_{x_j}(v_j) = \cos(\omega_j) x_j + \sin(\omega_j) \xi_{x_j}, \qquad \mathrm{Log}_{x_j}(x'_j) = \mathrm{atan2}(\xi_{x_j}^\top x'_j,\, x_j^\top x'_j)\,\xi_{x_j},
$$

其中 $\omega_j = \xi_{x_j}^\top v_j$，对应内蕴测地距离 $d_{\mathcal{M}, p}^p(x, x') = \sum_{j=1}^J \arccos(x_j^\top x'_j)^p$。

### 2. 能量距离场、Eikonal 分数恒等式与 ATGP

DexNDF 预测查询构型到有效交互子流形 $\mathcal{S}_e(O) = \{x \in \mathcal{M}_e \mid f_\Phi(x \mid O, e) = 0\}$ 的无符号测地距离 $f_\Phi(x \mid O, e) = g_\psi(A_e(x) + W z_O)$，其中 $A_e : \mathcal{M}_e \to \mathbb{R}^D$ 为轻量本体适配器，$z_O \in \mathbb{R}^{64}$ 为 DeepSDF 物体编码，$g_\psi$ 为共享 8 层条件 MLP（总参数量 **4.06M**）。将 $f_\Phi$ 视为紧流形 $\mathcal{M}_e$ 上的势能，即导出退火 Gibbs–Boltzmann 密度 $p_\beta(x \mid O, e) = Z(\beta, O, e)^{-1}\exp(-\beta f_\Phi(x \mid O, e))$。在割迹之外，精确距离场满足 **Eikonal 分数恒等式**：

$$
\|\mathrm{grad}_x f_\Phi(x \mid O, e)\|_x = 1, \qquad \mathrm{grad}_x \log p_\beta(x \mid \cdot) = -\beta\,\mathrm{grad}_x f_\Phi(x \mid \cdot) = \beta\,\frac{\mathrm{Log}_x(x^\star)}{d_{\mathcal{M}_e}(x, x^\star)}.
$$

当 $\beta \to \infty$ 时，退火测度坍缩到零水平集 $\mathcal{S}_e(O)$（MAP 投影）；有限 $\beta$ 则支持跨模式探索。**自适应退火测地投影（ATGP）**用统一的距离缩放更新兼顾去噪与生成（每步后执行关节限位裁剪）：

$$
g_\beta^t = \Pi_{x_t}\!\left(\nabla_x f_\Phi(x_t \mid O, e) + \sqrt{\frac{2}{\beta}}\,\xi_t\right), \qquad x_{t+1} = \mathrm{Exp}_{x_t}\!\big(-\eta_t f_\Phi(x_t \mid O, e)\, g_\beta^t\big), \qquad \xi_t \sim \mathcal{N}(0, I_{2J_e}).
$$

以预测距离 $f_\Phi$ 自适应缩放步长，可在远离流形时大步逼近、贴近 $\mathcal{S}_e(O)$ 时自动阻尼微调，仅需 100 步即可胜过 500 步定步长采样。

### 3. 物体感知抓取池化、复合训练损失与零样本适配

单个物体的录制轨迹仅覆盖可行抓取集合 $G_O$ 的极小一部分，直接用单物体最近邻距离监督会把未录制的合理抓取错标为高代价负样本。DexNDF 在 DeepSDF 隐空间按欧氏距离 $d_{\text{obj}}(O, O') = \|z_O - z_{O'}\|_2$ 检索 $K$ 个几何最近邻物体 $\mathcal{N}_K(O)$ 并构造增强参考池：

$$
P_K(O) = G_O \cup \bigcup_{O' \in \mathcal{N}_K(O)} G_{O'}, \qquad \mathcal{L}(\Phi) = \mathcal{L}_{\text{dist}}(\Phi) + \gamma \mathcal{L}_{\text{dir}}(\Phi) + \lambda \mathcal{L}_{\text{align}}(\Phi).
$$

- **距离回归损失（$\mathcal{L}_{\text{dist}}$）：** 以 $L_1$ 损失拟合 $d_{\text{NN}}^{\text{Obj}}(x, O) = \min_{x' \in P_K(O)} d_{\mathcal{M}_e}(x, x')$；负样本结合局部包裹高斯切空间扰动 $\mathrm{Exp}_{x_0}(v)$ 与**几何引导难负样本**（从严格位于 $\mathcal{N}_K(O)$ 之外的物体抓取中经手指重组与指尖重定向构造）。
- **分数方向匹配损失（$\mathcal{L}_{\text{dir}}$）：** 直接以余弦损失 $1 - \frac{\langle -\mathrm{grad}_x f_\Phi,\, \mathrm{Log}_x(x^\star) \rangle_x}{\|\mathrm{grad}_x f_\Phi\|_x \|\mathrm{Log}_x(x^\star)\|_x}$ 监督黎曼负梯度指向最近有效构型的测地方向（依托轻量 MLP 解析求取二阶混合导数），抑制高维关节空间中的伪驻点。
- **跨本体隐空间对齐（$\mathcal{L}_{\text{align}}$）：** 在融合 $z_O$ 之前，将 RMS 归一化后的隐码 $\tilde{h}_e = h_e / \|h_e\|_{\text{rms}}$ 对齐到其他手型在几何近邻物体上具有相近 $d_{\text{NN}}^{\text{Obj}}$ 的抓取平均隐码 $\bar{h}$，无需不同手型操作同一物体的成对数据。
- **未见灵巧手零样本迁移（$e' \notin \mathcal{E}$）：** 冻结共享预测器 $g_\psi$ 与已有适配器，在物理空间通过正运动学对齐未见手与已知手的 3D 指尖位置，仅以 $\mathcal{L}_{\text{adapt}}(A_{e'}) = \mathbb{E}[\|\tilde{h}_{e'} - \bar{h}\|_2]$ 训练轻量适配器 $A_{e'}$。

在 **RL 模仿学习**与 **MPC** 中，DexNDF 通过 $T$ 步测地投影（RL 中 $T=5$，耗时 5.6 ms）以接触门控奖励/代价形式接入：

$$
r = r_{\text{task}} + w\, g\, \exp\!\big(-k\, d_{\mathcal{M}}(x_t, x_{t+T})\big),
$$

其中 $g$ 为接触门控，$w$ 为先验权重，$k$ 为衰减系数。

## 实验与核心结果

### 1. 数据集、未见物体去噪与姿态生成（Tables 1 与 2）

主四手共享场训练自 **1,431 个物体**的 **296K** 条接触过滤姿态（至少 2 指距物体表面 $\le 6\text{ mm}$，降采样至 12 Hz，单物体至多 300 帧），覆盖 DexManipNet（Inspire：269k）、SPIDER（Allegro：12.6k、XHand：11.7k）与 CMapDataset（Shadow：3.1k）；测试集包含跨全部手型严格无交集的 **167 个未见物体、37K 姿态**。

- **姿态去噪（Table 1，每手 1,000 样本，20°–80° RMS 噪声）：** DexNDF 在全部四款手与三项指标上全面超越单手四元数 NRDF、HaNDF 与 VAE 基线 HMP——均值 **$d_{\text{NN}} = 15.3^\circ$**（HaNDF 19.2°、HMP 21.2°、NRDF 21.7°）、**$\Delta q = 21.4^\circ$**（对比 25.3°）、**MPJPE = 13.7 mm**（对比 15.9 mm）。
- **姿态生成（Table 2，每测试物体 20 姿态）：** 调节 ATGP 逆温度 $\beta$ 可平滑权衡保真度与多样性：**ATGP（$\beta=130$）**取得全场最低 **FID = 1.4**（HaNDF 采样 13.3、HaNDF 11.1、G-HOP 5.3）与高多样性（**APD = 1.95 cm**，对比 HaNDF 采样 1.43 cm、G-HOP 0.52 cm）；**ATGP（$\beta=300$）**取得最佳保真度（**$d_{\text{NN}} = 16.5^\circ$**，APD 1.54 cm，FID 8.0）。
- **相对扩散先验的计算效率（Table S4）：** 5 步投影 DexNDF 单次调用仅 **5.6 ms**（**182,756 poses/s**，**0.08 GB** 显存），对比 G-HOP 单步/十步 SDS 的 **31.5 s / 309.5 s**（**17.1 GB** 显存），提速超 **5,600 倍**。

### 2. 下游操控任务：RL 模仿、MPC 与灵巧抓取（Tables 3、4 与 5）

| 下游任务与方法 | Inspire | Allegro | XHand | Shadow | 均值 / 提升 |
| --- | ---: | ---: | ---: | ---: | ---: |
| **RL 模仿（ManipTrans，HOT3D+HOI4D，SR %）** | 64.8 | 59.6 | 57.8 | 48.8 | 57.8 |
| ManipTrans + AMP | 68.2 | 63.5 | 56.9 | 49.6 | 59.5 (+1.7) |
| ManipTrans + NRDF | 66.7 | 63.0 | 59.1 | 50.6 | 59.9 (+2.1) |
| **ManipTrans + DexNDF** | **70.6** | **65.0** | **61.6** | **54.7** | **63.0 (+5.20 pp, $p=0.008$)** |
| **MPC 跟踪（SPIDER，HOT3D，SR % / AUC）** | 19.6 / 54.0 | 25.0 / 62.7 | 19.6 / 58.0 | – | 21.4% |
| SPIDER + NRDF | 21.4 / 53.4 | 25.0 / 64.0 | 23.2 / 56.7 | – | 23.2% |
| **SPIDER + DexNDF** | **26.8 / 56.4** | **30.4 / 65.3** | **26.8 / 58.8** | – | **28.0% (+6.55 pp, $p=0.038$)** |
| **灵巧抓取（HRDexDB，保持率 % — Allegro v5 / Inspire F1）** | 41.5 *（F1）* | 44.9 *（v5）* | – | – | DRO-Grasp 基线 |
| **DRO-Grasp + DexNDF** | **46.1** *（F1）* | **51.7** *（v5）* | – | – | **+5.70 pp**（95% CI > 0） |
| CEDex 基线 | 56.6 *（F1）* | 64.2 *（v5）* | – | – | CEDex 基线 |
| **CEDex + DexNDF** | **62.2** *（F1）* | **67.0** *（v5）* | – | – | **+4.20 pp**（95% CI > 0） |

在全部三类操控任务中，更低的流形距离 $d_{\text{NN}}$ 一致对应更高的物理任务成功率，表明 DexNDF 距离本身已成为物理合理性的有效代理指标。顺带一提，在未见物体的 ManipTrans 实验里，作者移除了会拉低泛化的第一阶段模仿器与缺失接触失败规则（先将基线从 19.9% 拉升至 65.2%，Table S7），确保在最强基线上检验先验增益。

### 3. 未见 Sharpa 手零样本迁移与核心消融（Tables 6、S6、S8–S16）

- **Sharpa 手零样本迁移（零 Sharpa 交互演示）：** 去噪将 $d_{\text{NN}}$ 从 **27.7° 降至 22.9°**、$\Delta q$ 从 **30.8° 降至 26.6°**、MPJPE 从 **18.4 降至 14.6 mm**（NRDF-ZS 仅微降至 27.0° / 30.2° / 17.9 mm）；直接接入 **RL 模仿** 后，Sharpa 任务成功率从 **43.1% 升至 49.7%**（**+6.6 pp**，$p = 0.042$，95% CI `[+0.6, +13.3]`）。
- **流形表征与方向损失消融（Tables S8、S10、S14、S15）：** 去掉分数方向损失 $\mathcal{L}_{\text{dir}}$ 导致最大退化（$d_{\text{NN}}$ **15.3° → 16.7°**，MPJPE 13.7 → 14.5 mm），而方向损失具体形式（$\ell_1$、$\ell_2$、$1-\cos$、$(1-\cos)^2$）结果几乎相同（~15.3°）。将 TorusHand 换回四元数使 DexNDF 退化至 **16.2°**；反过来将 TorusHand 植入 NRDF 与 HaNDF 可将两基线各提升约 2.2°（19.4° 与 17.0°），但仍弱于完整 DexNDF（15.3°）。相比归一化标量关节角，TorusHand 将 ATGP（$\beta=130$）的 FID 从 **3.8 压至 1.4**。
- **物体池化、联合训练与对齐损失（Tables S9、S11、S12、S13）：** 物体近邻抓取池化将类内/跨类物体区分胜率从 **55.3% / 72.3% 提至 62.4% / 81.0%**，并将生成多样性翻倍以上（APD 0.19 → 0.43 cm）。四手联合训练略优于四个独立单手场（**15.3° vs. 15.5°**），去掉 $\mathcal{L}_{\text{align}}$ 使 Sharpa 零样本去噪退化（**22.9° → 24.1°**），而基于投影步的 RL 奖励平均略胜直接标量距离奖励（**63.0% vs. 62.0%**）。

## 优势与局限

**优势。** DexNDF 在黎曼几何严谨性与控制闭环工程效率之间取得了极佳平衡。在 $(S^1)^J$ 环面上用闭式黎曼算子建模单轴铰链消除了四元数离轴漂移，分数方向监督显著改善高维投影梯度，4.06M MLP 比扩散 SDS 快 5,600 倍以上，使其能够直接跑在 4K 并行 IsaacLab RL 与 MuJoCo MPC 内循环中。Sharpa 零样本 RL 提分（+6.6 pp）与完整的配对统计显著性检验增强了跨本体结论的可信度。

**局限。** 第一，全部评测目前停留在 IsaacLab 与 MuJoCo 仿真，尚未在真实灵巧手硬件上闭环验证。第二，DexNDF 仅建模**腕部无关的内部手指构型**，无法独立给出全局接近腕姿或接触位置，必须搭配下游跟踪或接触目标函数。第三，主四手训练数据在本体间极度不均衡（Inspire 269k vs. Shadow 3.1k），且 HRDexDB 抓取（Allegro v5 / Inspire F1）仍单独重训了双手机构场，未直接零样本复用主四手权重。最后，零样本适配依赖 3D 指尖正运动学对齐，默认源手与目标手具备拟人指尖对应关系。

## 研究与工程实践启示

1. **流形选择要与物理执行器结构严格匹配。** 对 1 自由度机械铰链灵巧手而言，平坦乘积环面 $(S^1)^J$ 同时胜过标量关节角（无边界扭折、FID 优 2.7 倍）和 $(S^3)^J$ 四元数（无离轴漂移，连基线 NDF 也能提分 ~2°）。
2. **高维神经距离场训练必须直接监督梯度方向。** 引入解析分数方向匹配（$\mathcal{L}_{\text{dir}}$）带来最大的单项去噪收益，且对具体距离形式不敏感。
3. **利用几何相似物体池化参考抓取，是缓解机器人数据稀疏的实用手段。** 基于 DeepSDF 近邻构造 $P_K(O)$ 能有效消除假阴性污染，同时增强物体条件区分度与姿态多样性。
4. **轻量级 NDF 非常适合作为 RL 与 MPC 的即插即用先验。** 4M 参数、5.6 ms 完成 5 步测地投影的开销足以无痛嵌入大规模并行策略训练，在扩散先验算力不可行的控制闭环里稳定换取 +4–6.5 pp 成功率提升。

</div>

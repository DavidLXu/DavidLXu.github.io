---
title: "[Paper Notes] RoboExpand: A Real2Sim2Real Data Engine with Agentic Reconstruction and Multi-View Video Generation"
date: 2026-12-01
permalink: /posts/2026/12/roboexpand-paper-notes/
excerpt: "RoboExpand turns a single real-robot demonstration into diverse, action-aligned training episodes by combining action-replay-guided agentic scene reconstruction, selective cuRobo trajectory generalization, and a 5B multi-view depth-conditioned video transfer model."
tags:
  - Paper Notes
  - Real2Sim2Real
  - Sim-to-Real
  - Video Generation
  - Multi-View Vision
  - 3D Reconstruction
  - Motion Planning
  - Manipulation
  - Bimanual Manipulation
  - Synthetic Data
---

<div data-lang="en" markdown="1">

## TL;DR

Scaling real-world manipulation data through teleoperation is slow, while standard Real2Sim2Real pipelines suffer from two decoupled failure modes: visually plausible 3D reconstructions still fail physical contact replay, and generative visual stylization breaks multi-view or temporal alignment with simulator actions. **RoboExpand** connects both halves into a unified data engine starting from a **single real-robot demonstration**. First, an **agentic reconstruction loop** calibrates cameras, builds an executable scene program, and replays recorded actions in physics simulation to diagnose and fix geometry, collision, and gripper-actuator mismatches. Second, a **trajectory generalization agent** segments the reference motion into object-relative primitives, samples new object layouts, reuses collision-free segments, and replans affected segments with **cuRobo** under continuous execution and ordered event checks (**93.8%** pooled planning success across 9 tasks and 5 robot platforms). Third, a **multi-view video transfer model**—built by adding zero-initialized cross-view residual blocks and shared rank-32 LoRA (100.3M trainable parameters) to a frozen **Wan2.2-Fun-5B-Control** backbone trained on **150K curated multi-view robot clips**—synthesizes synchronized long-horizon camera streams conditioned on simulated depth, per-view appearance references, and 25-frame history continuation.

Fine-tuning $\pi_{0.5}$ with 80 demonstrations per task across four tasks on three physical platforms (**Astribot, AgileX, Tienyi 2.0**), RoboExpand synthetic data achieve **72.5%** mean real-world success—up from **40.0%** with raw reconstructed simulator renderings and closely matching **75.0%** from real teleoperation. Under five visual shifts (colored lighting, tablecloth change, clutter/color swap) on two Astribot tasks, an 80-episode RoboExpand visual mixture reaches **68.0%** mean success versus **39.0%** for 80 default-scene real demonstrations.

## Paper and reading version

**RoboExpand: A Real2Sim2Real Data Engine with Agentic Reconstruction and Multi-View Video Generation**, by Yifan Luo, Xin Wu, Xiancong Ren, Chenhui Deng, Huimin Ma, Jianxin Sun, Yifan Sun, Qinfan Zhang, Han Dong, Jin Xu, Zhiheng Liu, Chen Sun, Yong Dai, Bing Su, and Xiaozhu Ju (Renmin University of China, The University of Hong Kong, Beijing Innovation Center of Humanoid Robotics, Beihang University, and China University of Mining & Technology, Beijing). These notes cover **arXiv:2611.36418v1**, submitted November 26, 2026. [arXiv abstract](https://arxiv.org/abs/2611.36418v1) · [PDF](https://arxiv.org/pdf/2611.36418v1) · [HTML](https://arxiv.org/html/2611.36418v1) · [Project page](https://roboexpand.github.io) · [Code](https://github.com/RoboExpand/RoboExpand)

## Motivation: closing both the physics loop and the multi-view visual gap

A single real demonstration records multi-view observations, proprioceptive actions, and physical consequences, yet covers only one layout and appearance. Turning it into scalable training data requires solving two tightly coupled problems. Image-based 3D reconstruction can match static RGB views while still failing when recorded actions are replayed due to millimeter-scale collision offsets, scale drift, or actuator unit mismatches. Once simulated trajectories are expanded across new layouts, raw simulator renderings still create a large visual domain gap; meanwhile, independent per-view video diffusion models drift across wrist and head cameras or lose temporal consistency over long horizons, corrupting the pairing between rendered pixels and simulator action labels.

RoboExpand bridges both gaps in three sequential stages where each stage hands verified structure to the next: action-replay-verified simulation assets feed selective trajectory planning, and verified simulated rollouts supply metric depth sequences and exact action/state labels to synchronized multi-view video generation.

```mermaid
flowchart TD
    A["Single Real Episode (instruction, multi-view video, actions) + Robot URDF"] --> B["Stage 1: Reconstruction Agent — silhouette calibration, multi-view geometry, executable scene"]
    B --> C["Action-Replay Review Loop — replay recorded actions, diagnose contact/motion divergence, revise assets"]
    C --> D["Stage 2: Trajectory Generalization Agent — segment into object-relative primitives & sample N layouts"]
    D --> E["Selective Reuse & cuRobo Replanning — stitch segments, verify ordered task events, render RGB-D"]
    E --> F["Stage 3: Multi-View Video Transfer — frozen Wan2.2-Fun-5B + 4 cross-view residual blocks + LoRA"]
    F --> G["Synchronized Long-Horizon Video Variants (depth + fixed references + 25-frame history)"]
    G --> H["Action-Aligned Synthetic Episodes for Downstream Policy Learning (π0.5)"]
```

## Core method

### 1. Reconstruction agent with action-replay feedback

Given a single source episode $E = (\ell, V, A)$ and the robot URDF $M$, the reconstruction agent produces sim-ready assets, interaction-annotated reference trajectories, and camera extrinsics:

$$
\mathcal{A}_{\text{recon}}(E; M) \to \big(\{S^\star\}, \{\tau^{\text{ref}}\}, \Theta_{\text{cam}}\big).
$$

**Calibration and geometric reconstruction.** Using frame-wise proprioception, the agent renders the robot URDF and optimizes camera extrinsics $\Theta_{\text{cam}}$ by aligning rendered masks with observed robot silhouettes. Grounded in $\ell$ and observed interactions, it selects event keyframes to identify manipulated objects, support surfaces, and interaction phases. Complementary object contours across views constrain 3D shapes, known robot geometry anchors metric scale, and cross-view landmark triangulation plus the support plane fix 3D poses. The agent encodes geometry, articulations, materials, and layout into an executable scene program and projects source RGB textures onto visible surfaces for boundary and scale verification.

**Physical reconstruction and iterative review loop.** Visual alignment alone misses contact bugs, so the agent attaches aligned collision meshes and initial physical parameters, then replays the recorded actions $A$ continuously in simulation. Comparing simulated replay against the real video pinpoints the *earliest* divergence and triggers targeted diagnostics:

- On a failed grasp, the agent checks commanded gripper aperture against measured finger motion. Free-space tracking discrepancies trigger checks of command units, actuator response, and kinematic linkage; accurate finger closure triggers collision-mesh clearance and lift checks.
- Every revision re-runs visual registration and full action replay, retaining both improvements and regressions in a revision history (e.g., rejecting a lemon thickness change that slightly lowered held-out fitting error while hurting head-camera alignment). The loop accepts $\{S^\star\}$ once replay reproduces all required task events, or exits as `UNRESOLVED`.

### 2. Trajectory generalization agent

Within $\{S^\star\}$, the generalization agent expands the seed demonstration to $N$ sampled object layouts, $\mathcal{A}_{\text{gen}}(\{S^\star\}, \{\tau^{\text{ref}}\}, \Theta_{\text{cam}}; N) \to \mathcal{D}_{\text{sim}}$:

- **Object-relative motion segmentation:** The reference trajectory $\tau^{\text{ref}}$ is partitioned into $K$ atomic segments $\tau_i$ (approach, grasp acquisition, carry, handover, release) whenever the task changes phase or contact state. Each segment stores its target end-effector pose in its governing object's local frame ($T_{r,\text{ee}}$) along with gripper state and interaction annotations $C_i$, following MimicGen's object-centric transfer framing.
- **Layout sampling and selective replanning:** The agent defines a support-surface sampling domain $\Omega$ and draws $N$ statically feasible layouts $L_n$. For each layout, segment targets transform to world coordinates via $T^{(n)}_{W,\text{ee}} = T^{(n)}_{W,r} T_{r,\text{ee}}$. Segments unaffected by the moved objects are reused directly whenever their paths remain collision-free; affected segments are sequentially replanned with **cuRobo** and stitched at shared boundary states (for example, keeping drawer opening unchanged when only the placed fruit moves, while replanning reach and carry from the new grasp).
- **Continuous verification:** Each assembled trajectory runs continuously across segment boundaries in physics simulation. Only rollouts satisfying ordered task-event checks—such as `Grip → Lift → Carry → Release → Rest` (locating grasp-contact termination over the full trace to catch early drops before the release window)—are kept and rendered into synchronized multi-view RGB-D $V^{(n)}$ paired with simulator states $s_{n,t}$ and actions $a_{n,t}$.

### 3. Multi-view Sim2Real video generation

To close the visual Sim2Real gap without breaking cross-camera geometry or action alignment, RoboExpand trains a synchronized three-view video generator (primary, left, and right camera slots) on **150,000 curated real-robot clips**.

**Data curation and controls.** Starting from **234,781** multi-view episodes across **RoboCOIN** (162,473), **RoboMIND** (45,638), and **RealSource-World** (26,670), the pipeline extracts one continuous 6–20 s clip (preferring 10 s) per episode. Technical filtering checks blank frames, Laplacian blur, contrast, impulse noise, frozen frames, timestamp gaps, and Lucas–Kanade camera shake; two-pass VLM semantic screening (Qwen3.5-plus followed by Qwen3.7-plus) filters down to 168,061 clips; SHA-256 exact deduplication and 4-anchor 64-bit perceptual hashing leave 155,442 clips; round-robin stratified sampling over robot, action, scene, and source yields 150,000 clips (71.99% RoboCOIN, 14.36% RoboMIND, 13.65% RealSource-World). Shared captions come from Qwen3.7-plus (at 1 fps), per-view relative depth comes from Video Depth Anything Small normalized over the entire clip (near bright, far dark), and a single common timestamp supplies fixed per-view RGB appearance references. At simulation inference, metric depth is converted to inverse depth and min–max normalized per view over the full sequence, avoiding fixed-range clipping on close wrist views.

**Shared backbone with cross-view residual blocks.** All three camera streams share the frozen VAE, UMT5-XXL text encoder, and 30-block DiT of **Wan2.2-Fun-5B-Control** (148 DiT input channels per view: 48 noisy video + 48 depth + 4 mask + 48 masked-video history; per-view reference tokens form a self-attention prefix). After DiT blocks **6, 12, 18, and 24**, RoboExpand inserts four shared **cross-view residual modules** without explicit camera calibration or 3D reprojection. Each block projects 3,072-channel features into a 1,024-channel bottleneck, runs 16-head cross-view attention (target view queries attending to pooled pre-update keys and values from the other views at the same latent timestamp, with QK-RMSNorm and learned view-role embeddings) followed by a 4,096-wide FFN, modulates both sub-layers with timestep gates $1+\tanh(\cdot)$, and projects back through a zero-initialized $U_\ell$:

$$
H_\ell^{v,+} = H_\ell^v + U_\ell M_\ell\!\left(D_\ell H_\ell^v, \{D_\ell H_\ell^u\}_{u \neq v}\right).
$$

**Two-stage flow-matching training and long-video continuation.** Training runs for 20K updates on $4\times 8$ A800 GPUs (global batch 32) using view-normalized flow matching over available views $v \in \mathcal{V}$ with shared timestep $t$, $z_\sigma^v = (1-\sigma)z_0^v + \sigma\epsilon^v$, and $u^v = \epsilon^v - z_0^v$:

$$
\mathcal{L}_{\text{FM}} = \mathbb{E}\!\left[\frac{1}{|\mathcal{V}|}\sum_{v\in\mathcal{V}} \frac{\|M^v \odot (\hat{u}_\theta^v - u^v)\|_2^2}{\|M^v\|_1}\right],
$$

where $M^v$ masks padding and hard-clamped initial history latents. Stage 1 (4K steps, lr $10^{-4}$) warms up only the four cross-view blocks (76.7M params); Stage 2 (16K steps) jointly optimizes them with shared rank-32 LoRA adapters on Q/K/V/O across all 30 DiT self-attention blocks (23.6M params), totaling **100.3M trainable parameters** with the 5B backbone frozen. Windows span 121 frames ($640\times 352$, 24 FPS, stride 96), and ~25% of training windows condition on a 25-frame ground-truth history prefix (first latent hard-clamped, remaining 24 soft-conditioned). At inference (50 FlowMatch Euler steps, CFG 6, shift 5), each continuation window feeds the previous window's last 25 generated RGB frames as history, discards the overlapping 25 frames, and appends 96 new frames—preserving exact timestamp alignment with simulator states and actions across arbitrary rollout lengths.

## Experiments and main results

### 1. Trajectory generalization across five robot platforms

Evaluated across nine manipulation tasks spanning **Astribot, AgileX, Franka, UR5e, and Tienyi 2.0**, the generalization agent samples layouts until collecting 80 valid plans per task, achieving **93.8% pooled planning success (720/768 attempts)**:

- **100.0% (80/80)** on five tasks: Astribot *Transfer and rehang cup*, AgileX *Place object in drawer*, AgileX *Place candle on stand*, Tienyi 2.0 *Place corn in basket*, and Tienyi 2.0 *Nest three bowls*.
- **94.1% (80/85)** on UR5e *Pack medicine and close the lid*, **90.9% (80/88)** on AgileX *Stack three cubes*, **87.9% (80/91)** on Franka *Place banana on plate*, and **76.9% (80/104)** on Astribot *Place lemon in tray*.

### 2. Multi-view video fidelity, human preference, and ablations

On **500 held-out real-robot episodes** (1,424 matched views: 500 primary + 924 wrist, evaluated on a common $416\times 240$ crop), RoboExpand leads every metric across all subsets:

| Subset | Method | FID $\downarrow$ | FVD $\downarrow$ | PSNR $\uparrow$ | SSIM $\uparrow$ | LPIPS $\downarrow$ |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| All views (1,424) | RoboRender | 23.105 | 272.640 | 14.100 | 0.6068 | 0.4202 |
| All views (1,424) | Cosmos-Transfer2.5 | 65.616 | 906.624 | 10.818 | 0.4091 | 0.5770 |
| All views (1,424) | Wan-Fun-Control | 17.815 | 333.984 | 15.764 | 0.6709 | 0.3136 |
| **All views (1,424)** | **RoboExpand (Ours)** | **6.415** | **65.961** | **21.340** | **0.7688** | **0.1862** |
| Primary (500) | Wan-Fun-Control | 23.698 | 458.660 | 17.293 | 0.7198 | 0.2144 |
| **Primary (500)** | **RoboExpand (Ours)** | **10.468** | **104.493** | **22.510** | **0.7978** | **0.1278** |
| Wrist (924) | Wan-Fun-Control | 23.473 | 372.287 | 14.463 | 0.6280 | 0.3802 |
| **Wrist (924)** | **RoboExpand (Ours)** | **9.025** | **92.197** | **20.036** | **0.7400** | **0.2284** |

In an **open-scene blind preference study** pairing 50 RoboTwin 2.0 trajectories (5 robot embodiments) with 15 laboratory, home, and outdoor reference scenes (12 experts, 3,000 rankings across five criteria), RoboExpand ranks first on every criterion with an overall mean rank of **1.515** (**62.67% Top-1**, **88.47% Top-2**), ahead of RoboRender (**2.215**, 23.30% Top-1), Wan-Fun-Control (**2.953**, 8.77% Top-1), and Cosmos-Transfer2.5 (**3.318**, 5.27% Top-1). Its strongest dimension is visual quality (1.438) followed by multi-view consistency (1.510), and its weakest is temporal coherence (1.583).

Controlled 4K-step ablations on all three full-resolution ($640\times 352$) views of the 500 held-out episodes isolate both architectural choices (Table 6):

| Multi-view formulation | History training | PSNR $\uparrow$ | SSIM $\uparrow$ | LPIPS $\downarrow$ | Final-seg. LPIPS $\downarrow$ | Overlap L1 ($10^{-2}$) $\downarrow$ |
| --- | :---: | ---: | ---: | ---: | ---: | ---: |
| Independent views | ✓ | 17.84 | 0.7216 | 0.2846 | 0.3275 | 1.664 |
| Latent concatenation (RoboRender-style) | ✓ | 18.29 | 0.7294 | 0.2727 | 0.3181 | **1.592** |
| Cross-view residual modules | – | 19.09 | 0.7437 | 0.2554 | 0.3057 | 3.140 |
| **Cross-view residual modules (full)** | **✓** | **19.33** | **0.7473** | **0.2489** | **0.2934** | 1.650 |

Cross-view residual exchange beats both independent views (LPIPS **0.2846 → 0.2489**) and spatial latent concatenation (0.2727 → 0.2489, final-segment LPIPS 0.3181 → 0.2934). Adding history-conditioned training cuts overlap L1 by **47.5%** ($3.140 \to 1.650 \times 10^{-2}$) while improving final-segment LPIPS (0.3057 → 0.2934).

### 3. Real-world policy learning and visual generalization

Downstream policies fully fine-tune **$\pi_{0.5}$** (30K steps, batch size 256, action chunk length 50) on **80 demonstrations per task** and run 10 physical trials per task and condition.

**Default-scene transfer (120 real trials across 3 platforms):**

| Training data (80 demos / task) | Lemon Placement (Astribot) | Cup Handover (Astribot) | Drawer Loading (AgileX) | Corn Placement (Tienyi 2.0) | Average (%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Real teleoperated demos | **100** | 50 | **80** | **70** | **75.0** |
| Reconstructed sim renderings | 60 | 20 | 40 | 40 | 40.0 |
| **RoboExpand synthetic data** | 90 | **60** | 70 | **70** | 72.5 |

Replacing raw reconstructed renderings with RoboExpand multi-view video lifts real-world success by **+32.5 percentage points** (16/40 → 29/40 trials), landing within 2.5 points of 80 real teleoperated demonstrations—and outperforming real data on bimanual Cup Handover (60% vs. 50%).

**Visual generalization without extra real demos (200 real trials on Astribot):** Keeping the budget fixed at 80 episodes, RoboExpand mixes 30 default-scene synthetic episodes with 10 episodes for each of five target visual variations (Red/Green/Blue lighting, changed tablecloth background, and clutter/cup-color swap), compared against 80 default-scene real demonstrations:

| Task | Training data | Red light | Green light | Blue light | Background | Clutter / Color | Average (%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lemon placement | Real (default) | 60 | 50 | 60 | 80 | 0 | 50.0 |
| **Lemon placement** | **RoboExpand (mix)** | **80** | **100** | **100** | **100** | **70** | **90.0** |
| Cup handover | Real (default) | 10 | 30 | 20 | **40** | **40** | 28.0 |
| **Cup handover** | **RoboExpand (mix)** | **50** | **60** | **40** | **40** | **40** | **46.0** |

Pooled across all 10 task–condition pairs, expanded visual coverage raises real-robot success from **39.0% to 68.0%** (+29.0 points). Notably, fruit distractors collapse real-only Lemon Placement to **0%**, whereas the RoboExpand mix reaches **70%**; on Cup Handover, all 9 extra completions come from lighting shifts (+20 to +40 points), while tablecloth and cup-color changes remain flat at 40%.

## Strengths and limitations

**Strengths.** RoboExpand treats reconstruction, planning, and rendering as one feedback-connected pipeline grounded in executable physical contact. Action-replay debugging catches physical bugs (clearance, actuator units, early drops) that image-only reconstruction overlooks; selective cuRobo replanning delivers 93.8% layout expansion across five distinct robot embodiments; and lightweight cross-view residual blocks on a frozen 5B video backbone achieve strong multi-view consistency without needing camera intrinsics or 3D reprojection inside the video model.

**Limitations.** First, agentic reconstruction still fails on tricky geometries and contacts—the authors transparently note that the banana grasp remained unresolved even after the gripper revision fixed the corn task, and the paper reports no end-to-end reconstruction success rate or wall-clock time per scene. Second, in the open-scene human evaluation, baseline pipelines used fixed depth ranges that clipped 22 of 100 wrist streams, giving RoboExpand's full-sequence inverse-depth normalization an input-preprocessing advantage alongside its architectural gains (which Table 6's matched ablations confirm separately). Third, visual generalization experiments mix synthetic variations covering the exact five test conditions; while practical for targeted deployment, unseen out-of-distribution visual shifts and contact-rich deformable or dexterous multi-finger tasks remain untested on real hardware, and Cup Handover shows no gain on background or object-color shifts (40% vs. 40%).

## Takeaways for research and practice

1. **Verify Real2Sim assets with continuous action replay beyond static RGB alignment.** Comparing commanded vs. measured gripper motion and pinpointing the earliest physical divergence separates actuator/unit bugs from collision-mesh bugs and avoids silently generating physically invalid synthetic trajectories.
2. **Cross-view residual bottlenecks beat spatial latent concatenation for multi-view video Sim2Real.** Injecting zero-initialized, view-role-embedded cross-view attention into four layers of a frozen depth-conditioned DiT adds only ~100M parameters (with LoRA), avoids calibration dependencies inside the video model, and outperforms both independent streams and RoboRender-style latent stacking.
3. **Train with history prefixes whenever generating long robot rollouts by windowing.** Conditioning 25% of training windows on a 25-frame prefix cuts continuation seam error (overlap L1) nearly in half (47.5%) and keeps generated pixels synchronized with long simulator action trajectories.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

通过遥操作大规模采集真实机器人演示成本极高，而现有 Real2Sim2Real 管线常在两个环节割裂失效：仅满足视觉对齐的三维重建在物理回放时仍会抓取失败，而生成式视觉风格迁移又容易破坏多视角一致性或与仿真动作的时间对齐。**RoboExpand** 从**单条真实机器人演示**出发，将三个智能体与生成模块串联为统一的数据引擎：首先，**重建智能体**标定相机外参、生成可执行场景程序，并通过在物理仿真中**回放原始记录动作**来定位并修复几何、碰撞与夹爪执行器误差；其次，**轨迹泛化智能体**将参考轨迹切分为以物体为中心的动作基元，采样新物体布局后复用无碰撞片段，并用 **cuRobo** 重规划受影响片段，在连续仿真与时序事件校验下实现 5 个平台、9 项任务 **93.8%** 的总规划成功率；最后，**多视角视频迁移模型**在冻结的 **Wan2.2-Fun-5B-Control** 主干上插入 4 个零初始化跨视角残差模块与共享 rank-32 LoRA（共 1.003 亿可训练参数），在 **15 万条精选多视角真机片段**上训练，基于仿真深度、固定视角参考图和 25 帧历史续写生成同步长时多视角视频。

在三款真实机器人平台（**Astribot、AgileX、Tienyi 2.0**）的四项任务上，使用每任务 80 条演示全量微调 $\pi_{0.5}$ 后，RoboExpand 合成数据的真机平均成功率达到 **72.5%**，远高于原始重建仿真渲染的 **40.0%**，并逼近真实遥操作数据的 **75.0%**。在 Astribot 两项任务的 5 种视觉变化测试（红/绿/蓝光照、换桌布、杂物/杯色变化）中，覆盖这些视觉条件的 80 条 RoboExpand 混合合成数据平均成功率达到 **68.0%**，大幅超越默认场景 80 条真机数据的 **39.0%**。

## 论文与阅读版本

**RoboExpand: A Real2Sim2Real Data Engine with Agentic Reconstruction and Multi-View Video Generation**，作者为 Yifan Luo、Xin Wu、Xiancong Ren、Chenhui Deng、Huimin Ma、Jianxin Sun、Yifan Sun、Qinfan Zhang、Han Dong、Jin Xu、Zhiheng Liu、Chen Sun、Yong Dai、Bing Su 与 Xiaozhu Ju（中国人民大学、香港大学、北京人形机器人创新中心、北京航空航天大学、中国矿业大学（北京））。本笔记基于 2026 年 11 月 26 日提交的 **arXiv:2611.36418v1**。[arXiv 摘要](https://arxiv.org/abs/2611.36418v1) · [PDF](https://arxiv.org/pdf/2611.36418v1) · [HTML](https://arxiv.org/html/2611.36418v1) · [项目主页](https://roboexpand.github.io) · [代码](https://github.com/RoboExpand/RoboExpand)

## 研究动机：同时闭合“物理回放环”与“多视角视觉鸿沟”

单条真机演示记录了观测、动作与物理结果，但只覆盖单一布局和外观。将其扩展为可用的大规模策略训练数据必须跨越两道门槛：第一，纯图像驱动的 3D 重建虽能对齐静态外观，但毫米级碰撞偏差、尺度漂移或夹爪单位不匹配都会让原始动作回放失败；第二，扩展新布局后，仿真器直接渲染的画面与真实世界存在巨大外观域差，而逐视角独立生成或缺乏长程一致性的视频扩散模型又会在主视角与腕部视角间产生几何漂移，破坏视觉帧与仿真动作标签的对应关系。

RoboExpand 将流程组织为三个环环相扣的阶段：经动作回放验证的高保真资产驱动选择性轨迹泛化，经物理事件验收的仿真 rollout 再为同步多视角视频生成提供精确深度条件与逐帧动作/状态监督。

```mermaid
flowchart TD
    A["单条真实演示（指令、多视角视频、动作）+ 机器人 URDF"] --> B["阶段 1：重建智能体 — 轮廓外参标定、多视角几何重建、可执行场景程序"]
    B --> C["动作回放审查闭环 — 回放记录动作、定位接触与运动分歧、迭代修正资产"]
    C --> D["阶段 2：轨迹泛化智能体 — 物体相对动作分段 + 采样 N 个新布局"]
    D --> E["选择性复用与 cuRobo 重规划 — 边界拼接、连续事件验收、渲染同步 RGB-D"]
    E --> F["阶段 3：多视角视频迁移 — 冻结 Wan2.2-Fun-5B + 4 个跨视角残差块 + 共享 LoRA"]
    F --> G["同步长程多视角视频变体（仿真深度 + 固定参考图 + 25 帧历史续写）"]
    G --> H["动作严格对齐的合成训练数据 → 下游策略微调 (π0.5)"]
```

## 核心方法

### 1. 基于动作回放反馈的重建智能体

输入单条真实 episode $E = (\ell, V, A)$ 与机器人 URDF $M$，重建智能体输出仿真资产、带交互标注的参考轨迹和相机外参：

$$
\mathcal{A}_{\text{recon}}(E; M) \to \big(\{S^\star\}, \{\tau^{\text{ref}}\}, \Theta_{\text{cam}}\big).
$$

**外参标定与几何重建。** 智能体依据各帧本体状态渲染 URDF，将渲染掩码与真实视频中的机器人轮廓对齐以优化相机外参 $\Theta_{\text{cam}}$；结合语言指令 $\ell$ 提取任务关键帧，识别操作物体、支撑面与关键交互事件。随后选取暴露互补轮廓的多视角帧约束三维形状，以已知机器人尺寸确立真实物理尺度，借助跨视角关键点三角测量与支撑平面确定物体位姿，编写包含几何、铰链结构、材质和布局的可执行场景程序，并将源 RGB 纹理投影至可见表面进行边界与尺度核验。

**物理重建与迭代审查闭环。** 为消除静态外观对齐遗漏的接触缺陷，智能体为物体绑定对齐的碰撞体与初始物理参数，在仿真中连续回放原始动作 $A$，通过对比仿真与真机视频定位**最早出现的分歧时刻**并执行定向诊断：

- 若抓取失败，智能体对比夹爪指令开合度与实测指节运动：自由空间存在跟踪误差时排查指令单位、执行器响应与运动学连杆；若指节已达目标开合度，则检查碰撞网格间隙与物体抬起状态。
- 每次修正后都会重跑视觉配准与完整动作回放，并在修订历史中同时记录改进与退化（例如柠檬案例中某厚度修正虽略微降低留出帧拟合误差，却破坏了头部主视角对齐，智能体遂回退保留原几何）。当回放完整复现所有任务事件时输出 `{S*}`，否则终止标记为 `UNRESOLVED`。

### 2. 轨迹泛化智能体

在重建场景 $\{S^\star\}$ 中，泛化智能体将单条参考演示扩展到 $N$ 个采样布局 $\mathcal{A}_{\text{gen}}(\{S^\star\}, \{\tau^{\text{ref}}\}, \Theta_{\text{cam}}; N) \to \mathcal{D}_{\text{sim}}$：

- **物体相对运动分段：** 根据阶段转换与接触状态变化，将参考轨迹 $\tau^{\text{ref}}$ 切分为 $K$ 个原子片段 $\tau_i$（如接近、抓取、搬运、交接、释放），仿照 MimicGen 将各段末端目标位姿表示为对应主导物体局部坐标系下的相对变换 $T_{r,\text{ee}}$，并记录夹爪状态与交互标注 $C_i$。
- **布局采样与选择性重规划：** 在支撑面上划定采样域 $\Omega$ 并生成 $N$ 个通过静态几何检查的布局 $L_n$。对每个布局，将目标位姿映射至世界坐标系 $T^{(n)}_{W,\text{ee}} = T^{(n)}_{W,r} T_{r,\text{ee}}$：未受布局变化影响且无碰撞的片段直接复用，受影响片段由 **cuRobo** 依次重规划并在共享边界状态拼接（如仅移动方块而抽屉不动时，保留拉抽屉轨迹，仅从新抓取构型重规划接近与搬运段）。
- **连续执行与事件验收：** 拼接轨迹在物理仿真中跨分段边界连续执行，仅保留严格按序通过任务事件检查的 rollout（如抓放任务须依次满足 `Grip → Lift → Carry → Release → Rest`，且通过全轨迹定位接触结束时刻以捕获提前掉落）。通过验收的轨迹同步渲染多视角 RGB-D $V^{(n)}$，并与仿真步级状态 $s_{n,t}$、动作 $a_{n,t}$ 配对构成 $\mathcal{D}_{\text{sim}}$。

### 3. 多视角 Sim2Real 视频生成

为在保持跨相机几何与动作对齐的前提下实现逼真外观多样化，RoboExpand 构建了覆盖主视角、左腕与右腕三路相机的同步视频生成模型，并在 **15 万条精选真机多视角片段**上训练。

**训练数据筛选与控制信号。** 从 **RoboCOIN**（162,473）、**RoboMIND**（45,638）与 **RealSource-World**（26,670）共 **234,781** 条多视角 episode 中，每条截取一段连续 6–20 秒（优先 10 秒）片段。经技术质检（黑/白屏、拉普拉斯模糊、低对比度、脉冲噪声、画面冻结、时间戳断层及 Lucas–Kanade 镜头抖动）与双阶段 VLM 语义筛选（Qwen3.5-plus 初筛 + Qwen3.7-plus 复核）留下 168,061 条；经 SHA-256 精确去重与四锚点 64 位感知哈希近似去重余 155,442 条；再按机器人、动作、场景与数据源分层轮询采样得 **150,000 条**（RoboCOIN 71.99%、RoboMIND 14.36%、RealSource-World 13.65%）。共享文本描述由 Qwen3.7-plus 按 1 fps 生成，各视角相对深度由 Video Depth Anything Small 估计并做全片段归一化（近亮远暗），同时采样一个公共时间戳作为全片段固定的视角外观参考图。仿真推理时将仿真深度转为逆深度并在单视角全序列上做 min–max 归一化，避免了固定距离截断导致的腕部近景深度裁剪。

**共享主干与跨视角残差模块。** 三路相机共享冻结的 **Wan2.2-Fun-5B-Control**（VAE、UMT5-XXL 文本编码器与 30 层 DiT），每视角输入 148 通道（48 噪声视频潜变量 + 48 深度潜变量 + 4 掩码 + 48 历史掩码视频潜变量），参考图 token 作为自注意力前缀注入。模型在 DiT 第 **6、12、18、24 层**后插入参数跨视角共享的**跨视角残差块**，无需相机外参或显式 3D 重投影即可交换多视角信息：将 3,072 维特征降维至 1,024 维瓶颈，执行 16 头跨视角注意力（目标视角作为 Query，其余可用视角同一潜时刻的更新前特征拼接作为 Key/Value，附带 QK-RMSNorm 与可学习视角角色嵌入）及 4,096 维 FFN，两子层均由时间步门控 $1+\tanh(\cdot)$ 调制，最后经零初始化升维投影 $U_\ell$ 加回主干：

$$
H_\ell^{v,+} = H_\ell^v + U_\ell M_\ell\!\left(D_\ell H_\ell^v, \{D_\ell H_\ell^u\}_{u \neq v}\right).
$$

**两阶段流匹配训练与长视频续写。** 训练在 $4\times 8$ 张 A800 GPU 上运行 2 万步（全局 batch 32），使用按可用视角数归一化的流匹配损失（各视角共享时间步 $t$，$z_\sigma^v = (1-\sigma)z_0^v + \sigma\epsilon^v$，$u^v = \epsilon^v - z_0^v$）：

$$
\mathcal{L}_{\text{FM}} = \mathbb{E}\!\left[\frac{1}{|\mathcal{V}|}\sum_{v\in\mathcal{V}} \frac{\|M^v \odot (\hat{u}_\theta^v - u^v)\|_2^2}{\|M^v\|_1}\right],
$$

其中 $M^v$ 屏蔽填充与硬固定的历史首帧潜变量。阶段 1（4K 步，lr $10^{-4}$）仅训练 4 个跨视角模块（7,670 万参数）；阶段 2（16K 步）联合训练跨视角模块与作用于全部 30 层原生自注意力 Q/K/V/O 投影的共享 rank-32 LoRA（2,359 万参数），总可训练参数 **1.003 亿**，5B 主干全程冻结。训练窗口为 121 帧（$640\times 352$，24 FPS，步长 96），约 25% 窗口通过掩码/视频通道引入 25 帧真实历史前缀（首潜变量硬固定，其余 24 帧软条件监督）。推理时（50 步 FlowMatch Euler，CFG 6，shift 5）每次续写将前窗末尾 25 帧生成 RGB 作为历史输入，丢弃重叠 25 帧并拼接新增 96 帧，在保持参考图固定的同时沿轨迹推进深度控制，确保任意时长输出与仿真动作严格逐帧对齐。

## 实验与核心结果

### 1. 跨五款机器人平台的轨迹泛化能力

在覆盖 **Astribot、AgileX、Franka、UR5e 与 Tienyi 2.0** 的九项操作任务上，泛化智能体持续采样布局直至每任务获得 80 条有效规划，汇总规划成功率达到 **93.8%（720/768）**：

- 5 项任务达到 **100.0%（80/80）**：Astribot 转移挂杯、AgileX 抽屉放物、AgileX 蜡烛置架、Tienyi 2.0 玉米入篮、Tienyi 2.0 三碗嵌套。
- 其余 4 项分别为 UR5e 装药合盖 **94.1%（80/85）**、AgileX 叠三方块 **90.9%（80/88）**、Franka 香蕉入盘 **87.9%（80/91）** 与 Astribot 柠檬入盘 **76.9%（80/104）**。

### 2. 多视角视频质量、人工盲测与消融分析

在 **500 条留出真机 episode**（1,424 个对齐视角：500 主视角 + 924 腕视角，统一 $416\times 240$ 裁剪评测）上，RoboExpand 在所有指标和子集上大幅领先对比基线：

| 评测子集 | 方法 | FID $\downarrow$ | FVD $\downarrow$ | PSNR $\uparrow$ | SSIM $\uparrow$ | LPIPS $\downarrow$ |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 全部视角 (1,424) | RoboRender | 23.105 | 272.640 | 14.100 | 0.6068 | 0.4202 |
| 全部视角 (1,424) | Cosmos-Transfer2.5 | 65.616 | 906.624 | 10.818 | 0.4091 | 0.5770 |
| 全部视角 (1,424) | Wan-Fun-Control | 17.815 | 333.984 | 15.764 | 0.6709 | 0.3136 |
| **全部视角 (1,424)** | **RoboExpand (Ours)** | **6.415** | **65.961** | **21.340** | **0.7688** | **0.1862** |
| 主视角 (500) | Wan-Fun-Control | 23.698 | 458.660 | 17.293 | 0.7198 | 0.2144 |
| **主视角 (500)** | **RoboExpand (Ours)** | **10.468** | **104.493** | **22.510** | **0.7978** | **0.1278** |
| 腕视角 (924) | Wan-Fun-Control | 23.473 | 372.287 | 14.463 | 0.6280 | 0.3802 |
| **腕视角 (924)** | **RoboExpand (Ours)** | **9.025** | **92.197** | **20.036** | **0.7400** | **0.2284** |

在**开放场景专家盲测**中（50 条 RoboTwin 2.0 跨 5 构型轨迹 × 15 个实验室/家居/户外参考场景，12 位专家完成 3,000 次五维排序），RoboExpand 在全部五个维度均位列第一，综合平均排名 **1.515**（**62.67% Top-1**，**88.47% Top-2**），领先 RoboRender（**2.215**，Top-1 23.30%）、Wan-Fun-Control（**2.953**，Top-1 8.77%）和 Cosmos-Transfer2.5（**3.318**，Top-1 5.27%）。其中视觉质量（1.438）与多视角一致性（1.510）表现最佳，时间连贯性（1.583）相对最弱。

同条件 4K 步消融（500 条测试 episode 的全部 1,500 路 $640\times 352$ 完整视角，Table 6）验证了跨视角残差与历史续写训练各自的作用：

| 多视角建模方式 | 历史前缀训练 | PSNR $\uparrow$ | SSIM $\uparrow$ | LPIPS $\downarrow$ | 末段 LPIPS $\downarrow$ | 重叠区 L1 ($10^{-2}$) $\downarrow$ |
| --- | :---: | ---: | ---: | ---: | ---: | ---: |
| 独立视角 | ✓ | 17.84 | 0.7216 | 0.2846 | 0.3275 | 1.664 |
| 空间潜变量拼接（RoboRender 方案） | ✓ | 18.29 | 0.7294 | 0.2727 | 0.3181 | **1.592** |
| 跨视角残差模块 | – | 19.09 | 0.7437 | 0.2554 | 0.3057 | 3.140 |
| **跨视角残差模块（完整版）** | **✓** | **19.33** | **0.7473** | **0.2489** | **0.2934** | 1.650 |

跨视角残差交互同时优于独立视角（LPIPS **0.2846 → 0.2489**）与空间潜变量拼接（0.2727 → 0.2489，末段新帧 LPIPS 0.3181 → 0.2934）；加入历史前缀训练使跨窗口重叠区 L1 误差骤降 **47.5%**（$3.140 \to 1.650 \times 10^{-2}$），同时改善末段续写保真度。

### 3. 真机策略训练与视觉泛化评测

下游策略在三款实体机器人上以相同超参全量微调 **$\pi_{0.5}$**（每任务 80 条演示、3 万步、batch size 256、动作块长度 50），每项任务与条件各测 10 次完整真机执行。

**默认场景迁移（3 平台 4 任务共 120 次真机试验）：**

| 训练数据源（每任务 80 条演示） | 柠檬放置 (Astribot) | 水杯交接 (Astribot) | 抽屉装物 (AgileX) | 玉米放置 (Tienyi 2.0) | 平均成功率 (%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 真实遥操作数据 | **100** | 50 | **80** | **70** | **75.0** |
| 重建仿真直接渲染 | 60 | 20 | 40 | 40 | 40.0 |
| **RoboExpand 合成数据** | 90 | **60** | 70 | **70** | 72.5 |

将仿真原始渲染替换为 RoboExpand 多视角生成视频后，真机成功率提升 **32.5 个百分点**（16/40 → 29/40），距离 80 条真机遥操作数据（30/40）仅差 2.5 个百分点，并在双手协作的*水杯交接*任务上反超真机数据（60% vs. 50%）。

**零新增真机数据的视觉泛化（Astribot 两任务共 200 次真机试验）：** 在同样 80 条演示预算下，RoboExpand 组合 30 条默认场景合成数据与 5 种视觉变化（红/绿/蓝光、更换桌布、水果干扰物或换杯色）各 10 条，对比默认场景 80 条真机演示：

| 任务 | 训练数据 | 红光 | 绿光 | 蓝光 | 更换桌布 | 干扰物 / 换色 | 平均成功率 (%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 柠檬放置 | 真机（默认场景） | 60 | 50 | 60 | 80 | 0 | 50.0 |
| **柠檬放置** | **RoboExpand（混合外观）** | **80** | **100** | **100** | **100** | **70** | **90.0** |
| 水杯交接 | 真机（默认场景） | 10 | 30 | 20 | **40** | **40** | 28.0 |
| **水杯交接** | **RoboExpand（混合外观）** | **50** | **60** | **40** | **40** | **40** | **46.0** |

综合 10 个任务-条件组合，合成外观扩展将真机成功率从 **39.0% 提升至 68.0%**（+29.0 个百分点）。水果干扰物场景下，纯真机策略成功率跌至 **0%**，而 RoboExpand 混合数据达到 **70%**；水杯交接中全部 9 次新增成功来自三类光照变化（+20 至 +40 个百分点），而换桌布与换杯色保持在 40%。

## 优势与局限

**优势。** RoboExpand 将 3D 重建、轨迹规划与多视角视频生成连成同一条以物理接触为锚点的闭环管线。基于动作回放的诊断能捕获纯图像重建发现不了的碰撞间隙、执行器单位和提前掉落问题；选择性 cuRobo 重规划在五款机械臂构型上实现 93.8% 布局扩展；冻结 5B 视频主干叠加 1 亿参数的跨视角残差与 LoRA 适配器，无需在视频模型内部依赖相机标定或 3D 重投影即取得了显著的多视角一致性与真机策略收益。

**局限。** 首先，重建智能体对复杂几何与细腻接触仍有失败案例——作者在附录中如实披露，同一夹爪修正虽修复了玉米抓取，香蕉抓取依然失败，且全文未汇报端到端资产重建的整体成功率与单场景耗时。其次，开放场景盲测中对比基线采用固定深度范围导致 22/100 路腕部深度被截断，使 RoboExpand 的全序列逆深度归一化同时享有输入预处理优势与架构优势（后者已由 Table 6 同输入消融单独验证）。最后，视觉泛化实验的混合训练集直接覆盖了被测的 5 种视觉条件，对完全未见分布外视觉扰动以及复杂灵巧手/可变形物体操作上的真机迁移效果仍有待验证，且水杯交接在换背景与换杯色上尚未展现提升（40% vs. 40%）。

## 对研究与工程的启发

1. **用连续动作回放验收 Real2Sim 资产，并据此区分控制与几何问题。** 对比夹爪指令与实测指节运动、锁定首个物理分歧时刻，可以系统拆解单位/执行器误差与碰撞体误差，避免下游批量产出物理失真的合成轨迹。
2. **多视角视频 Sim2Real 中，跨视角残差瓶颈优于空间潜变量拼接。** 在冻结深度条件 DiT 的四个深度层插入零初始化、带视角角色嵌入的跨视角注意力模块，仅需约 1 亿可训练参数即可超越独立视角与 RoboRender 式空间拼接，且无需相机外参重投影。
3. **长时程仿真轨迹视频化必须在训练期引入历史前缀续写。** 仅对 25% 训练窗口注入 25 帧历史前缀，就能把长视频拼接处的重叠区 L1 误差降低 47.5%，保证多窗口续写视频与仿真器动作标签始终同步。

</div>

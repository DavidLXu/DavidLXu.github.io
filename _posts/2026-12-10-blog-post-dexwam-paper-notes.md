---
title: "[Paper Notes] DexWAM: Learning General Dexterous World Action Model from Egocentric Human Data"
date: 2026-12-10
permalink: /posts/2026/12/dexwam-paper-notes/
excerpt: "DexWAM builds a language-conditioned 6.02B Mixture-of-Transformers dexterous world action model (Wan2.2-TI2V-5B video expert plus 1.02B action DiT trained with flow matching) pretrained on 50K hours of curated and retargeted egocentric human videos in a unified 67-D camera-frame wrist, 20-DoF Wuji2 finger, and camera-motion action space, then post-trained directly on RGB teleoperated robot demonstrations with separate multi-view encoding, 50% wrist-view dropout, and training-time Real-Time Chunking (RTC). On a bimanual Tianji Gento Luna with Wuji2 hands, it reaches 74.0% average success across five real-world dexterous tasks (vs. 23.0% OpenWAM-alpha and 9.0% pi_0.5) and 53.3% mean OOD success."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Dexterous Hands
  - World Action Model
  - Video World Model
  - Flow Matching
  - Hand Retargeting
  - Egocentric Human Data
  - Human-to-Robot Transfer
  - Imitation Learning
  - Bimanual Manipulation
  - Real-Time Chunking
  - Real-World Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

Scaling generalist policies for multi-fingered dexterous hands runs into a steep data wall: real-robot teleoperation is slow and hardware-fragile, while most existing World Action Models (WAMs) target parallel-jaw grippers and rely on human–robot co-training or mid-training stages. **DexWAM** demonstrates direct transfer from **50,000 hours** of curated egocentric human demonstrations to a real bimanual 20-DoF dexterous robot through a **three-stage progressive recipe**—human video-only pretraining, joint human video–action pretraining, and robot-only post-training—eliminating any intermediate cross-embodiment mid-training stage.

The system pairs a four-step egocentric curation pipeline (filtering, adaptive pinch-aware Wuji2 retargeting, post-filtering, and Qwen3.7-plus hierarchical language annotation) with a **6.02B Mixture-of-Transformers (MoT)** architecture uniting a **Wan2.2-TI2V-5B** video expert and a **1.02B** action DiT under an asymmetric joint attention mask. Three design choices carry most of the human-to-robot transfer load: (1) a **unified 67-D action space** combining camera-frame delta wrist poses, 20-DoF absolute finger angles, and **9-D camera extrinsic increments** that separate head motion from hand–object dynamics; (2) **separate multi-view encoding with learnable view embeddings and 50% joint wrist-view dropout** during robot post-training; and (3) **training-time Real-Time Chunking (RTC)** for smooth asynchronous execution. On a bimanual **Tianji Gento Luna** equipped with **20-DoF Wuji2** hands (150 demos/task, RGB-only), DexWAM averages **74.0% SR** across five real-world tasks—outperforming **OpenWAM-$\alpha$ (23.0%)**, **$\pi_{0.5}$ (9.0%)**, and its own **no-human-pretrain baseline (16.0%)**—while achieving **53.3% mean OOD SR** (vs. **11.7%** / **5.0%**) and beating 150-demo non-pretrained policies using only **50 robot demonstrations**.

## Paper and reading version

**DexWAM: Learning General Dexterous World Action Model from Egocentric Human Data**, by **Ruowen Zhao**$^{1,2}$, **Rongxu Cui**$^2$, **Jingrui Pang**$^1$, **Zuyan Liu**$^1$, **Jiangfeng Liu**$^2$, **Jiahui Tian**$^2$, **Shuhe Huang**$^{1,2}$, **Chengwen Zhang**$^1$, **Chendong Xiang**$^{1,2}$, **Kai Ma**$^{1,2}$, **Hengkai Tan**$^{1,2}$, and **Jun Zhu**$^{1,2}$ ($^1$Tsinghua University, $^2$ShengShu). These notes cover **arXiv:2612.09718v1** (December 6, 2026). [arXiv](https://arxiv.org/abs/2612.09718) · [PDF](https://arxiv.org/pdf/2612.09718) · [Project Page](https://zhaorw02.github.io/DexWAM) · [GitHub](https://github.com/zhaorw02/DexWAM)

## Problem statement and motivation

Dexterous manipulation demands coordinated multi-finger control over contact-rich and in-hand dynamics that parallel grippers avoid. Simulation-based RL achieves agile single-skill dexterity yet struggles with object/task breadth and sim-to-real transfer; real-world supervised learning avoids simulation gaps yet stalls on the cost and reliability of multi-finger teleoperation. Egocentric human videos offer orders of magnitude more interaction diversity, as explored in [EgoScale](/posts/2026/02/egoscale-paper-notes/), [EgoSteer](/posts/2026/07/egosteer-paper-notes/), [EGOWAM](/posts/2026/08/egowam-paper-notes/), and [EgoWild2Dex](/posts/2026/10/egowild2dex-paper-notes/), while recent WAMs such as [DreamZero](/posts/2026/03/dreamzero-paper-notes/), [Fast-WAM](/posts/2026/06/fast-wam-paper-notes/), and [Motus2](/posts/2026/09/motus2-paper-notes/) show the value of joint video–action forecasting.

Transferring in-the-wild human video priors directly into real dexterous WAM control still hits three concrete bottlenecks. First, raw egocentric corpora contain pose jumps, out-of-view palms, tracking drift, retargeting artifacts, and overly coarse captions that degrade pretraining if left unfiltered. Second, egocentric video dynamics mix hand–object interaction with human head motion: identical hand actions yield different future frames under different head turns, confusing world–action alignment when head motion is omitted from the action space. Third, human pretraining sees a single head-mounted RGB stream, whereas real robot deployment adds two wrist-mounted cameras and suffers from large-model inference latency. DexWAM addresses all three end to end through data curation, a camera-aware canonical action representation, and targeted robot post-training.

```mermaid
flowchart TD
    A["Raw Egocentric Human Corpus (RGB + SLAM Camera + 21-Keypoint Hand Poses)"] --> B["1. Video & Trajectory Pre-Filtering (Interaction Check, Pose Jump <=0.1m/45deg, Cam <=3m, Palm FOV <=2% Invalid)"]
    B --> C["2. Pinch-Aware Retargeting to 20-DoF Wuji2 & Post-Filtering (Joint Jump <0.5rad, Tip Error <=90/40mm, Dir <=60deg, <=5% Invalid)"]
    C --> D["3. Hierarchical Language Annotation via Qwen3.7-plus (Coarse / Medium / Fine + Trailing Inactivity Trim)"]
    D --> E["Curated 50K-Hour Pretraining Dataset"]
    E --> F["Stage 1: Human Video-Only Pretraining (Wan2.2-TI2V-5B, Flow Matching, 120K steps)"]
    F --> G["Stage 2: Joint Human Video-Action Pretraining (5B Video DiT + 1.02B Action DiT, 67-D Action w/ Camera Deltas, 120K steps)"]
    G --> H["Stage 3: Robot-Only Post-Training (150 Demos/Task, Separate Multi-View Encoding + 50% Wrist Dropout + Training-Time RTC, 10K steps)"]
    H --> I["Real-World Bimanual Tianji Gento Luna + Dual 20-DoF Wuji2 Hands (10-Step Joint Denoising, 2.92 s/chunk)"]
```

## Core method

### 1. 50K-hour egocentric human data curation pipeline

DexWAM builds its **~50K-hour** pretraining corpus from an in-house collection of skill-rich egocentric human manipulation videos spanning eight broad domains (Household, Food & Hospitality, Industry & Maintenance, Retail & Logistics, Office & Electronics, Health & Beauty, Sports & Fitness, and Clothing). Raw recordings come with estimated MediaPipe 3D hand keypoints, wrist poses in a SLAM world frame, and camera extrinsics, then pass through three strict curation stages:

- **Video and trajectory pre-filtering:** Discards clips lacking clear hand–object interactions or valid calibration. Flags frame-to-frame wrist or camera discontinuities exceeding both an absolute threshold ($0.1\text{ m}$ translation or $45^\circ$ rotation) and a per-episode MAD robust z-score of $8$, removes episodes whose right head-mounted camera drifts $> 3\text{ m}$ from its start position, projects both palms into the image plane ($u = f_x X_c/Z_c + c_x$, $v = f_y Y_c/Z_c + c_y$) to invalidate out-of-FOV frames, and drops episodes with $> 2\%$ invalid frames.
- **Pinch-aware kinematic retargeting and post-filtering:** Each hand's 21 keypoints are centered at the wrist, rotated into a local wrist frame $B_t^h$ (estimated from wrist plus index/middle MCP landmarks), and aligned to the Wuji2 frame via fixed calibration $C^h$: $x_{t,i}^h = C^h (B_t^h)^\top (p_{t,i}^h - p_{t,0}^h)$. To absorb morphology differences, target finger landmarks preserve human segment unit directions $d_{t,f,k}$ while substituting Wuji2 URDF segment lengths $\ell_{f,k}^r$ via $\hat{p}_{t,f,k} = \hat{p}_{t,f,k-1} + \ell_{f,k}^r d_{t,f,k}$. Joint angles $q_t^\star \in \mathcal{Q} \subset \mathbb{R}^{20}$ are then solved per frame (up to 20 iterations initialized from $q_{t-1}^\star$, followed by a first-order low-pass filter):

$$
q_t^\star = \arg\min_{q \in \mathcal{Q}} \sum_{f \in \mathcal{F}} \Big[(1 - \alpha_{t,f}) L_{\text{full},t}^f(q) + \alpha_{t,f} L_{\text{tip},t}^f(q)\Big] + \lambda \|q - q_{t-1}^\star\|_2^2.
$$

Here $L_{\text{full},t}^f$ applies Huber loss across three landmarks per finger (PIP/DIP/tip for non-thumb; MCP/IP/tip for thumb), while $L_{\text{tip},t}^f$ weights fingertip position and distal segment orientation to preserve precision pinches. The adaptive weight $\alpha_{t,f} = \alpha_{\min} + (\alpha_{\max} - \alpha_{\min})\,\mathrm{clip}\big(\frac{d_{\text{far}} - d_{t,f}}{d_{\text{far}} - d_{\text{near}}}, 0, 1\big)$ shifts focus toward fingertip accuracy when thumb-to-fingertip distance $d_{t,f}$ shrinks between $d_{\text{far}} = 0.04\text{ m}$ and $d_{\text{near}} = 0.02\text{ m}$ (the thumb uses the max across the other four fingers). Post-filtering rejects adjacent frames with wrist-local keypoint jumps $> 3\text{ cm}$ or joint jumps $\ge 0.5\text{ rad}$ (at MAD z-score $> 8$), or forward-kinematics fingertip errors exceeding $90\text{ mm}$ max, $40\text{ mm}$ mean, or $60^\circ$ wrist-to-tip angle; invalid masks dilate by $\pm 2$ frames and episodes with $\ge 5\%$ invalid frames are discarded.
- **Hierarchical language annotation:** **Qwen3.7-plus** segments long multi-skill videos into contiguous, gap-free intervals at **coarse** (overall task), **medium** (semantically complete subtasks), and **fine** (atomic skills $\ge 50$ sampled frames with standardized action labels such as `Grasp`, `Insert`, `Rotate`, `Squeeze`, `Stack`) granularities. Excessively long trailing inactivity segments are pruned, with the final valid action segment extended to the end of the clip.

### 2. Mixture-of-Transformers architecture and asymmetric joint attention

DexWAM adopts a **Mixture-of-Transformers (MoT)** design coupling two 30-layer DiT experts with shared depth and attention-head geometry (**24 heads**, head dim **128**): a **5.00B Video Expert** initialized from **Wan2.2-TI2V-5B** (hidden dim 3,072, FFN 14,336) and a lightweight **1.02B Action Expert** (hidden dim 1,024, FFN 4,096). A pretrained **T5** text encoder supplies instruction features via cross-attention, and a video **VAE** encodes visual frames into latent tokens; both stay frozen throughout all three training stages. Learnable **view embeddings** are added to video tokens so the same backbone handles single-view human clips and three-view robot observations cleanly.

Crucially, multimodal joint attention uses an **asymmetric mask**: noisy future video tokens $z_{1:F}$ attend strictly to video tokens ($z_0, z_{1:F}$), while action tokens $a_{1:H}$ attend bidirectionally within the action chunk and attend to both the clean current frame $z_0$ and noisy future video latents $z_{1:F}$. This layout lets future visual predictions steer action generation while preventing noisy action tokens from perturbing video dynamics.

### 3. Unified 67-D camera-aware action space

To align wrist trajectories with egocentric visual changes across human and robot embodiments, world-frame wrist poses $(p_s^w, R_s^w)$ over horizon $s \in \{t, \dots, t+H\}$ are transformed into the current camera frame $\mathcal{F}_c^t$ via $(R_t^{cw}, t_t^{cw})$ and expressed as relative deltas from time $t$:

$$
p_s^{c,t} = R_t^{cw} p_s^w + t_t^{cw}, \qquad R_s^{c,t} = R_t^{cw} R_s^w, \qquad \Delta p_{t,k} = p_{t+k}^{c,t} - p_t^{c,t}, \qquad \Delta R_{t,k} = R_{t+k}^{c,t} (R_t^{c,t})^\top.
$$

Encoding $\Delta R_{t,k}$ as a 6D rotation $\Delta r_{t,k} = \mathrm{rot6d}(\Delta R_{t,k})$ yields a 9-D wrist delta per arm, paired with 20-D absolute Wuji2 finger joint angles $q_{t+k} \in \mathbb{R}^{20}$ (in radians). To explicitly explain viewpoint shifts caused by human head movement in egocentric clips, DexWAM appends **9-D camera extrinsic increments** $\Delta c_{t,k}$ to form the unified **67-D** action vector:

$$
a_{t,k} = \Big[\underbrace{\Delta p_{t,k}^L, \Delta r_{t,k}^L}_{9},\; \underbrace{q_{t+k}^L}_{20},\; \underbrace{\Delta p_{t,k}^R, \Delta r_{t,k}^R}_{9},\; \underbrace{q_{t+k}^R}_{20},\; \underbrace{\Delta c_{t,k}}_{9}\Big] \in \mathbb{R}^{67}.
$$

Both video latents and action chunks train under flow matching ($z_{\tau_v} = (1 - \tau_v)z + \tau_v \epsilon_v$, $u_v = \epsilon_v - z$, and analogously for $a_{\tau_a}, u_a$) with equal loss weights $\lambda_v = \lambda_a = 1$:

$$
\mathcal{L} = \lambda_v \mathcal{L}_{\text{vid}} + \lambda_a \mathcal{L}_{\text{act}}, \qquad \mathcal{L}_{\text{vid}} = \mathbb{E}\big[\|v_\theta^{\text{vid}}(z_{\tau_v}, \tau_v, c) - u_v\|_2^2\big], \qquad \mathcal{L}_{\text{act}} = \mathbb{E}\big[\|v_\theta^{\text{act}}(a_{\tau_a}, \tau_a, z_{\tau_v}, c) - u_a\|_2^2\big].
$$

### 4. Three-stage progressive training and robot post-training adaptation

Training proceeds strictly from human-only data to robot-only data:

1. **Stage 1 — Human video-only pretraining (120K steps, global batch 512):** Adapts Wan2.2-TI2V-5B on 13-frame human clips (stride 4, $384 \times 480$, video flow shift 6.0, AdamW lr $2\times 10^{-5}$, linear schedule) to internalize egocentric hand–object dynamics before introducing action supervision.
2. **Stage 2 — Joint human video–action pretraining (120K steps, global batch 512):** Co-trains the Video Expert and 1.02B Action Expert on curated human video–67-D action pairs ($H=24$, action flow shift 1.0, $\lambda_v=\lambda_a=1$).
3. **Stage 3 — Robot-only post-training (10K steps, global batch 32, cosine lr $2\times 10^{-5}$):** Fine-tunes both experts end to end per task on **150 teleoperated robot trajectories** (using native Wuji2 joint angles directly without offline retargeting) with three adaptation mechanisms:
   - **Separate multi-view encoding:** Encodes head ($320\times 576$) and dual wrist ($128\times 224$) views independently with learnable view embeddings, preserving each camera's spatial layout and matching the single-view spatial distribution seen during human pretraining.
   - **50% random wrist-view dropout:** Drops wrist-camera inputs jointly with probability $0.5$ during post-training so the policy absorbs fine wrist details while staying anchored to human head-view priors.
   - **Training-time Real-Time Chunking (RTC):** Following training-time action conditioning ([RTC](/posts/2026/07/realtime-chunking-rtc-vlash/)), samples an inference-delay prefix length $d \sim \mathcal{U}(0, 13)$, pins the first $d$ actions to previously committed ground-truth commands as clean prefix tokens, and excludes them from $\mathcal{L}_{\text{act}}$ so chunks stitch smoothly under real-time latency.

At deployment, DexWAM jointly denoises future video latents and 24-step action chunks in **10 denoising steps** on a single NVIDIA RTX 5090 GPU.

## Experiments and main results

### 1. Real-world benchmark across five dexterous manipulation tasks

All policies run on a bimanual **Tianji Gento Luna** robot with two **20-DoF Wuji2** hands using RGB-only observations (one head camera, two wrist cameras), fine-tuned on the same **150 teleoperated trajectories per task** (collected via PICO VR arm tracking and Manus gloves for thumb/index/middle finger control) and evaluated over **20 matched rollouts per task** using final Success Rate (SR) and normalized Progress Score (PSR):

| Method | Stack Cups (Fine) SR / PSR | Spray Flower (Contact) SR / PSR | Flip Box (Contact) SR / PSR | Grasp Tubes (Multi-finger) SR / PSR | Sort Objects (Long-horizon) SR / PSR | Mean SR ↑ |
| --- | :---: | :---: | :---: | :---: | :---: | ---: |
| $\pi_{0.5}$ | 10% / 0.150 | 10% / 0.250 | 5% / 0.075 | 20% / 0.467 | 0% / 0.250 | 9.0% |
| OpenWAM-$\alpha$ | 15% / 0.200 | 15% / 0.325 | 5% / 0.100 | 40% / 0.600 | 40% / 0.600 | 23.0% |
| DexWAM w/o pretrain | 50% / 0.675 | 15% / 0.350 | 5% / 0.075 | 10% / 0.367 | 0% / 0.200 | 16.0% |
| DexWAM (50% pretrain data) | **100% / 1.000** | 75% / 0.825 | 30% / 0.600 | 40% / 0.617 | 35% / 0.550 | 56.0% |
| **DexWAM (Full 50K h)** | **100% / 1.000** | **90% / 0.925** | **45% / 0.700** | **70% / 0.850** | **65% / 0.875** | **74.0%** |

Without egocentric human pretraining, initializing directly from Wan2.2-5B yields only **16.0% mean SR** (0% on long-horizon sorting and 5% on box flipping). Adding 50% of the human corpus lifts mean SR to **56.0%**, and scaling to the full 50K hours pushes it to **74.0%**, surpassing **OpenWAM-$\alpha$** by **+51.0 pp** and **$\pi_{0.5}$** by **+65.0 pp**.

### 2. Scaling behavior, few-shot robot data efficiency, and OOD generalization

- **Pretraining data scaling (Fig. 6):** Pretraining on **100 h, 1K h, 10K h, and 50K h** yields monotonically lower held-out validation action loss; 100 h and 1K h curves overfit early, whereas 10K h and 50K h continue improving cleanly across 60K steps.
- **Few-shot robot data efficiency (Table 2):** Evaluated across **50, 100, and 150** robot demonstrations on Stacking, Spraying, and Grasping, human-pretrained DexWAM with only **50 robot demos** outperforms the non-pretrained model trained on **150 demos** across every task (**80% vs. 50%** on Stacking, **50% vs. 15%** on Spraying, **30% vs. 10%** on Grasping), and continues scaling smoothly up to **100% / 90% / 70%** at 150 demos.
- **Zero-shot OOD generalization (Table 3):** Across spatial layout shifts (*Stacking*, Layout OOD), novel object sizes/identities (*Flipping*, Object OOD), and unseen backgrounds (*Grasping*, Background OOD), DexWAM widens its lead:

| Method | Stacking (Layout OOD) SR / PSR | Flipping (Object OOD) SR / PSR | Grasping (Bg. OOD) SR / PSR | Mean OOD SR ↑ |
| --- | :---: | :---: | :---: | ---: |
| $\pi_{0.5}$ | 5% / 0.125 | 0% / 0.025 | 10% / 0.367 | 5.0% |
| OpenWAM-$\alpha$ | 5% / 0.100 | 0% / 0.050 | 30% / 0.517 | 11.7% |
| DexWAM w/o pretrain | 30% / 0.450 | 0% / 0.025 | 10% / 0.400 | 13.3% |
| DexWAM (50% pretrain) | 80% / 0.875 | 10% / 0.425 | 35% / 0.583 | 41.7% |
| **DexWAM (Full 50K h)** | **100% / 1.000** | **20% / 0.550** | **40% / 0.617** | **53.3%** |

### 3. Ablation studies on transfer and deployment mechanisms

Four controlled ablations isolate why each architectural and post-training choice matters:

| Ablation Axis | Variant | Quantitative Result | Main Finding |
| --- | --- | --- | --- |
| **Camera extrinsic tokens** (Table 4, 10K h) | w/o vs. **w/ camera tokens** | Stacking 95% → **100%**; Spraying 35% → **60%** (PSR 0.575 → 0.750); Grasping 30% → **30%** (PSR 0.550 → **0.600**) | Explicit head-motion supervision stops viewpoint shifts from polluting hand–object action learning (also lower val loss in Fig. 10). |
| **Multi-view & wrist dropout** (Fig. 7, 3-task avg) | Tiled concat / Sep. w/o drop / Inf. w/o wrist / **Full (50% drop)** | **60.0%** / **73.3%** / **65.0%** / **86.7%** | Separate view encoding beats image tiling by +13.3 pp; 50% wrist dropout adds another +13.4 pp while preserving real wrist utility (removing wrist at test time drops SR by 21.7 pp). |
| **Training-time RTC** (Table 5, *Spray Flower*, 1× RTX 5090) | Sync / Inf.-time RTC / **Train-time RTC** | 7.00 s (65%, 0.800) → 3.17 s (75%, 0.850) → **2.92 s/chunk (90% SR, 0.925 PSR)** | Training-time RTC cuts chunk cycle time by **2.4×** over synchronous execution and adds **+25 pp SR** (+15 pp over inference-time RTC). |
| **Stage 1 video pretraining** (Fig. 9) | w/o vs. **w/ Stage 1** | Lower total, video, and action validation losses throughout 120K Stage 2 steps | Adapting the video backbone to egocentric dynamics first accelerates downstream joint video–action convergence. |

## Strengths and limitations

- **Strengths:** Clean, well-ablated human-to-robot transfer recipe that removes cross-embodiment mid-training; strong evidence that scaling curated egocentric human data (100 h → 50K h) translates directly into real-world dexterous success, 3× robot data efficiency, and OOD robustness; practical engineering insights—especially camera-motion tokens, separate view embeddings + 50% wrist dropout, and training-time RTC—that transfer easily to other WAM stacks.
- **Limitations:** The 50K-hour dataset is an in-house corpus and is retargeted specifically to the 20-DoF Wuji2 hand during pretraining, leaving cross-hand generalization across heterogeneous robot hands untested; robot post-training is still **task-specific** (independent fine-tuning per task with 150 demos) instead of a single multi-task generalist checkpoint; policies rely purely on RGB without tactile feedback, which limits contact-rich force modulation (e.g., *Flip the Box* reaches 45% ID and 20% Object-OOD SR); and 10-step joint video–action denoising on an RTX 5090 still takes ~2.92 s per 24-step chunk, slower than lightweight action-only or distilled-step decoders.

## Takeaways for research and practice

1. **Explain head motion inside the action space when pretraining on egocentric video.** In world–action models, unmodeled head motion creates irreducible stochasticity in future frames; appending 9-D camera deltas turns that noise into structured supervision and lifts downstream real-robot spraying SR from 35% to 60%.
2. **Never tile new robot cameras onto a single-view pretrained video backbone.** Image concatenation breaks the pretrained spatial geometry (**60.0% SR**), whereas separate view encoding with learnable view embeddings (**73.3%**) plus **50% wrist-view dropout** (**86.7%**) preserves human head-view priors while still exploiting wrist views at test time.
3. **Training-time RTC is essential for deploying 6B-scale WAMs on contact-rich dexterity.** Masking a randomly sampled prefix $d \sim \mathcal{U}(0, d_{\max})$ during fine-tuning improves both speed (7.00 s → 2.92 s/chunk) and accuracy (65% → 90% SR on *Spray the Flower*) over synchronous or inference-only chunking.
4. **Data hygiene beats raw volume for dexterous retargeting.** Combining dual-threshold jump detection (absolute + MAD z-score), pinch-adaptive IK ($\alpha_{t,f}$ between 2–4 cm), and post-retargeting FK error bounds keeps 50K hours of human videos clean enough to drive real 20-DoF hand control without simulation refinement.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

通用多指灵巧手策略的规模化面临明显的数据瓶颈：真机遥操作成本高、硬件脆弱，而现有世界动作模型（WAM）大多聚焦二指夹爪，或依赖人机混训的 mid-training 阶段。**DexWAM** 给出了一套无需人机混训的**三阶段渐进式迁移方案**——纯人类视频预训练、人类视频-动作联合预训练、纯机器人后训练——把超过 **5 万小时**清洗后的第一视角人类操作数据直接迁移到真实双臂 20 自由度灵巧手平台。

系统由两部分构成：前端是一套四步第一视角数据处理管线（交互与轨迹滤波、自适应捏合感知的 Wuji2 运动学重定向、重定向后过滤、以及基于 Qwen3.7-plus 的分层语言标注）；模型采用 **6.02B 混合 Transformer（MoT）** 架构，将 **Wan2.2-TI2V-5B** 视频专家与 **1.02B** 动作 DiT 通过非对称联合注意力掩码耦合。支撑高效人机迁移的核心设计有三项：（1）**统一 67 维动作空间**，把相机坐标系下的手腕增量、20-DoF 绝对手指关节角与 **9 维相机外参增量**拼在一起，将头部运动与手物交互动态解耦；（2）机器人后训练阶段的**独立多视角编码（可学习视角嵌入）+ 50% 腕部视角随机丢弃**；（3）**训练期实时分块（Training-time RTC）**以消除大模型推理延迟带来的执行抖动。在配备双 **20-DoF Wuji2** 灵巧手的 **Tianji Gento Luna** 双臂真机上（仅 RGB 输入、每任务 150 条遥操作数据），DexWAM 在五项真实灵巧任务上平均成功率达 **74.0%**，显著领先 **OpenWAM-$\alpha$（23.0%）**、**$\pi_{0.5}$（9.0%）**及无人类预训练基线（**16.0%**）；三项 OOD 泛化平均成功率达 **53.3%**（对比 **11.7%** / **5.0%**），且仅用 **50 条**机器人演示即可在全部代表任务上超过使用 **150 条**演示的无预训练模型。

## 论文与阅读版本

**DexWAM: Learning General Dexterous World Action Model from Egocentric Human Data**，作者为 **Ruowen Zhao**$^{1,2}$、**Rongxu Cui**$^2$、**Jingrui Pang**$^1$、**Zuyan Liu**$^1$、**Jiangfeng Liu**$^2$、**Jiahui Tian**$^2$、**Shuhe Huang**$^{1,2}$、**Chengwen Zhang**$^1$、**Chendong Xiang**$^{1,2}$、**Kai Ma**$^{1,2}$、**Hengkai Tan**$^{1,2}$、**Jun Zhu**$^{1,2}$（$^1$清华大学，$^2$生数科技）。本笔记对应 **arXiv:2612.09718v1**（2026 年 12 月 6 日）。[arXiv](https://arxiv.org/abs/2612.09718) · [PDF](https://arxiv.org/pdf/2612.09718) · [Project Page](https://zhaorw02.github.io/DexWAM) · [GitHub](https://github.com/zhaorw02/DexWAM)

## 问题与动机

灵巧手操作要求多指协同控制接触动力学与手内物体运动，复杂度远高于平行夹爪。基于仿真的强化学习在单一技能上表现突出，但在任务与物体覆盖度以及 sim-to-real 迁移上受限；直接采集真机监督数据能绕开仿真鸿沟，但多指遥操作成本高且硬件稳定性不足。第一视角人类视频提供了远超真机规模的交互先验（如 [EgoScale](/posts/2026/02/egoscale-paper-notes/)、[EgoSteer](/posts/2026/07/egosteer-paper-notes/)、[EGOWAM](/posts/2026/08/egowam-paper-notes/)、[EgoWild2Dex](/posts/2026/10/egowild2dex-paper-notes/) 的探索），同时 [DreamZero](/posts/2026/03/dreamzero-paper-notes/)、[Fast-WAM](/posts/2026/06/fast-wam-paper-notes/)、[Motus2](/posts/2026/09/motus2-paper-notes/) 等世界动作模型也验证了视频预测与动作联合建模的潜力。

要将野外第一视角人类视频直接迁移到真机灵巧手 WAM 控制，必须同时越过三道障碍：其一，原始人类视频充满位姿跳变、手掌出画、相机漂移、重定向误差与过粗文本标签；其二，第一视角视频的画面变化同时受手物操作与头部运动驱动，若动作空间缺少头部运动信息，相同的手部动作会对应截然不同的未来画面，破坏视觉-动作对齐；其三，人类预训练只有单路头戴视角，而真机部署会引入两路腕部相机，且 6B 级视频-动作模型的推理延迟极易引发真机动作顿挫。DexWAM 通过数据清洗管线、相机感知统一动作空间与针对性后训练策略系统地解决了这三类问题。

```mermaid
flowchart TD
    A["原始第一视角人类数据 (RGB + SLAM 相机外参 + 21 关键点手部姿态)"] --> B["1. 视频与轨迹预过滤 (手物交互筛选、位姿跳变<=0.1m/45度、相机位移<=3m、手掌出画<=2%)"]
    B --> C["2. 捏合感知 Wuji2 20-DoF 重定向与后过滤 (关节跳变<0.5rad、指尖误差<=90/40mm、方向<=60度、失效帧<=5%)"]
    C --> D["3. Qwen3.7-plus 分层语言标注 (粗/中/细三粒度时序切分 + 尾部静止段裁剪)"]
    D --> E["清洗后的 50K 小时预训练语料"]
    E --> F["阶段 1: 人类纯视频预训练 (Wan2.2-TI2V-5B 流匹配, 120K 步)"]
    F --> G["阶段 2: 人类视频-动作联合预训练 (5B 视频 DiT + 1.02B 动作 DiT, 含相机增量的 67-D 动作, 120K 步)"]
    G --> H["阶段 3: 纯机器人后训练 (每任务 150 条演示, 独立多视角编码 + 50% 腕部丢弃 + 训练期 RTC, 10K 步)"]
    H --> I["Tianji Gento Luna 双臂 + 双 20-DoF Wuji2 灵巧手真机部署 (10 步联合去噪, 2.92 s/块)"]
```

## 核心方法

### 1. 5 万小时第一视角人类数据清洗管线

作者从内部采集的多技能第一视角人类操作数据中构建了约 **50K 小时**预训练语料，覆盖家居、餐饮酒店、工业维修、零售物流、办公电子、美妆个护、运动健身、服饰整理八大领域。原始数据包含 MediaPipe 3D 手部 21 关键点、SLAM 世界系腕部位姿与相机标定，经过三步严格处理：

- **视频与轨迹预过滤：** 先筛除缺少清晰手物交互或标定不完整的片段。帧间手腕或相机位姿若同时超过绝对阈值（平移 $>0.1\text{ m}$ 或旋转 $>45^\circ$）与单回合 MAD 鲁棒 z 分数 $8$，即判为跳变；右眼头戴相机相对起点位移超过 $3\text{ m}$ 的整段轨迹（大范围移动或跟踪漂移）直接丢弃；将双手掌心投影到像平面（$u = f_x X_c/Z_c + c_x$，$v = f_y Y_c/Z_c + c_y$），任一手掌出画记为无效帧，无效帧占比超过 $2\%$ 的片段被剔除。
- **捏合感知运动学重定向与后过滤：** 先将每只手的 21 个关键点以手腕为中心变换至局部腕部坐标系 $B_t^h$（由手腕及食指、中指 MCP 关键点估计），再乘固定校准旋转 $C^h$ 对齐到 Wuji2 手坐标系：$x_{t,i}^h = C^h (B_t^h)^\top (p_{t,i}^h - p_{t,0}^h)$。为弥合人手与机械手尺寸差异，逐指段保留人手指节的单位方向 $d_{t,f,k}$，同时替换为 Wuji2 URDF 指段长度 $\ell_{f,k}^r$，递推得到目标位置 $\hat{p}_{t,f,k} = \hat{p}_{t,f,k-1} + \ell_{f,k}^r d_{t,f,k}$。随后在关节限位 $\mathcal{Q} \subset \mathbb{R}^{20}$ 内逐帧求解带时序平滑的逆运动学（每帧最多 20 次迭代，以上一帧解 $q_{t-1}^\star$ 初始化，优化后经一阶低通滤波）：

$$
q_t^\star = \arg\min_{q \in \mathcal{Q}} \sum_{f \in \mathcal{F}} \Big[(1 - \alpha_{t,f}) L_{\text{full},t}^f(q) + \alpha_{t,f} L_{\text{tip},t}^f(q)\Big] + \lambda \|q - q_{t-1}^\star\|_2^2.
$$

其中 $L_{\text{full},t}^f$ 对每根手指的 3 个关键点（四指为 PIP/DIP/指尖，拇指为 MCP/IP/指尖）施加 Huber 损失，$L_{\text{tip},t}^f$ 同时约束指尖位置与末端指节方向以保真捏合动作。自适应权重 $\alpha_{t,f} = \alpha_{\min} + (\alpha_{\max} - \alpha_{\min})\,\mathrm{clip}\big(\frac{d_{\text{far}} - d_{t,f}}{d_{\text{far}} - d_{\text{near}}}, 0, 1\big)$ 随人手拇指尖与对应指尖距离 $d_{t,f}$ 在 $d_{\text{far}}=0.04\text{ m}$ 与 $d_{\text{near}}=0.02\text{ m}$ 之间动态切换（拇指取其余四指权重的最大值）：手指张开时侧重整指姿态，靠近捏合时侧重指尖精度。重定向后过滤进一步筛除腕部局部关键点跳变 $>3\text{ cm}$ 或关节角跳变 $\ge 0.5\text{ rad}$（且 MAD z 分数 $>8$）的相邻帧，以及前向运动学指尖最大误差 $>90\text{ mm}$、平均误差 $>40\text{ mm}$ 或腕到指尖方向误差 $>60^\circ$ 的帧；失效掩码向前后各扩 2 帧，无效帧达 $5\%$ 及以上的轨迹全部淘汰。
- **分层语言标注：** 使用 **Qwen3.7-plus** 将长视频切分为无间隙、不重叠的三级标注：**粗粒度（coarse）**概括整体任务，**中粒度（medium）**划分语义完整子任务，**细粒度（fine）**按技能切换切分原子动作（通常 $\ge 50$ 采样帧，附带 `Grasp`、`Insert`、`Rotate`、`Squeeze`、`Stack` 等标准技能标签），并裁剪尾部过长的静止或非操作段，将最后一段有效操作延伸至视频末尾。

### 2. 混合 Transformer（MoT）架构与非对称联合注意力

DexWAM 采用双专家 **Mixture-of-Transformers（MoT）** 架构，两个专家层数均为 **30 层**、注意力头配置相同（**24 头**、单头维度 **128**）：**视频专家**初始化自 **Wan2.2-TI2V-5B**（**5.00B** 参数，隐藏维 3,072，FFN 14,336），**动作专家**为轻量化 DiT（**1.02B** 参数，隐藏维 1,024，FFN 4,096）。预训练 **T5** 文本编码器通过交叉注意力注入指令特征，视频 **VAE** 负责将图像压缩为潜空间 token，二者在全部三个阶段保持冻结。视频 token 额外叠加可学习的**视角嵌入（view embeddings）**，使同一主干无缝兼容单视角人类预训练与多视角机器人后训练。

多模态联合注意力采用**非对称掩码**：加噪的未来视频 token $z_{1:F}$ 仅关注全部视频 token（$z_0, z_{1:F}$），屏蔽动作侧的反向干扰；动作 token $a_{1:H}$ 在动作块内部双向互看，同时关注干净首帧 $z_0$ 与加噪未来视频潜变量 $z_{1:F}$，让预测出的未来视觉动态直接引导动作去噪。

### 3. 含相机运动的统一 67 维动作空间

为了让手腕动作与第一视角画面变化严格对齐，模型将时间窗 $s \in \{t, \dots, t+H\}$ 内的世界系腕部位姿 $(p_s^w, R_s^w)$ 转换到当前帧相机坐标系 $\mathcal{F}_c^t$，并表示为相对当前帧 $t$ 的增量：

$$
p_s^{c,t} = R_t^{cw} p_s^w + t_t^{cw}, \qquad R_s^{c,t} = R_t^{cw} R_s^w, \qquad \Delta p_{t,k} = p_{t+k}^{c,t} - p_t^{c,t}, \qquad \Delta R_{t,k} = R_{t+k}^{c,t} (R_t^{c,t})^\top.
$$

相对旋转采用 6D 表示 $\Delta r_{t,k} = \mathrm{rot6d}(\Delta R_{t,k})$，与位置增量拼成每臂 9 维腕部动作，再与每只 Wuji2 手的 20 维绝对手指关节角 $q_{t+k} \in \mathbb{R}^{20}$（弧度）组合。针对第一视角视频中常见的头部主动转角（找物体、避遮挡），动作向量末尾额外拼接 **9 维相机外参增量** $\Delta c_{t,k}$，构成统一 **67 维**动作表示：

$$
a_{t,k} = \Big[\underbrace{\Delta p_{t,k}^L, \Delta r_{t,k}^L}_{9},\; \underbrace{q_{t+k}^L}_{20},\; \underbrace{\Delta p_{t,k}^R, \Delta r_{t,k}^R}_{9},\; \underbrace{q_{t+k}^R}_{20},\; \underbrace{\Delta c_{t,k}}_{9}\Big] \in \mathbb{R}^{67}.
$$

视频潜变量与动作块均使用流匹配（Flow Matching）目标联合训练（$z_{\tau_v} = (1-\tau_v)z + \tau_v \epsilon_v$，$u_v = \epsilon_v - z$，动作侧同理），损失权重 $\lambda_v = \lambda_a = 1$：

$$
\mathcal{L} = \lambda_v \mathcal{L}_{\text{vid}} + \lambda_a \mathcal{L}_{\text{act}}, \qquad \mathcal{L}_{\text{vid}} = \mathbb{E}\big[\|v_\theta^{\text{vid}}(z_{\tau_v}, \tau_v, c) - u_v\|_2^2\big], \qquad \mathcal{L}_{\text{act}} = \mathbb{E}\big[\|v_\theta^{\text{act}}(a_{\tau_a}, \tau_a, z_{\tau_v}, c) - u_a\|_2^2\big].
$$

### 4. 三阶段渐进式训练与真机后训练适配

整个训练管线从纯人类数据平滑过渡到纯机器人数据：

1. **阶段 1：人类纯视频预训练（120K 步，全局 batch 512）：** 在 13 帧、步幅 4、$384 \times 480$ 的清洗人类视频上微调 Wan2.2-TI2V-5B（video flow shift 6.0，AdamW 学习率 $2\times 10^{-5}$，线性调度），先建立第一视角手物交互的视觉动力学先验。
2. **阶段 2：人类视频-动作联合预训练（120K 步，全局 batch 512）：** 在人类视频与 67-D 动作对上联合训练视频专家和 1.02B 动作专家（动作预测长度 $H=24$，action flow shift 1.0，$\lambda_v = \lambda_a = 1$）。
3. **阶段 3：纯机器人后训练（10K 步，全局 batch 32，余弦学习率 $2\times 10^{-5}$）：** 使用每任务 **150 条**真机遥操作轨迹（直接读取 Wuji2 原生 20-DoF 关节角，无需离线重定向）端到端微调双专家，并加入三项关键适配：
   - **独立多视角编码：** 将头部视角（$320\times 576$）与双腕部视角（$128\times 224$）分开编码并叠加可学习视角嵌入，保持每个视角的原始空间结构，避免拼接大图破坏预训练空间分布。
   - **50% 腕部视角随机丢弃：** 后训练中以 0.5 的概率同时丢弃两路腕部图像，抑制策略对腕部相机的过度依赖，保留从人类头戴视角学到的操作先验。
   - **训练期实时分块（Training-time RTC）：** 借鉴训练期动作条件化（[RTC](/posts/2026/07/realtime-chunking-rtc-vlash/)），每次采样模拟延迟前缀 $d \sim \mathcal{U}(0, 13)$，将前 $d$ 步固定为已提交的干净历史动作且不计入 $\mathcal{L}_{\text{act}}$，让前后动作块在异步推理下平滑衔接。

真机部署时，模型在单张 NVIDIA RTX 5090 上用 **10 步**联合去噪同时生成未来视频潜变量与 24 步动作块。

## 实验与主要结果

### 1. 五项真实灵巧操作任务主对比

所有方法均部署在配备双 **20-DoF Wuji2** 灵巧手的 **Tianji Gento Luna** 双臂平台上，仅输入 1 路头部 + 2 路腕部 RGB 图像。遥操作数据由 PICO VR（控制双臂）与 Manus 手套（拇指、食指、中指重定向至 Wuji2）采集，每任务 150 条；评测在对齐初始状态下每任务执行 **20 次**真机 rollout，报告最终成功率（SR）与归一化进度得分（PSR）：

| 方法 | 叠杯子（精细控制） SR / PSR | 喷花（富接触） SR / PSR | 翻纸盒（富接触） SR / PSR | 抓双试管（多指协同） SR / PSR | 物品分类（长时程） SR / PSR | 平均 SR ↑ |
| --- | :---: | :---: | :---: | :---: | :---: | ---: |
| $\pi_{0.5}$ | 10% / 0.150 | 10% / 0.250 | 5% / 0.075 | 20% / 0.467 | 0% / 0.250 | 9.0% |
| OpenWAM-$\alpha$ | 15% / 0.200 | 15% / 0.325 | 5% / 0.100 | 40% / 0.600 | 40% / 0.600 | 23.0% |
| DexWAM（无人类预训练） | 50% / 0.675 | 15% / 0.350 | 5% / 0.075 | 10% / 0.367 | 0% / 0.200 | 16.0% |
| DexWAM（50% 人类数据） | **100% / 1.000** | 75% / 0.825 | 30% / 0.600 | 40% / 0.617 | 35% / 0.550 | 56.0% |
| **DexWAM（全量 50K 小时）** | **100% / 1.000** | **90% / 0.925** | **45% / 0.700** | **70% / 0.850** | **65% / 0.875** | **74.0%** |

即便从强大的 Wan2.2-5B 视频基座初始化，缺少第一视角人类预训练时直接微调真机数据平均成功率也仅有 **16.0%**（长时程分类为 0%，翻纸盒仅 5%）。引入 50% 人类预训练数据后平均成功率跃升至 **56.0%**，全量 50K 小时进一步推高至 **74.0%**，领先 **OpenWAM-$\alpha$** **51.0 个百分点**，领先 **$\pi_{0.5}$** **65.0 个百分点**。

### 2. 数据规模效应、少样本真机效率与 OOD 泛化

- **人类预训练规模曲线（图 6）：** 在 **100 小时、1K 小时、10K 小时、50K 小时**四个量级上，留出验证集的动作预测损失随数据规模单调下降；100 小时与 1K 小时较早出现过拟合，而 10K 与 50K 小时在 60K 步内持续稳定收敛。
- **后训练机器人数据效率（表 2）：** 在叠杯子、喷花、抓试管三项任务上比较 50 / 100 / 150 条机器人演示。经人类预训练的 DexWAM 仅用 **50 条**真机演示就全面超过使用 **150 条**演示的无预训练模型（叠杯子 **80% vs. 50%**、喷花 **50% vs. 15%**、抓试管 **30% vs. 10%**），并在 150 条时进一步涨至 **100% / 90% / 70%**。
- **零样本 OOD 泛化（表 3）：** 在空间布局偏移（叠杯子 Layout OOD）、未见物体尺寸与外观（翻纸盒 Object OOD）以及未见背景（抓试管 Bg. OOD）三项测试中，DexWAM 同样随预训练数据增长而稳步提升：

| 方法 | 叠杯子（布局 OOD） SR / PSR | 翻纸盒（物体 OOD） SR / PSR | 抓试管（背景 OOD） SR / PSR | 平均 OOD SR ↑ |
| --- | :---: | :---: | :---: | ---: |
| $\pi_{0.5}$ | 5% / 0.125 | 0% / 0.025 | 10% / 0.367 | 5.0% |
| OpenWAM-$\alpha$ | 5% / 0.100 | 0% / 0.050 | 30% / 0.517 | 11.7% |
| DexWAM（无人类预训练） | 30% / 0.450 | 0% / 0.025 | 10% / 0.400 | 13.3% |
| DexWAM（50% 人类数据） | 80% / 0.875 | 10% / 0.425 | 35% / 0.583 | 41.7% |
| **DexWAM（全量 50K 小时）** | **100% / 1.000** | **20% / 0.550** | **40% / 0.617** | **53.3%** |

### 3. 关键设计消融实验

四组受控消融验证了每个迁移与部署组件的实际贡献：

| 消融维度 | 对比变体 | 定量结果 | 核心结论 |
| --- | --- | --- | --- |
| **相机外参 token**（表 4，10K 小时预训练） | 无 vs. **有相机 token** | 叠杯子 95% → **100%**；喷花 35% → **60%**（PSR 0.575 → 0.750）；抓试管 30% → **30%**（PSR 0.550 → **0.600**） | 显式监督相机运动可防止视角变化污染手物动作表征（图 10 验证损失全程更低）。 |
| **多视角编码与腕部丢弃**（图 7，三任务均值） | 拼图单图 / 独立无丢弃 / 推理去腕部 / **完整（50% 丢弃）** | **60.0%** / **73.3%** / **65.0%** / **86.7%** | 独立编码比拼图高 13.3 pp；加 50% 腕部丢弃再涨 13.4 pp；推理去掉腕部视角骤降 21.7 pp，说明策略同时保留了先验并有效利用了腕部信息。 |
| **训练期 RTC**（表 5，喷花任务，单卡 RTX 5090） | 同步执行 / 推理期 RTC / **训练期 RTC** | 7.00 s（65%, 0.800）→ 3.17 s（75%, 0.850）→ **2.92 s/块（90% SR, 0.925 PSR）** | 训练期 RTC 将单动作块周期压缩 **2.4×**，成功率较同步执行高 **25 pp**（较推理期 RTC 高 15 pp）。 |
| **阶段 1 纯视频预训练**（图 9） | 无 vs. **有阶段 1** | 阶段 2 全程（120K 步）总损失、视频损失与动作验证损失全面更低 | 先让视频主干适应第一视角动态能明显加速后续视频-动作联合收敛。 |

## 优势与局限

- **优势：** 给出了一条省去人机混训 mid-training、直接从大规模第一视角人类数据迁移到真机 20-DoF 灵巧手的清晰路径；用完整数据规模曲线、3 倍真机数据效率提升与多维度 OOD 实验证实了人类预训练的收益；相机外参 token、独立多视角编码配合 50% 腕部丢弃以及训练期 RTC 三项工程设计结论扎实，可直接复用到其他 WAM 系统。
- **局限：** 50K 小时预训练语料为内部私有数据集，且预训练阶段即固定重定向到 20-DoF Wuji2 手型，尚未验证跨不同灵巧手构型的迁移能力；阶段 3 后训练仍是**单任务独立微调**（每任务 150 条数据分别微调），尚未产出单一多任务通用权重；全链路仅依赖 RGB 视觉而缺少触觉反馈，导致强接触力控制任务仍有明显上限（如翻纸盒 ID 仅 45%、物体 OOD 仅 20%）；单张 RTX 5090 上 10 步联合视频-动作去噪每 24 步块仍需约 2.92 秒，实时频率受限于视频潜变量解码开销。

## 对研究与实践的启示

1. **用第一视角视频预训练 WAM 时，务必把头部相机运动显式纳入动作空间。** 未建模的头部转动会在未来帧里制造不可约随机性；追加 9 维相机外参增量能将其转化为有效监督，让喷花真机成功率从 35% 提升到 60%。
2. **向单视角预训练的视频基座引入真机腕部相机时，避免直接拼图。** 单图拼接会破坏预训练空间几何先验（平均成功率跌至 **60.0%**），采用带可学习视角嵌入的独立视角编码（**73.3%**）配合 **50% 腕部随机丢弃**（**86.7%**）能同时守住人类头戴视角先验并吃透腕部精细视觉。
3. **部署 6B 级视频-动作世界模型做富接触灵巧操作，训练期 RTC 是刚需。** 在微调阶段随机采样延迟前缀 $d \sim \mathcal{U}(0, d_{\max})$ 做动作条件化，可在同硬件下将单块执行耗时从 7.00 s 压到 2.92 s，并把喷花成功率从 65% 拉到 90%。
4. **高自由度灵巧手重定向的质量控制决定人类数据上限。** 结合“绝对阈值 + MAD z 分数”双门槛跳变检测、2–4 cm 距离自适应捏合 IK，以及重定向后前向运动学指尖误差过滤，才能让 5 万小时人类视频在无需仿真二次精修的情况下直接转化为可用的真机控制先验。

</div>

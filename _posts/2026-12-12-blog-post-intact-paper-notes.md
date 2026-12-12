---
title: "[Paper Notes] INTACT: Isomorphic Intent-to-Action Learning for Search-Free World Models"
date: 2026-12-12
permalink: /posts/2026/12/intact-paper-notes/
excerpt: "INTACT amortizes goal-conditioned planning directly into end-to-end JEPA world-model training by pairing attached one-step local transitions and stop-gradiented future goals through one shared four-slot intent-to-action operator, reaching 95.61% macro success across four LeWM visual-control tasks in 1 epoch with zero candidate search (about 300x lower planner latency than CEM) and 60% zero-shot sim-to-real transfer on AgileX Piper."
tags:
  - Paper Notes
  - World Models
  - JEPA
  - Goal-Conditioned Control
  - Inverse Dynamics
  - Visual Control
  - Sim-to-Real
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

**INTACT (INtent-To-ACTion)** turns a latent JEPA world model from a forward trajectory scorer into a direct, search-free controller during end-to-end training. Standard latent world models such as LeWorldModel (LeWM) learn forward dynamics and then numerically invert them at test time via CEM or MPPI over thousands of rollouts. INTACT learns that inverse directly from the same reward-free, action-labeled offline trajectories by feeding two structurally identical displacement intents into **one shared nonlinear action operator**: an attached one-step physical transition $z_{s+1} - z_s$ and a stop-gradiented future goal $\operatorname{sg}(z_g) - z_s$.

The asymmetric gradient routing resolves the core tension between training and deployment. The attached one-step successor shapes the visual encoder toward controllable, action-aligned features, while the detached future goal trains the exact same parameters on the long-horizon query actually available before acting. At deployment, **Direct mode** emits the first action block before any forward prediction call and rolls out a 5-block plan with zero candidate search. Across PushT, OGBench Cube, DMC Reacher, and TwoRoom, single-epoch task-specific INTACT reaches **95.61% macro success** in Direct mode (1/10 of LeWM's 10-epoch budget, **3.9–4.8 ms** planner latency, roughly **300×** faster than 9,000-candidate CEM). Adding an optional 384-slot local verifier (**Guarded A**) lifts macro success to **96.58%** at 203 ms. A shared four-task encoder reaches **91.22%** after 5 epochs, and simulation-trained INTACT transfers zero-shot to an AgileX Piper dual-arm robot on ClickBell with **60% success** (24/40) in unseen real scenes at 15–16 ms per inference on an RTX 5060.

## Paper info

**INTACT: Isomorphic Intent-to-Action Learning for Search-Free World Models**, by Junhan Sun, Qizhao Geng\*, Jiawei Du\*, Haoyan Xu\*, Yuchen Wang\*, Mingzhe Liu\*, Qiaozhi Wang, Guangxin Yang, Zengxiang Huang, Haoyang Luo, Jianjie Chen, Haifeng Zhang, Zhengdong Hong, Jingjing Wang, Yuke Zhu, Yigui Feng, Zhexiong Wang, Fanrong Dong, Hao Zhao†, and Guofeng Zhang† (State Key Laboratory of CAD&CG at Zhejiang University, RoboParty Lab, AIR at Tsinghua University, and InSpatio; \*joint second authors, †corresponding authors). Preprint: [arXiv:2607.26056](https://arxiv.org/abs/2607.26056) (v2, Dec 2026); code: [github.com/zju3dv/INTACT-JEPA](https://github.com/zju3dv/INTACT-JEPA).

## Motivation: amortizing the inverse problem inside the world model

Reconstruction-free latent world models (DINO-WM, V-JEPA 2-AC, LeWM) predict future embeddings from pixels and actions, yet goal-conditioned control requires solving the inverse map: given current state $z_t$ and goal $z_g$, output the actions that get there. Mainstream JEPA planners solve this online with blind search (CEM or MPPI), sampling thousands of action sequences from generic priors, rolling them through the forward model, and refitting distributions across iterations. That search loop creates high latency (about 1.5 s per plan for $300 \times 30$ CEM), relies heavily on terminal latent distance, and leaves the encoder under-supervised on which visual variations actually govern action choice.

Offline action-labeled trajectories already contain the supervision needed to learn the inverse interface without rewards or task labels. The obstacle is a train–test asymmetry: the true physical successor $z_{s+1}$ is a clean one-step inverse target that is unavailable before acting, whereas a terminal goal image $z_g$ is available at test time yet sits multiple steps away and is rarely a one-step successor. INTACT bridges the two by training a single shared action operator on both intents through an isomorphic four-slot interface, letting local physics regularize the encoder while transferring the same action semantics to deployable goal queries.

## Core method

### 1. Window protocol and forward JEPA backbone

For each domain $\tau$, primitive controls are grouped into action blocks of length $B = 5$, $a_s = [u_{Bs}; \dots; u_{Bs+B-1}]$, and RGB frames are encoded by a ViT-Tiny/14 backbone plus a two-layer MLP projector into $z_s = E_\theta(o_s) \in \mathbb{R}^{192}$. Training uses eight-frame clips $z_{t:t+T}$ ($T = 7$ transitions). Every transition $j \in \{0, \dots, T-1\}$ supplies one forward target, one local-intent action target, and one fixed-terminal goal target with $z_g = z_{t+T}$ (the **7/7 protocol**). The preceding block $a_s^-$ uses $a_{t+j-1}$ for $j > 0$, the true preceding block for interior clips at $j = 0$, and raw zeros before normalization only when prior history precedes the episode boundary.

The causal Forward Predictor $F_{\phi_\tau}$ (6 transformer layers, 16 heads, max history $N = 3$, using $n_j = \min\{N, j+1\}$ available pairs without padding) is trained with latent MSE and Sketched Isotropic Gaussian Regularization (SIGReg, 17 knots, 1024 random 1D projections):

$$
\hat{z}_{t+j+1} = F_{\phi_\tau}\big(z_{t+j-n_j+1:t+j},\, A_{\omega_\tau}(a_{t+j-n_j+1:t+j})\big),
$$

$$
\mathcal{L}^{\tau}_{\text{world}} = \frac{1}{T}\sum_{j=0}^{T-1}\mathbb{E}\left[\frac{\|\hat{z}_{t+j+1} - z_{t+j+1}\|_2^2}{d}\right] + \lambda^{\tau}_{\text{sig}}\mathcal{R}^{\tau}_{\text{SIG}}.
$$

SIGReg matches random 1D latent projections to an isotropic Gaussian ($\lambda_{\text{sig}} = 0.02$ for task-specific models, $0.03$ for the shared four-task encoder) to prevent representational collapse.

### 2. Isomorphic local and goal intents with asymmetric gradients

At a fixed latent $z$, two endpoints $y$ and $y'$ are **action-equivalent** ($y \sim_z y'$) whenever they induce the same expert conditional action law $p_E^\star(\cdot \mid z, y) = p_E^\star(\cdot \mid z, y')$. Crucially, action-equivalent endpoints need not coincide in latent space: two distant goals behind the same doorway can share the same first action block and diverge only after passing the junction. INTACT parameterizes intent as a relative displacement $m_z(y) = y - z$ and instantiates the two roles as:

$$
m_s^{\text{local}} = z_{s+1} - z_s, \qquad m_s^{\text{goal}} = \operatorname{sg}(z_g) - z_s.
$$

Both intents enter **the exact same four-slot grammar** and **one shared action operator** $G_{\eta_\tau}$ (a 3-layer, width-1024 LayerNorm/GELU MLP outputting a diagonal Gaussian):

$$
x_s(m) = \big[z_s;\; m;\; z_s \odot m;\; A_{\omega_\tau}(a_s^-)\big], \qquad (\mu_s(m), \ell_s(m)) = G_{\eta_\tau}(x_s(m)),
$$

$$
\sigma_s(m) = \exp\!\big(\operatorname{clip}(\ell_s(m), -5, 2)\big), \qquad p_{\eta_\tau}(a_s \mid z_s, m, a_s^-) = \mathcal{N}\big(a_s;\, \mu_s(m), \operatorname{diag}(\sigma_s^2(m))\big).
$$

The elementwise interaction slot $z_s \odot m$ carries pure state–intent coupling so the same latent displacement can map to different actions depending on contact, pose, or obstacle geometry. The paired intent-to-action loss and total single-task objective are:

$$
\mathcal{L}^{\tau}_{\text{I2A}} = \lambda_{\text{inv}}\,\mathbb{E}\big[-\log p_{\eta_\tau}(a_s \mid z_s, m_s^{\text{local}}, a_s^-)\big] + \lambda_{\text{goal}}\,\mathbb{E}\big[-\log p_{\eta_\tau}(a_s \mid z_s, m_s^{\text{goal}}, a_s^-)\big],
$$

$$
\mathcal{L}^{\tau}_{\text{single}} = \mathcal{L}^{\tau}_{\text{world}} + \mathcal{L}^{\tau}_{\text{I2A}},
$$

with weights $1.0$ for forward prediction, $\lambda_{\text{inv}} = 0.1$, and $\lambda_{\text{goal}} = 0.05$.

The gradient split is the structural hinge of the method. In the **local call**, gradients flow through $z_s$, the physical successor $z_{s+1}$, the action embedding $A_{\omega_\tau}$, and $G_{\eta_\tau}$, shaping the encoder so controllable distinctions stay readable. In the **goal call**, $\operatorname{sg}(z_g)$ blocks gradients to the terminal goal encoding while updating $z_s$, $A_{\omega_\tau}$, and $G_{\eta_\tau}$. Appendix A formalizes why both terms are required: local supervision alone leaves the operator unconstrained on long-horizon goal pairs outside the local support $\operatorname{supp}\nu_{\text{loc}}$ (Proposition 1), while paired NLL minimizes weighted KL divergence on both $\operatorname{supp}\nu_{\text{loc}}$ and $\operatorname{supp}\nu_{\text{goal}}$ (Proposition 2) and reduces conditional ambiguity $I(a; o \mid z, m)$ inside the encoder. Notably, the goal call receives **no remaining-horizon index** and **no latent chord-linearity loss**; the nonlinear operator itself decides state-dependent step progress and detours.

```mermaid
flowchart TD
    O["8-frame RGB clip + action blocks"] --> E["ViT-Tiny/14 + 2-layer Projector (E_theta)"]
    E --> Z["Latents z_s, z_s+1, z_g = z_t+T"]
    Z --> F["Causal Forward Predictor (F_phi, N=3) + SIGReg"]
    Z --> L["Local intent: m_local = z_s+1 - z_s (grad attached)"]
    Z --> G["Goal intent: m_goal = sg(z_g) - z_s (goal detached)"]
    L --> OP["Shared 4-slot Action Operator G_eta: [z_s; m; z_s * m; A(a_s-)]"]
    G --> OP
    OP --> NLL["Paired Gaussian NLL (lambda_inv=0.1, lambda_goal=0.05)"]
    F --> LOSS["End-to-End World + I2A Objective"]
    NLL --> LOSS

    D0["Deployment: encode current z_t and goal z_g"] --> D1["Step k=0: a_bar_0 = mu_eta(z_t, z_g - z_t, a_t-) (before any Forward call)"]
    D1 --> D2["Steps k=1..4: Forward predicts z_tilde_k, G_eta emits a_bar_k"]
    D2 --> D3["Direct mode: execute R_exec blocks, re-encode, replan (0 search)"]
    D2 --> D4["Optional Guarded A: 128x3 local CEM around Direct prior (sigma_0=0.25)"]
```

### 3. Shared multi-task encoder training

For the four-domain shared model, the ViT encoder and two-layer projector ($\theta$) are shared across tasks while each domain $\tau \in \mathcal{T}$ retains its own Forward Predictor, action embedding, prediction projector, and local/goal-shared action operator ($\psi_\tau$). Each synchronized step processes 256 clips per task on separate ranks, averages $\nabla_\theta \mathcal{L}^\tau_{\text{single}}$ across domains for shared parameters, and updates each $\psi_\tau$ with its domain gradient only. The backbone has 18.03M trainable parameters per task; the action operator adds 2.91M.

### 4. Search-free Direct rollout and optional Guarded A verifier

At deployment, the controller encodes current RGB $z_t$ and goal RGB $z_g$, sets $\tilde{z}_0 = z_t$, and constructs $H = 5$ action blocks by alternating the operator mean and causal Forward recurrence:

$$
m_k = z_g - \tilde{z}_k, \qquad \bar{a}_k = \mu_{\eta_\tau}\big(\tilde{z}_k,\, m_k,\, a_k^-\big),
$$

$$
\tilde{z}_{k+1} = F_{\phi_\tau}\Big(\operatorname{tail}_N([z_{t-N+1:t};\, \tilde{z}_{1:k}]),\; A_{\omega_\tau}\big(\operatorname{tail}_N([a_{t-N+1:t-1};\, \bar{a}_{0:k}])\big)\Big),
$$

where $a_0^- = a_t^-$ and $a_k^- = \bar{a}_{k-1}$ for $k \ge 1$. Because $\bar{a}_0$ uses only the observed $z_t$, **the first action block never depends on Forward predictions**. The controller executes a receding prefix of $R_{\text{exec}} \in \{1, \dots, H\}$ blocks ($R_{\text{exec}} = 5$ in main benchmarks), then re-encodes and replans.

**Direct mode** performs zero candidate sampling and zero terminal-cost calls. When extra precision on contact-sensitive tasks is desired, **Guarded A** treats the Direct plan as the initialization for a tight local CEM ($K = 128$ samples, $I = 3$ rounds, top-16 refit, $\sigma_0 = 0.25$, totaling 384 candidate slots—4.27% of the 9,000-slot $300 \times 30$ baseline). Crucially, every round keeps both the Direct reference and the best sequence found so far inside the candidate pool, then re-scores the final refitted mean against the Forward terminal cost, preventing noisy perturbations from degrading an already strong plan.

## Experiments and main results

### 1. Four-task visual control benchmark (Tables I & II)

Evaluated on the official LeWM suite (PushT, OGBench Cube, DMC Reacher, TwoRoom; 3 training seeds × 3 evaluation seeds × 100 episodes each), task-specific INTACT trained from scratch for **1 epoch** (vs. 10 epochs for LeWM) achieves:

| Method / Planner | Epochs | Candidates | Latency (ms) | PushT | Cube | Reacher | TwoRoom | Macro SR (%) |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| PLDM (published) | 5 | CEM | — | 78.0 | 65.0 | 78.0 | 97.0 | 79.50 |
| DINO-WM (frozen $E$, published) | 100 | CEM | — | 74.0 | 86.0 | 79.0 | 100.0 | 84.75 |
| LeWM (published) | 10 | CEM | — | 96.0 | 74.0 | 86.0 | 87.0 | 85.75 |
| Fast-LeWM + SC (published) | 10 | CEM | — | 98.0 | 82.0 | 90.0 | 98.0 | 92.00 |
| Qantara (published) | 10 | — | — | 90.1 | 93.7 | 80.9 | 100.0 | 91.18 |
| GC-IDM (frozen $E$, published) | 50 | 0 | — | 84.7 | 99.3 | 100.0 | 100.0 | 96.00 |
| **INTACT (Pure CEM, actor off)** | 1 | 9,000 | 1,650 | 87.89* | 67.44* | 83.33* | 83.22* | 80.86 |
| **INTACT (Actor-on CEM)** | 1 | 9,000 | 1,480 | 92.67* | 97.11* | 90.33* | 98.22* | 94.61 |
| **INTACT-Direct (0 search)** | **1** | **0** | **3.9–4.8** | **87.44** | **100.00** | **97.33** | **97.67** | **95.61** |
| **INTACT-Guarded A** | **1** | **384** | **203** | **91.56** | **99.67** | **97.56** | **97.56** | **96.58** |

*\*Per-task Pure CEM and Actor-on CEM numbers come from the aligned RTX 4090 breakdown in Table IX (where Macro is 80.47% / 94.58% / 95.58% / 96.92%), matching Table II's Macro order.*

Direct mode beats actor-on CEM by +1.00 macro point while cutting planner latency by roughly **300×** (from 1.48 s to 3.9–4.8 ms). With 9,000 unit-variance candidates ($\sigma_0 = 1.0$), unconstrained CEM actually degrades Reacher (90.33% vs. 97.11%) and Cube (97.11% vs. 100.00%) by drifting away from a good prior. Guarded A's small $\sigma_0 = 0.25$ and explicit reference retention keep Cube/Reacher/TwoRoom intact while lifting PushT from 87.44% to 91.56%. Shorter replanning horizons ($R_{\text{exec}} = 1/2/5$) give 89.11 / 89.22 / 87.44% on PushT, so executing all 5 blocks trades 1.67 pp for 5× less frequent replanning.

### 2. Why isomorphic sharing matters (Tables III & IV, Fig. 4–5)

In the four-task shared-encoder E5 factorial (Table III), full INTACT Direct reaches **91.22% macro** (86.11 / 100.00 / 97.22 / 81.56), outperforming shared-encoder LeWM CEM (**66.17%**), local-intent-only Direct (**68.19%**), and goal-intent-only Direct (**84.92%**). Adding the attached physical transition to goal-only training adds +4.33 pp on PushT, +8.56 pp on Reacher, and +12.33 pp on TwoRoom. Switching off the actor completely and running Pure CEM on the INTACT encoder still improves macro success from 66.17% (LeWM) to 70.08%, and on PushT (Fig. 4) raises both Pure CEM $30\times 10$ (64.89% vs. 57.22%) and frozen action-probe $R^2$ (0.788 vs. 0.707)—showing that the shared operator improves the world-model representation itself.

Table IV isolates parameter sharing on PushT (1 epoch, matched objective and history): the **fully shared operator** (2.913M) achieves **87.56%**, beating a shared-trunk/two-head split (84.11%, −3.44 pp), matched independent operators (85.00%, −2.56 pp), and a double-capacity independent pair (5.827M, 84.56%, −3.00 pp). Capacity alone cannot explain the gain; routing both intents through the same weights is what transfers local inverse geometry into goal-conditioned control.

### 3. Design ablations, representation diagnostics, and CLEAR-LeWM audit

Key empirical findings from the appendices sharpen the design:

- **Displacement + interaction vs. waypoints and linearity:** Raw displacement $z_g - z_t$ paired with $z_t \odot (z_g - z_t)$ outperforms endpoint inputs and horizon-divided waypoints (Table VII), and in multi-task E5 training raw goal displacement beats waypoint INTACT by **12.8 points** (91.22% vs. 78.39%, Table XII). Explicit latent chord-linearity losses fail to help and collapse Direct SR to 17.67% at weight 0.30 (Table XXI), while removing the Forward loss altogether drops Direct SR to 28.44%—confirming that world prediction remains indispensable.
- **Action-geometry diagnostics track control:** Across 15 shared-encoder INTACT checkpoints (E1–E5, 3 seeds), Direct macro SR correlates strongly with pointwise action $R^2$ ($r = 0.983$), centered linear CKA ($r = 0.988$), standardized 15-NN overlap $O_{15}$ ($r = 0.968$), and Spectral-Radial Score SRS ($r = 0.940$). Across *different* objectives at E5, however, LeWM has the highest effective rank (94.06) yet the lowest action probe $R^2$ (0.366), whereas INTACT achieves the highest probe $R^2$ (0.409) at rank 89.26—demonstrating that isotropic rank alone does not guarantee action-aligned geometry.
- **Corrected CLEAR-LeWM v0.9 protocol & held-out episodes:** The authors expose a serious artifact in the official LeWM sampler: 38.38% of Cube pairs and 8.82% of TwoRoom pairs start already inside the success threshold (letting a random policy hit 49% and 26%). Under CLEAR-LeWM v0.9 Moderate (which removes initially solved pairs and fixes evaluator bugs), INTACT Direct holds **95.47% Macro** (88.33 / 100.00 / 98.11 / 95.44) and Guarded A reaches **97.17%**, beating official LeWM by +3.0 to +49.7 pp across tasks (Table XXV). On an episode-disjoint PushT test split, INTACT solves 82.89% of unseen start–goal pairs vs. 42.11% for local-inverse only (Table XXII).
- **When verification helps:** On task-specific E1 models under CLEAR Moderate, Guarded A yields a net +61 successes across 3,600 paired trials—54 of which come from PushT alone (+62 recovered, −8 lost). On the shared-encoder E5 model, however, Guarded A slightly lowers Macro from 91.22% to 90.53%, showing that Forward-model verification is beneficial only when Forward-cost accuracy exceeds the Direct policy's precision on that task.

### 4. Zero-shot sim-to-real transfer on AgileX Piper

Trained purely on 16,000 simulated episodes (matching the LeWM Cube budget) with no real-world fine-tuning, INTACT is deployed on an **AgileX Piper** dual-arm platform on **ClickBell** (visually reaching and pressing a bell in unseen real scenes). INTACT succeeds in **11/20** silver-bell trials (55%) and **13/20** blue-bell trials (65%), totaling **24/40 (60%)**, running closed-loop chunk replanning at **15–16 ms** on an RTX 5060. Under the identical protocol, LeWM's real-world success rate is near zero because multi-step open-loop CEM accumulates prediction error and depends on a task-specific planning horizon that real scenes lack.

## Strengths and limitations

**Strengths.** The paper isolates an unusually clean inductive bias: instead of adding a post-hoc BC stage or forcing latent paths to be straight, pairing attached one-step transitions and detached future goals in a single shared operator simultaneously upgrades the JEPA representation and produces a 4 ms search-free controller in one epoch. The experimental rigor is also strong—three-seed matched comparisons, strict parameter-count controls, representation probes, episode-disjoint splits, and the CLEAR-LeWM audit that catches pre-solved benchmark leakage.

**Limitations.** As the authors note, the multi-task controller still relies on known domain indices and task-specific Forward/actor heads. Training uses only successful expert trajectories without explicit recovery demonstrations, so large out-of-distribution deviations can push the controller outside its recovery basin. Modeling the action law as a diagonal Gaussian means Direct mode executes the conditional mean, which can average incompatible multi-modal actions (e.g., going left vs. right around an obstacle). Finally, while $\bar{a}_0$ avoids Forward error, multi-block rollouts ($R_{\text{exec}} > 1$) and Guarded A still inherit Forward prediction error, and real-world validation is limited to one reaching/pressing task (ClickBell) without contact-rich dexterous manipulation.

## Takeaways for research and practice

1. **Train JEPA latents for action readability alongside forward MSE and isotropy.** Forward prediction plus SIGReg can produce high-rank representations that still have poor inverse action readability (as LeWM's E5 rank vs. probe $R^2$ reveals). Backpropagating an attached local inverse loss into the encoder directly aligns latent directions with controllable degrees of freedom.
2. **Asymmetric gradient routing solves the multi-step goal dilemma.** Detaching $\operatorname{sg}(z_g)$ in the goal displacement while keeping $z_{s+1}$ attached in the local displacement lets one operator learn both local physics and long-horizon goal execution without collapsing distant goal embeddings or forcing artificial linear latent trajectories.
3. **Shift search from blind global optimization to small, guarded local refinement.** Once a learned prior already hits 95%+ success, broad $\sigma_0 = 1.0$ CEM can actually break good plans; small-radius ($\sigma_0 = 0.25$) guarded verification that explicitly retains the Direct plan captures the remaining contact-sensitive gains at 4% of the compute. Replacing the diagonal Gaussian head with a multi-modal generator (flow matching or diffusion over action blocks) is a natural next step for highly multi-modal manipulation tasks.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**INTACT（INtent-To-ACTion）** 在端到端 JEPA 世界模型训练阶段就直接学出可执行的逆向控制接口，把世界模型从“前向轨迹打分器”变成“免搜索的直接控制器”。传统潜空间世界模型（如 LeWorldModel / LeWM）只学习前向动力学，部署时必须靠 CEM 或 MPPI 对数千条候选动作序列做在线数值反演。INTACT 直接利用同一批无奖励、带动作标签的离线轨迹，把两种结构完全同构的位移意图送入**同一个参数共享的非线性动作算子**：带梯度的局部一步物理转移 $z_{s+1} - z_s$，以及阻断目标端梯度的未来目标位移 $\operatorname{sg}(z_g) - z_s$。

这种非对称梯度路由化解了训练与部署之间的错位：局部物理后继态负责塑造视觉编码器，让潜空间保留可控的动作语义；阻断梯度的未来目标则在同一组参数上建立部署时真正可用的长时域目标映射。部署时，**Direct 模式**无需任何前向预测即可输出第一块动作，并在零候选搜索下递推生成 5 块动作计划。在 PushT、OGBench Cube、DMC Reacher 和 TwoRoom 四个视觉控制任务上，单任务 INTACT 仅训练 **1 个 epoch**（LeWM 10 个 epoch 的 1/10）就在 Direct 模式下达到 **95.61% 宏平均成功率**，规划侧延迟降至 **3.9–4.8 ms**（相比 9,000 候选的 CEM 提速约 **300 倍**）；配合可选的 384 候选局部验证器（**Guarded A**）进一步提升至 **96.58%**（203 ms）。四任务共享编码器版本在 5 个 epoch 后达到 **91.22%**；仅在仿真中训练的 INTACT 无需真机微调，在未见真实场景下的 AgileX Piper 双臂按铃任务（ClickBell）上取得 **60%（24/40）** 的零样本迁移成功率，RTX 5060 单次推理仅需 15–16 ms。

## 论文信息

**INTACT: Isomorphic Intent-to-Action Learning for Search-Free World Models**，作者 Junhan Sun、Qizhao Geng\*、Jiawei Du\*、Haoyan Xu\*、Yuchen Wang\*、Mingzhe Liu\*、Qiaozhi Wang、Guangxin Yang、Zengxiang Huang、Haoyang Luo、Jianjie Chen、Haifeng Zhang、Zhengdong Hong、Jingjing Wang、Yuke Zhu、Yigui Feng、Zhexiong Wang、Fanrong Dong、Hao Zhao†、Guofeng Zhang†（浙江大学 CAD&CG 国家重点实验室、RoboParty Lab、清华大学智能产业研究院 AIR、InSpatio；\*共同二作，†通讯作者）。预印本：[arXiv:2607.26056](https://arxiv.org/abs/2607.26056)（v2，2026 年 12 月）；代码：[github.com/zju3dv/INTACT-JEPA](https://github.com/zju3dv/INTACT-JEPA)。

## 动机：把在线逆向搜索摊销进世界模型训练

免像素重建的潜空间世界模型（DINO-WM、V-JEPA 2-AC、LeWM）擅长回答“给定当前画面和动作，接下来会发生什么”，但目标条件控制面对的是逆问题：给定当前视觉状态 $z_t$ 和目标图像 $z_g$，该执行什么动作才能到达目标。主流做法是在测试时用 CEM 或 MPPI 做盲搜索——从通用先验采样数千条动作序列、逐一经前向模型推演、按终端潜空间距离打分并反复重拟合。这条路径代价高昂（$300 \times 30$ CEM 单次规划约 1.5 s），过度依赖终端距离度量，且编码器在训练阶段缺乏直接区分“哪些视觉差异决定动作选择”的监督信号。

实际上，离线带动作标签的轨迹里已经包含逆向监督，无需奖励或任务标签。真正的难点在于训练与部署的非对称性：真实的下一步潜变量 $z_{s+1}$ 是干净的物理逆向条件，但动作执行前根本拿不到；未来的目标图像 $z_g$ 在部署前拿得到，却往往相隔多步、属于长时域终点。INTACT 的核心解法是让一个共享的非线性动作算子同时接收这两类意图，采用完全同构的四槽位输入语法，并用非对称梯度路由分别承担“塑形表征”与“对齐部署接口”两种职责。

## 核心方法

### 1. 窗口协议与前向 JEPA 主干

对每个任务域 $\tau$，连续 $B = 5$ 个原始控制量打包为一个动作块 $a_s = [u_{Bs}; \dots; u_{Bs+B-1}]$，RGB 图像经从零训练的 ViT-Tiny/14 与两层 MLP 投影头编码为 $z_s = E_\theta(o_s) \in \mathbb{R}^{192}$。训练采样 8 帧片段 $z_{t:t+T}$（$T = 7$ 步转移），全部 7 步同时用于监督前向预测、局部意图动作和固定终点目标 $z_g = z_{t+T}$（**7/7 协议**）。历史动作块 $a_s^-$ 在 $j > 0$ 时取 $a_{t+j-1}$，片段起点 $j = 0$ 时取真实前序动作块，仅在回合最开头缺失历史的位置先补原始零动作再做归一化。

因果前向预测器 $F_{\phi_\tau}$（6 层 Transformer、16 头、最大历史长度 $N = 3$，按实际可用长度 $n_j = \min\{N, j+1\}$ 输入且不做填充或重复）采用潜空间 MSE 加草图各向同性高斯正则化（SIGReg，17 节点、1024 条随机一维投影）训练：

$$
\hat{z}_{t+j+1} = F_{\phi_\tau}\big(z_{t+j-n_j+1:t+j},\, A_{\omega_\tau}(a_{t+j-n_j+1:t+j})\big),
$$

$$
\mathcal{L}^{\tau}_{\text{world}} = \frac{1}{T}\sum_{j=0}^{T-1}\mathbb{E}\left[\frac{\|\hat{z}_{t+j+1} - z_{t+j+1}\|_2^2}{d}\right] + \lambda^{\tau}_{\text{sig}}\mathcal{R}^{\tau}_{\text{SIG}}.
$$

其中 $\lambda_{\text{sig}}$ 在单任务模型中取 0.02、在四任务共享编码器中取 0.03，用于把随机一维潜投影约束到各向同性高斯分布，防止表征坍缩。

### 2. 同构局部/目标意图与非对称梯度路由

在固定当前潜状态 $z$ 下，若两个终点 $y, y'$ 对应的专家单块条件动作分布相同，即 $p_E^\star(\cdot \mid z, y) = p_E^\star(\cdot \mid z, y')$，则称两者**动作等价**（$y \sim_z y'$）。动作等价不要求潜坐标重合：例如门后的两个不同远端目标在穿门前需要相同的第一步动作，过了路口才分叉。INTACT 统一用相对位移 $m_z(y) = y - z$ 表达意图，并实例化为：

$$
m_s^{\text{local}} = z_{s+1} - z_s, \qquad m_s^{\text{goal}} = \operatorname{sg}(z_g) - z_s.
$$

两类意图进入**完全相同的四槽位输入语法**与**同一个共享动作算子** $G_{\eta_\tau}$（3 层、宽度 1024 的 LayerNorm/GELU MLP，输出对角高斯动作分布）：

$$
x_s(m) = \big[z_s;\; m;\; z_s \odot m;\; A_{\omega_\tau}(a_s^-)\big], \qquad (\mu_s(m), \ell_s(m)) = G_{\eta_\tau}(x_s(m)),
$$

$$
\sigma_s(m) = \exp\!\big(\operatorname{clip}(\ell_s(m), -5, 2)\big), \qquad p_{\eta_\tau}(a_s \mid z_s, m, a_s^-) = \mathcal{N}\big(a_s;\, \mu_s(m), \operatorname{diag}(\sigma_s^2(m))\big).
$$

逐元素乘积槽位 $z_s \odot m$ 专门捕获状态–意图交互，使同一潜位移在不同接触状态、位姿或障碍物构型下能映射到不同动作。成对的意图到动作似然损失与单任务总目标为：

$$
\mathcal{L}^{\tau}_{\text{I2A}} = \lambda_{\text{inv}}\,\mathbb{E}\big[-\log p_{\eta_\tau}(a_s \mid z_s, m_s^{\text{local}}, a_s^-)\big] + \lambda_{\text{goal}}\,\mathbb{E}\big[-\log p_{\eta_\tau}(a_s \mid z_s, m_s^{\text{goal}}, a_s^-)\big],
$$

$$
\mathcal{L}^{\tau}_{\text{single}} = \mathcal{L}^{\tau}_{\text{world}} + \mathcal{L}^{\tau}_{\text{I2A}},
$$

损失权重为前向项 $1.0$、$\lambda_{\text{inv}} = 0.1$、$\lambda_{\text{goal}} = 0.05$。

端点梯度的非对称路由是整个设计的关键支点：**局部调用**同时向 $z_s$、物理后继态 $z_{s+1}$、动作嵌入 $A_{\omega_\tau}$ 与算子 $G_{\eta_\tau}$ 反传梯度，迫使视觉编码器保留对动作敏感的可控特征；**目标调用**通过 $\operatorname{sg}(z_g)$ 阻断终点目标的梯度，仅更新 $z_s$、$A_{\omega_\tau}$ 与 $G_{\eta_\tau}$，避免多步目标反过来扭曲目标帧表征。附录 A 给出理论刻画：仅有局部逆向损失无法约束落在局部支撑集 $\operatorname{supp}\nu_{\text{loc}}$ 之外的部署目标条件（命题 1）；成对负对数似然在局部与目标两个支撑集上同时最小化加权 KL 散度（命题 2），并把梯度反传给 $E_\theta$ 以消减条件歧义 $I(a; o \mid z, m)$。此外，目标调用既不输入剩余步数，也不施加潜空间直线/弦长惩罚，由非线性算子自行决定每一步推进幅度与绕行残差。

```mermaid
flowchart TD
    O["8 帧 RGB 片段 + 动作块序列"] --> E["ViT-Tiny/14 + 两层投影头 (E_theta)"]
    E --> Z["潜变量 z_s, z_s+1, z_g = z_t+T"]
    Z --> F["因果前向预测器 (F_phi, N=3) + SIGReg"]
    Z --> L["局部意图: m_local = z_s+1 - z_s (保留梯度)"]
    Z --> G["目标意图: m_goal = sg(z_g) - z_s (阻断目标梯度)"]
    L --> OP["共享四槽位动作算子 G_eta: [z_s; m; z_s * m; A(a_s-)]"]
    G --> OP
    OP --> NLL["成对对角高斯 NLL (lambda_inv=0.1, lambda_goal=0.05)"]
    F --> LOSS["端到端世界模型 + I2A 联合优化"]
    NLL --> LOSS

    D0["部署阶段: 编码当前帧 z_t 与目标帧 z_g"] --> D1["第 k=0 步: a_bar_0 = mu_eta(z_t, z_g - z_t, a_t-)（先于任何前向调用）"]
    D1 --> D2["第 k=1..4 步: 前向预测 z_tilde_k，G_eta 递推生成 a_bar_k"]
    D2 --> D3["Direct 模式: 执行 R_exec 块后重新编码并重规划（0 搜索）"]
    D2 --> D4["可选 Guarded A: 以 Direct 为先验做 128x3 局部 CEM（sigma_0=0.25）"]
```

### 3. 四任务共享编码器联合训练

在四任务统一模型中，ViT 编码器与两层投影头（$\theta$）跨任务共享，各任务域 $\tau \in \mathcal{T}$ 保留各自的前向预测器、动作嵌入、预测投影头与局部/目标共享的动作算子（$\psi_\tau$）。每个同步更新步在独立 rank 上处理各任务 256 个片段，对共享参数跨任务平均梯度 $\frac{1}{|\mathcal{T}|}\sum_\tau \nabla_\theta \mathcal{L}^\tau_{\text{single}}$，对任务头仅应用各自梯度。单任务主干含 18.03M 可训练参数，动作算子仅增加 2.91M。

### 4. 免搜索 Direct 推演与可选 Guarded A 验证

部署时编码当前画面 $z_t$ 与目标画面 $z_g$，置 $\tilde{z}_0 = z_t$，交替调用动作算子均值与因果前向预测器生成 $H = 5$ 个动作块：

$$
m_k = z_g - \tilde{z}_k, \qquad \bar{a}_k = \mu_{\eta_\tau}\big(\tilde{z}_k,\, m_k,\, a_k^-\big),
$$

$$
\tilde{z}_{k+1} = F_{\phi_\tau}\Big(\operatorname{tail}_N([z_{t-N+1:t};\, \tilde{z}_{1:k}]),\; A_{\omega_\tau}\big(\operatorname{tail}_N([a_{t-N+1:t-1};\, \bar{a}_{0:k}])\big)\Big),
$$

其中 $a_0^- = a_t^-$，$k \ge 1$ 时 $a_k^- = \bar{a}_{k-1}$。关键在于，**第一块动作 $\bar{a}_0$ 直接由观测潜状态 $z_t$ 产生，完全不依赖前向模型推演**；前向递推只用于构造后续块 $\bar{a}_{1:H-1}$。控制器按滚动时域执行前 $R_{\text{exec}} \in \{1, \dots, H\}$ 块（主表默认 $R_{\text{exec}} = 5$），随后重新编码观测并重规划。

**Direct 模式**零候选采样、零终端代价打分。对接触更敏感的任务，可选 **Guarded A** 验证器：以 Direct 计划为初始均值，仅做 $K = 128$ 样本、$I = 3$ 轮、top-16 重拟合、$\sigma_0 = 0.25$ 的局部 CEM（共 384 候选槽位，仅为 $300 \times 30$ 基线 9,000 候选的 4.27%）。每一轮都将 Direct 原始计划与历史最优序列固定保留在候选池内，并对最终重拟合均值重新打分，防止局部扰动把原本正确的计划带偏。

## 实验与主要结果

### 1. 四任务视觉控制主结果（表 I & II）

在官方 LeWM 四任务基准（PushT、OGBench Cube、DMC Reacher、TwoRoom；3 个训练种子 × 3 个评估种子 × 100 回合）上，从零仅训练 **1 个 epoch** 的单任务 INTACT 表现如下：

| 方法 / 规划器 | Epochs | 候选数 | 延迟 (ms) | PushT | Cube | Reacher | TwoRoom | Macro SR (%) |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| PLDM（已发表） | 5 | CEM | — | 78.0 | 65.0 | 78.0 | 97.0 | 79.50 |
| DINO-WM（冻结 $E$，已发表） | 100 | CEM | — | 74.0 | 86.0 | 79.0 | 100.0 | 84.75 |
| LeWM（已发表） | 10 | CEM | — | 96.0 | 74.0 | 86.0 | 87.0 | 85.75 |
| Fast-LeWM + SC（已发表） | 10 | CEM | — | 98.0 | 82.0 | 90.0 | 98.0 | 92.00 |
| Qantara（已发表） | 10 | — | — | 90.1 | 93.7 | 80.9 | 100.0 | 91.18 |
| GC-IDM（冻结 $E$，已发表） | 50 | 0 | — | 84.7 | 99.3 | 100.0 | 100.0 | 96.00 |
| **INTACT（Pure CEM，关闭算子）** | 1 | 9,000 | 1,650 | 87.89* | 67.44* | 83.33* | 83.22* | 80.86 |
| **INTACT（Actor-on CEM）** | 1 | 9,000 | 1,480 | 92.67* | 97.11* | 90.33* | 98.22* | 94.61 |
| **INTACT-Direct（零搜索）** | **1** | **0** | **3.9–4.8** | **87.44** | **100.00** | **97.33** | **97.67** | **95.61** |
| **INTACT-Guarded A** | **1** | **384** | **203** | **91.56** | **99.67** | **97.56** | **97.56** | **96.58** |

*\*Pure CEM 与 Actor-on CEM 的单任务细分数据取自表 IX 的 RTX 4090 对齐复测（该组 Macro 为 80.47% / 94.58% / 95.58% / 96.92%），排序与表 II 一致。*

Direct 模式在零候选搜索下比 Actor-on CEM 高出 1.00 个百分点，规划侧延迟压低约 **300 倍**（1.48 s 降至 3.9–4.8 ms）。值得注意的是，无保护的大方差搜索（$\sigma_0 = 1.0$、9,000 候选）反而会让 Reacher（97.11% → 90.33%）和 Cube（100.00% → 97.11%）掉点，因为采样会偏离原本准确的先验；Guarded A 以 $\sigma_0 = 0.25$ 搭配参考计划保留机制，在稳住其余三项任务的同时把最弱项 PushT 从 87.44% 拉升到 91.56%。调整滚动执行长度 $R_{\text{exec}} = 1/2/5$ 时，PushT 的 Direct 成功率为 89.11 / 89.22 / 87.44%，说明一次执行 5 块仅损失 1.67 个百分点，却将重规划频率降低为 1/5。

### 2. 同构共享结构是否真的必要（表 III & IV、图 4–5）

在四任务共享编码器 E5 因子消融中（表 III），完整 INTACT Direct 达到 **91.22% Macro**（86.11 / 100.00 / 97.22 / 81.56），显著高于同协议共享编码器 LeWM CEM（**66.17%**）、仅局部意图 Direct（**68.19%**）与仅目标意图 Direct（**84.92%**）。在仅目标意图的基础上加入带梯度的局部物理调用，PushT、Reacher、TwoRoom 分别提升 +4.33、+8.56、+12.33 个百分点。即便完全关闭动作算子改用 Pure CEM，INTACT 编码器的 Macro 仍从 LeWM 的 66.17% 升至 70.08%；在 PushT 上（图 4），Pure CEM $30 \times 10$（64.89% vs. 57.22%）与冻结线性动作探针 $R^2$（0.788 vs. 0.707）双双领先，证明共享算子确实改进了世界模型底层表征。

表 IV 在 PushT（1 epoch、严格对齐目标、历史与参数量）上隔离参数共享的作用：**完全共享算子**（2.913M）取得 **87.56%**，高于共享主干双头（84.11%，−3.44 pp）、等参独立双算子（85.00%，−2.56 pp）乃至双倍容量的独立算子（5.827M，84.56%，−3.00 pp）。这些对比说明增益来自权重耦合本身，参数规模无法解释这一差距。

### 3. 设计消融、表征诊断与 CLEAR-LeWM 协议审计

附录中的系统实验进一步厘清了机制边界：

- **原始位移 + 交互项优于航点缩放与直线约束：** 原始目标位移 $z_g - z_t$ 配合乘积交互项 $z_t \odot (z_g - z_t)$ 优于端点输入和按剩余步数均分的航点位移（表 VII）；在多任务 E5 中，原始目标位移比航点版 INTACT 高出 **12.8 个百分点**（91.22% vs. 78.39%，表 XII）。强行添加潜空间弦长直线损失既无增益，在权重 0.30 时还会把 Direct 成功率打崩至 17.67%（表 XXI）；而移除前向损失直接让 Direct 跌至 28.44%，说明前向世界预测仍是不可缺少的支柱。
- **动作几何诊断强相关于控制表现：** 跨 15 个共享编码器 INTACT 检查点（E1–E5，3 个种子），Direct 宏平均成功率与逐点动作 $R^2$（$r = 0.983$）、中心化线性 CKA（$r = 0.988$）、15 近邻重叠度 $O_{15}$（$r = 0.968$）以及谱-径向评分 SRS（$r = 0.940$）高度正相关。但横向比较不同目标函数时，LeWM 在 E5 的有效秩最高（94.06），冻结动作探针 $R^2$ 却最低（0.366），而 INTACT 在有效秩 89.26 时探针 $R^2$ 最高（0.409）——说明高有效秩本身并不能保证潜空间对动作可读。
- **修正评测协议 CLEAR-LeWM v0.9 与跨回合泛化：** 作者指出官方 LeWM 采样器存在明显漏洞——Cube 有 38.38%、TwoRoom 有 8.82% 的起止对开局就已落入成功阈值内（导致随机策略即可拿到 49% 和 26%）。在剔除初始已解样本并修复评测缺陷的 CLEAR-LeWM v0.9 Moderate 协议下，INTACT Direct 依然保持 **95.47% Macro**（88.33 / 100.00 / 98.11 / 95.44），Guarded A 达到 **97.17%**，在四个任务上分别领先官方 LeWM +3.0 至 +49.7 个百分点（表 XXV）。在严格按回合划分的 PushT 未见回合测试中，INTACT 解出 82.89%，远高于仅局部逆向模型的 42.11%（表 XXII）。
- **局部验证器何时有效：** 在单任务 E1 的 CLEAR Moderate 配对测试中（3,600 对），Guarded A 净增 61 次成功，其中 54 次集中在 PushT（救回 62 次、丢失 8 次）；但在共享编码器 E5 模型上，Guarded A 反而使 Macro 从 91.22% 微降至 90.53%，说明是否开启验证器取决于前向代价精度是否高于 Direct 策略本身。

### 4. AgileX Piper 零样本 Sim-to-Real 迁移

仅用 16,000 条仿真回合（与 LeWM Cube 训练预算一致）训练、不做任何真机微调，作者将模型直接部署到 **AgileX Piper** 双臂平台的 **ClickBell** 任务（在未见真实场景中视觉定位并按响桌面铃铛）。INTACT 在银铃测试中成功 **11/20**（55%），蓝铃成功 **13/20**（65%），总计 **24/40（60%）**，在 RTX 5060 上以 **15–16 ms** 的单次推理速度闭环执行动作块并实时重规划。相同协议下 LeWM 真机成功率接近于零，主要受困于多步开环推演误差累积以及真实任务缺乏固定规划时域。

## 优势与局限

**优势。** 论文提炼出一个非常干净的归纳偏置：无需额外的冻结编码器行为克隆阶段，也无需强行拉直潜空间轨迹，仅通过“带梯度的局部物理转移 + 阻断梯度的未来目标”共享同一四槽位动作算子，就在单 epoch 内同时抬升 JEPA 表征质量与零搜索控制成功率。实验设计同样扎实——严格控制参数量的消融、多维度表征探针、按回合隔离测试，以及主动暴露官方评测集“开局即成功”漏洞的 CLEAR-LeWM 审计，都显著增强了结论可信度。

**局限。** 如作者所言，多任务共享控制器目前仍假设已知任务域编号，并保留任务专属的前向与动作模块。训练数据仅含成功专家轨迹、缺少显式纠错/恢复演示，一旦执行偏离超过泛化恢复范围，控制器可能无法回到成功轨线。动作分布采用对角高斯意味着 Direct 模式执行条件均值，在多模态动作冲突的场景下（例如从障碍物左侧或右侧绕过）可能发生均值折中。此外，尽管第一块动作 $\bar{a}_0$ 规避了前向模型误差，多块滚动执行与 Guarded A 仍受前向预测精度制约，且真机验证目前只覆盖了按铃一类到达按压任务，尚未触及强接触灵巧操作。

## 启发与思考

1. **JEPA 潜空间需要直接面向“动作可读性”优化，仅靠前向 MSE 与各向同性正则还不够。** LeWM 在 E5 拥有最高有效秩却拿到最低冻结动作探针 $R^2$，直观说明“不坍缩”与“对控制有用”是两回事；把局部一步逆向似然的梯度反传给编码器，是让潜方向对齐可控自由度的低成本途径。
2. **非对称梯度路由是连接局部物理与长时域目标的简洁范式。** 局部调用保留后继态梯度来塑形表征，目标调用用 $\operatorname{sg}(z_g)$ 把远端目标固定成锚点，让单一算子在同一套位移坐标下完成迁移，避开了“拉直潜轨迹”这类过强几何假设带来的崩塌风险。
3. **在线搜索更适合退居“小半径受保护局部校验”，由学习先验承担主决策。** 当 Direct 先验本身已达 95%+ 时，大方差盲搜反而会破坏好计划；固定保留 Direct 候选并把采样半径收紧到 $\sigma_0 = 0.25$，仅用 4% 算力就能补齐接触敏感任务的最后几个百分点。后续若把对角高斯算子替换为多模态生成器（如动作块上的 Flow Matching 或 Diffusion），有望把同一套同构意图框架推广到更复杂的多模态真实操作任务中。

</div>

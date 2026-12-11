---
title: "[Paper Notes] DexWAC: A Unified World-Actor-Critic Model for Dexterous Robot Manipulation"
date: 2026-12-11
permalink: /posts/2026/12/dexwac-paper-notes/
excerpt: "DexWAC jointly pretrains an actor, an action-conditioned endpoint world model, and a bootstrapped TD critic on one FLUX-based Mixture-of-Transformers, then adapts the world model and critic on real rollouts and reuses them for imagined PPO and critic-guided best-of-N on DexJoCo, RoboTwin 2.0, and a real dexterous robot."
tags:
  - Paper Notes
  - World Models
  - Dexterous Manipulation
  - Reinforcement Learning
  - Vision-Language-Action
  - Flow Matching
  - Bimanual Manipulation
  - Robot Learning
---

<div data-lang="en" markdown="1">

## TL;DR

**DexWAC** asks whether one pretraining run on robot demonstrations can produce all three ingredients of model-based policy improvement: an **actor**, an **action-conditioned world model**, and a **critic**. A FLUX.2-klein image-editing backbone acts as the world model and encodes instruction, visual latents, and proprioception into a shared K/V prefix; a compact actor-critic expert reads that prefix through Mixture-of-Transformers attention. For each 16-step action chunk, the backbone predicts only the **chunk endpoint** (visual latent + proprioception) plus reward and continuation, so the world model alone generates complete imagined transitions in 3 denoising steps (0.214 s). The critic is trained with chunk-level **TD bootstrapping from the first pretraining step**, using a paired anchor/endpoint batch and a stop-gradient on the endpoint value, with no target network.

The pretrained actor already reaches 65.5% on DexJoCo (π0.5: 57.9%) and 88.1% on RoboTwin 2.0. After adapting the world model and critic on 50 rollouts per task, imagined PPO lifts DexJoCo to 67.8% and critic-guided best-of-4 lifts RoboTwin to 90.2%. On a Galbot G3 with Sharpa hands, DexWAC beats π0.5 on two contact-rich tasks (50% vs. 20%, 100% vs. 70%). Ablations show that removing the critic hurts dexterous tasks most (68.0% → 60.8%), while removing world prediction hurts RoboTwin most (88.1% → 82.8%).

## Paper info

**DexWAC: A Unified World–Actor–Critic Model for Dexterous Robot Manipulation**, by Hongjia Liu, Dacheng Zhou, Minghao Fu, Chuanjun Guo, Tianze Wang, Qingtao Liu, He Wang, and Li Yi (UC San Diego, Galbot, EPFL, Peking University, Tsinghua University, Shanghai Qi Zhi Institute). arXiv: [2611.32654](https://arxiv.org/abs/2611.32654) (v2, Dec 2026). Project page: [lhj-lhj.github.io/DexWAC](https://lhj-lhj.github.io/DexWAC/).

## The problem DexWAC targets

World-action models (WAMs) such as Motus, UWM, and FACT already predict future observations alongside actions, yet they use that prediction as an auxiliary loss: the predicted future never feeds a dynamics model that can be rolled out for RL, and there is no TD critic. Policy-improvement pipelines, in turn, usually pretrain a separate world model (Ctrl-World, VLA-MBPO) and a separate reward/value model. For a generalist policy each of those models must generalize as broadly as the policy itself, so pretraining them separately duplicates compute and keeps the predictive and value objectives from shaping the features the actor uses. DexWAC folds the three models into one network and one pretraining stage, and argues that the two auxiliary signals are complementary: **forward prediction encodes how actions change the scene and robot (control-relevant features), and value supervision encodes which state factors matter for success (task-relevant features)**. Figure 4 of the paper makes this concrete: future-state queries attend to the arms, future-image queries spread over scene objects, and the value token concentrates on the task target.

## Core method

### 1. Architecture: a world backbone with an actor-critic expert

The language-conditioned MDP is standard, with chunked actions $\mathbf{a}_t = (a_t, \dots, a_{t+H-1})$, $H = 16$. The world backbone $\theta$ is initialized from **FLUX.2-klein-base-4B**, an image-editing model. It encodes the context

$$
C_t = (\ell, z_t, s_t), \qquad z_t = E_{\text{VAE}}(o_t),
$$

with instruction $\ell$, VAE latents of the multi-view images, and proprioception $s_t$. The actor-critic expert $\phi$ (width 1024, about 644M parameters including the critic tokens) reads the backbone's keys and values through attention while keeping its own weights, which limits interference with the pretrained visual prior. Attention masks route information explicitly:

- the **actor** reads $C_t$ and denoises an action chunk;
- the **value token** reads $C_t$ only, so $V(C_t)$ stays action-independent;
- an optional **Q token** additionally reads clean action tokens to give $Q(C_t, \mathbf{a})$ for test-time ranking;
- the **world model** reads $C_t$ plus *clean* actions and predicts $(z_{t+H}, s_{t+H})$;
- **reward** and **continuation** heads read only the observed context.

Two design choices turn the backbone into a usable simulator. First, it predicts only the endpoint $t+H$ of each chunk, skipping intermediate video frames, so one imagined step costs one prediction. Second, reward and continuation are functions of the reached context, so each imagined transition, including its feedback, comes entirely from the world model.

### 2. Six pretraining losses

Actions, future visual latents, and future proprioception are all trained with conditional flow matching. With $x_\tau = (1-\tau)x_0 + \tau\epsilon$,

$$
\mathcal{L}_{\text{FM}} = \mathbb{E}_{\tau,\epsilon}\big\|v_\theta(x_\tau, \tau) - (\epsilon - x_0)\big\|_2^2,
$$

giving $\mathcal{L}_A$ (behavior cloning), $\mathcal{L}_I$ (image latent), and $\mathcal{L}_S$ (state).

**Reward.** Sparse success is spread backward with a one-sided Gaussian kernel in the style of DreamSmooth. For a successful episode ending at $T$, with $D_T = \min(W_R, T)$,

$$
\tilde r_j = \frac{w_{T-j}}{Z_T}\,\mathbb{I}[0 \le T-j \le D_T], \qquad w_k = \exp\!\Big(-\frac{k^2}{2\sigma^2}\Big), \qquad Z_T = \sum_{k=0}^{D_T} w_k,
$$

with $W_R = 48$, $\sigma = 16$. Each successful episode therefore carries unit total reward; failed episodes stay at zero. The chunk-level target is the discounted reward collected on arrival, $R_{t:e} = \sum_{i=1}^{d}\gamma_{\text{step}}^{i-1}\tilde r_{t+i}$ with $e = \min(t+H, T)$ and $d = e - t$. The reward head $\hat R(C_e, d)$ sees only the endpoint context and the interval length, so it applies directly to predicted endpoints during imagination. Because positive targets remain rare, $\mathcal{L}_R$ averages squared errors separately over positive and zero targets and mixes them with $\alpha = 0.5$.

**Continuation.** $\hat c_t = \text{sigmoid}(u_t)$ predicts whether bootstrapping continues, with a class-balanced BCE $\mathcal{L}_U$.

**Value.** The critic is trained by chunk-level TD from the start of pretraining. Each batch row pairs an anchor context $C_t$ with its observed endpoint context $C_e$; both pass through the same network in one forward pass (256 rows = 128 pairs), and

$$
y_t = R_{t:e} + \gamma_{\text{step}}^{d}\, c_e\, \text{sg}[V_\phi(C_e)], \qquad \mathcal{L}_V = \mathbb{E}_t\big[h_\kappa(V_\phi(C_t) - y_t)\big],
$$

with Huber loss $\kappa = 10$ and $\gamma_{\text{step}} = 0.99$ (a full chunk discounts by $0.99^{16} \approx 0.85$). The bootstrap value comes from the current network and is detached, so there is no target network or EMA, and the critic costs one extra token and head. Each global batch also force-samples six successful terminal anchors so the sparse reward signal is always present.

The full objective is

$$
\mathcal{L}_{\text{sup}} = \lambda_A\mathcal{L}_A + \lambda_I\mathcal{L}_I + \lambda_S\mathcal{L}_S + \lambda_R\mathcal{L}_R + \lambda_U\mathcal{L}_U + \lambda_V\mathcal{L}_V,
$$

with $(\lambda_A, \lambda_I, \lambda_S) = (1, 0.5, 0.4)$ and $(\lambda_R, \lambda_U, \lambda_V) = (0.1, 0.1, 0.1)$. On DexJoCo the run uses 800 demonstrations, 10k updates, batch 256 on 8 GPUs.

### 3. Stage II: adapting world model and critic on real rollouts

The pretrained actor sees states its demonstrations never covered. A copy of the world model and critic is adapted on demonstrations plus successful and failed rollouts of that actor (400 rollouts on DexJoCo, i.e. 50 per task; batches are 48 expert rows / 208 rollout rows). Action imitation is switched off ($\lambda_A = 0$) and the actor stays frozen; predictive and value losses continue to update the backbone and critic jointly:

$$
\mathcal{L}_{\text{adapt}} = \lambda_I\mathcal{L}_I + \lambda_S\mathcal{L}_S + \lambda_R\mathcal{L}_R + \lambda_U\mathcal{L}_U + \lambda_V\mathcal{L}_V.
$$

### 4. Stage III: policy improvement in imagination

Imagined rollouts start from real roots, balanced across tasks and between expert and rollout data, and stay in latent space without decoding RGB. At each step the actor proposes a chunk, the frozen world model predicts $\hat C_{j+1}$, and

$$
\hat R_j = \hat R(\hat C_{j+1}, H), \qquad \hat c_j = \mathbb{I}\big[\sigma(\hat u(\hat C_{j+1})) \ge \tau_c\big], \quad \tau_c = 0.5.
$$

Horizons are kept very short (1-2 chunks) to limit compounding model error. The paper uses these rollouts in two ways.

**Critic-guided best-of-N.** The actor stays frozen. On RoboTwin 2.0, $N = 4$ candidate chunks are sampled; the world model predicts each candidate's endpoint with shared noise $\xi_t$, and the chunk with the highest endpoint value is executed:

$$
\hat C^{(n)}_{t+H} = W_\theta(C_t, \mathbf{a}^{(n)}; \xi_t), \qquad n^\star = \arg\max_n V_\omega(\hat C^{(n)}_{t+H}).
$$

On DexJoCo, test-time world-model calls are removed by distilling into a Q expert following MAC: it is trained on imagined transitions with target $y_Q = \text{sg}[\hat R(\hat C', H) + \Gamma \hat c' V_\omega(\hat C')]$, while $V$ learns multi-chunk returns with an EMA tail. At deployment $Q_\psi(C_t, \mathbf{a}^{(n)})$ ranks proposals directly. The main text and Table 9 say 8 proposals; the latency appendix measures 32 candidates (3.1 s per chunk, 26.9× the plain actor).

**Imagined PPO for a flow policy.** Both FLUX backbones are frozen; the actor expert gets PPO + BC gradients and the critic expert gets value regression. Following πRL, a hybrid Flow-SDE sampler makes exactly one denoising transition per chunk stochastic, and its Gaussian density gives a tractable likelihood ratio

$$
\rho_j(\psi) = \frac{p_\psi(x_{\tau'} \mid x_\tau, \tau, \hat C_j)}{p_{\text{old}}(x_{\tau'} \mid x_\tau, \tau, \hat C_j)}, \qquad
\mathcal{L}_\pi = -\mathbb{E}\big[\min(\rho\hat A, \text{clip}_\epsilon(\rho)\hat A)\big] + \beta\mathcal{L}_{\text{reg}},
$$

where $\hat A$ is chunk-level GAE ($\lambda = 0.95$), $\epsilon = 0.1$, and $\mathcal{L}_{\text{reg}}$ is the flow-matching BC loss on expert actions (PPO/value/BC weights 1/0.1/0.9). Imagined states and targets are detached, so no gradient flows through the world model. The update is deliberately conservative: horizon 2 chunks, learning rate $5\times10^{-7}$, at most 4 updates per buffer, early stop at analytic KL 0.02, 500 updates reported.

## Experiments and main results

**Pretrained policy.** On eight DexJoCo tasks (five single-arm, three bimanual; 3 seeds × 50 episodes), DexWAC Stage 1 reaches 65.50 ± 2.2%, close to Motus (66.83%) and above π0.5 (57.92%) and FACT (51.08%). On all 50 RoboTwin 2.0 tasks it reaches 88.1% average and the best randomized score (88.2%), ahead of Motus (87.8%), FACT (87.5%), and Gigaworld-Policy (86.0%).

**World model.** On 40 held-out DexJoCo trajectories (767 windows), predicting $t+16$ from identical observations and actions:

| Model | Steps | Head LPIPS↓ | Head PSNR↑ | Wrist LPIPS↓ | Wrist PSNR↑ | Latency (s) |
|---|---|---|---|---|---|---|
| Ctrl-World | 50 | 0.0648 | 22.04 | 0.1529 | 15.93 | 4.372 |
| FACT | 20 | 0.0400 | 23.51 | 0.1373 | 16.71 | 1.816 |
| VLA-MBPO | 50 | 0.0604 | 20.50 | 0.2203 | 14.40 | 63.988 |
| **DexWAC** | **3** | **0.0287** | **26.38** | **0.0853** | **19.01** | **0.214** |

DexWAC wins all six image metrics and is about 8.5× faster than FACT; wrist views, where contact geometry matters, show the biggest gap.

**Policy improvement.** On DexJoCo, best-of-N with the distilled Q raises success from 65.50% to 66.58%, and imagined PPO raises it to **67.75%** (bimanual 47.8% → 52.9%), above Motus. Off-the-shelf alternatives perform worse in this setting: IQL drops to 54.75%, and VLA-MBPO's original settings collapse, which the authors attribute to exploitable contact-prediction errors. On RoboTwin 2.0, best-of-4 applied to tasks below 85% raises the 50-task average from 88.1% to **90.2%**.

**Real robot.** With 300 demonstrations per task and 30 trials over five object positions, DexWAC (Stage 1 only) reaches 50% on *Transfer egg* and 100% on *Extract cup* (bimanual), versus 20% and 70% for π0.5.

**Ablations** (same architecture, objective removed):

| Variant | RoboTwin Avg. | DexJoCo Avg. |
|---|---|---|
| w/o world prediction | 82.8 | 65.50 |
| w/o reward & continuation | – | 66.25 |
| w/o critic | 87.4 | 60.75 |
| DexWAC | 88.1 | 68.00 |

World prediction matters most on RoboTwin's broad bimanual task set; the critic matters most on contact-rich DexJoCo, where small differences in contact timing or object pose decide success and value supervision helps the representation separate those task-critical states. A separate diagnostic shows Gaussian-smoothed reward targets detect successful terminal states more reliably than binary BCE on all eight tasks, though the authors note the two checkpoints also differ in other settings.

## Strengths and limitations

The main strength is economy: one pretraining run yields a competitive policy, the fastest and most accurate world model in the comparison, and a TD critic, all sharing one representation. Endpoint-only prediction is a pragmatic choice for RL, since imagination needs states, rewards, and terminations, and dense video frames add cost without serving the optimizer. The paired anchor/endpoint batch is a neat trick that makes TD learning nearly free during pretraining. The ablations directly support the central claim that both auxiliary objectives help the actor.

The policy-improvement gains are modest: +2.3 points on DexJoCo with PPO and +2.1 on RoboTwin with BoN, within roughly one standard deviation of seed variation on DexJoCo. The authors acknowledge that sustained improvement in contact-rich multi-task RL remains hard because of credit assignment and cross-task gradient conflict, which is why PPO is run with tiny learning rates, 2-chunk horizons, and heavy BC anchoring. BoN avoids actor interference but costs about 27× inference latency in the measured configuration, and the DexJoCo BoN candidate count is reported inconsistently (8 vs. 32). Real-robot results cover two tasks without the improvement stage, and the method has only been evaluated at benchmark scale, so scaling to large cross-embodiment pretraining remains open.

## Takeaways

DexWAC treats a WAM's predictive head as a reusable simulator: once the future prediction is action-conditioned, endpoint-only, and paired with reward, continuation, and a TD value, the same pretraining produces everything a Dreamer-style improvement loop needs. Two design patterns are worth borrowing: put dynamics and value on a frozen-prior backbone with a separate expert for action, and start TD learning at pretraining time with stop-gradient paired endpoints so the critic shapes representations from the beginning. The evidence also suggests that for dexterous manipulation the value signal may matter more than pixel prediction for the actor's representation, while the bottleneck for actually improving the policy shifts to stable multi-task RL in learned models.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**DexWAC** 想回答一个问题：能否只用一次机器人示范预训练，就同时得到基于模型的策略提升所需的三样东西——**策略（actor）**、**动作条件世界模型**和 **critic**。它以图像编辑模型 FLUX.2-klein 作为世界模型主干，把语言指令、视觉 latent 和本体状态编码成共享的 K/V 前缀；一个轻量的 actor-critic expert 通过 Mixture-of-Transformers 注意力读取这一前缀。对每个 16 步动作块，主干只预测**块终点**的视觉 latent 与本体状态，同时预测奖励和继续信号，因此仅靠世界模型就能生成完整的想象转移，3 步去噪即可（0.214 秒）。critic 从预训练第一步起就用块级 **TD 自举**训练：batch 中把锚点与终点成对放置，终点价值做 stop-gradient，不需要目标网络。

预训练后的策略在 DexJoCo 上达到 65.5%（π0.5 为 57.9%），在 RoboTwin 2.0 上达到 88.1%。用每任务 50 条执行轨迹适配世界模型和 critic 后，想象中的 PPO 把 DexJoCo 提升到 67.8%，critic 引导的 best-of-4 把 RoboTwin 提升到 90.2%。在配备 Sharpa 灵巧手的 Galbot G3 上，DexWAC 在两个接触密集任务上超过 π0.5（50% 对 20%，100% 对 70%）。消融显示：去掉 critic 对灵巧任务伤害最大（68.0% → 60.8%），去掉世界预测对 RoboTwin 伤害最大（88.1% → 82.8%）。

## 论文信息

**DexWAC: A Unified World–Actor–Critic Model for Dexterous Robot Manipulation**，作者 Hongjia Liu、Dacheng Zhou、Minghao Fu、Chuanjun Guo、Tianze Wang、Qingtao Liu、He Wang、Li Yi（UC San Diego、银河通用 Galbot、EPFL、北京大学、清华大学、上海期智研究院）。arXiv：[2611.32654](https://arxiv.org/abs/2611.32654)（v2，2026 年 12 月）。项目主页：[lhj-lhj.github.io/DexWAC](https://lhj-lhj.github.io/DexWAC/)。

## 要解决的问题

Motus、UWM、FACT 等世界-动作模型（WAM）已经在预测动作的同时预测未来观测，但这种预测只作为辅助损失：预测出的未来无法作为可展开的动力学模型用于 RL，也没有 TD critic。另一方面，策略提升流程通常要单独预训练世界模型（Ctrl-World、VLA-MBPO）和奖励/价值模型。对通用策略而言，这些模型都必须具备与策略同样广的泛化能力，分开预训练既重复计算，也让预测目标和价值目标无法共同塑造 actor 使用的特征。DexWAC 把三者合进一个网络、一个预训练阶段，并认为两种辅助信号互补：**前向预测编码动作如何改变场景和机器人（控制相关特征），价值监督编码哪些状态因素决定成功（任务相关特征）**。论文图 4 很直观：未来状态 query 关注机械臂，未来图像 query 分散在场景物体上，价值 token 则聚焦在任务目标上。

## 核心方法

### 1. 架构：世界模型主干 + actor-critic expert

问题建模为标准的语言条件 MDP，动作以块的形式输出 $\mathbf{a}_t = (a_t, \dots, a_{t+H-1})$，$H = 16$。世界主干 $\theta$ 由图像编辑模型 **FLUX.2-klein-base-4B** 初始化，编码上下文

$$
C_t = (\ell, z_t, s_t), \qquad z_t = E_{\text{VAE}}(o_t),
$$

其中 $\ell$ 为指令，$z_t$ 为多视角图像的 VAE latent，$s_t$ 为本体状态。actor-critic expert $\phi$（宽度 1024，含 critic token 约 644M 参数）通过注意力读取主干的 K/V，但保留独立权重，以减少对预训练视觉先验的干扰。信息流由注意力掩码显式控制：

- **actor** 读取 $C_t$，对动作块去噪；
- **价值 token** 只读 $C_t$，保证 $V(C_t)$ 与动作无关；
- 可选的 **Q token** 额外读取干净动作 token，得到用于测试时排序的 $Q(C_t, \mathbf{a})$；
- **世界模型** 读取 $C_t$ 与*干净*动作，预测 $(z_{t+H}, s_{t+H})$；
- **奖励**和**继续**头只读取观测到的上下文。

两个设计让主干成为可用的模拟器。第一，只预测每个块的终点 $t+H$，跳过中间视频帧，每个想象步只需一次预测。第二，奖励和继续信号是到达状态的函数，因此每个想象转移连同反馈都完全来自世界模型。

### 2. 六项预训练损失

动作、未来视觉 latent 和未来本体状态都用条件流匹配训练。设 $x_\tau = (1-\tau)x_0 + \tau\epsilon$，

$$
\mathcal{L}_{\text{FM}} = \mathbb{E}_{\tau,\epsilon}\big\|v_\theta(x_\tau, \tau) - (\epsilon - x_0)\big\|_2^2,
$$

分别得到 $\mathcal{L}_A$（行为克隆）、$\mathcal{L}_I$（图像 latent）和 $\mathcal{L}_S$（状态）。

**奖励。** 借鉴 DreamSmooth，用单侧高斯核把稀疏的成功信号向前摊开。对在 $T$ 时刻成功结束的轨迹，取 $D_T = \min(W_R, T)$：

$$
\tilde r_j = \frac{w_{T-j}}{Z_T}\,\mathbb{I}[0 \le T-j \le D_T], \qquad w_k = \exp\!\Big(-\frac{k^2}{2\sigma^2}\Big), \qquad Z_T = \sum_{k=0}^{D_T} w_k,
$$

其中 $W_R = 48$，$\sigma = 16$。每条成功轨迹的总奖励为 1，失败轨迹奖励全为 0。块级目标是到达终点时累积的折扣奖励 $R_{t:e} = \sum_{i=1}^{d}\gamma_{\text{step}}^{i-1}\tilde r_{t+i}$，其中 $e = \min(t+H, T)$，$d = e - t$。奖励头 $\hat R(C_e, d)$ 只看终点上下文和区间长度，因此可直接作用于想象中预测的终点。由于正样本依然稀少，$\mathcal{L}_R$ 对正目标和零目标分别求均方误差，再以 $\alpha = 0.5$ 混合。

**继续信号。** $\hat c_t = \text{sigmoid}(u_t)$ 预测是否继续自举，用类别平衡的 BCE 训练（$\mathcal{L}_U$）。

**价值。** critic 从预训练开始就用块级 TD 学习。batch 中每个锚点上下文 $C_t$ 与它实际到达的终点上下文 $C_e$ 成对出现，二者在同一次前向中通过同一网络（256 行 = 128 对）：

$$
y_t = R_{t:e} + \gamma_{\text{step}}^{d}\, c_e\, \text{sg}[V_\phi(C_e)], \qquad \mathcal{L}_V = \mathbb{E}_t\big[h_\kappa(V_\phi(C_t) - y_t)\big],
$$

其中 Huber 参数 $\kappa = 10$，$\gamma_{\text{step}} = 0.99$（一个完整块的折扣为 $0.99^{16} \approx 0.85$）。自举价值直接来自当前网络并截断梯度，不需要目标网络或 EMA，critic 只多出一个 token 和一个预测头。每个全局 batch 还强制采样 6 个成功终止锚点，保证稀疏奖励信号始终存在。

总目标为

$$
\mathcal{L}_{\text{sup}} = \lambda_A\mathcal{L}_A + \lambda_I\mathcal{L}_I + \lambda_S\mathcal{L}_S + \lambda_R\mathcal{L}_R + \lambda_U\mathcal{L}_U + \lambda_V\mathcal{L}_V,
$$

其中 $(\lambda_A, \lambda_I, \lambda_S) = (1, 0.5, 0.4)$，$(\lambda_R, \lambda_U, \lambda_V) = (0.1, 0.1, 0.1)$。DexJoCo 上使用 800 条示范、1 万次更新、batch 256、8 张 GPU。

### 3. 第二阶段：用真实执行轨迹适配世界模型与 critic

预训练策略会到达示范未覆盖的状态。DexWAC 复制一份世界模型和 critic，在示范数据加上该策略的成功与失败执行轨迹上适配（DexJoCo 上共 400 条，即每任务 50 条；batch 中 48 行专家数据、208 行执行数据）。此时关闭动作模仿（$\lambda_A = 0$），actor 保持冻结，预测损失与价值损失继续联合更新主干和 critic：

$$
\mathcal{L}_{\text{adapt}} = \lambda_I\mathcal{L}_I + \lambda_S\mathcal{L}_S + \lambda_R\mathcal{L}_R + \lambda_U\mathcal{L}_U + \lambda_V\mathcal{L}_V.
$$

### 4. 第三阶段：在想象中提升策略

想象轨迹从真实观测（root）出发，root 在任务之间、专家数据与执行数据之间保持均衡，全程在 latent 空间进行，不解码 RGB。每一步 actor 给出动作块，冻结的世界模型预测 $\hat C_{j+1}$，并读出

$$
\hat R_j = \hat R(\hat C_{j+1}, H), \qquad \hat c_j = \mathbb{I}\big[\sigma(\hat u(\hat C_{j+1})) \ge \tau_c\big], \quad \tau_c = 0.5.
$$

想象视野很短（1–2 个块），以限制模型误差累积。这些轨迹有两种用法。

**Critic 引导的 best-of-N。** actor 保持冻结。在 RoboTwin 2.0 上采样 $N = 4$ 个候选动作块，世界模型用共享噪声 $\xi_t$ 预测每个候选的终点，执行终点价值最高的块：

$$
\hat C^{(n)}_{t+H} = W_\theta(C_t, \mathbf{a}^{(n)}; \xi_t), \qquad n^\star = \arg\max_n V_\omega(\hat C^{(n)}_{t+H}).
$$

在 DexJoCo 上，为省去测试时的世界模型调用，作者按 MAC 的做法蒸馏出一个 Q expert：用想象转移训练，目标为 $y_Q = \text{sg}[\hat R(\hat C', H) + \Gamma \hat c' V_\omega(\hat C')]$，同时 $V$ 学习带 EMA 尾值的多块回报。部署时直接用 $Q_\psi(C_t, \mathbf{a}^{(n)})$ 给候选排序。正文与表 9 写的是 8 个候选，延迟附录测量的是 32 个候选（每块 3.1 秒，约为直接采样的 26.9 倍）。

**面向流匹配策略的想象 PPO。** 两个 FLUX 主干都冻结；actor expert 接收 PPO 与 BC 梯度，critic expert 做价值回归。参照 πRL，混合 Flow-SDE 采样器在每个动作块中只让一个去噪转移带随机性，其高斯密度给出可计算的似然比

$$
\rho_j(\psi) = \frac{p_\psi(x_{\tau'} \mid x_\tau, \tau, \hat C_j)}{p_{\text{old}}(x_{\tau'} \mid x_\tau, \tau, \hat C_j)}, \qquad
\mathcal{L}_\pi = -\mathbb{E}\big[\min(\rho\hat A, \text{clip}_\epsilon(\rho)\hat A)\big] + \beta\mathcal{L}_{\text{reg}},
$$

其中 $\hat A$ 为块级 GAE（$\lambda = 0.95$），$\epsilon = 0.1$，$\mathcal{L}_{\text{reg}}$ 是专家动作上的流匹配 BC 损失（PPO/价值/BC 权重为 1/0.1/0.9）。想象状态与目标都截断梯度，梯度不会穿过世界模型。整体更新刻意保守：视野 2 个块、学习率 $5\times10^{-7}$、每个 buffer 最多更新 4 次、解析 KL 超过 0.02 即停止、报告第 500 次更新的结果。

## 实验与主要结果

**预训练策略。** 在 DexJoCo 的 8 个任务上（5 个单臂、3 个双臂；3 个种子 × 50 回合），DexWAC 第一阶段达到 65.50 ± 2.2%，接近 Motus（66.83%），高于 π0.5（57.92%）和 FACT（51.08%）。在 RoboTwin 2.0 全部 50 个任务上，平均成功率 88.1%，随机化设置下 88.2% 为最佳，领先 Motus（87.8%）、FACT（87.5%）和 Gigaworld-Policy（86.0%）。

**世界模型。** 在 40 条留出的 DexJoCo 轨迹（767 个窗口）上，给定相同观测和动作预测 $t+16$：

| 模型 | 步数 | 头部 LPIPS↓ | 头部 PSNR↑ | 腕部 LPIPS↓ | 腕部 PSNR↑ | 延迟（秒） |
|---|---|---|---|---|---|---|
| Ctrl-World | 50 | 0.0648 | 22.04 | 0.1529 | 15.93 | 4.372 |
| FACT | 20 | 0.0400 | 23.51 | 0.1373 | 16.71 | 1.816 |
| VLA-MBPO | 50 | 0.0604 | 20.50 | 0.2203 | 14.40 | 63.988 |
| **DexWAC** | **3** | **0.0287** | **26.38** | **0.0853** | **19.01** | **0.214** |

DexWAC 在六项图像指标上全部最优，速度约为 FACT 的 8.5 倍；对接触几何最敏感的腕部视角差距最大。

**策略提升。** 在 DexJoCo 上，使用蒸馏 Q 的 best-of-N 把成功率从 65.50% 提升到 66.58%，想象 PPO 提升到 **67.75%**（双臂 47.8% → 52.9%），超过 Motus。现成方法在该设定下表现更差：IQL 降到 54.75%，按原始设置运行的 VLA-MBPO 训练崩溃，作者归因于可被利用的接触预测误差。在 RoboTwin 2.0 上，对成功率低于 85% 的任务使用 best-of-4，50 个任务平均从 88.1% 提升到 **90.2%**。

**真机实验。** 每个任务 300 条示范，在 5 个物体初始位置上共 30 次试验，DexWAC（仅第一阶段）在 *Transfer egg* 上达到 50%，在双臂 *Extract cup* 上达到 100%，π0.5 分别为 20% 和 70%。

**消融**（架构不变，只去掉某项目标）：

| 变体 | RoboTwin 平均 | DexJoCo 平均 |
|---|---|---|
| 去掉世界预测 | 82.8 | 65.50 |
| 去掉奖励与继续信号 | – | 66.25 |
| 去掉 critic | 87.4 | 60.75 |
| DexWAC | 88.1 | 68.00 |

世界预测在任务面广的 RoboTwin 双臂任务上作用最大；critic 在接触密集的 DexJoCo 上作用最大，因为接触时机或物体位姿的细微差异就能决定成败，价值监督帮助表示区分这些关键状态。另一项诊断显示，高斯平滑奖励目标在全部 8 个任务上比二值 BCE 更能识别成功终止状态，不过作者也指出两个检查点在其他设置上也有差别。

## 优势与局限

最大的优势是经济：一次预训练同时得到有竞争力的策略、对比中最快最准的世界模型和一个 TD critic，三者共享同一表示。只预测终点对 RL 而言很务实，因为想象过程需要的是状态、奖励和终止信号，密集视频帧只增加开销，对优化器没有帮助。锚点/终点成对的 batch 设计让预训练阶段的 TD 学习几乎零成本。消融也直接支撑了"两种辅助目标都帮助 actor"这一核心论点。

策略提升的幅度有限：DexJoCo 上 PPO 提升 2.3 个点，RoboTwin 上 BoN 提升 2.1 个点，前者大致在种子间一个标准差范围内。作者承认，接触密集的多任务 RL 要持续提升仍然困难，原因包括信用分配和跨任务梯度冲突，这也是 PPO 必须使用极小学习率、2 块视野和强 BC 约束的原因。BoN 避免了对 actor 的干扰，但在测量配置下推理延迟约为 27 倍，而且 DexJoCo 上 BoN 的候选数前后表述不一致（8 与 32）。真机只有两个任务且未使用提升阶段，方法也只在基准规模上验证过，能否扩展到大规模跨本体预训练仍有待检验。

## 启发与思考

DexWAC 把 WAM 的预测头当作可复用的模拟器：只要未来预测是动作条件的、只针对终点，并配上奖励、继续信号和 TD 价值，同一次预训练就能产出 Dreamer 式提升循环所需的全部组件。有两个设计值得借鉴：一是把动力学和价值放在带冻结先验的主干上，由独立 expert 负责动作；二是在预训练阶段就用成对终点加 stop-gradient 启动 TD 学习，让 critic 从一开始就参与塑造表示。证据还提示，对灵巧操作而言，价值信号对 actor 表示的贡献可能大于像素预测；而真正提升策略的瓶颈，则转移到在学习模型中进行稳定的多任务 RL。

</div>

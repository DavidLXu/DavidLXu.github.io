---
title: "[Paper Notes] Fast-RUA: Post-Training a Real-Time Robot-Use Agent"
date: 2026-12-08
permalink: /posts/2026/12/fast-rua-paper-notes/
excerpt: "Fast-RUA post-trains Qwen3.8-27B into a locally deployable robot-use agent with sub-second per-turn decision latency by pairing a persistent Python 3D perception and control harness with non-thinking concise-reasoning SFT (co-trained with thinking-enabled VQA) and filtered GRPO simulation RL—reaching 88.76% on LIBERO in 30 updates (~650 GPU-hours, ~30x less than PEAR), 50.8% zero-shot on held-out RoboLab-120, and 70% zero-shot across five real-world Franka Research 3 tasks."
tags:
  - Paper Notes
  - Robot-Use Agents
  - Reinforcement Learning
  - Supervised Fine-Tuning
  - Vision-Language Models
  - Sim-to-Real
  - Robotic Manipulation
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

Robot-Use Agents (RUAs) let general-purpose vision-language models interpret camera views and drive robot motions directly, showing strong zero-shot generalization on quasi-static manipulation. Two practical bottlenecks hold them back: strong performance is concentrated in closed frontier APIs, and long reasoning chains push single-task wall-clock time into tens of minutes. Even open-weight simulation RL such as [PEAR](/posts/2026/11/robot-use-rl-pear-paper-notes/) relies on ~4,670-token traces, roughly 20k–30k GPU-hours, and ~14.6 s per turn, and simply dialing down test-time reasoning effort collapses PEAR's LIBERO success from 74.4% to 21.9%.

**Fast-RUA** turns an open-weight backbone (**Qwen3.8-27B**) into a locally deployable RUA with **<1 s per-turn decision latency** through two coupled design choices. First, it introduces a persistent Python **3D perception and control harness** (`look`, `find`, `measure`, `goto`, `gripper`) that offloads camera intrinsics, depth estimation, two-camera triangulation, ray–plane intersection, and kinematics to deterministic tools. Second, it runs a two-stage post-training pipeline: **non-thinking SFT** on 2,793 concise-reasoning expert trajectories (33,932 steps from GPT-6 Astra across four simulators) co-trained with thinking-enabled general VQA to prevent multimodal forgetting, followed by **filtered GRPO online RL** on LIBERO. Shortening responses to **106 tokens on average** accelerates rollouts and cuts LIBERO RL compute to **~650 GPU-hours (~30× less than PEAR)**. Fast-RUA reaches **88.76%** on LIBERO in 30 updates (above GPT-6 Astra's 80.6% reference), lifts held-out **RoboLab-120** zero-shot success from **20.0%** (base + harness) to **42.1%** (SFT) and **50.8%** (SFT+RL), preserves general VQA accuracy within 0.1 points on MMMU, and transfers zero-shot to a real Franka Research 3 at **70% overall success (35/50)** across five unseen tasks.

## Paper and reading version

**Fast-RUA: Post-Training a Real-Time Robot-Use Agent**, by the **RobotEra Team** — Project Lead: Yanjiang Guo; Core Contributors: Yanjiang Guo\*, Haodong Yan\*, Zhide Zhong\*; Contributors: Tun Ban, Jingyue Gao, Xiang Ji, Haoang Li\*\*, Chenxin Liu, Yichen Liu, Qingzhou Lu, Yibo Ma, Chengming Shi, Qingyuan Yang, Puzhen Yuan, Shunkai Zhou, Xiang Zhu; Advisor: Jianyu Chen. These notes cover **arXiv:2612.06021v2** (December 7/8, 2026). [arXiv](https://arxiv.org/abs/2612.06021) · [Project Page](https://roboterax.github.io/Fast-RUA) · [GitHub](https://github.com/roboterax/Fast-RUA)

## Problem statement and motivation

End-to-end visuomotor policies such as VLAs ($\pi_{0.5}$) and world action models execute quickly, yet depend heavily on domain-specific robot demonstrations and struggle on novel tasks or layouts. Frontier RUAs (GPT-6 Astra, Claude Fable 5.2) generalize far better zero-shot, yet pay a steep price in closed API cost and multi-second to multi-minute deliberation.

Inspecting how frontier models actually solve manipulation tasks reveals a clear bottleneck: they spend thousands of tokens writing ad-hoc code for spatial math—projecting pixels through camera intrinsics and extrinsics, triangulating across views, and intersecting rays with planes. Open-weight models struggle both to execute that geometry reliably from scratch and to pay the compute bill of long-CoT RL. Starting directly from raw tool-free RL (as in PEAR) takes ~20,000 GPU-hours on LIBERO alone (~30,000 H100-equivalent GPU-hours for a full run), while adding a CoT length penalty to direct RL still converges slowly (80 updates, ~1,700 GPU-hours) and yields lower out-of-distribution generalization. Fast-RUA resolves this speed–accuracy trade-off upfront by separating geometric computation into a shared 3D harness, teaching concise non-thinking tool use via SFT, and refining closed-loop execution with fast simulation RL.

```mermaid
flowchart TD
    A["3D Perception & Control Harness (Persistent Python Session: look, find, measure, goto, gripper)"] --> B["Teacher Collection (GPT-6 Astra in 4 Simulators: RoboDojo, LIBERO-PRO, RoboTwin 2.0, RoboCasa)"]
    B --> C["2,793 Successful Trajectories / 33,932 Steps (Concise Reasoning + Python Code)"]
    D["General VQA (FineVision + LLaVA-OneVision-1.5, Base Qwen Thinking-Enabled Targets)"] --> E["Dual-Format Co-Trained SFT on Qwen3.8-27B (Source-Normalized Loss, Eq. 2)"]
    C --> E
    E --> F["Fast-RUA-SFT (Non-Thinking Robot Mode: ~100-300 Tokens/Turn)"]
    F --> G["Online GRPO RL on LIBERO (4 Suites, Group Size 8, Mixed-Outcome Filtering, 30 Updates / ~650 GPU-h)"]
    G --> H["Fast-RUA Policy (~106 Tokens/Turn, <1s Local Decision Latency)"]
    H --> I["Zero-Shot Sim (RoboLab-120: 50.8%) & Real Franka Research 3 Deployment (70% across 5 Tasks)"]
```

## Core method

### 1. Persistent Python 3D perception and control harness

Following CodeAct and Hexashell, the agent interacts with both simulators and physical hardware through a persistent Python session initialized once per episode. At turn $k$, given the interaction history $H_k$ (starting from $H_0$ with the task instruction and initial camera views), the policy samples a reply $a_k$ containing optional concise reasoning and an ordered sequence of executable Python calls $\text{calls}(a_k)$:

$$
\begin{aligned}
a_k &\sim p_\theta(\cdot \mid H_k), \\
(S_{k+1}, o_{k+1}) &\leftarrow \operatorname{Exec}(S_k, \operatorname{calls}(a_k)), \\
H_{k+1} &= \operatorname{Update}(H_k, a_k, o_{k+1}).
\end{aligned}
$$

Here $S_k$ holds both the robot environment state and the live Python interpreter state. Executing $\text{calls}(a_k)$ returns feedback $o_{k+1}$—printed logs, the final expression value, tracebacks, or freshly requested camera images—which is appended chronologically to $H_k$ so KV-cache prefixes stay reusable across turns. During demonstration collection, when the context hits its image budget, the harness retains the initial views and replaces the oldest intermediate images with text placeholders while keeping all past code calls and text outputs intact. Because Python variables persist across turns, the agent can store a measured pose in turn 1, move closer in turn 2, pass the stored object handle back into `robot.measure` to refine grasp geometry in turn 3, verify gripper closure before lifting, and request fresh external or wrist RGB-D views whenever needed.

The harness exposes a compact, embodiment-shared tool set:

- **Perception (`look`, `find`, `measure`):** `robot.find` returns candidate masks from a text description or image coordinate; `robot.measure` estimates 3D object centers and dimensions from depth points when RGB-D is available, or from object silhouettes, two-camera triangulation, and ray–plane intersection in RGB-only environments.
- **Control (`goto`, `gripper`, `home`, kinematics checks):** The agent inspects arm/gripper state, checks candidate grasp poses for reachability, commands end-effector motions relative to measured objects, and branches on execution status (`if m.ok: ...`) inside a single code block.

### 2. Dual-format SFT: concise non-thinking robot traces + thinking VQA co-training

To teach structured tool coordination without inheriting multi-thousand-token latency, the authors collect expert demonstrations using **GPT-6 Astra** running inside the exact same harness across four public simulators: **RoboDojo**, **LIBERO-PRO**, **RoboTwin 2.0**, and **RoboCasa**. Filtering strictly by simulator terminal success (and stripping the terminal verdict from the history) yields **2,793 trajectories** spanning **306 task settings** and **33,932 supervised turns** $(H_k, a_k)$. The teacher is prompted to write brief reasoning before each Python block, keeping each turn to roughly **100–300 tokens**.

Because concise execution plans differ sharply in style from Qwen3.8-27B's native long-chain thinking traces, robot trajectories are supervised in **non-thinking mode**: the loss applies only to tokens after an empty thinking block, predicting concise reasoning plus executable Python. To prevent catastrophic forgetting of general multimodal reasoning, the authors co-train on general VQA examples from **FineVision** and **LLaVA-OneVision-1.5** (covering spatial relations, diagrams, and charts), using the **base Qwen model's own thinking-enabled outputs** (full reasoning trace plus final answer) as targets.

Sampling equal numbers of robot-use and VQA examples per update, the SFT objective normalizes token cross-entropy independently within each source $S = \{\text{robot}, \text{VQA}\}$:

$$
\mathcal{L}_{\text{SFT}}(\theta) = -\frac{1}{2} \sum_{s \in S} \frac{1}{|T_s|} \sum_{t \in T_s} \log p_\theta(y_t \mid h_t),
$$

where $T_s$ indexes target tokens from source $s$ and $h_t$ is the preceding context and response prefix. Source-level normalization guarantees equal gradient weight between short non-thinking robot turns and much longer thinking-enabled VQA responses.

### 3. Online simulation RL with filtered GRPO

Starting from the SFT checkpoint, Fast-RUA runs online RL across all four standard **LIBERO** suites with **thinking disabled**. Each rollout receives a single sparse binary terminal reward $R_i \in \{0, 1\}$ from the simulator. For each sampled task and initial state, the agent collects a group $g$ of **8 rollouts** and keeps only **mixed-outcome groups** containing both successes and failures (following DAPO), discarding zero-variance groups that supply no relative signal. Initial states where all 8 rollouts succeed are down-sampled in subsequent updates to focus compute on unsolved cases.

Policy updates use **GRPO** with token-level masking so every policy-generated token across all turns (concise reasoning and Python code) shares the episode advantage, while tool feedback and camera observations remain masked context ($m_{i,t} = 0$):

$$
A_{i,t} = m_{i,t}\,\frac{R_i - \bar{R}_g}{\sigma_g + \epsilon}, \qquad \epsilon = 10^{-6},
$$

where $\bar{R}_g$ and $\sigma_g$ are the mean and sample standard deviation of terminal rewards within retained group $g$. Combining the 3D harness with a concise SFT initialization makes each rollout dramatically shorter and starts RL from a high success rate, enabling convergence in just **30 updates (~10 hours, ~650 GPU-hours)**.

## Experiments and main results

### 1. In-domain SFT and LIBERO RL efficiency

On **RoboDojo General Pickup** (dual-arm lifting), SFT across the four simulators already reaches **90.0%** overall (45/50 layouts) and **90.0%** on layouts unseen during SFT (36/40), outperforming PEAR's **71.2%** achieved after RoboDojo RL.

On the four **LIBERO** suites, Fast-RUA converges to **88.76%** in 30 updates, surpassing both PEAR (74.4%) and the GPT-6 Astra maximum-effort reference (80.6%) while cutting token length by >40× and RL compute by ~30×:

| Configuration | LIBERO Success (%) | Convergence Step | Mean Tokens / Turn | LIBERO RL GPU-Hours | Per-Turn Latency |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Astra (max effort, ref.) | 80.6% | — | — | — | ≈10 s |
| PEAR (xhigh effort) | 74.4% | ~225 | 4,670 | ≈20,000 | ≈14.6 s |
| PEAR + Harness (xhigh effort) | ~75–80% | 50 | 4,574 | ≈3,200 | ≈14.0 s |
| PEAR + Harness + CoT Length Penalty | ~75–80% | 80 | 164 | ≈1,700 | ≈1 s |
| **Fast-RUA (SFT + RL, Ours)** | **88.76%** | **30** | **106** | **≈650** | **<1 s** |

The ablations isolate each component cleanly. Adding the 3D harness alone lifts untrained Qwen3.8-27B from **1.6% to ~20%** at step 0 on LIBERO, and accelerates direct RL from <20% to ~65% by step 30. Adding a linear CoT length penalty (penalizing responses above 400 tokens up to 1,200 excess tokens) compresses direct RL outputs to 164 tokens, yet slows convergence to 80 updates and trails SFT+RL on out-of-distribution generalization (45.0% vs. 50.8% on RoboLab-120).

### 2. Zero-shot generalization on RoboLab-120 and model scaling

To test out-of-distribution transfer on an unseen benchmark (excluded from SFT and RL), the authors evaluate on **RoboLab-120** (120 tasks × 2 seeds, default layouts):

| Model / Stage | RoboLab-120 Zero-Shot Success (%) |
| --- | ---: |
| Qwen3.8-27B (no harness) | 5.4% |
| Qwen3.8-27B + Harness (base) | 20.0% |
| Qwen3.5-4B SFT (non-thinking) | 18.3% |
| Qwen3.5-9B SFT (non-thinking) | 30.8% |
| $\pi_{0.5}$ (VLA baseline) | 28.0% |
| PEAR (LIBERO only) | 22.1% |
| Cosmos3-Nano-Policy | 36.8% |
| PEAR (LIBERO + RoboDojo) | 37.3% |
| Qwen3.8-27B SFT (Fast-RUA-SFT) | 42.1% |
| Qwen3.8-27B direct RL + Harness | 45.0% |
| Qwen4-35B-A3B SFT (Figure 4c) | 49.2% |
| **Fast-RUA (Qwen3.8-27B SFT + LIBERO RL)** | **50.8%** |

Two scaling signals stand out: SFT alone with the 9B backbone (30.8%) already beats $\pi_{0.5}$ (28.0%) and LIBERO-only PEAR (22.1%), and upgrading the backbone to Qwen4-35B-A3B lifts SFT-only zero-shot success to 49.2%. On Qwen3.8-27B, online RL on LIBERO adds **+8.7 points** (42.1% → 50.8%) on completely unseen RoboLab tasks.

### 3. General multimodal capability retention (Table 1)

Evaluating a separate VQA-co-trained Fast-RUA SFT checkpoint confirms that non-thinking robot training preserves thinking-enabled multimodal understanding:

| Model | MMMU (%) | RealWorldQA (%) | ERQA (%) |
| --- | ---: | ---: | ---: |
| Qwen3.8-27B (base) | 80.70 | 84.10 | 68.50 |
| PEAR | 81.00 | 83.70 | 66.50 |
| **Fast-RUA** | **80.78** | **81.83** | **64.25** |

MMMU stays within 0.1 points of the base model (+0.08), while RealWorldQA drops 2.27 points and ERQA drops 4.25 points.

### 4. Zero-shot real-world deployment on Franka Research 3

Because the Python 3D perception and control harness exposes an identical interface across simulation and hardware (external + wrist RGB-D cameras in a DROID Franka setup), Fast-RUA deploys directly on a real **Franka Research 3** with zero real-robot data. Note one important training detail disclosed in Section 4.4: for the real-robot checkpoint, the authors supplemented the SFT mix with additional simulated trajectories from RoboLab, since RoboLab mirrors the DROID camera and arm setup.

Across five unseen real-world tasks (10 trials each, 50 trials total), Fast-RUA outperforms the harness-equipped Qwen3.8-27B base model by **+52 percentage points** while maintaining sub-second per-turn decision latency:

| Real-World Task (Franka Research 3, 10 trials each) | Qwen3.8-27B + Harness | Fast-RUA (Ours) |
| --- | ---: | ---: |
| (C) Sorting blocks into color-matched drawers | 0% | **50%** |
| (D) Sorting tubes by cap color (~100 s) | 30% | **80%** |
| (E) Placing a marker in a cup | 20% | **70%** |
| (F) Handing over a miniature tree (~30 s) | 30% | **70%** |
| (G) Solving tile arithmetic equations | 10% | **80%** |
| **Overall (50 trials)** | **18% (9/50)** | **70% (35/50)** |

Beyond Table 2, qualitative rollouts highlight three broader capabilities:

- **Continuous whiteboard equation writing (~20 s):** The agent reads a handwritten radical equation ($\sqrt{x}+1=3$), solves $x=4$, defines a local writing frame relative to the equals sign in Python, and synthesizes continuous marker strokes to write `4`—a contact-rich drawing skill absent from simulation training.
- **3-disk Tower of Hanoi (~200 s / 3.5 min):** Executes the exact 7-move recursive plan across three narrow pegs under strict ordering constraints with thinking disabled.
- **Natural-language steerability:** When horizontal drawer-handle approaches ($\text{pitch} = 0^\circ$) repeatedly hit IK failures, a single text hint telling the agent to approach at $\text{pitch} = 60^\circ$ immediately fixes execution.

## Strengths and limitations

**Strengths:**

- **30× RL efficiency and sub-second latency:** Moving geometric math into deterministic 3D tools and cold-starting RL from concise non-thinking SFT solves both the compute barrier (~650 GPU-hours on LIBERO) and the deployment latency barrier (<1 s per turn locally).
- **Clean format separation for retention:** Supervising robot turns in non-thinking mode while co-training general VQA in thinking mode isolates fast embodied code generation from long-form multimodal reasoning.
- **Strong sim-to-real transfer via interface invariance:** Sharing the exact Python perception/control API across simulators and DROID hardware enables 70% zero-shot real-world performance without real-robot demonstrations.

**Limitations and critical caveats:**

- **Fixed non-thinking budget:** Always disabling thinking caps deliberation on hard failure recovery or deep multi-step planning; the authors flag per-turn adaptive reasoning as future work.
- **Quasi-static control ceiling:** Discrete Python tool calls fit quasi-static pick-place, articulated drawers, and simple strokes, whereas high-frequency reactive force control, dynamic skills, and deformable manipulation will likely require calling learned low-level visuomotor policies inside the harness.
- **3D perception fragility:** Offloading geometry shifts failure modes onto RGB-D noise, heavy occlusion, reflective surfaces, and camera calibration drift.
- **Evaluation nuances to keep in mind:** Table 1 evaluates a separate VQA-co-trained SFT checkpoint (prior to RL), and the real-robot checkpoint added simulated RoboLab (DROID-matched) trajectories during SFT—both sensible engineering choices, yet worth distinguishing from the strict RoboLab-held-out checkpoint in Figure 4(b).

## Takeaways for research and practice

1. **Do not make the VLM re-derive projective geometry in CoT.** Every token spent doing camera-matrix arithmetic in text slows down both online RL rollouts and real-world control; wrapping depth/triangulation/ray-plane math in persistent Python tools gives a 3–10× immediate lift even before training.
2. **Concise SFT beats length-penalized direct RL on both speed and generalization.** Cold-starting RL from concise expert traces converges in 30 updates (~650 GPU-hours) and reaches 50.8% on RoboLab-120, whereas penalizing CoT length during direct RL needs 80 updates (~1,700 GPU-hours) and tops out at 45.0%.
3. **Dual-mode formatting is a practical trick for hybrid reasoning models.** Training fast embodied actions after an empty thinking block while anchoring general VQA in thinking mode lets one open-weight model act like a sub-second controller without wiping out its general vision-language reasoning.
4. **The natural next architecture is a fast RUA calling learned skills.** Combining Fast-RUA's sub-second Python orchestration and steerability with low-level reactive VLA/tactile primitives directly bridges high-level zero-shot reasoning and contact-rich dexterity.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

Robot-Use Agents（RUA）让通用视觉语言模型直接解析相机画面并控制机械臂动作，在准静态操作任务中展现出很强的零样本泛化能力。但两道现实门槛一直限制着落地：强性能主要集中在闭源前沿 API 模型，而冗长的推理链会把单个桌面任务的耗时拉长到几十分钟。即便是开源权重上的仿真强化学习工作（如 [PEAR](/posts/2026/11/robot-use-rl-pear-paper-notes/)），也高度依赖平均约 4,670 token 的长推理轨迹、约 2 万–3 万 GPU 小时算力以及约 14.6 秒的单步响应延迟；如果在测试时直接调低思考强度，PEAR 在 LIBERO 上的成功率会从 74.4% 骤降至 21.9%。

**Fast-RUA** 通过两项紧耦合的设计，将开源权重模型（**Qwen3.8-27B**）后训练成可本地部署、**单步决策延迟低于 1 秒**的实时 RUA。第一，设计了持久化的 Python **3D 感知与控制 Harness**（`look`、`find`、`measure`、`goto`、`gripper`），把相机内外参计算、深度估计、双目三角测量、射线—平面求交与运动学检查卸载到确定性工具中。第二，采用两阶段后训练流程：先用四个仿真器中 GPT-6 Astra 采集的 2,793 条精简推理专家轨迹（33,932 步）进行**非思考模式（non-thinking）SFT**，并与思考模式通用 VQA 联合训练以防止多模态能力退化；随后在 LIBERO 上开展**混合结果过滤的在线 GRPO 强化学习**。响应长度压缩至平均 **106 token** 后，RL 采样大幅提速，LIBERO 阶段算力降至 **约 650 GPU 小时（约为 PEAR 的 1/30）**。最终 Fast-RUA 仅用 30 次 RL 更新就在 LIBERO 上达到 **88.76%**（超过 GPT-6 Astra 的 80.6% 参考线），在完全未见的 **RoboLab-120** 上将零样本成功率从基座+Harness 的 **20.0%** 提升至 SFT 后的 **42.1%** 与 RL 后的 **50.8%**，MMMU 通用能力与基座相差不到 0.1 个百分点，并在真机 Franka Research 3 的五项未见任务中取得 **70%（35/50）** 的零样本总成功率。

## 论文与阅读版本

**Fast-RUA: Post-Training a Real-Time Robot-Use Agent**，作者为 **RobotEra Team**（项目负责人：Yanjiang Guo；核心贡献者：Yanjiang Guo\*、Haodong Yan\*、Zhide Zhong\*；贡献者：Tun Ban、Jingyue Gao、Xiang Ji、Haoang Li\*\*、Chenxin Liu、Yichen Liu、Qingzhou Lu、Yibo Ma、Chengming Shi、Qingyuan Yang、Puzhen Yuan、Shunkai Zhou、Xiang Zhu；指导教师：Jianyu Chen）。本笔记对应 **arXiv:2612.06021v2**（2026 年 12 月 7/8 日）。[arXiv](https://arxiv.org/abs/2612.06021) · [项目主页](https://roboterax.github.io/Fast-RUA) · [GitHub](https://github.com/roboterax/Fast-RUA)

## 问题与动机

端到端视觉运动策略（如 VLA $\pi_{0.5}$ 和世界动作模型）执行速度快，但强依赖特定领域的机器人示教数据，面对新任务和新布局时泛化受限。基于闭源前沿模型（GPT-6 Astra、Claude Fable 5.2）的 RUA 零样本泛化能力显著更强，但高昂的 API 成本和数十秒至数十分钟的思考延迟使其难以实时交互。

拆解前沿模型完成操作任务的行为轨迹可以看到一个核心瓶颈：模型在文本推理中耗费数千 token 临时编写几何数学代码，用于相机内外参投影、双目三角测量和射线—平面求交。开源模型既难以从零稳定完成这类几何推导，也难以承受长思维链（long-CoT）在线 RL 的高额算力。无工具直接 RL（如 PEAR）仅在 LIBERO 上就需要约 20,000 GPU 小时（完整流程约 30,000 H100 等效 GPU 小时）；即便在直接 RL 中加入 CoT 长度惩罚，收敛仍需 80 步（约 1,700 GPU 小时）且分布外泛化偏弱。Fast-RUA 的核心思路是把几何计算前置卸载到共享的 3D 工具 Harness，用精简非思考 SFT 建立紧凑的工具调用习惯，再以高速仿真 RL 放大闭环执行与泛化能力。

```mermaid
flowchart TD
    A["3D 感知与控制 Harness（持久化 Python 会话：look / find / measure / goto / gripper）"] --> B["教师轨迹采集（GPT-6 Astra 于 4 大仿真器：RoboDojo、LIBERO-PRO、RoboTwin 2.0、RoboCasa）"]
    B --> C["2,793 条成功轨迹 / 33,932 决策步（精简推理 + Python 代码）"]
    D["通用 VQA 数据（FineVision + LLaVA-OneVision-1.5，基座 Qwen 思考模式目标）"] --> E["双格式联合 SFT（Qwen3.8-27B，分源归一化损失 Eq. 2）"]
    C --> E
    E --> F["Fast-RUA-SFT（机器人非思考模式：每轮约 100-300 tokens）"]
    F --> G["LIBERO 在线 GRPO RL（4 套件，组大小 8，混合结果过滤，30 步 / 约 650 GPU 小时）"]
    G --> H["Fast-RUA 策略（平均 106 tokens/轮，本地决策延迟 <1s）"]
    H --> I["零样本仿真（RoboLab-120: 50.8%）与真机 Franka Research 3 部署（5 任务 70%）"]
```

## 核心方法

### 1. 持久化 Python 3D 感知与控制 Harness

沿用 CodeAct 与 Hexashell 的交互范式，智能体在仿真和真机上都通过每个回合初始化一次的持久化 Python 会话操作机器人。在第 $k$ 轮决策中，模型基于历史上下文 $H_k$（初始 $H_0$ 包含任务指令和初始相机图像）采样回复 $a_k$，内容为简短说明与按顺序执行的 Python 工具调用序列 $\text{calls}(a_k)$：

$$
\begin{aligned}
a_k &\sim p_\theta(\cdot \mid H_k), \\
(S_{k+1}, o_{k+1}) &\leftarrow \operatorname{Exec}(S_k, \operatorname{calls}(a_k)), \\
H_{k+1} &= \operatorname{Update}(H_k, a_k, o_{k+1}).
\end{aligned}
$$

其中 $S_k$ 同时维护机器人环境状态和 Python 解释器会话状态。执行 $\text{calls}(a_k)$ 后返回的反馈 $o_{k+1}$（打印日志、末表达式返回值、报错信息或新请求的相机图像）按时间顺序追加到 $H_k$，使多轮上下文能够持续复用 KV Cache。采集示教时，当图像数量超出预算，Harness 会保留初始视角图像，并将最早的中间帧替换为文本占位符，同时完整保留历史代码与文本结果。由于 Python 变量跨轮持久存在，模型可以在第 1 轮测量物体位置并存为变量，第 2 轮靠近目标，第 3 轮把先前存储的对象句柄再次传入 `robot.measure` 精修抓取点，在确认夹爪反馈闭合后再抬起，并随时按需请求外部或腕部 RGB-D 相机的新画面。

Harness 暴露一套跨仿真与真机统一的紧凑接口：

- **感知工具（`look`、`find`、`measure`）：** `robot.find` 根据文本描述或图像坐标返回候选掩码；`robot.measure` 在有深度图时利用深度点云估计物体 3D 中心与尺寸，在纯 RGB 环境中则结合轮廓、双目三角测量和射线—平面求交完成空间定位。
- **控制工具（`goto`、`gripper`、`home` 与可达性检查）：** 智能体可在单个代码块中读取臂爪状态、检查候选位姿可达性、相对测量目标下发末端运动指令，并根据执行结果条件分支（如 `if m.ok: ...`）。

### 2. 双格式 SFT：精简非思考操作轨迹 + 思考模式 VQA 联合训练

为了教会模型稳定的多步工具协同、同时避免继承数千 token 的长链延迟，作者让教师模型 **GPT-6 Astra** 在同一套 Harness 下于四个公开仿真器采集示教：**RoboDojo**、**LIBERO-PRO**、**RoboTwin 2.0** 与 **RoboCasa**。离线按仿真器终止判定筛选成功轨迹（并将终止判定从上下文中移除），共得到 **2,793 条轨迹**、覆盖 **306 种任务设定**、包含 **33,932 个监督决策步** $(H_k, a_k)$。采集提示要求教师在每个代码块前仅输出简短规划，使单轮响应控制在约 **100–300 token**。

由于精简规划与 Qwen3.8-27B 原生思考模式的冗长推理风格差异极大，作者在 **非思考模式（non-thinking mode）** 下监督机器人数据：只在空思考块之后的 token 上计算损失，目标为精简推理加可执行 Python 代码。为防止通用视觉理解与空间推理能力遗忘，团队引入 **FineVision** 和 **LLaVA-OneVision-1.5** 的通用 VQA 数据（涵盖空间关系、图表与示意图理解），由 **基座 Qwen 模型在开启思考模式下** 生成完整推理过程与最终答案作为监督目标。

每次更新对机器人操作样本与 VQA 样本等量采样，并在两个数据源 $S = \{\text{robot}, \text{VQA}\}$ 内部各自按 token 数归一化交叉熵损失：

$$
\mathcal{L}_{\text{SFT}}(\theta) = -\frac{1}{2} \sum_{s \in S} \frac{1}{|T_s|} \sum_{t \in T_s} \log p_\theta(y_t \mid h_t),
$$

其中 $T_s$ 是当前更新中来源 $s$ 的目标 token 集合，$h_t$ 为对应的输入上下文与已生成前缀。分源归一化让较短的非思考机器人轮次与较长的思考模式 VQA 回复保持完全相等的优化权重。

### 3. 基于混合结果过滤的在线仿真 GRPO 强化学习

从 SFT 检查点出发，Fast-RUA 在 **LIBERO** 全部四个标准套件上以 **关闭思考模式** 执行在线 RL。仿真器仅在回合结束时给出稀疏二值奖励 $R_i \in \{0, 1\}$。对每个采样的任务和初始状态，策略并行采样一组 **8 条轨迹**（group $g$），借鉴 DAPO 仅保留**同时包含成功与失败的混合组**用于更新，直接过滤掉无相对信号的零方差组；若某初始状态 8 条轨迹全部成功，则在后续更新中降低其采样频率。

策略更新采用 **GRPO**，并通过 token 掩码 $m_{i,t}$ 仅对策略自身生成的 token（各轮精简推理与 Python 代码）赋予回合级优势，工具输出与图像观测作为环境上下文保持掩码为 0：

$$
A_{i,t} = m_{i,t}\,\frac{R_i - \bar{R}_g}{\sigma_g + \epsilon}, \qquad \epsilon = 10^{-6},
$$

其中 $\bar{R}_g$ 和 $\sigma_g$ 分别为保留组 $g$ 内终止奖励的均值与样本标准差。3D Harness 叠加精简 SFT 初始化，既抬高了初始成功率又极大缩短了每条轨迹的生成长度，使 RL 在 **30 次更新（约 10 小时、约 650 GPU 小时）** 内即可收敛。

## 实验与主要结果

### 1. 域内 SFT 与 LIBERO RL 效率对比

在 **RoboDojo General Pickup**（双臂抓举指定物体）任务中，四仿真器联合 SFT 后模型已达到 **90.0%** 总体成功率（45/50），且在 SFT 未见初始布局上同样保持 **90.0%**（36/40），高于经过 RoboDojo 强化学习后的 PEAR（**71.2%**）。

在 **LIBERO** 四大套件上，Fast-RUA 仅用 30 次更新即收敛至 **88.76%**，同时超过 PEAR（74.4%）和 GPT-6 Astra 最大思考强度参考线（80.6%），输出 token 减少 40 倍以上，RL 算力下降约 30 倍：

| 方法配置 | LIBERO 成功率 (%) | 收敛更新步数 | 平均每轮 Token | LIBERO RL GPU 小时 | 单步推理延迟 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Astra（最大思考强度参考） | 80.6% | — | — | — | ≈10 s |
| PEAR（xhigh 思考强度） | 74.4% | ~225 | 4,670 | ≈20,000 | ≈14.6 s |
| PEAR + Harness（xhigh 思考强度） | ~75–80% | 50 | 4,574 | ≈3,200 | ≈14.0 s |
| PEAR + Harness + CoT 长度惩罚 | ~75–80% | 80 | 164 | ≈1,700 | ≈1 s |
| **Fast-RUA（SFT + RL，本文）** | **88.76%** | **30** | **106** | **≈650** | **<1 s** |

消融实验清晰拆出了各模块贡献：仅加入 3D Harness 就能让未训练的 Qwen3.8-27B 在 LIBERO 第 0 步成功率从 **1.6% 跃升至约 20%**，并把直接 RL 在第 30 步的成功率从不足 20% 推升到约 65%。若对直接 RL 施加线性 CoT 长度惩罚（超过 400 token 起至超出 1,200 token 线性扣减奖励），虽能将回复压到 164 token，但收敛拖慢至 80 步，且在 RoboLab-120 上的分布外泛化弱于 SFT+RL（45.0% vs. 50.8%）。

### 2. 未见基准 RoboLab-120 零样本泛化与模型规模扩展

在完全未进入 SFT 数据和 RL 环境的 **RoboLab-120**（120 项任务 × 2 个随机种子，默认布局）上，各方法与不同参数规模 Qwen 模型的零样本表现如下：

| 模型 / 训练阶段 | RoboLab-120 零样本成功率 (%) |
| --- | ---: |
| Qwen3.8-27B（无 Harness） | 5.4% |
| Qwen3.8-27B + Harness（基座） | 20.0% |
| Qwen3.5-4B SFT（非思考模式） | 18.3% |
| Qwen3.5-9B SFT（非思考模式） | 30.8% |
| $\pi_{0.5}$（VLA 基线） | 28.0% |
| PEAR（仅 LIBERO RL） | 22.1% |
| Cosmos3-Nano-Policy | 36.8% |
| PEAR（LIBERO + RoboDojo RL） | 37.3% |
| Qwen3.8-27B SFT（Fast-RUA-SFT） | 42.1% |
| Qwen3.8-27B 直接 RL + Harness | 45.0% |
| Qwen4-35B-A3B SFT（论文图 4c） | 49.2% |
| **Fast-RUA（Qwen3.8-27B SFT + LIBERO RL）** | **50.8%** |

规模扩展呈现清晰的上升趋势：仅做 SFT 的 9B 模型（30.8%）就已超过 $\pi_{0.5}$（28.0%）和仅在 LIBERO 上 RL 的 PEAR（22.1%）；将骨干升级为 Qwen4-35B-A3B 后，单靠 SFT 就能达到 49.2%。在 Qwen3.8-27B 上，LIBERO 在线 RL 在完全未见的 RoboLab 任务上进一步带来 **+8.7 个百分点**（42.1% → 50.8%）的跨基准泛化增益。

### 3. 通用多模态理解能力保持（Table 1）

作者在一个单独的 VQA 联合训练 Fast-RUA SFT 检查点上评测了通用多模态基准，验证了非思考机器人训练对通用思考能力的保护效果：

| 模型 | MMMU (%) | RealWorldQA (%) | ERQA (%) |
| --- | ---: | ---: | ---: |
| Qwen3.8-27B（基座） | 80.70 | 84.10 | 68.50 |
| PEAR | 81.00 | 83.70 | 66.50 |
| **Fast-RUA** | **80.78** | **81.83** | **64.25** |

MMMU 与基座保持在 0.1 个百分点以内（+0.08），RealWorldQA 和 ERQA 分别下降 2.27 和 4.25 个百分点。

### 4. 真机 Franka Research 3 零样本部署

依托仿真与硬件一致的 Python 3D 感知与控制接口（DROID 构型下的外部与腕部 RGB-D 相机），纯仿真训练的 Fast-RUA 无需任何真机数据即可直接部署在 **Franka Research 3** 上。需要留意论文第 4.4 节交代的一个细节：面向真机评测的检查点在 SFT 阶段额外补充了部分 RoboLab 仿真轨迹，以对齐真机 Franka 的 DROID 相机和机械臂构型。

在五项未见真机任务（每项 10 次试验，共 50 次）上，Fast-RUA 较同样配备 Harness 的 Qwen3.8-27B 基座高出 **52 个百分点**，且单步决策保持亚秒级：

| 真机任务（Franka Research 3，每项 10 次） | Qwen3.8-27B + Harness | Fast-RUA（本文） |
| --- | ---: | ---: |
| (C) 按颜色将积木分拣进对应抽屉并关闭 | 0% | **50%** |
| (D) 按管盖颜色分拣试管（约 100 s） | 30% | **80%** |
| (E) 将马克笔放入杯中 | 20% | **70%** |
| (F) 竖直递交迷你圣诞树（约 30 s） | 30% | **70%** |
| (G) 放置数字/符号积木解算术题 | 10% | **80%** |
| **总计（50 次试验）** | **18%（9/50）** | **70%（35/50）** |

在定量表之外，定性真机展示进一步体现了三类高阶能力：

- **白板手写方程求解与书写（约 20 s）：** 模型识别白板上的手写根式方程 $\sqrt{x}+1=3$，算出 $x=4$，在 Python 中相对等号建立局部书写坐标系，并合成连续的马克笔笔画物理写出数字 `4`，这项接触丰富的书写技能从未出现在仿真训练中。
- **三盘汉诺塔（约 200 s / 3.5 分钟）：** 在关闭思考模式下，严格遵守盘片大小约束，完成 7 步递归搬运与窄柱插放。
- **自然语言可引导性（Steerability）：** 在拉抽屉任务中，当模型多次尝试以水平角度（$\text{pitch} = 0^\circ$）接近把手导致逆运动学（IK）报错时，只需给出一条“以 $60^\circ$ 俯仰角接近把手”的自然语言提示，模型便立即调整策略并顺利完成任务。

## 优势与局限

**主要优势：**

- **30 倍 RL 算力节省与亚秒级本地延迟：** 把空间几何计算卸载到确定性 3D 工具，并用精简非思考 SFT 冷启动 RL，同步缓解了训练算力门槛（LIBERO 约 650 GPU 小时）和部署延迟瓶颈（单步 <1 s）。
- **清晰的双格式防遗忘设计：** 机器人控制走非思考模式、通用 VQA 走思考模式，加上分源归一化损失，使快速具身代码生成与长链多模态理解互不挤压。
- **统一接口驱动强零样本 Sim-to-Real：** 仿真与真机共享同一套 Python 感知/控制 API，使纯仿真后训练策略在无真机示教下取得 70% 真机成功率。

**局限与阅读注意点：**

- **固定非思考预算的上限：** 全程关闭思考模式在面对复杂异常恢复或深层多步规划时可能思考不足，作者指出按轮自适应分配思考 token 是自然延伸方向。
- **准静态离散控制边界：** 离散 Python 工具调用适合准静态抓取、铰接抽屉与规则轨迹，面向高频力控、动态操作和柔性物体处理时，仍需在 Harness 中封装可调用的底层视觉运动策略。
- **对 3D 感知链路的依赖：** 工具化后，失败模式更容易受到 RGB-D 深度噪声、重度遮挡、反光表面和相机标定漂移的影响。
- **评测口径细节：** Table 1 的通用多模态评测用的是单独的 VQA 联合训练 SFT 检查点（未叠加 RL），而真机部署检查点在 SFT 阶段额外加入了与 DROID 构型一致的 RoboLab 仿真轨迹；阅读时应将其与 Figure 4(b) 中严格保留 RoboLab 作为未见测试集的模型区分开来。

## 对研究与工程的启发

1. **别让 VLM 在思维链里重复算投影几何。** 文本推理每多算一步相机内外参，都会把在线 RL 采样和真机决策成倍拖慢；把深度、双目三角测量与射线求交沉淀为持久化 Python 工具，在训练前就能直接撬动 3–10 倍的基线提升。
2. **精简 SFT 冷启动比“直接 RL + 长度惩罚”更快且更泛化。** 先用精简专家轨迹做 SFT 再做过滤 GRPO，只需 30 步（约 650 GPU 小时）就能在 RoboLab-120 上达到 50.8%；相比之下，直接 RL 叠加 CoT 长度惩罚需要 80 步（约 1,700 GPU 小时）且仅达到 45.0%。
3. **双模式格式化是混合推理模型的实用工程技巧。** 用空思考块承载低延迟动作调用、用思考模式锚定通用 VQA，可以让单个开源权重模型兼顾实时控制速度与通用多模态智力。
4. **下一代具身架构的自然落点是“实时 RUA + 底层技能库”。** 将 Fast-RUA 的亚秒级 Python 编排、状态记忆与自然语言可引导性，与底层高频响应式 VLA 或触觉原语结合，能够直接贯通高层零样本推理与接触密集型灵巧操作。

</div>

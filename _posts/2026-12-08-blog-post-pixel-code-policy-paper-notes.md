---
title: "[Paper Notes] Pixel Code Policy: Discovering Simple Visuomotor Programs from Demonstrations"
date: 2026-12-08
permalink: /posts/2026/12/pixel-code-policy-paper-notes/
excerpt: "Pixel Code Policy compiles ~50 expert demonstrations into standalone pure-Python visuomotor programs using a coding agent and one task-agnostic prompt—combining classical RGB feature extraction, dense 16-step motion fitting, and lightweight TAMP memory to reach 84.7% across 15 real-world tasks (vs. 41.7% for pi0.5) and 78.24% across all 50 RoboTwin 2.0 tasks (vs. 70.66% for co-trained pi0.5) in under 19 ms per call on a CPU with zero runtime neural networks."
tags:
  - Paper Notes
  - Imitation Learning
  - Coding Agents
  - Visuomotor Policy
  - Code as Policies
  - Bimanual Manipulation
  - Deformable Objects
  - TAMP
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

Neural visuomotor policies (ACT, Diffusion Policy, VLAs, and world-action models) dominate contact-rich robot manipulation, yet running neural networks on every control tick brings latency, opaque failure modes, and fragile adaptation when lighting, appearance, or task rules shift. Existing code-generation alternatives trade away different capabilities: online robot agents incur high runtime latency by querying foundation models mid-episode, while offline Code-as-Policies pipelines compose fixed perception APIs (SAM, Grounded-SAM, GraspNet) and coarse motion primitives that discard the fine-grained geometry required for insertion, folding, or bimanual cord tying.

**Pixel Code Policy** reframes imitation learning as offline program synthesis from standard demonstration datasets. Given roughly 50 expert RGB-and-proprioception demonstrations and a single task-agnostic prompt—without simulator access, robot rollouts, or predefined perception/motion libraries—a coding agent autonomously discovers task-specific classical computer vision features (**Perceive**), fits dense 16-step end-effector motion mappings (**Move**), and wires both into an outcome-verifying state machine with internal causal memory (**Plan**), iterating via cross-demonstration validation on held-out episodes. The resulting standalone Python programs execute **without any neural network at inference time** in **under 19 ms per call on an AMD Ryzen 9 7950X CPU** (median **320 lines** of runtime code on RoboTwin 2.0). Across **15 quantitatively evaluated real-world tasks** on ALOHA, YAM, and xArm, Pixel Code Policy reaches **84.7%** average success vs. **41.7%** for fully fine-tuned $\pi_{0.5}$ (**81% vs. 24%** on precision tasks; **91% vs. 34%** on memory tasks). Across all **50 RoboTwin 2.0 Clean-to-Clean tasks**, it achieves **78.24%** mean success vs. **70.66%** for co-trained $\pi_{0.5}$ and **55.24%** for depth-equipped DP3, while supporting targeted code adaptation from a single new demonstration or a short text instruction.

## Paper and reading version

**Pixel Code Policy: Discovering Simple Visuomotor Programs from Demonstrations**, by Hanxiao Jiang\* (Columbia University; UIUC), Chenhao Hong\* (Columbia University), Qinxi Yu (UIUC), Yuwen Gong (Columbia University), Shenlong Wang (UIUC), and Yunzhu Li (Columbia University). These notes cover **arXiv:2611.40331** (November 2026) together with the official GitHub repository release and December 2026 simulated-task extensions. [arXiv](https://arxiv.org/abs/2611.40331) · [PDF](https://jianghanxiao.github.io/pixel-code-policy/assets/files/pixel_code_policy.pdf) · [Project page](https://jianghanxiao.github.io/pixel-code-policy/) · [GitHub](https://github.com/Jianghanxiao/PixelCodePolicy)

## Motivation: bypassing both runtime neural networks and predefined APIs

Two assumptions have quietly shaped visuomotor learning: continuous contact-rich skills require end-to-end neural policies at every control step, and programmatic policies must sit above pretrained object-level APIs. Both assumptions create bottlenecks in practice. With only 50 demonstrations per task, large neural models like $\pi_{0.5}$ often struggle to lock onto millimeter-level alignment cues, preserve multi-step progress without skipping phases, or remember occluded targets after human interference. Conversely, classic Code-as-Policies and CaP-X pipelines restrict the generated code to whatever masks, bounding boxes, or grasp poses a fixed upstream model exposes, making them blind to subtle visual cues (such as a pin axis, empty battery slot brightness, or cloth fold silhouettes) and unable to reproduce dense contact-rich trajectories.

Pixel Code Policy replaces object-level API composition with **pixel-to-action program discovery**. The coding agent works directly on raw RGB frames and recorded robot trajectories offline, writing lightweight OpenCV/NumPy vision routines and numerical trajectory controllers tailored to the exact decision variables each task actually needs.

```mermaid
flowchart TD
    A["~50 Expert Demonstrations D = {(o_t, s_t, a_t)} + Unified Task-Agnostic Prompt"] --> B["Offline Coding Agent (3 Parallel Runs, No Robot or Sim Access)"]
    B --> C["Split D into D_fit and D_held + Event-Based Stage Alignment"]
    C --> D["Synthesize Program pi_{c,phi}: Perceive f, Plan g, Move h_k"]
    D --> E["Cross-Demonstration Validation on D_held (Visual Reliability, Action Error e_i, Stage Logic)"]
    E -->|Diagnose error & revise code c| D
    E -->|Code stabilized| F["Refit Numerical Parameters phi on Full D -> Export policy.py + manifest"]
    F --> G["Select Best of 3 Candidates on Validation Trials"]
    G --> H["Closed-Loop CPU Deployment (<19 ms/call, 0 Runtime NNs)"]
    H --> I["Perceive: z_t = f(o_t, m_t)"]
    I --> J["Plan: (k_t, m_{t+1}) = g(z_t, s_t, m_t)"]
    J --> K["Move: a_hat_{t:t+H} = h_{k_t}(z_t, s_t; phi) -> Execute Prefix & Log on_action_issued"]
    K --> H
```

## Core method

### 1. Problem formulation: program synthesis as bi-level behavior cloning

In standard imitation learning, a task provides $N$ expert demonstrations $\mathcal{D} = \{\tau_i\}_{i=1}^N$, where each trajectory $\tau_i = \{(o_t^i, s_t^i, a_t^i)\}_{t=1}^{T_i}$ records multi-view RGB images $o_t$, measured robot states $s_t$ (end-effector poses and gripper states in a 16-D RAW16 vector for dual-arm setups), and commanded action targets $a_t$. Maintaining an internal memory $m_t$, a closed-loop policy maps current observations, robot state, and memory to an $H$-step action chunk ($H=16$) and next memory:

$$
(\hat{a}_{t:t+H},\, m_{t+1}) = \pi(o_t, s_t, m_t).
$$

Neural behavior cloning parameterizes $\pi$ with network weights $\theta$ and minimizes the action loss $\mathcal{L}(\pi_\theta; \mathcal{D}) = \sum_{\tau_i \in \mathcal{D}} \sum_{t=1}^{T_i} \ell(\pi(o_t^i, s_t^i), a_{t:t+H}^i)$. Pixel Code Policy shifts the representation from neural weights to a **program–parameter pair** $\pi_{c,\phi}$, where $c$ is pure Python code written by the coding agent and $\phi$ is a compact bundle of fitted numerical parameters (image templates, HSV/Lab thresholds, PCA references, ridge regression weights, or aligned demonstration banks).

To prevent overfitting during code search, the agent partitions demonstrations into a fitting subset $\mathcal{D}_{\text{fit}}$ and a held-out subset $\mathcal{D}_{\text{held}} = \mathcal{D} \setminus \mathcal{D}_{\text{fit}}$, solving a bi-level optimization where inner parameter fitting runs on $\mathcal{D}_{\text{fit}}$ and outer code revision targets held-out reproduction:

$$
\min_{c}\; \mathcal{L}(\pi_{c, \phi_c}; \mathcal{D}_{\text{held}}), \qquad \phi_c = \arg\min_{\phi}\; \mathcal{L}(\pi_{c, \phi}; \mathcal{D}_{\text{fit}}).
$$

Because unconstrained search over arbitrary Python programs is intractable, the unified task-agnostic prompt induces a lightweight **TAMP-inspired decomposition** into three explicit modules:

$$
z_t = f(o_t, m_t), \qquad (k_t, m_{t+1}) = g(z_t, s_t, m_t), \qquad \hat{a}_{t:t+H} = h_{k_t}(z_t, s_t; \phi).
$$

Here $f$ (**Perceive**) extracts only the task-relevant visual features $z_t$, $g$ (**Plan**) infers the active skill stage $k_t$ and updates causal memory $m_{t+1}$, and $h_k$ (**Move**) generates dense 16-step action chunks for stage $k$.

### 2. Perceive, Move, and Plan inside generated programs

Before writing controllers, the agent segments demonstrations into reusable stages and aligns corresponding segments across episodes by visual observations, robot motion patterns, and interaction events (grasps, releases, contacts), avoiding brittle frame-index alignment since human demonstrations vary in speed and duration. Comparing aligned stages across varying initial layouts exposes exactly which visual quantities drive motion changes.

- **Perceive ($f$):** The agent builds minimal classical-vision extractors from OpenCV and NumPy—HSV/CIELAB color masks, normalized cross-correlation (NCC) template matching, morphological operations (such as black-hat filtering), contour and convex-hull geometry, PCA axes, Hough circles, SIFT/RANSAC matching, Lucas–Kanade optical flow (`cv2.calcOpticalFlowPyrLK`), and Hungarian assignment (`linear_sum_assignment`). Intermediate outputs are transparent, allowing the agent to inspect failure frames directly during synthesis. Crucially, the prompt mandates **confidence-aware causal feature memory**: reliable estimates persist across transient occlusions, track source and observation age, and update only when fresh visual evidence clears calibrated thresholds.
- **Move ($h_k$):** Each stage outputs dense $H = 16$ absolute end-effector target chunks at the demonstration cadence (15 Hz on real robots; RAW16 format `[xyz, wxyz, gripper]` per arm). Depending on the task geometry, the agent selects and fits numerical controllers from aligned segments, where $\psi(z_t, s_t)$ stacks features and measured robot state:
  - *Ridge regression:* $\hat{a}_{t:t+H} = W^\top \psi(z_t, s_t)$ (used in Garment Folding, Towel Folding, Nested-doll Assembly, Reveal Ball).
  - *Kernel / $k$-NN trajectory blending:* $\hat{a}_{t:t+H} = \sum_j w_j a_{t:t+H}^j$ with $w_j \propto \kappa(\|z_t - z^j\|)$ (used in Knot Tying and 5-NN Battery Insertion).
  - *Geometric adaptation:* $\hat{a}_{t:t+H} = T a_{t:t+H}^j$, retrieving the nearest demonstration and transforming its trajectory via rigid transform $T$ or proportional Jacobian/offset shifts into the current object frame (used in Small-pin Insertion, Whiteboard Erasing, Mahjong Matching, Repeated Toy Placement).
  Because vision takes single-digit milliseconds, controllers can either read features at stage entry or re-measure continuously during execution, always conditioning on measured robot state and actually issued commands (`on_action_issued`).
- **Plan ($g$):** The state machine tracks task progress using **meaningful physical outcomes**—checking whether a pin sits over the fixture, cloth area falls inside the post-fold demonstration band, ink components disappear, or a doll shell covers its target—avoiding raw elapsed timers or open-loop command counts. Memory $m_t$ retains hidden object identity (the cup hiding the ball after shuffling, covered nested dolls, or a handwritten digit occluded by the robot arm), enabling retries after failed grasps and indefinite looping in interactive tasks.

### 3. Offline cross-demonstration validation and minimal-data adaptation

During offline synthesis, the coding agent runs candidate programs on $\mathcal{D}_{\text{held}}$ and audits three criteria: **visual reliability** (feature stability, identity consistency, and confidence calibration across unseen configurations), **motion accuracy** via per-episode action L2 error

$$
e_i = \frac{1}{T_i} \sum_{t=1}^{T_i} \|\hat{a}_t^i - a_t^i\|_2, \qquad \tau_i \in \mathcal{D}_{\text{held}},
$$

and **task logic** (correct stage transitions, outcome verification, and supported retries without premature halts). The unified prompt enforces a strict information boundary—no access to simulator internals, privileged state, task text descriptions, or rollouts—and requires seven explicit offline checks (feature robustness, causal updates, motion accuracy, controller stability, partial-chunk execution continuity, TAMP transitions, and RAW16 interface validity). Once validation no longer triggers code edits, the agent refits $\phi$ on all demonstrations $\mathcal{D}$ and emits a self-contained bundle (`policy.py`, `fit.py`, fitted parameters, `manifest.json`, `fit_report.json`).

For **minimal-data adaptation** and **failure-feedback refinement**, the agent receives the existing program, original demonstrations, and either one new demonstration, a short text instruction, or a failure description/video. Because perception, motion, and planning live in readable Python modules, the agent performs surgical edits—often swapping only the feature extractor while leaving fitted motion controllers intact.

## Experiments and main results

### 1. Experimental setup and compute profile

The authors evaluate **16 real-world manipulation tasks** spanning seven capability axes (precision, deformables, dual-arm coordination, long-horizon execution, memory, human-in-the-loop interaction, and tool use) across three platforms: **ALOHA** (13 tasks, 15 Hz IK targets), **I2RT YAM** (Toast Preparation and Knot Tying, 100 Hz follower control), and single-arm **xArm7** (Coffee Preparation, 50 Hz joint servo). Each task provides **50 expert demonstrations** at 15 Hz with head and wrist RealSense RGB streams; the coding agent chooses which cameras to use (9 of 13 ALOHA policies use only the head camera).

The coding agent is **GPT-6.1 Sol (Ultra mode)** for most tasks and **GPT-6.2 Sol** for Knot Tying, Toast Preparation, and the full 5-stage Coffee Preparation chain. For every task, the agent generates **three candidate programs in parallel** purely offline; the best candidate is chosen via validation trials (5 non-overlapping validation seeds on RoboTwin 2.0) and frozen for test evaluation. Across the 13 ALOHA tasks, generating the selected program takes an average of **3.8 hours and 112M tokens**, compared to **7.4 hours** to fully fine-tune $\pi_{0.5}$ (`pi05_base`, 10k steps, batch size 32, BF16, training-time RTC with 0–8 step delays) on a single 96 GB NVIDIA RTX PRO 6000 Blackwell GPU. At deployment, every Pixel Code Policy executes in **<19 ms per call on an AMD Ryzen 9 7950X CPU**.

### 2. Real-world benchmark (Table II)

Across the 15 quantitatively evaluated real-world tasks (20 trials per task from identical initial placements), Pixel Code Policy more than doubles the mean success rate of fine-tuned $\pi_{0.5}$:

| Task | Category Highlights | $\pi_{0.5}$ | Pixel Code Policy (Ours) |
| --- | --- | ---: | ---: |
| Small-pin Insertion | Precision | 5/20 | **19/20** |
| Battery Insertion | Precision | 13/20 | **17/20** |
| Mahjong Matching | Precision / Visual matching | 1/20 | **15/20** |
| Nested-doll Assembly | Precision / Long-horizon / Memory | 1/20 | **17/20** |
| Towel Folding | Deformable / Dual-arm | 15/20 | **20/20** |
| Garment Folding | Deformable / Dual-arm | 16/20 | **19/20** |
| Rubik's Cube Rotation | Precision / Dual-arm | 4/20 | **13/20** |
| Toy Packing | Deformable / Dual-arm | 8/20 | **14/20** |
| Screwdriver Handover | Dual-arm | 8/20 | **18/20** |
| Whiteboard Erasing | Dual-arm / Tool use | 2/20 | **14/20** |
| Toast Preparation | Deformable / Dual-arm / Long-horizon | 14/20 | **19/20** |
| Pour Milk & Move Cup | Long-horizon | 12/20 | **13/20** |
| Reveal Ball | Memory / Human-in-the-loop | 2/20 | **17/20** |
| Digit Drawing | Memory / Human-in-the-loop / Tool | 9/20 | **20/20** |
| Repeated Toy Placement | Long-horizon / Memory / Human / Dual-arm | 15/20 | **19/20** |
| **Mean (15 tasks)** | | **41.7%** | **84.7%** |

The widest gaps appear on **precision tasks** (**81% vs. 24%**) and **memory-dependent tasks** (**91% vs. 34%**). On Small-pin Insertion and Nested-doll Assembly, explicit geometric extraction (template-matched hole + PCA pin axis; doll size signatures + remembered base coordinates) yields repeatable millimeter alignment, while $\pi_{0.5}$ frequently misses slots or drops shells. On Reveal Ball and Digit Drawing, explicit internal state preserves occluded cup identities and handwritten glyphs across arbitrary delays.

### 3. RoboTwin 2.0 benchmark (Tables III & S3)

Evaluated across all **50 tasks** in RoboTwin 2.0 (Clean-to-Clean, 50 demonstrations, 100 official test seeds per task), Pixel Code Policy achieves the highest overall success rate using only head-camera RGB and zero neural inference:

| Method | Modality / Training | Mean (50 Tasks) |
| --- | --- | ---: |
| Diffusion Policy (DP) | Head + wrist RGB, per-task | 28.04% |
| ACT | Head + wrist RGB, per-task | 29.74% |
| 3D Diffusion Policy (DP3) | Includes depth, per-task | 55.24% |
| $\pi_{0.5}$ | Head + wrist RGB, co-trained (50 tasks) | 70.66% |
| **Pixel Code Policy (Ours)** | **Head RGB only, pure Python (no NN)** | **78.24%** |

Pixel Code Policy beats co-trained $\pi_{0.5}$ on **28 of 50 tasks** and ties on **4**, scoring dramatic gains on visual-logic and spatial-ordering tasks such as *Blocks Ranking RGB* (**100% vs. 72%**), *Blocks Ranking Size* (**93% vs. 45%**), *Place Cans Plasticbox* (**95% vs. 31%**), *Handover Block* (**93% vs. 30%**), *Click Bell* (**90% vs. 31%**), *Move Stapler Pad* (**72% vs. 20%**), and *Place Mouse Pad* (**80% vs. 34%**). At the same time, it trails $\pi_{0.5}$ on tasks with tricky 3D articulation, thin handles, or visual clutter under a single head camera, including *Place Dual Shoes* (**32% vs. 70%**), *Turn Switch* (**32% vs. 52%**), *Open Microwave* (**72% vs. 86%**), *Open Laptop* (**81% vs. 93%**), *Place Fan* (**49% vs. 66%**), and *Shake Bottle Horizontally* (**80% vs. 99%**). Note also an architectural detail documented in Appendix B: released DP, ACT, and $\pi_{0.5}$ baselines consume head + wrist RGB and output joint-space actions, while Pixel Code Policy consumes head-camera RGB and outputs end-effector targets executed through RoboTwin's native planner.

### 4. Program compactness, scaling, horizon generalization, feedback, and adaptation

- **Compactness and anatomy:** Across the 50 RoboTwin tasks, runtime code has a median length of **320 lines** (excluding comments and blanks). Real-world programs range from **176 lines** (Digit Drawing: black-hat morphology + connected components + Chamfer distance to demo glyphs) and **276–301 lines** (Towel/Garment Folding: convex hulls or $10\times 6$ Lab thumbnails + edge-orientation cells + ridge regression) to **486 lines** (Reveal Ball: HSV red mask + LK optical flow + Hungarian assignment + ridge regression) and **940 lines** (Knot Tying: 9-stage bimanual cord manipulation with HSV markers, ridge contours, kernel regression, and separation checks).
- **Scaling with demonstration count:** On Small-pin Insertion (same 20 test placements), success climbs from **0%** (1 demo) to **50%** (10 demos) to **95%** (50 demos). One demonstration prevents cross-scene visual validation; 10 demonstrations stabilize perception yet under-constrain contact-rich motion fitting; 50 demonstrations support both reliable feature discovery and accurate insertion trajectories.
- **Temporal horizon generalization:** Trained on demonstrations containing only 1–3 cup swaps (Reveal Ball) or 1–3 placement cycles (Repeated Toy Placement), the discovered memory and replanning loops generalize directly to much longer cup-shuffling sequences and a continuous **10-minute** human-in-the-loop session (47 consecutive transfers with grasp retries) with zero code edits.
- **Learning from failure feedback:** Providing a failure text description or video allows the agent to diagnose and patch hard tasks: *Pour Milk & Move Cup* rises from **65% to 80%**, and *Knot Tying* jumps from **0% to 55%** (where initial offline-only synthesis failed completely due to complex flexible-cord contact).
- **Minimal-data code adaptation:** With **one new demonstration** in a dark room with a moving flashlight, the agent rewrites perception in *Reveal Ball* and *Small-pin Insertion* to handle shifting shadows while keeping motion logic intact. With **one demonstration** of a light-blue towel, *Towel Folding* switches from dark-blue color thresholding to background subtraction and immediately folds both light-blue and **unseen green towels**. With **only a text instruction** (zero new demonstrations), *Digit Drawing* shifts from glyph matching to marker-tip stroke tracking and writes all 11 letters of `"Pixel Policy"`.

### 5. Post-paper simulated extensions (December 2026 repo release)

Beyond the arXiv paper's real-world and RoboTwin benchmarks, the authors' December 2026 repository update (`sim_tasks/`) applies the exact same prompt (explored via Claude) to five dynamic and dexterous simulation tasks without privileged object state: **Ping-pong juggling** with ~6 unseen random kicks per 20 s episode (**100/100** success at 50 Hz from 2 RGB cameras, 872 lines), **Pen spinning** on the 20-DoF Wuji Hand 2 (**85%** over 200 episodes with randomized pen size/mass/friction vs. 97% RL expert, 556 lines), **In-hand cube rotation** on the 16-DoF LEAP hand (**89.5%** vs. 97.5% RL expert at 20 Hz, 654 lines), **Push-T** from the standard 206 human demos and $96\times 96$ RGB (**99.0%** over 500 episodes vs. 65.4% Diffusion Policy, 1,122 lines), and **Dex-S0 spray painting** on the 22-DoF Sharpa hand (**90%** under perturbed high-level plans vs. 27% unadapted, 583 lines).

## Strengths and limitations

**Strengths.** The paper delivers a sharp empirical challenge to the assumption that visuomotor manipulation always requires runtime neural inference. By letting a strong coding agent design task-specific classical vision extractors, dense numerical motion controllers, and outcome-driven TAMP memory from ~50 demonstrations, Pixel Code Policy achieves <19 ms CPU latency, white-box debuggability, strong sample efficiency on precision and memory tasks, and surgical 1-shot or text-only adaptation.

**Limitations and caveats.** First, classical pixel features (HSV/Lab ranges, template matching, background subtraction, optical flow) shine in structured, task-specific workspaces yet remain structurally vulnerable to open-world semantic diversity, arbitrary distractor clutter, and large 3D viewpoint changes where general visual foundation priors are hard to replace with hand-crafted thresholds. Second, offline synthesis is compute- and token-heavy: averaging **3.8 hours and 112M tokens** for the selected ALOHA program (with three parallel candidate runs plus validation trials to pick the winner) makes per-task compilation non-trivial compared to amortizing a single multi-task VLA across hundreds of tasks. Third, purely offline code synthesis still hits a ceiling on highly nonlinear, multi-stage deformable interactions—*Knot Tying* scored **0%** before failure feedback brought it to 55%—underscoring that offline demonstration fitting works best as an initialization for online feedback loops. Finally, on RoboTwin 2.0, comparing head-RGB end-effector targets routed through RoboTwin's native planner against joint-space neural baselines introduces an action-space and low-level-planner asymmetry that partially favors structured EE policies.

## Takeaways for research and practice

Pixel Code Policy shows that **intelligence at policy-compilation time can substitute for heavy neural inference at control time** across a surprisingly wide swath of manipulation tasks. Practically, it points toward a hybrid architecture for robotic systems: use frontier coding agents offline to compile demonstrations into fast, verifiable, CPU-resident perception–motion–memory modules for structured industrial or household skills, and pair them with failure-feedback loops or lightweight learned vision modules only where open-world semantics genuinely defeat classical geometry. Equally important for policy-learning research is the diagnostic message behind the RoboTwin and real-world numbers: when 50-demo neural policies trail a 320-line OpenCV + ridge-regression program by 40+ points on precision and memory tasks, the bottleneck in current VLAs is heavily tied to **causal feature retention, explicit stage verification, and fine-grained geometric grounding** alongside model scale.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

当前接触密集型机器人操作主要由神经视觉运动策略（ACT、Diffusion Policy、VLA 以及世界动作模型）主导，但在每个控制周期运行神经网络会带来推理延迟、失效归因黑盒化，以及光照、物体外观或任务规则变化时难以局部修改的问题。现有的 Agent/代码策略路线也各有短板：在线调用大模型的机器人 Agent 推理延迟高；离线 Code-as-Policies 路线通常只组合预定义感知接口（如 SAM、Grounded-SAM、GraspNet）与粗粒度运动原语，丢掉了精密插接、衣物折叠和双臂打结所需的细粒度几何与接触轨迹信息。

**Pixel Code Policy** 将模仿学习重新表述为面向标准示教数据的**离线程序发现（offline program synthesis）**。仅需约 50 条专家示教（RGB 图像 + 机器人本体状态/动作）与一份**完全任务无关的统一提示词**——全程无需接入真机或仿真器，也不提供任务专属感知模型或运动原语——编程智能体（coding agent）即可自主从 RGB 像素中发现鲁棒的经典视觉特征（**Perceive**），拟合 16 步稠密末端轨迹控制器（**Move**），并用基于物理结果验证的状态机与内部因果记忆将二者组织为闭环逻辑（**Plan**），再通过留出示教上的跨示教验证不断迭代修正代码。生成的纯 Python 策略**在推理阶段完全不使用任何神经网络**，在 AMD Ryzen 9 7950X CPU 上**单次调用耗时低于 19 ms**（RoboTwin 2.0 全部 50 个任务的运行时代码中位数仅 **320 行**）。在 ALOHA、YAM 和 xArm 三个平台的 **15 个真机定量评估任务**上，Pixel Code Policy 平均成功率达到 **84.7%**，大幅领先全量微调的 $\pi_{0.5}$（**41.7%**），其中精密操作达 **81% vs. 24%**、记忆类任务达 **91% vs. 34%**；在 **RoboTwin 2.0 全部 50 个 Clean-to-Clean 任务**上，平均成功率达到 **78.24%**，超过多任务联合训练的 $\pi_{0.5}$（**70.66%**）以及使用深度信息的 DP3（**55.24%**），并支持仅用 1 条新示教或一句文字指令完成定向代码适配。

## 论文与阅读版本

**Pixel Code Policy: Discovering Simple Visuomotor Programs from Demonstrations**，作者为 Hanxiao Jiang\*（哥伦比亚大学；UIUC）、Chenhao Hong\*（哥伦比亚大学）、Qinxi Yu（UIUC）、Yuwen Gong（哥伦比亚大学）、Shenlong Wang（UIUC）和 Yunzhu Li（哥伦比亚大学）。本文笔记基于 **arXiv:2611.40331**（2026 年 11 月）及官方 GitHub 仓库（含 2026 年 12 月补充的仿真极限任务发布）。[arXiv](https://arxiv.org/abs/2611.40331) · [PDF](https://jianghanxiao.github.io/pixel-code-policy/assets/files/pixel_code_policy.pdf) · [项目主页](https://jianghanxiao.github.io/pixel-code-policy/) · [GitHub](https://github.com/Jianghanxiao/PixelCodePolicy)

## 研究动机：同时绕开“运行时神经网络”与“预定义 API”

机器人操作领域长期隐含着两个前提：复杂的接触密集型操作离不开每步运行的神经网络策略，而代码形式的策略只能搭在预训练物体级 API 之上。这两条路线在实际部署中都会撞墙。在每任务仅 50 条示教的设定下，$\pi_{0.5}$ 这类大模型依然容易在毫米级插接对齐、长程步骤衔接（如漏掉倒牛奶直接移杯子）以及遮挡后的目标记忆上失手；反过来，Code as Policies 和 CaP-X 受限于上游固定接口暴露出来的掩码、检测框或抓取位姿，既读不到任务真正依赖的底层像素线索（如金属插针主轴、电池盒空格亮度、衣物折叠轮廓），也难以复现细粒度的接触轨迹。

Pixel Code Policy 将策略构建从“调用物体级 API”推进到**像素到动作的程序发现**：编程智能体离线直接读取原始 RGB 帧与示教轨迹，用 OpenCV/NumPy 写出只针对当前任务决策变量的轻量视觉提取器和数值运动控制器。

```mermaid
flowchart TD
    A["约 50 条专家示教 D = {(o_t, s_t, a_t)} + 统一任务无关提示词"] --> B["离线编程智能体（3 路并行生成，无真机/仿真交互）"]
    B --> C["划分拟合集 D_fit 与留出集 D_held + 按交互事件对齐阶段"]
    C --> D["合成程序 pi_{c,phi}：Perceive f / Plan g / Move h_k"]
    D --> E["跨示教验证 D_held（视觉稳定性、动作误差 e_i、阶段逻辑）"]
    E -->|定位错误并修改代码 c| D
    E -->|代码收敛稳定| F["在全量数据 D 上重拟合参数 phi -> 导出 policy.py 与 manifest"]
    F --> G["通过验证试验从 3 个候选程序中择优冻结"]
    G --> H["纯 CPU 闭环部署（<19 ms/次，零运行时神经网络）"]
    H --> I["Perceive：z_t = f(o_t, m_t)"]
    I --> J["Plan：(k_t, m_{t+1}) = g(z_t, s_t, m_t)"]
    J --> K["Move：a_hat_{t:t+H} = h_{k_t}(z_t, s_t; phi) -> 执行前缀并记录 on_action_issued"]
    K --> H
```

## 核心方法

### 1. 问题建模：将行为克隆转化为双层程序合成

沿用标准模仿学习设定，每个任务给定 $N$ 条专家示教 $\mathcal{D} = \{\tau_i\}_{i=1}^N$，每条轨迹 $\tau_i = \{(o_t^i, s_t^i, a_t^i)\}_{t=1}^{T_i}$ 包含 RGB 图像 $o_t$、实测机器人状态 $s_t$（双臂场景下为 16 维 RAW16 末端位姿与夹爪开合）以及动作目标 $a_t$。策略维护内部记忆 $m_t$，在每次调用时输出未来 $H = 16$ 步的动作块及更新后的记忆：

$$
(\hat{a}_{t:t+H},\, m_{t+1}) = \pi(o_t, s_t, m_t).
$$

神经模仿学习用网络参数 $\theta$ 表示 $\pi_\theta$ 并最小化行为克隆损失 $\mathcal{L}(\pi_\theta; \mathcal{D})$。Pixel Code Policy 将策略载体从神经网络权重替换为**程序与数值参数对** $\pi_{c,\phi}$，其中 $c$ 是智能体编写的纯 Python 代码，$\phi$ 是一小组拟合得到的数值参数（如图像模板、颜色阈值、PCA 参考值、岭回归系数或对齐后的示教轨迹库）。

为了避免在代码搜索阶段过拟合，智能体将示教划分为拟合集 $\mathcal{D}_{\text{fit}}$ 与留出集 $\mathcal{D}_{\text{held}} = \mathcal{D} \setminus \mathcal{D}_{\text{fit}}$，执行双层优化：内层在 $\mathcal{D}_{\text{fit}}$ 上拟合参数 $\phi$，外层通过修改代码 $c$ 最小化留出集上的复现误差：

$$
\min_{c}\; \mathcal{L}(\pi_{c, \phi_c}; \mathcal{D}_{\text{held}}), \qquad \phi_c = \arg\min_{\phi}\; \mathcal{L}(\pi_{c, \phi}; \mathcal{D}_{\text{fit}}).
$$

由于在无约束代码空间中直接搜索不可行，统一提示词引导智能体采用受任务与运动规划（TAMP）启发的轻量三段式结构：

$$
z_t = f(o_t, m_t), \qquad (k_t, m_{t+1}) = g(z_t, s_t, m_t), \qquad \hat{a}_{t:t+H} = h_{k_t}(z_t, s_t; \phi).
$$

其中 $f$（**Perceive**）提取任务所需的视觉特征 $z_t$，$g$（**Plan**）判断当前技能阶段 $k_t$ 并更新记忆 $m_{t+1}$，$h_k$（**Move**）生成阶段 $k$ 的稠密动作块。

### 2. 生成程序内部的 Perceive、Move 与 Plan

在编写具体模块之前，智能体会先将任务拆分为多个阶段，并依据视觉观测、机器人运动特征和抓取/释放等关键交互事件跨示教对齐阶段，避开按帧号硬对齐带来的速度差异问题。对齐后的横向对比直接揭示了“动作如何随视觉量变化”。

- **Perceive（$f$）：** 智能体只提取运动真正依赖的视觉量，组合使用经典计算机视觉方法——HSV/CIELAB 颜色分割、归一化互相关（NCC）模板匹配、黑帽等形态学滤波、轮廓与凸包/最小外接矩形、PCA 主轴、霍夫圆检测、SIFT+RANSAC 匹配、Lucas–Kanade 光流（`cv2.calcOpticalFlowPyrLK`）以及匈牙利匹配（`linear_sum_assignment`）。每一步的中间结果都可视化且可解释，便于定位误差源头。同时，提示词强制要求维护**带置信度感知的因果特征记忆**：短暂遮挡期间沿用历史可靠估计并记录来源与观测龄，仅在新观测通过标定阈值后才更新，防止噪声检测引发大幅跳变。
- **Move（$h_k$）：** 每个阶段以示教频率（真机 15 Hz）输出 16 步稠密 RAW16 绝对末端目标（每臂 `[x, y, z, qw, qx, qy, qz, gripper]`）。令 $\psi(z_t, s_t)$ 拼接视觉特征与实测状态，智能体会按任务几何特征选用三种典型拟合控制器：
  - *岭回归（Regression）：* $\hat{a}_{t:t+H} = W^\top \psi(z_t, s_t)$（如折衣服、折毛巾、套娃组装、猜球追踪）。
  - *核加权 / $k$-NN 混合（Blending）：* $\hat{a}_{t:t+H} = \sum_j w_j a_{t:t+H}^j$，权重 $w_j \propto \kappa(\|z_t - z^j\|)$（如双臂打结、5 近邻装电池）。
  - *几何变换迁移（Geometric adaptation）：* $\hat{a}_{t:t+H} = T a_{t:t+H}^j$，检索最近示教并通过刚体变换 $T$ 或雅可比/偏移量修正将轨迹映射到当前物体位姿（如细针插接、擦白板、麻将配对、循环放玩具）。
  由于经典视觉仅耗时数毫秒，策略既可在阶段入口采样，也能在执行过程中高频重测并结合实测状态与实际下发指令（`on_action_issued`）做闭环修正。
- **Plan（$g$）：** 状态机依据**可观测的物理任务效果**推进阶段——例如验证插针是否到位、折叠后衣物面积是否落入示教区间、白板墨迹连通域是否消失、套娃外壳是否覆盖目标——避免仅凭时间步长或夹爪命令盲目切换。内部记忆 $m_t$ 保存遮挡前的信息（如洗牌时藏球杯子的编号、被大套娃盖住的小套娃位置、手臂遮挡白板前读到的手写数字），从而支持失败重抓与长程循环交互。

### 3. 离线跨示教验证与极少样本代码适配

智能体在留出集 $\mathcal{D}_{\text{held}}$ 上反复回放候选程序，并从三个维度排查缺陷：**视觉可靠性**（跨场景检出率、身份一致性与置信度标定）、**运动精度**（按留出轨迹计算的逐步 L2 动作误差）

$$
e_i = \frac{1}{T_i} \sum_{t=1}^{T_i} \|\hat{a}_t^i - a_t^i\|_2, \qquad \tau_i \in \mathcal{D}_{\text{held}},
$$

以及**任务逻辑**（阶段切分、结果验证和受控重试是否准确）。统一提示词设定了严格的信息边界——禁止查看仿真任务源码、特权物体状态、任务文字描述或历史 rollout 结果——并要求通过 7 项离线自检（特征鲁棒性、特征因果更新、运动精度、控制器数值稳定性、部分动作块执行连续性、TAMP 状态转移及 RAW16 接口校验）。当验证不再触发代码修改后，智能体在全部示教 $\mathcal{D}$ 上重拟合数值参数 $\phi$，输出完整可复现的策略目录（`policy.py`、`fit.py`、拟合参数、`manifest.json`、`fit_report.json`）。

在**极少样本适配**与**失败反馈改进**场景下，智能体接收既有代码、原始示教以及额外提供的 1 条新示教、一段文字指令或失败视频/文字描述。得益于感知、运动与规划的清晰解耦，智能体通常只需精准重写视觉模块，就能直接复用原有的运动拟合与任务逻辑。

## 实验与主要结果

### 1. 实验设置与算力开销

论文在三套真机平台上评测了 **16 个真实操作任务**，覆盖精密操作、可变形物体、双臂协同、长时程、记忆、人机交互与工具使用七大能力：**ALOHA**（13 个任务，15 Hz IK 控制）、**I2RT YAM**（烤吐司与打结，100 Hz 随动控制）以及单臂 **xArm7**（冲咖啡，50 Hz 关节伺服）。每个任务采集 **50 条 15 Hz 专家示教**，提供头部与腕部 RealSense RGB 相机画面，由智能体自行决定使用哪些视角（13 个 ALOHA 程序中有 9 个仅使用了头部相机）。

编程智能体默认采用 **GPT-6.1 Sol（Ultra 模式）**，打结、烤吐司和完整五阶段冲咖啡链路使用 **GPT-6.2 Sol**。每个任务均离线**并行生成 3 个候选程序**，在独立验证试验（RoboTwin 2.0 使用 5 个非重叠验证种子）上择优后冻结测试。在 13 个 ALOHA 任务上，生成最终入选程序平均消耗 **3.8 小时与 1.12 亿 token**；作为对照，在单张 96 GB NVIDIA RTX PRO 6000 Blackwell GPU 上全量微调 $\pi_{0.5}$（`pi05_base`，10,000 步，batch size 32，BF16，采用 0–8 步延迟的训练期 RTC）平均耗时 **7.4 小时**。部署阶段，所有 Pixel Code Policy 在 **AMD Ryzen 9 7950X CPU 上单次预测均低于 19 ms**。

### 2. 真机操作对比结果（Table II）

在 15 个定量评测的真机任务上（每任务 20 次测试，两种方法采用完全相同的初始物体摆放），Pixel Code Policy 的平均成功率超过 $\pi_{0.5}$ 的两倍：

| 任务 | 核心能力标签 | $\pi_{0.5}$ | Pixel Code Policy (Ours) |
| --- | --- | ---: | ---: |
| Small-pin Insertion（细针插接） | 精密操作 | 5/20 | **19/20** |
| Battery Insertion（装电池） | 精密操作 | 13/20 | **17/20** |
| Mahjong Matching（麻将配对） | 精密 / 视觉比对 | 1/20 | **15/20** |
| Nested-doll Assembly（套娃组装） | 精密 / 长程 / 记忆 | 1/20 | **17/20** |
| Towel Folding（叠毛巾） | 可变形 / 双臂 | 15/20 | **20/20** |
| Garment Folding（叠长袖衣物） | 可变形 / 双臂 | 16/20 | **19/20** |
| Rubik's Cube Rotation（拧魔方） | 精密 / 双臂 | 4/20 | **13/20** |
| Toy Packing（装软玩具并合盖） | 可变形 / 双臂 | 8/20 | **14/20** |
| Screwdriver Handover（空中递螺丝刀） | 双臂交接 | 8/20 | **18/20** |
| Whiteboard Erasing（擦白板） | 双臂 / 工具使用 | 2/20 | **14/20** |
| Toast Preparation（烤吐司） | 可变形 / 双臂 / 长程 | 14/20 | **19/20** |
| Pour Milk & Move Cup（倒奶移杯） | 长程操作 | 12/20 | **13/20** |
| Reveal Ball（洗牌猜球） | 记忆 / 人机交互 | 2/20 | **17/20** |
| Digit Drawing（照写数字） | 记忆 / 人机交互 / 工具 | 9/20 | **20/20** |
| Repeated Toy Placement（循环归位玩具） | 长程 / 记忆 / 交互 / 双臂 | 15/20 | **19/20** |
| **15 任务均值** | | **41.7%** | **84.7%** |

优势最集中的两类场景是**精密操作（81% vs. 24%）**与**记忆任务（91% vs. 34%）**。在细针插接与套娃组装中，显式几何提取（模板匹配找孔位 + PCA 提取针轴；套娃尺寸特征 + 被遮挡底座记忆）提供了稳定的高精度定位；在猜球与照写数字中，显式内部状态在遮挡或多次换位后仍能可靠追踪目标身份与字形。

### 3. RoboTwin 2.0 全量 50 任务评测（Tables III & S3）

在 RoboTwin 2.0 全部 **50 个任务**的 Clean-to-Clean 标准评测中（50 条示教、每任务 100 个官方测试种子），Pixel Code Policy 仅凭头部单视角 RGB 且零神经网络推理即取得最高平均成功率：

| 方法 | 输入模态与训练方式 | 50 任务均值 |
| --- | --- | ---: |
| Diffusion Policy (DP) | 头部 + 腕部 RGB，单任务训练 | 28.04% |
| ACT | 头部 + 腕部 RGB，单任务训练 | 29.74% |
| 3D Diffusion Policy (DP3) | 含深度图，单任务训练 | 55.24% |
| $\pi_{0.5}$ | 头部 + 腕部 RGB，50 任务联合训练 | 70.66% |
| **Pixel Code Policy (Ours)** | **仅头部 RGB，纯 Python 代码（无 NN）** | **78.24%** |

Pixel Code Policy 在 **28/50** 个任务上击败多任务联合训练的 $\pi_{0.5}$、**4/50** 个任务打平，在视觉排序与空间逻辑类任务上尤为突出：*Blocks Ranking RGB*（**100% vs. 72%**）、*Blocks Ranking Size*（**93% vs. 45%**）、*Place Cans Plasticbox*（**95% vs. 31%**）、*Handover Block*（**93% vs. 30%**）、*Click Bell*（**90% vs. 31%**）、*Move Stapler Pad*（**72% vs. 20%**）和 *Place Mouse Pad*（**80% vs. 34%**）。同时，它在需要精细 3D 铰链操作、细小开关或单视角容易遮挡的任务上弱于 $\pi_{0.5}$，例如 *Place Dual Shoes*（**32% vs. 70%**）、*Turn Switch*（**32% vs. 52%**）、*Open Microwave*（**72% vs. 86%**）、*Open Laptop*（**81% vs. 93%**）、*Place Fan*（**49% vs. 66%**）以及 *Shake Bottle Horizontally*（**80% vs. 99%**）。值得留意的评测协议差异（附录 B 明确注明）：官方释放的 DP、ACT 和 $\pi_{0.5}$ 基线使用头部 + 腕部 RGB 并输出关节空间动作，而 Pixel Code Policy 仅使用头部 RGB 并输出末端位姿目标交由 RoboTwin 原生规划器执行。

### 4. 程序体量、示教缩放、时域外推、失败反馈与少样本适配

- **代码紧凑度与内部机制：** RoboTwin 全部 50 个任务的运行时代码中位数仅 **320 行**（不含空行与注释）。真机任务从 **176 行**（Digit Drawing：黑帽形态学 + 连通域 + 倒角距离匹配字形）和 **276–301 行**（叠毛巾/叠衣服：凸包外接矩形或 $10\times 6$ Lab 缩略图 + 边缘方向直方图 + 岭回归），到 **486 行**（Reveal Ball：HSV 红色掩码 + LK 光流 + 匈牙利匹配 + 岭回归）和 **940 行**（Knot Tying：9 阶段双臂打结，结合 HSV 标记、脊线轮廓、核回归和拉紧间距检查），结构都非常清晰。
- **示教数量消融：** 在细针插接同一组 20 个测试位姿上，1 条、10 条、50 条示教对应的成功率分别为 **0%、50%、95%**。单条示教无法跨场景验证特征稳定性；10 条示教能筛出较稳健的视觉特征，但运动样本覆盖不足，难以拟合微妙的接触插入轨迹；50 条示教同时支撑了鲁棒特征发现与精细轨迹拟合。
- **超越示教时长的外推：** 尽管猜球示教仅包含 1–3 次换杯、循环放玩具仅包含 1–3 轮放置，生成程序凭借内部身份追踪与结果触发的重规划循环，无需改代码就能跟踪远超示教次数的洗牌，并在人机交互测试中持续稳定运行 **10 分钟**（连续完成 47 次转移与失败重抓）。
- **失败反馈改进：** 向智能体提供失败文字描述或失败录像后，*Pour Milk & Move Cup* 成功率由 **65% 提升至 80%**，*Knot Tying* 由初始离线版本的 **0% 提升至 55%**——说明离线示教生成的显式程序为后续基于反馈的自我迭代提供了扎实的起点。
- **极少样本定向适配：** 在关灯且移动手电筒的对抗光照下，仅补充 **1 条新示教**，智能体就重写了 *Reveal Ball* 与 *Small-pin Insertion* 的感知代码以抵御明暗与阴影漂移；在 *Towel Folding* 中，仅给 **1 条浅蓝色毛巾示教**，智能体将原本的深蓝色阈值切换为基于背景差分的轮廓提取，随即同时折好了浅蓝毛巾与**从未见过的绿色毛巾**；在 *Digit Drawing* 中，**零新示教、仅靠一段文字指令**，智能体把感知改为追踪笔尖笔画并复用原有落笔判定，完整写出了 `"Pixel Policy"` 全部 11 个字母。

### 5. 论文发布后的仿真极限扩展（2026 年 12 月开源更新）

在 2026 年 12 月的 GitHub 更新（`sim_tasks/`）中，作者用同一份任务无关提示词（由 Claude 自主探索）将纯代码策略推向了五个更高频、高自由度的仿真控制任务（均不读取仿真器特权物体状态）：**抗随机踢扰的乒乓球颠球**（Franka 机械臂，双目 RGB，50 Hz 输出 16 步球拍位姿块，20 秒内承受约 6 次未见随机踢扰，**100/100** 全部保持不落，872 行）、**灵巧手转笔**（20 自由度 Wuji Hand 2，50 Hz，在新尺寸/质量/摩擦系数下 200 局成功率 **85%**，对照原 RL 专家 97%，556 行）、**手内转魔方**（16 自由度 LEAP Hand，20 Hz，200 局 **89.5%** 对照原 RL 专家 97.5%，654 行）、**Push-T**（使用与 Diffusion Policy 相同的 206 条人类示教和 $96\times 96$ RGB，500 局达 **99.0%**，对照 LeRobot DP 65.4%，1,122 行），以及 **Dex-S0 灵巧手喷漆**（22 自由度 Sharpa Hand，高层规划存在扰动时成功率 **90%** 对照直接执行 27%，583 行）。

## 优势与局限

**核心优势。** 这篇工作用扎实的真机和大规模仿真结果直接动摇了“精细视觉运动控制必须在推理期运行神经网络”的惯性认知。把复杂推理前移到离线编程智能体，使最终策略同时获得了 <19 ms 的纯 CPU 延迟、完全透明的白盒可诊断性、在精密与记忆任务上的高样本效率，以及 1-shot 乃至纯文本驱动的局部热修能力。

**局限与需要注意的边界。** 首先，经典像素特征（颜色空间阈值、模板匹配、背景差分、光流）在相对规整的任务工作空间中极高效，但面对开放世界的复杂杂物、任意新类别语义泛化和大视角变化时，手工阈值与几何假设的上限明显低于通用视觉基座表征。其次，离线编译的 token 与时间成本依然较高：ALOHA 入选程序平均耗时 **3.8 小时、1.12 亿 token**（且每任务需要 3 路并行生成加验证试验择优），若任务规模扩展到数百项，其单任务编译成本与统一多任务 VLA 的摊薄曲线截然不同。第三，纯离线拟合在高度非线性的多阶段柔性体接触上仍存在明显天花板——*Knot Tying* 在无失败反馈前为 **0%**，加入失败反馈后才升至 55%——表明离线程序发现更适合作为在线反馈自改进的强初始化，难以单靠离线一次解决所有极端接触任务。最后，RoboTwin 2.0 上“头部 RGB + 末端位姿目标走原生规划器”与“头腕 RGB + 关节空间输出的神经基线”存在控制空间和底层规划器的不对称，解读分数优势时应一并计入这一前提。

## 对研究与工程实践的启发

Pixel Code Policy 最具启发性的地方在于展示了**“编译期智能”可以替代大量“运行时神经推理”**。在工程落地上，一条很务实的路线浮现出来：对结构化产线、实验室或家庭高频技能，用前沿 coding agent 离线把几十条示教编译为毫秒级、可审计、可单步打补丁的纯 CPU 感知-运动-记忆程序；仅在真正遭遇开放语义与强杂乱背景的环节，再引入轻量视觉模块或失败反馈闭环。对模仿学习研究本身而言，当 50 条示教微调的 VLA 在精密与记忆任务上落后一份 320 行的 OpenCV + 岭回归代码超过 40 个百分点时，这也清晰暴露了当前端到端策略在**因果特征保持、显式阶段结果验证与细粒度几何对齐**上的真实短板。

</div>

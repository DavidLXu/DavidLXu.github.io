---
title: "[Paper Notes] DexLoop: A Scalable, Generalizable, Asynchronous Learning System for Real-World Robot Post-Training"
title_zh: "[论文笔记] DexLoop：面向真机策略后训练的可扩展异步端云学习系统"
date: 2026-12-26
permalink: /posts/2026/12/dexloop-paper-notes/
excerpt: "DexLoop decouples local robot control, safety clamping, and human-in-the-loop takeover from asynchronous cloud inference, quality-conditioned replay, and multi-GPU flow-matching updates. Evaluated on dual-arm Dexmal Mirror robots with DM0.5 and π0.5, it reaches 95.0% average success across 10 RoboChallenge Table30 V2 tasks, 93.1% across 16 manipulation tasks, and cuts post-training turnaround by 3.9–8.3× while scaling across 1–16 physical robots."
tags:
  - Paper Notes
  - Vision-Language-Action
  - Imitation Learning
  - Human-in-the-Loop
  - Flow Matching
  - Real-Time Chunking
  - Bimanual Manipulation
  - Deformable Objects
  - Long-Horizon Tasks
  - Teleoperation
  - RGB
  - Proprioception
  - Continual Learning
  - Robot Learning Systems
---

<div data-lang="en" markdown="1">

## TL;DR

**DexLoop** is an asynchronous edge–cloud infrastructure built to turn real-world robot deployment into a continuous post-training loop. Conventional collect–train–deploy pipelines alternate between idle robots and idle GPUs while delaying corrective feedback until the next offline round. DexLoop separates the stack into two contract-bound runtimes: an **agent-side DexLoop client** that retains local hardware authority, two-stage joint safety clamping, crash-safe journaling, edge Real-Time Chunking (RTC), and operator takeover; and a **cloud-side DexLoop server** that runs GPU rollout inference, quality-conditioned mixed replay, and multi-GPU policy updates with non-blocking weight swaps at action-chunk boundaries.

On 14-DoF dual-arm **Dexmal Mirror** robots post-trained from **DM0.5** (4.49B parameters), DexLoop reaches **95.0%** mean autonomous success across all 10 Dexmal Mirror tasks in RoboChallenge Table30 V2 and **93.1%** across a full 16-task suite covering long-horizon, deformable, contact-rich, and open-set manipulation. In controlled three-task workflow comparisons, online human-in-the-loop (HIL) post-training completes in a fixed **4.0 h** budget—**3.9–8.3× faster** end-to-end than iterative offline SFT + HG-DAgger (15.5–33.0 h)—while halving operator collection time from **8.0 h to 4.0 h** and improving final success by **10–25 percentage points**. System benchmarks further show concurrent learning across **1–16 physical robots**, uninterrupted cloud training during 45 s injected client failures, and dynamic hot-plugging of standby workstations.

## Paper info

**DexLoop: A Scalable, Generalizable, Asynchronous Learning System for Real-World Robot Post-Training**, by the **DexLoop Team, Dexmal** — Core Contributors: Long Yang, Xiaohang Shi, Xianchi Deng, Chao Wang, Siyu Zhang, Biao Wang; Contributors: Zhiyu Duan, Ze Yu, Botao Liu, Kangjun Guo, Jie Zhao, Kai Liu; Project Lead: Bin Xie; Principal Investigator: Tiancai Wang. Preprint: [arXiv:2612.29272](https://arxiv.org/abs/2612.29272) (Dec 17, 2026) · [PDF](https://arxiv.org/pdf/2612.29272) · [Project Page](https://dexmal.github.io/dexloop/).

## Problem statement and motivation

Post-training generalist vision–language–action (VLA) models on physical robots remains constrained by three interacting bottlenecks: robot execution time is scarce, skilled teleoperation supervision is expensive, and synchronous collect–train–deploy rounds leave newly captured failure recoveries sitting idle until the next offline training pass. As deployments expand across diverse objects, multiple workstations, and growing task suites, treating physical execution as a blocking callback inside a training script breaks down under network jitter, camera I/O stalls, and single-robot hardware faults.

DexLoop frames sustained real-world post-training around three system requirements. First, physical interaction and cloud gradient updates must run concurrently so fresh corrections reach the active policy within minutes. Second, autonomous rollouts and human interventions need structured provenance, clean boundary segmentation, and shared replay across robots to drive object-level and cross-robot generalization. Third, the fleet layer must absorb local client crashes and support adding new task workstations mid-run while maintaining replay coverage for earlier skills.

## Core system architecture

DexLoop enforces strict separation between hardware actuation and cloud optimization through four contract-first modules. The cloud never commands robot actuators directly; it returns untrusted action proposals in canonical physical joint units that the local host validates, clamps, and journals before touching the hardware SDK.

```mermaid
flowchart TD
    subgraph EDGE["Agent-Side DexLoop Client (Per Physical Robot)"]
        CAM["3x RGB Cameras + 14-DoF Joint State"] --> GW["Agent Gateway\nVersion Token phi | Authority Lock"]
        HIL["HIL Workbench\nPOLICY / HUMAN / STOP + Quality Grades"] --> GW
        GW --> RTC["Edge Clean-Prefix RTC\nWilks Binomial Delay Bound d"]
        RTC --> SAFE["Two-Stage Safety Gate (Eq. 1)\nJoint & Mode-Scoped Delta Clamping"]
        SAFE --> JRN["Single-Writer Journal & Outbox\nCrash-Safe Reconciliation"]
        JRN --> HW["Embodiment Adapter & Actuator SDK"]
    end

    subgraph NET["Edge-Cloud Transport & Fleet Plane"]
        INF["Duplex TCP Inference Channel\nObs + phi <-> Action Chunk q_raw"]
        TAK["Ordered Durable Takeover Stream\nFIFO + Sequence-Ordered Flush Barrier"]
        FC["Fleet Coordinator\nRegistration, Heartbeats, Elastic Slots"]
    end

    subgraph CLOUD["Cloud-Side DexLoop Server (Multi-GPU)"]
        BR["CPU Environment Bridges\n3-State Circuit Breaker: CLOSED / OPEN / HALF_OPEN"]
        RO["GPU Rollout Engines\nCUDA Graphs + Triton | Chunk-Boundary Weight Swap"]
        REP["Mixed Replay Engine\nOffline Seed + Online Clips | Task Quotas & Quality Metadata"]
        LRN["Multi-GPU Policy Learners (FSDP / DDP)\nFlow Matching + Quality Suffix CFG (Eq. 3)"]
    end

    GW <--> INF
    JRN --> TAK
    GW -.-> FC
    INF <--> BR
    TAK --> BR
    FC -.-> BR
    BR <--> RO
    BR --> REP
    REP --> LRN
    LRN -->|"Bucketed NCCL Weight Broadcast"| RO
```

### 1. Local execution, safety authority, and takeover contracts

Each robot runs an independent **Agent Gateway** backed by a single-writer local state store and an **Embodiment Adapter** parameterized by a $D$-DoF state/action schema and named camera set. Cross-module communication distinguishes three joint-space quantities explicitly: requested policy targets $q_{\text{raw}}$, safety-clamped applied commands $q_{\text{safe}}$, and post-action observed states $q_{\text{curr}}$.

- **Observation**: capture timestamp, synchronized named camera frames, observed joint state $q_{\text{curr}}$, pre-capture version token $\phi_{\text{curr}}$, and a validity flag so degraded null observations from an open circuit breaker are excluded from inference and replay.
- **Action Proposal**: absolute $D$-DoF target chunk $q^{\text{raw}}_{t:t+H-1}$ in canonical physical joint units, horizon $H$, echoed version token $\phi_{\text{exp}}$, and policy version.
- **Execution Record**: durable per-step journal entry storing $q_{\text{raw}}$, $q_{\text{safe}}$, post-action $q_{\text{curr}}$, and execution status for crash recovery.
- **Replay Sample**: task ID, clip provenance, authority source (`POLICY` vs. `HUMAN`), clip-level quality grade, synchronized observations, and supervision targets; sampling windows never cross authority transitions or frame gaps.

Before reaching the actuator SDK, every raw command passes through a stateless, mode-scoped two-stage safety projection relative to $q_{\text{curr}}$:

$$
\tilde{q}_i = \operatorname{clip}\!\big(q^{\text{raw}}_i,\, q_{\min,i},\, q_{\max,i}\big), \qquad
q^{\text{safe}}_i = q^{\text{curr}}_i + \operatorname{clip}\!\big(\tilde{q}_i - q^{\text{curr}}_i,\, -\delta_{\max}(m),\, \delta_{\max}(m)\big),
$$

for each degree of freedom $i \in \{1, \dots, D\}$, where Stage 1 enforces absolute joint limits $[q_{\min,i}, q_{\max,i}]$ and Stage 2 caps per-step deltas by a mode-specific bound $\delta_{\max}(m)$ with $m \in \{\text{model}, \text{human}\}$. If observed hardware state ever falls outside $[q_{\min,i}, q_{\max,i}]$, the Gateway halts into `STOP`. Policy-only end-effector post-processing (such as debounced gripper thresholding) can also be enabled without altering human teleoperation.

To keep real-time control predictable over long sessions, active queues are explicitly bounded (for example, at most 64 queued actions or a 2,000 ms horizon) and separated from historical logs. Each action is journaled prior to SDK invocation and committed after execution; if the host crashes mid-call, the entry is flagged uncertain and on restart the Gateway boots in `STOP`, re-reads physical joint positions, and reconciles unconfirmed steps without replaying stale hardware commands.

Under a single dispatch lock, the Gateway arbitrates three mutually exclusive states: live `HUMAN` teleoperation, safe `STOP`, and autonomous `POLICY`. Transitions to `HUMAN` or `STOP` take effect atomically at the single-step boundary, letting an active SDK call finish while invalidating queued policy steps and in-flight inference replies. To prevent an observation taken right before a takeover from applying a stale cloud response after autonomous mode resumes, the Gateway stamps every observation prior to camera capture with a monotonic version token $\phi = (\text{instance ID},\, \text{episode generation},\, \text{control version})$, where episode generation increments per episode and control version increments on every return from `HUMAN`/`STOP` to `POLICY`. Admission requires active `POLICY` authority and $\phi_{\text{exp}} = \phi_{\text{curr}}$ inside the dispatch critical section, keeping stale policy proposals off the actuators and out of human demonstration buffers.

### 2. Edge–cloud transport and clean-prefix Real-Time Chunking (RTC)

On the server side, each **Environment Bridge** wraps its robot link in a three-state circuit breaker (`CLOSED` $\to$ `OPEN` $\to$ `HALF_OPEN`). Consecutive transport failures trip the breaker to `OPEN`, returning degraded null observations in under 1 ms so a powered-off robot or network drop never stalls multi-GPU training. Upon reconnection, a sequence-synchronization handshake aligns the last journaled action index, while the **Fleet Coordinator** maps dynamic robot registrations onto stable elastic slot indices so workstations can crash, reboot, or hot-plug mid-run.

Real-time inference and bulk uploads run on two separate TCP channels. The **Duplex Inference Channel** carries observations, action chunks, telemetry, and heartbeats on the client's own schedule, preventing bulk demonstration uploads from introducing head-of-line queuing delay. The **Ordered Durable Takeover Stream** carries human interventions and inline episode lifecycle markers (`begin`, `complete`, `abort`, authority transitions) tagged with monotonic capture-time sequence numbers; encoded records commit in strict order to a crash-safe local disk buffer, and completion markers wait behind a sequence-ordered flush barrier until all preceding frames reach durable cloud storage and receive acknowledgments.

To absorb variable network RTT and cloud inference latency without stop-and-go pauses between chunks, the client runs a local clean-prefix **RTC scheduler**. For each completed inference request $j$, it records $s_j = k_{\text{exec},j} + m$ (control ticks elapsed during the request plus safety margin $m$, default 1) and sets $s_j = +\infty$ for censored timeouts. Over a sliding window of $n$ recent requests (default $W = 300$, target exhaustion probability $p = 0.01$, confidence $c = 0.95$), it chooses the committed prefix length $d$ via a one-sided nonparametric Wilks binomial tolerance bound:

$$
e^\star = \max\!\left\{e \in \{0, \dots, n - 1\} : \Pr\!\big[\operatorname{Binomial}(n, p) \le e\big] \le 1 - c\right\}, \qquad
d = \operatorname{clip}\!\big(s_{(n - e^\star)},\, d_{\min},\, \min(d_{\text{cap}},\, d_{\max} - 1)\big),
$$

where $s_{(r)}$ is the $r$-th order statistic, $d_{\min} \ge 1$, and $d_{\max} \in [6, 10]$ is the maximum prefix delay trained into the policy. Before $n_{\min} = \lceil \ln(1 - c) / \ln(1 - p) \rceil$ requests accumulate (299 requests for $p = 0.01, c = 0.95$), the scheduler uses a warmup prefix $d_{\text{warmup}}$. Once at least $K_{\min}$ steps of the current chunk execute, the client commits the next $d$ queued actions $a_{t:t+d-1}$ in canonical $q_{\text{raw}}$ space as the clean prefix. If the cloud reply arrives on time and passes exact prefix-equality and version checks, execution switches seamlessly at $t + d$; if the prefix runs out first, the client enters safe hold at the observed pose, drops the late reply, and issues a fresh zero-prefix request while staying in `POLICY` mode.

### 3. Asynchronous cloud learning, unified policy contract, and quality-conditioned CFG

Inside the cloud server, CPU Environment Bridges, GPU Rollout Engines, the **Mixed Replay Engine**, and multi-GPU Policy Learners (`FSDP NO_SHARD` or `DDP`, BF16 compute with FP32 master weights) occupy dedicated resource partitions. Incoming online segments (filtered for static frames) join offline seed demonstrations in the Mixed Replay Engine under configurable per-task quotas, offline/online source ratios, and recency-weighted sampling windows. Every 30–100 learner steps, rank 0 broadcasts updated weights over bucketed NCCL transfers, and Rollout Engines swap weights atomically at action-chunk boundaries (while resetting temporal observation memory on episode reset, human takeover, or robot switch).

A model-agnostic raw-action contract lets the same infrastructure serve different VLA families without client changes, currently supporting $\pi_{0.5}$ (3.35B parameters, $224 \times 224$ RGB, no temporal memory) and **DM0.5** (4.49B parameters excluding shared token embeddings, $448 \times 448$ RGB, up to 60 s memory). Both support flow-matching training with RTC prefix masking ($0 \le j < d$), quality-conditioned CFG, and serving acceleration via bounded CUDA Graphs plus fused Triton kernels (adaptive RMSNorm, gated residual post-norm, and tanh-GeGLU).

For **quality-conditioned replay and guidance**, DexLoop splits every quality-labeled episode at authority boundaries into separate `POLICY` and `HUMAN` clips (excluding `STOP` intervals). At episode end, the operator assigns immutable clip-level binary (positive/negative) or four-level grades before upload. Inside a single failed episode, the failing autonomous prefix can receive a negative/low-quality grade while the subsequent human recovery clip receives a positive/high-quality grade. During SFT, the grade is appended as a structured text line (`Quality: <grade>`) after the task prompt without changing the flow-matching loss, and 30% stochastic dropout strips only the quality suffix to train the unconditional velocity branch. At inference, each Euler denoising step applies classifier-free guidance (CFG) toward the highest/positive grade:

$$
v_{\text{cfg}} = v_{\text{uncond}} + \beta\big(v_{\text{pos}} - v_{\text{uncond}}\big),
$$

using default guidance scale $\beta = 2.0$, while replay sampling filters clips on metadata before loading image payloads.

## Experiments and main results

All real-world experiments run on 14-DoF dual-arm **Dexmal Mirror** robots with three synchronized RealSense RGB cameras (overhead, left wrist, right wrist) and leader arms for HIL teleoperation at 30 Hz control frequency. Unless noted otherwise, each policy comes from a single post-training run and is evaluated frozen over 20 consecutive zero-intervention rollouts with randomized initial poses (self-recovery allowed within timeout; any timeout, safety halt, or intervention counts as failure).

### 1. Single-task performance and workflow efficiency

Across all 10 Dexmal Mirror tasks in **RoboChallenge Table30 V2**, DM0.5 policies post-trained with DexLoop reach **95.0%** mean success (mean milestone score **97.8 / 100**, average post-training time **5.9 h**): five tasks hit **100%** (*Stack Bowls*, *Place Objects into Desk Drawer*, *Put the Shoes Back*, *Hold the Tray with Both Hands*, *Tie a Knot*) and five reach **90%** (*Fold the Clothes*, *Untie the Shoelaces*, *Tidy Up the Makeup Table*, *Put in Pen Container*, *Sweep the Trash*). Across six harder in-house tasks (*Store Glasses* 95%, *Pack Cardboard Box* 95%, *Make Sandwich* 90%, *Pack Backpack & Zip* 90%, *Organize Toolbox* 90%, *Bag Tabletop Objects* 80%), policies average **90.0%** success (mean score **94.2**, average **15.7 h**), giving **93.1%** overall across all 16 tasks (15/16 $\ge 90\%$).

In controlled three-task workflow comparisons from identical DM0.5 weights (Table 4), Full DexLoop runs collection and cloud training concurrently within a 4.0 h budget per task:

| Workflow | Operator Time (h) | Put in Pen Container SR / Time | Hold the Tray SR / Time | Untie the Shoelaces SR / Time |
| --- | ---: | ---: | ---: | ---: |
| Offline SFT | 4.0 | 20% / 16.5 h | 65% / 11.0 h | 15% / 6.5 h |
| Iterative SFT + HG-DAgger | 8.0 | 55% / 33.0 h | 80% / 22.5 h | 30% / 15.5 h |
| **Full DexLoop** | **4.0** | **80% / 4.0 h** | **100% / 4.0 h** | **40% / 4.0 h** |

Full DexLoop cuts end-to-end turnaround by **3.9–8.3×** and operator time by **2×** relative to iterative SFT + HG-DAgger while gaining **+25 pp**, **+20 pp**, and **+10 pp** on the three tasks. Appendix B (Table 9) notes that *Untie the Shoelaces* was operated by a less experienced operator (29 episodes and 5 intervention clips in 4 h vs. 48–126 episodes on the other two tasks), illustrating why absolute success remained 40% within 4 h (versus 90% in the 9.9 h run of Table 3).

### 2. Multi-robot object generalization, continual expansion, and cross-robot transfer

For **Bag Tabletop Objects** (100 everyday items across 10 categories inserted largest-to-smallest), a shared $\pi_{0.5}$ policy trained on four Dexmal Mirror robots (467 trajectories, 484,291 valid samples, 100k steps at batch size 56 over ~2 days) achieves **90% (9/10)** on the four training robots and **80% (8/10)** on a held-out fifth robot without precise cross-robot camera calibration. Qualitative trials show generalization to new placements and combinations of familiar objects, while unseen objects still trigger occasional grasp or completion failures.

For **multi-task training and continual expansion** with DM0.5 (10 trials per task), a single policy trained concurrently across four workstations (25% replay quota each) reaches **87.5%** in-place success and **81.25%** zero-shot on a held-out robot ($\Delta = -6.25$ pp across *Fold Towel* 80→70%, *Stack Bowls* 80→75%, *Put in Pen Container* 90→90%, *Bag Tabletop Objects* 100→90%). In a separate **4 $\to$ 8 task expansion** (16k offline baseline steps on 4 tasks, then 50k offline + online steps with 30% original / 70% new replay split and normalization fixed across all 8 tasks), original-task completion moves from **87.5% to 85.0%** ($\Delta = -2.5$ pp: *Fold Towel* 80→70%, *Stack Bowls* 80→70%, *Put in Pen Container* 90→100%, *Bag Tabletop Objects* 100→100%), while the four added tasks average **77.5%** (*Place a Spoon in the Drawer* 90%, *Tie a Knot* 90%, *Pack Backpack & Zip* 70%, *Pack Eggs and Close the Carton* 60%).

### 3. Fleet scaling, cloud GPU partitioning, and fault tolerance

On *Retrieve and Open a Book* across 1, 4, 8, and 16 physical robots at matched gradient-update counts (10 trials per checkpoint), R16 leads every checkpoint after start and reaches **90%** full-task success (mean score **92**) compared with **80%** (score **87**) for R8.

Cloud resource partitioning on two 8×NVIDIA H200 nodes (16 GPUs, MBS = 32 per Learner GPU with selective gradient checkpointing, serving 16 remote client Gateways) exposes a crisp throughput–latency frontier:

| Allocation (Rollout + Learner) | Global Batch | Throughput (samples/s) | Worker Inference p50 (s) | Client E2E p50 (s) |
| --- | ---: | ---: | ---: | ---: |
| 5R + 11A | 352 | 97.06 | 0.113 | 0.229 |
| 4R + 12A | 384 | 105.98 | 0.113 | 0.290 |
| 2R + 14A | 448 | 122.82 | 0.113 | 0.905 |
| 1R + 15A | 480 | 131.95 | 0.113 | 1.807 |

Moving from 5 to 1 Rollout GPU lifts training throughput by 36% (97.06 $\to$ 131.95 samples/s) while queuing pushes client E2E latency from 229 ms to 1.807 s even though per-worker inference stays flat near 113 ms. Microbenchmarks and reliability tests (Appendix D) add four concrete numbers:

- **Fault injection & hot-plug**: stopping 4 of 16 remote Gateways for 45 s each during a 200-step run (54 ms RTT, 73 reconnects) leaves mean step time virtually unchanged (**1.654 s** vs. **1.653 s** fault-free; P95 1.68 s); two standby Gateways also hot-plug at step 20 without pausing training.
- **Long-run stability**: a 23.5 h online $\pi_{0.5}$ run on *Fold the Clothes* (1R + 7A) completes 24,000 steps across a 6.18 h operator pause with prefetched batches ready at every step.
- **Edge dispatch & replay overhead**: warm local Gateway dispatch stays flat at **13.06–13.69 ms** median (P95 13.79–14.38 ms) across histories from 1k to 300k actions; metadata-based quality filtering adds **0.017–0.020 ms** (~1.1%) per batch of 96 up to 100k trajectories.
- **Action-expert serving speedup**: on an RTX 4090 (DM0.5 34-layer suffix, horizon 50), bounded CUDA Graphs + Triton fusions accelerate Euler-10 by **2.92–3.03×** (521.2 $\to$ 171.8 ms standard; 522.6 $\to$ 178.8 ms RTC $d=5$) and Euler-5 by **2.76–2.86×** (253.4 $\to$ 88.7 ms; 254.2 $\to$ 92.2 ms RTC $d=5$), preserving committed-prefix bytes exactly.

## Strengths and limitations

DexLoop's primary strength is engineering discipline around real-world failure modes that paper prototypes routinely ignore: version-stamped pre-capture tokens eliminate takeover races, sequence-ordered flush barriers stop completion markers from overtaking slow-encoded tail frames, circuit breakers isolate dead robots from multi-GPU learners, and nonparametric Wilks bounds turn RTC prefix length into a statistically grounded online parameter. Separating failed autonomous prefixes from successful human recovery clips inside the same episode via lightweight quality CFG also extracts signal from imperfect rollouts without training a separate critic or reward model.

Several limitations stand out when reading the experimental evidence closely:

- **Sensitivity to operator skill**: as the authors highlight (and Table 9's *Untie the Shoelaces* run shows), intervention timing and teleoperation fluency strongly sway post-training speed and final success.
- **Single evaluated embodiment**: despite an embodiment-agnostic adapter design, every physical experiment runs on dual-arm Dexmal Mirror robots; cross-embodiment transfer (such as dexterous hands or humanoids) remains unverified.
- **Narrow continual-learning and generalization scope**: unseen-object generalization is only evaluated qualitatively with observed failures, and continual expansion tests a single 4 $\to$ 8 jump where normalization statistics were pre-computed across all 8 tasks—an assumption that breaks in open-ended deployment where future tasks are unknown in advance.
- **Limited statistical replication and ablation isolation**: workflow comparisons (Table 4) use a single run per workflow and task, multi-task and scaling points use 10 trials per task, and the paper does not separately ablate edge RTC versus quality CFG versus asynchronous updates inside the 4.0 h workflow gain.

## Takeaways for research and practice

1. **Treat the robot host as the single safety and truth authority.** Separating $q_{\text{raw}}$, $q_{\text{safe}}$, and $q_{\text{curr}}$ in the data contract—and gating every remote chunk on a pre-capture monotonic version token $\phi$—is a reusable pattern for any asynchronous VLA or teleoperation-in-the-loop system.
2. **Split control traffic from bulk uploads and bound every queue.** Putting real-time inference and takeover uploads on separate TCP channels with a sequence-ordered flush barrier prevents high-resolution video encoding from introducing subtle timing bugs or truncated episode tails.
3. **Adapt RTC prefix length statistically from measured request ticks.** Replacing hand-tuned delay constants with a nonparametric order-statistic tolerance bound (plus safe-hold fallback on exhaustion) directly bridges variable cloud queuing latency and smooth 30 Hz motion.
4. **Segment and grade clips at authority boundaries.** Treating an episode as a sequence of independently graded `POLICY` and `HUMAN` clips—then conditioning flow matching via a droppable text suffix and CFG—offers a simple, low-overhead alternative to reward modeling whenever human operators are already in the loop.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结（TL;DR）

**DexLoop** 是一套面向真机策略后训练（post-training）的异步端云基础设施，目标是将真实世界部署直接转化为持续的策略改进闭环。传统的“采数—训练—部署”串行范式会让机器人与 GPU 轮流空转，新采集的纠偏数据也要等到下一轮离线训练才能生效。DexLoop 通过严格的边界契约把系统拆分为两个解耦运行时：**端侧 DexLoop Client** 保留本地硬件控制权、两级关节安全限幅、崩溃可恢复日志、端侧实时分块（Real-Time Chunking, RTC）以及人工接管；**云侧 DexLoop Server** 负责多卡推理、质量条件化混合回放，以及异步分布式策略更新，并在动作分块（action chunk）边界完成无阻塞权重热切换。

在 14 自由度双臂 **Dexmal Mirror** 机器人上，基于 **DM0.5**（4.49B 参数）经 DexLoop 后训练的策略在 RoboChallenge Table30 V2 全部 10 项 Mirror 任务上取得 **95.0%** 平均自主成功率，在覆盖长时程、可变形物体、富接触与开放集操作的 16 项任务上达到 **93.1%** 平均成功率。在三项任务的受控流程对比中，在线人在回路（HIL）后训练仅需固定 **4.0 小时**——相比迭代式离线 SFT + HG-DAgger（15.5–33.0 小时）将端到端周期缩短 **3.9–8.3 倍**，同时将人工采集耗时从 **8.0 小时减半至 4.0 小时**，且最终成功率高出 **10–25 个百分点**。系统评测进一步验证了 **1–16 台真机**并发训练、端侧注入 45 秒故障时云端训练不中断以及备用工作站动态热插拔能力。

## 论文信息

**DexLoop: A Scalable, Generalizable, Asynchronous Learning System for Real-World Robot Post-Training**，作者：**DexLoop Team, Dexmal**——核心贡献者：Long Yang、Xiaohang Shi、Xianchi Deng、Chao Wang、Siyu Zhang、Biao Wang；贡献者：Zhiyu Duan、Ze Yu、Botao Liu、Kangjun Guo、Jie Zhao、Kai Liu；项目负责人：Bin Xie；首席科学家（PI）：Tiancai Wang。预印本：[arXiv:2612.29272](https://arxiv.org/abs/2612.29272)（2026 年 12 月 17 日）· [PDF](https://arxiv.org/pdf/2612.29272) · [项目主页](https://dexmal.github.io/dexloop/)。

## 问题背景与动机

在真机上对通用视觉-语言-动作（VLA）模型进行后训练，长期受制于三个相互叠加的瓶颈：真机交互时间稀缺、熟练遥操作人力成本高昂，以及同步“采数—训练—部署”循环导致纠偏经验滞后。随着部署规模扩大到更多物体类别、多台工作站与持续扩展的任务集合，把真机执行直接嵌成训练脚本里的阻塞式回调，很容易在网络抖动、相机 I/O 卡顿或单机硬件故障面前崩溃。

DexLoop 围绕持续部署学习提出三项系统需求。其一，物理交互与云端梯度更新必须并发推进，使新采集的纠偏经验尽快反映到在线策略中。其二，自主执行与人工干预产生的轨迹需要清晰标注来源、精确切分边界，并在机群之间共享回放，以支撑物体级与跨机器人泛化。其三，机群基础设施必须隔离单台客户端故障，并在不中断云端训练的前提下动态接入新任务工作站、同时保持旧任务的经验覆盖。

## 核心系统架构

DexLoop 采用“契约优先（contract-first）”的四模块分层设计，将低层硬件执行与云端分布式训练彻底解耦。云端不直接驱动电机；它仅返回标准物理关节空间下不可信的动作提议，由本地主机同步校验、限幅并落盘日志后再下发至硬件 SDK。

```mermaid
flowchart TD
    subgraph EDGE["端侧 DexLoop Client（每台真机独立运行）"]
        CAM["3 路 RGB 相机 + 14-DoF 关节状态"] --> GW["Agent Gateway\n版本令牌 phi | 控制权互斥锁"]
        HIL["HIL 工作台\nPOLICY / HUMAN / STOP + 质量标注"] --> GW
        GW --> RTC["端侧 Clean-Prefix RTC\nWilks 二项容忍界延迟估计 d"]
        RTC --> SAFE["两级安全投影门控（式 1）\n关节限位与分模式单步增量限幅"]
        SAFE --> JRN["单写者日志与事件发件箱\n崩溃安全状态对账"]
        JRN --> HW["本体适配器与执行器 SDK"]
    end

    subgraph NET["端云传输与机群控制面"]
        INF["双工 TCP 推理通道\n观测 + phi <-> 动作块 q_raw"]
        TAK["有序持久化接管流\nFIFO + 按序号落盘屏障"]
        FC["Fleet Coordinator\n节点注册、心跳存活、弹性槽位"]
    end

    subgraph CLOUD["云侧 DexLoop Server（多卡 GPU 集群）"]
        BR["CPU Environment Bridges\n三态熔断器：CLOSED / OPEN / HALF_OPEN"]
        RO["GPU Rollout Engines\nCUDA Graphs + Triton | 动作块边界热切换权重"]
        REP["Mixed Replay Engine\n离线种子 + 在线片段 | 任务配额与质量元数据"]
        LRN["多卡 Policy Learners（FSDP / DDP）\n流匹配训练 + 质量后缀 CFG（式 3）"]
    end

    GW <--> INF
    JRN --> TAK
    GW -.-> FC
    INF <--> BR
    TAK --> BR
    FC -.-> BR
    BR <--> RO
    BR --> REP
    REP --> LRN
    LRN -->|"分桶 NCCL 权重广播"| RO
```

### 1. 本地执行、安全控制权与接管契约

每台机器人由独立的 **Agent Gateway** 管理，底层配备单写者本地状态存储和标准化的 **Embodiment Adapter**（以 $D$ 维关节状态/动作模式和命名相机集合参数化），使核心控制与云端训练栈无需改动即可适配不同形态。跨模块数据契约显式区分三个物理量：策略原始请求目标 $q_{\text{raw}}$、安全限幅后实际下发指令 $q_{\text{safe}}$，以及执行后的观测状态 $q_{\text{curr}}$。

- **Observation（观测）**：采集时间戳、同步多路命名相机图像、观测关节状态 $q_{\text{curr}}$、采集前快照的版本令牌 $\phi_{\text{curr}}$ 及有效性标志（熔断器处于 `OPEN` 时生成的降级空观测会被标为无效，不进入推理与回放）。
- **Action Proposal（动作提议）**：标准物理关节单位下的绝对目标块 $q^{\text{raw}}_{t:t+H-1}$、预测步长 $H$、回显的版本令牌 $\phi_{\text{exp}}$ 与策略版本号。
- **Execution Record（执行记录）**：单步持久化日志条目，记录 $q_{\text{raw}}$、$q_{\text{safe}}$、执行后 $q_{\text{curr}}$ 及执行生命周期状态，用于崩溃恢复。
- **Replay Sample（回放样本）**：任务 ID、片段来源、控制权标签（`POLICY` 或 `HUMAN`）、片段级质量等级、同步观测与监督目标，且采样窗口严禁跨越控制权切换点或丢帧间隙。

每条原始动作指令进入执行器 SDK 前，都要相对当前观测 $q_{\text{curr}}$ 经过无状态、分模式的两级安全投影：

$$
\tilde{q}_i = \operatorname{clip}\!\big(q^{\text{raw}}_i,\, q_{\min,i},\, q_{\max,i}\big), \qquad
q^{\text{safe}}_i = q^{\text{curr}}_i + \operatorname{clip}\!\big(\tilde{q}_i - q^{\text{curr}}_i,\, -\delta_{\max}(m),\, \delta_{\max}(m)\big),
$$

其中 $i \in \{1, \dots, D\}$，第一级施加绝对关节位置上下限 $[q_{\min,i}, q_{\max,i}]$，第二级按控制模式 $m \in \{\text{model}, \text{human}\}$ 限制单步最大关节变化量 $\delta_{\max}(m)$，从而区分自主策略执行与人工遥操作。一旦观测到的硬件状态本身越界，Gateway 会直接停机进入 `STOP`。此外，Gateway 支持仅对自主策略生效的末端后处理（如夹爪防抖阈值化），同时保持人工遥操作手感不变。

为保证长周期运行的实时性，所有动作队列、消息帧与本地缓冲均设有显式容量上限（例如最多 64 步待执行动作或 2,000 ms 执行窗口），且活跃派发队列与历史执行日志彻底分离。每步动作在调用 SDK 前先落盘记录、执行完成后再原子提交；若主机在 SDK 调用期间崩溃，该条目会被标为不确定状态，重启后 Gateway 默认进入安全 `STOP`、重新读取真实关节位置并完成对账，避免盲目重放旧硬件指令。

在单一派发互斥锁下，Gateway 仲裁三种互斥控制态：实时人工遥操作 `HUMAN`、安全保持 `STOP` 与自主执行 `POLICY`。切换到 `HUMAN` 或 `STOP` 在单步边界原子生效：已进入硬件 SDK 的动作会执行完毕，随后立即中止策略驱动并作废队列中剩余动作及在途推理请求。为根除异步回路中的竞态条件（例如接管前刚采样的观测在恢复自主控制后才返回旧动作），Gateway 在读取相机帧前快照单调递增的两级版本令牌 $\phi = (\text{instance ID},\, \text{episode generation},\, \text{control version})$——每个新回合递增回合代际，每次从 `HUMAN`/`STOP` 切回 `POLICY` 递增控制版本。入队校验在临界区内原子核对当前处于 `POLICY` 且 $\phi_{\text{exp}} = \phi_{\text{curr}}$，既拦截过期动作上真机，也防止云端误把过期策略输出当作人工示教。

### 2. 端云通信与端侧 Clean-Prefix 实时分块（RTC）

在云侧，每个 **Environment Bridge** 为对应的机器人连接包裹三态熔断器（`CLOSED` $\to$ `OPEN` $\to$ `HALF_OPEN`）。连续传输失败会触发熔断进入 `OPEN`，在 1 ms 内返回降级空观测，确保单机断电或网络瞬断不会拖慢多卡训练；重连时通过序号同步握手恢复最后一条持久化动作索引，防止幂等冲突。**Fleet Coordinator** 则将动态注册的客户端映射到稳定弹性槽位，使节点故障重启或中途热插拔新工作站均无需重启云端训练。

端云数据面采用两条独立 TCP 通道实现流量隔离。**双工推理通道（Duplex Inference Channel）** 由客户端按自身控制节拍发起请求，承载观测、动作块、轻量遥测与心跳，隔离大体积示教上传带来的队头阻塞，且外部调用无法主动打断控制环。**有序持久化接管流（Ordered Durable Takeover Stream）** 采用严格 FIFO 管道传输人工干预帧与内嵌生命周期标记（`begin`、`complete`、`abort` 及控制权切换）：采集时即分配单调序号，异步编码后按序号写入防崩溃本地磁盘缓冲，回合结束标记必须等待前面所有序号数据刷出并收到云端持久化确认后才推进，从机制上杜绝结束信号超车慢编码尾帧。

为消除网络往返与云端推理延迟引起的动作块间停顿，端侧运行轻量级 clean-prefix **RTC 调度器**。对每次完成的推理请求 $j$，统计请求期间消耗的控制步数并加上安全裕量 $m$（默认 1）得到 $s_j = k_{\text{exec},j} + m$，超时请求记作右删失样本 $s_j = +\infty$。在最近 $n$ 次请求的滑动窗口内（默认 $W = 300$、目标耗尽概率 $p = 0.01$、置信度 $c = 0.95$），利用单侧非参数 Wilks 二项容忍界计算承诺前缀长度 $d$：

$$
e^\star = \max\!\left\{e \in \{0, \dots, n - 1\} : \Pr\!\big[\operatorname{Binomial}(n, p) \le e\big] \le 1 - c\right\}, \qquad
d = \operatorname{clip}\!\big(s_{(n - e^\star)},\, d_{\min},\, \min(d_{\text{cap}},\, d_{\max} - 1)\big),
$$

其中 $s_{(r)}$ 为窗口内第 $r$ 阶统计量，$d_{\min} \ge 1$，$d_{\max} \in [6, 10]$ 为策略训练支持的最大前缀延迟。冷启动样本不足 $n_{\min} = \lceil \ln(1 - c) / \ln(1 - p) \rceil$（$p=0.01, c=0.95$ 时为 299 次）时回退至预设热身延迟 $d_{\text{warmup}}$。当当前动作块已执行至少 $K_{\min}$ 步后触发重规划，客户端将队列中接下来 $d$ 步在标准未归一化 $q_{\text{raw}}$ 空间锁定为 clean prefix。若云端新块按时返回并通过前缀完全一致及版本校验，则在 $t + d$ 步无缝切换；若前缀耗尽前未收到回复，则保持当前观测位姿进入安全停顿、丢弃迟到回复并重新发起零前缀请求，全程不放弃 `POLICY` 控制权。

### 3. 异步云端学习、统一策略契约与质量条件化 CFG

云端将 CPU Environment Bridges、GPU Rollout Engines、**Mixed Replay Engine** 与多卡 Policy Learners（`FSDP NO_SHARD` 或 `DDP`，BF16 计算 + FP32 主权重）部署在独立计算分区上。过滤静止帧后的在线片段与离线种子示教进入 Mixed Replay Engine，按可配置的单任务配额、离线/在线比例及近因加权采样窗口混合读取。Learner 每更新 30–100 步由 rank 0 通过分桶 NCCL 广播新权重，Rollout Engines 在动作块边界原子切换权重（并在回合重置、人工接管或切换机器人时清空时序观测记忆）。

统一原始动作契约使云端可无感切换不同 VLA 家族，当前覆盖 $\pi_{0.5}$（3.35B 参数，$224 \times 224$ RGB，无时序记忆）与 **DM0.5**（不含共享词嵌入为 4.49B 参数，$448 \times 448$ RGB，最长 60 秒时序记忆）。两者均支持带 RTC 前缀掩码（$0 \le j < d$）的流匹配训练、质量条件化 CFG，以及基于有界 CUDA Graphs 与融合 Triton 算子（adaptive RMSNorm、gated residual post-norm、tanh-GeGLU）的低延迟推理加速。

在**质量条件化回放与引导**方面，DexLoop 在采集时按控制权边界自动把同一回合切分为独立的 `POLICY` 片段与 `HUMAN` 片段（剔除 `STOP` 区间），回合结束由操作员为各片段打上不可变的二值（正/负）或四级质量标签后再异步上传。由此，哪怕整个回合最终失败，其中失败的自主前缀可以标为负/低质量，而紧随其后成功纠偏的人工接管片段则可标为正/高质量。SFT 阶段仅需在任务指令后追加一行结构化文本后缀 `Quality: <grade>`，保持原始流匹配损失不变，并以 30% 概率仅丢弃质量后缀来训练无条件分支。推理阶段锁定最高/正质量标签，在每个 Euler 去噪步对流速度施加无分类器引导（CFG）：

$$
v_{\text{cfg}} = v_{\text{uncond}} + \beta\big(v_{\text{pos}} - v_{\text{uncond}}\big),
$$

默认引导系数 $\beta = 2.0$；回放采样则先按质量元数据过滤，再加载图像载荷，避免无效 I/O 与解码开销。

## 实验与主要结果

真机评测均在 14-DoF 双臂 **Dexmal Mirror** 机器人上完成，配备三路同步 RealSense RGB 相机（俯视、左腕、右腕）及用于 HIL 遥操作的主手臂，控制频率 30 Hz。除非另有说明，每项任务均来自单次后训练运行，并在冻结权重、零人工干预条件下连续评测 20 个随机初始位姿回合（限时内允许自主恢复，超时、安全停机或任何人工协助均计失败）。

### 1. 单任务表现与后训练流程效率

在公开基准 **RoboChallenge Table30 V2** 全部 10 项 Dexmal Mirror 任务上，经 DexLoop 后训练的 DM0.5 策略达到 **95.0%** 平均成功率（平均里程碑得分 **97.8 / 100**，平均后训练耗时 **5.9 小时**）：其中 5 项达到 **100%**（*Stack Bowls*、*Place Objects into Desk Drawer*、*Put the Shoes Back*、*Hold the Tray with Both Hands*、*Tie a Knot*），其余 5 项均为 **90%**（*Fold the Clothes*、*Untie the Shoelaces*、*Tidy Up the Makeup Table*、*Put in Pen Container*、*Sweep the Trash*）。在 6 项难度更高的内部任务上（*Store Glasses* 95%、*Pack Cardboard Box* 95%、*Make Sandwich* 90%、*Pack Backpack & Zip* 90%、*Organize Toolbox* 90%、*Bag Tabletop Objects* 80%），平均成功率为 **90.0%**（均分 **94.2**，平均耗时 **15.7 小时**），16 项任务总平均成功率达 **93.1%**（15/16 达到 $\ge 90\%$）。

在相同 DM0.5 初始权重与硬件条件下的三任务流程对比（表 4）中，Full DexLoop 在每任务 4.0 小时固定预算内同步完成采集与云端训练：

| 后训练流程 | 人工采集耗时 (h) | Put in Pen Container 成功率 / 总耗时 | Hold the Tray 成功率 / 总耗时 | Untie the Shoelaces 成功率 / 总耗时 |
| --- | ---: | ---: | ---: | ---: |
| Offline SFT | 4.0 | 20% / 16.5 h | 65% / 11.0 h | 15% / 6.5 h |
| Iterative SFT + HG-DAgger | 8.0 | 55% / 33.0 h | 80% / 22.5 h | 30% / 15.5 h |
| **Full DexLoop** | **4.0** | **80% / 4.0 h** | **100% / 4.0 h** | **40% / 4.0 h** |

相比迭代式 SFT + HG-DAgger，Full DexLoop 将端到端周期缩短 **3.9–8.3 倍**、人工采集耗时减半，同时三项任务的最终成功率分别提升 **+25 pp**、**+20 pp** 与 **+10 pp**。附录 B（表 9）补充指出，*Untie the Shoelaces* 由经验较少的操作员执行（4 小时仅采集 29 个回合与 5 段干预片段，而另两项任务为 48–126 个回合），这也解释了该任务 4 小时成功率为 40%（而在表 3 的 9.9 小时完整训练中可达 90%）。

### 2. 多机物体泛化、持续多任务扩展与跨机迁移

在 **Bag Tabletop Objects**（10 大类共 100 件日常桌面物品，需按从大到小顺序装袋）上，利用 4 台 Dexmal Mirror 共享后训练一个 $\pi_{0.5}$ 策略（467 条轨迹、484,291 条有效样本，批大小 56，训练 10 万步约 2 天），在 4 台训练机上取得 **90%（9/10）** 成功率，在未做精密跨机相机标定的第 5 台留出机上达到 **80%（8/10）**。定性测试显示策略可适应熟悉物品的新摆放与新组合，但在未见过的全新物品上仍会出现抓空或遗漏装袋等失败。

在 DM0.5 的**多任务与持续扩展**实验（每任务 10 次评测）中，4 台工作站按各 25% 回放配额并发训练单一策略，原位平均成功率达 **87.5%**，在留出同构机器人上零样本迁移达到 **81.25%**（$\Delta = -6.25$ pp：*Fold Towel* 80→70%、*Stack Bowls* 80→75%、*Put in Pen Container* 90→90%、*Bag Tabletop Objects* 100→90%）。在独立的 **4 $\to$ 8 任务扩展**实验中（先在 4 任务上离线训练 16k 步，再按 30% 旧任务 / 70% 新任务配比、固定全部 8 任务的归一化统计量，离线续训 50k 步并接入在线训练），原有 4 项任务平均完成率由 **87.5% 略降至 85.0%**（$\Delta = -2.5$ pp：*Fold Towel* 80→70%、*Stack Bowls* 80→70%、*Put in Pen Container* 90→100%、*Bag Tabletop Objects* 100→100%），新增 4 项任务平均达到 **77.5%**（*Place a Spoon in the Drawer* 90%、*Tie a Knot* 90%、*Pack Backpack & Zip* 70%、*Pack Eggs and Close the Carton* 60%）。

### 3. 机群扩展性、云端算力切分与系统容错

在 *Retrieve and Open a Book* 任务上，对比 1、4、8、16 台真机在相同训练更新步数下的学习曲线（每检查点 10 次评测），R16 从初始阶段之后在所有检查点均领先，最终达到 **90%** 完整成功率（均分 **92**），高于 R8 的 **80%**（均分 **87**）。

云端 16 张 NVIDIA H200（两台 8 卡节点，每 Learner 卡微批大小 MBS = 32 并启用选择性梯度检查点，同时服务 16 个远端客户端 Gateway）的资源切分基准清晰呈现了吞吐与延迟的权衡边界：

| 算力切分（Rollout + Learner） | 全局批大小 | 训练吞吐 (samples/s) | 单卡推理计算中位数 (s) | 端侧端到端延迟中位数 (s) |
| --- | ---: | ---: | ---: | ---: |
| 5R + 11A | 352 | 97.06 | 0.113 | 0.229 |
| 4R + 12A | 384 | 105.98 | 0.113 | 0.290 |
| 2R + 14A | 448 | 122.82 | 0.113 | 0.905 |
| 1R + 15A | 480 | 131.95 | 0.113 | 1.807 |

将推理卡从 5 张减至 1 张，训练吞吐提升 36%（97.06 $\to$ 131.95 samples/s），而尽管单卡推理耗时仍稳定在 113 ms 左右，排队效应会把客户端端到端延迟从 229 ms 拉高到 1.807 s。附录 D 的可靠性与子系统微基准给出了四组关键工程数据：

- **故障注入与热插拔**：在 16 客户端（54 ms 平均 RTT）、200 步运行中，依次强制停机 4 个 Gateway 各 45 秒（触发 73 次自动重连），云端训练全程无中断，平均单步耗时 **1.654 s**，与无故障基线 **1.653 s** 几乎一致（P95 为 1.68 s）；另测 2 个备用 Gateway 在第 20 步动态接入同样不暂停训练。
- **长稳运行**：在 *Fold the Clothes* 上进行的 23.5 小时 $\pi_{0.5}$ 在线训练（1R + 7A）完成 24,000 步，期间经历 6.18 小时人工暂停后平滑恢复，且每一步预取批次均未断供。
- **端侧派发与回放开销**：历史记录从 1,000 增至 300,000 步时，本地 Gateway 温启动单步软件派发中位耗时稳定在 **13.06–13.69 ms**（P95 13.79–14.38 ms）；在 10 万条轨迹规模下，基于元数据的质量过滤每 96 样本批次仅增加 **0.017–0.020 ms**（约 1.1%）开销。
- **动作专家去噪加速**：在 RTX 4090 上（DM0.5 34 层动作后缀，步长 50），有界 CUDA Graphs + Triton 融合算子将 Euler-10 加速 **2.92–3.03×**（标准模式 521.2 $\to$ 171.8 ms，RTC $d=5$ 模式 522.6 $\to$ 178.8 ms），将 Euler-5 加速 **2.76–2.86×**（253.4 $\to$ 88.7 ms；RTC 254.2 $\to$ 92.2 ms），且精确保持承诺前缀字节不变。

## 优势与局限

DexLoop 最大的亮点在于把论文原型常回避的真机系统工程问题做实了：采集前版本令牌根治了异步接管竞态，按序号刷盘屏障阻止了结束标记超车尾帧，三态熔断器防止单机断联拖死多卡训练，Wilks 非参数容忍界把 RTC 前缀长度变成具有统计覆盖保证的自适应参数。此外，在单回合内部按控制权边界拆分自主失败片段与人工纠偏片段，再借由轻量文本后缀 CFG 引入训练，无需额外训练奖励模型或 Critic 就能充分利用不完美轨迹。

结合实验细节来看，文章也存在几项明确的局限：

- **对操作员熟练度敏感**：作者在局限性一节及附录表 9（*Untie the Shoelaces*）中均坦承，介入时机、遥操作熟练度与纠偏质量会显著影响收敛速度与最终表现。
- **真机评测限于单一本体**：尽管架构通过适配器声明本体无关，全部物理实验都在双臂夹爪型 Dexmal Mirror 上完成，跨本体（如多指灵巧手、人形机器人）迁移尚未实证。
- **泛化与持续学习的评测边界较窄**：未见物体泛化仅停留在定性观察且存在抓空失败；持续学习仅验证了一次 4 $\to$ 8 扩展，且提前基于全部 8 个任务计算并固定了归一化统计量，在未知未来任务的开放式持续部署中仍需突破。
- **统计重复度与模块消融不足**：流程对比（表 4）每组仅单次运行，多任务与扩展曲线每检查点仅 10 次试验；同时论文未在 4.0 小时流程收益中进一步拆解端侧 RTC、质量 CFG 与异步更新各自的独立贡献。

## 研究与工程启示

1. **让端侧主机成为唯一的安全与状态真相源。** 在数据契约里显式区分 $q_{\text{raw}}$、$q_{\text{safe}}$ 与 $q_{\text{curr}}$，并用采集前单调版本令牌 $\phi$ 门控每条远端动作块，可直接复用到几乎所有异步 VLA 与遥操作人在回路系统。
2. **控制流与大流量上传彻底分道，所有队列显式设限。** 将实时推理与示教上传拆至两条独立 TCP 通道，并用序号刷盘屏障约束回合生命周期标记，能从根源上消除高分辨率视频编码带来的时序抖动与尾帧丢失。
3. **用实测延迟统计界自适应设定 RTC 前缀。** 以非参数顺序统计量容忍界（配合前缀耗尽时的安全停顿回退）替代手工拍脑袋的固定延迟参数，是兼顾云端排队波动与 30 Hz 平滑运动的可落地方案。
4. **在控制权边界切片并做片段级质量引导。** 把一条回合拆成独立评级的 `POLICY` 与 `HUMAN` 片段，再通过可随机丢弃的文本后缀与 CFG 引导流匹配采样，在人工本就在线监督的场景下，是比完整 RL 奖励建模更轻、更稳的工程切入点。

</div>

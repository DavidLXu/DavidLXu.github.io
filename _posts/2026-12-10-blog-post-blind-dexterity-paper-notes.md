---
title: "[Paper Notes] Blind Dexterity: Whole-Body Humanoid Manipulation via Pure Proprioception"
date: 2026-12-10
permalink: /posts/2026/12/blind-dexterity-paper-notes/
excerpt: "Blind Dexterity trains Unitree G1 humanoid loco-manipulation policies—IMU-free push-resilient walking, football trapping, skateboard mounting, suitcase handle lifting—with joint-encoder proprioception only, using 'epistemic forcing': withholding object state from policy inputs while keeping object-aware rewards. Blind RL from scratch (92.9% football, 88-90% skateboard, 88% suitcase) decisively beats DAgger-distilled students (31.2%, 8.2%, 34.6%) and learns active search behaviors no teacher ever demonstrated; auxiliary estimators show object pose becomes decodable from 0.1 s proprioceptive histories after informative contact."
tags:
  - Paper Notes
  - Humanoid Control
  - Whole-Body Manipulation
  - Legged Locomotion
  - Reinforcement Learning
  - Partial Observability
  - Tactile Sensing
  - Interactive Perception
  - State Estimation
  - Sim-to-Real
---

<div data-lang="en" markdown="1">

## TL;DR

Humanoid locomotion already works blind—policies cross stairs and rough terrain on proprioception alone—yet manipulation research on the same platforms leans on cameras, markers, force/torque sensors, or tactile skins. **Blind Dexterity** pushes in the opposite direction: on a Unitree G1, it trains policies that use **only onboard proprioception** (encoders, stock IMU, previous actions) to solve IMU-free push-resilient walking, football trapping with one foot, blind skateboard mounting, and gentle suitcase-handle lifting.

The enabling design choice is **epistemic forcing**: delete task-relevant state (object pose, IMU) from the policy's observations while keeping the object-aware rewards and terminations. End-to-end RL under this restriction makes the policy treat its own joint-tracking residuals as a **whole-body tactile channel**—how encoder readouts evolve under compliant contact—so policies learn to sweep, tap, drag, and slide to generate the sensations they need. No information-gain objective is involved; active search emerges from the reward.

Across three manipulation tasks (5 seeds, 4096 evaluation episodes each), blind RL from scratch beats DAgger-distilled blind students decisively—**92.9% vs. 31.2%** on football trapping, **88.2–89.7% vs. 8.2%** on skateboard mounting, **83.5–88.3% vs. 34.6%** on suitcase lifting—and learns search behaviors never demonstrated by the all-seeing teacher. Compact state estimators trained alongside (but never receiving gradients from) the policies confirm the mechanism: after informative contact, prediction error collapses (football localization drops to ~2 cm), showing hidden object state is genuinely decodable from 0.1 s of proprioceptive history.

## Paper and reading version

**Blind Dexterity: Whole-Body Humanoid Manipulation via Pure Proprioception**, by Aditya Bhatt, Oleg Kaidanov, Puze Liu, and Jan Peters (IAS Lab TU Darmstadt, hessian.AI, DFKI, Robotics Institute Germany, Tongji University). These notes cover **arXiv:2608.29487v1**, submitted August 30, 2026 (9 pages, 6 figures). The work received a **Best Paper Award at IEEE-RAS Humanoids 2026** and appears at the CoRL 2026 Workshop on Everything Beneath the Policy. [arXiv abstract](https://arxiv.org/abs/2608.29487) · [PDF](https://arxiv.org/pdf/2608.29487) · [HTML](https://arxiv.org/html/2608.29487v1) · [Project page](https://aditya.bhatts.org/BlindDexterity/) · Code: to be released

## Motivation: why go blind on purpose

Legged humanoids traverse stairs and unpredictable terrain without cameras, indicating that proprioceptive histories already encode rich contact and terrain information (the RMA line of work). Manipulation on similar platforms, meanwhile, defaults to exteroception, and tactile skins / F-T sensors treat touch as a separate modality bolted onto the robot—fragile, expensive, and hard to simulate faithfully at GPU scale. The paper asks a deliberately contrarian question: how far can humanoid manipulation and perception go on internal sensing alone?

The physical hook is already sitting in legged RL pipelines. Because commanded and measured joint angles both appear in the observation, the policy can recover the tracking residual $e_t = q^{\text{des}}_{t-1} - q_t$, and under position-PD control $\tau_t \approx K_p e_t - K_d \dot{q}_t$, so contact-induced loading perturbs exactly the signals the policy reads. Compliant actuation turns encoders into a low-resolution, whole-body tactile channel—if the policy is given a reason to exploit it.

## Core method

### 1. Task formulation and policy

Each task is a POMDP: the actor sees onboard proprioception and previous actions; object pose and physical parameters stay latent. Observations per step $o_t$ contain joint positions $q_t$, velocities $\dot{q}_t$ from encoders, projected gravity and angular velocity from the IMU, and the previous action $a_{t-1}$ (in walking ablations the IMU is withheld, giving "encoder-only"). A history window $h_t = \{o_{t-K+1}, a_{t-K+1}, \ldots, o_t\}$ feeds a feedforward MLP actor (critic additionally receives privileged simulator state—object pose and velocity in the torso frame—in asymmetric actor-critic training). Actions map to desired joint positions $q^{\text{des}}_t = q^{\text{default}} + 0.25\,a_t$ at 50 Hz, tracked by the robot's internal high-frequency PD controller; manipulation policies use $K=5$ (0.1 s), locomotion $K=1$.

### 2. Epistemic forcing

The training recipe makes a deliberate subtraction:

1. **Delete** task state—object pose (and IMU for walking)—from the deployed policy's observations.
2. **Retain** object-aware rewards and termination conditions.
3. **Randomize initial conditions** so passive waiting cannot work: ball position uniform over $0.3 \times 0.4$ m; skateboard center over $0.2 \times 0.5$ m with yaw $\pm 22.5^\circ$; suitcase over $0.2 \times 0.2$ m, yaw $\pm 45^\circ$, plus randomized table height, suitcase height, and mass.

Because the reward still depends on the withheld state, the only way to maximize return is to actively contact the environment and decode the resulting encoder-residual signatures. Interactive perception emerges from end-to-end PPO with no explicit information-gain term.

### 3. Diagnostic state estimators

To quantify what the channel carries, each task trains a compact estimator $\phi$ (MLP [256, 256, 256, 128], ELU) mapping the **same** history $h_t$ to latent task state $z_t$ (object pose relative to the base; skateboard adds a 6D orientation; suitcase adds object size), with L2 regression on standardized simulator ground truth and a learning rate synchronized to PPO. The estimator is fully separate: its loss never enters the PPO objective, and no estimator gradients reach the policy. Variants: **-SE** uses it purely as a diagnostic; **+SE** appends its previous prediction $\hat{z}_{t-1}$ to policy inputs as an ablation.

```mermaid
flowchart TD
    A["Unitree G1 encoders + IMU + prev action"] --> B["History h_t (K=5, 0.1 s)"]
    B --> C["Actor MLP [1024,512,256] -> joint targets q_des"]
    C --> D["Onboard PD control: tracking residual e_t = q_des - q_t"]
    D --> E["Compliant contact perturbs encoder residual = whole-body tactile channel"]
    E --> F["Epistemic forcing: object state deleted from obs, object-aware reward kept"]
    F --> G["End-to-end PPO (4096 envs, Isaac Sim + RSL-RL) -> active search, tapping, dragging"]
    B --> H["Separate estimator MLP -> predicts object pose/size"]
    H -.-> I["Diagnostic: error drops after informative contact"]
```

### 4. Variable stiffness variant

For the suitcase, a **+VS** variant outputs per-joint gain multipliers $\alpha_t = \sigma(a_t^\alpha) \in (0,1)$, giving $\tau_t = \alpha_t [K_p(q^{\text{des}} - q_t) - K_d \dot{q}_t]$: softer arms during exploratory touching, stiffer for insertion and lifting, with lower gains amplifying contact-induced tracking deviations.

### 5. Training setup

Isaac Sim with RSL-RL PPO; actor/critic [1024, 512, 256] ELU; 4096 parallel environments; $\gamma=0.99$, $\lambda=0.95$, clip 0.2, entropy 0.001; adaptive learning rate toward KL 0.015; domain randomization over link masses, friction, and motor strengths. 5000 PPO iterations (locomotion, football), 6000 (suitcase), 8000 (skateboard). Quantitative results aggregate 5 seeds × 4096 evaluation episodes per manipulation task.

## Experiments and main results

### 1. IMU-free walking and push recovery (Table I)

Three observation variants (+IMU+PE, -IMU+PE, -IMU-PE) all train in simulation and transfer to the real robot. Under identical velocity-impulse pushes, removing the IMU costs robustness and velocity-tracking accuracy; removing the previous action as well (and with it the tracking residual) largely destroys both. This is the first real-world push-resilient bipedal locomotion policy fed only joint encoders—prior IMU-free work relied on ankle F/T sensors.

| Config | Survival (%) | Lin. Vel. Err (m/s) | Estimator MSE |
| --- | ---: | ---: | ---: |
| +IMU+PE | 96.1 ± 0.5 | 0.337 ± 0.004 | 0.212 ± 0.021 |
| -IMU+PE | 90.4 ± 1.1 | 0.387 ± 0.005 | 0.330 ± 0.015 |
| -IMU-PE | 89.1 ± 1.1 | 0.441 ± 0.015 | 0.406 ± 0.003 |

### 2. Active football localization and trapping (Table II)

The ball spawns randomly within $0.3 \times 0.4$ m; success means foot-ball contact time > 1 s in a 6 s episode. The privileged teacher traps almost perfectly; the DAgger-distilled blind student collapses to planting its foot near the center of the spawn distribution (**31.2%**). Blind RL from scratch instead learns **active seeking**: sweep the area with one foot while wiggling the ankle, then turn toward and trap the ball on first contact (**92.9%**). After first contact (~0.73 s), the estimator's localization error drops to ~2 cm—a 0.1 s history suffices for accurate ball localization.

| Policy | Success (%) mean ± std | Best | Loc. error (cm) mean ± std |
| --- | ---: | ---: | ---: |
| Privileged | 99.8 ± 0.1 | 99.9 | – |
| Distilled (DAgger) | 31.2 ± 33.3 | 67.7 | – |
| Blind-SE | 92.9 ± 1.2 | 94.3 | 9.51 ± 1.11 |
| Blind+SE | 86.5 ± 22.3 | 99.3 | 13.16 ± 6.95 |

### 3. Blind skateboard mounting (Table III)

The board spawns at a random position and yaw and can roll and slide underfoot; success requires both feet over the trucks for ≥ 2 s. Here the *privileged* baseline is itself seed-sensitive (28.1 ± 39.1%, best 95.9%), while DAgger distillation again fails (**8.2%**). Both blind variants learn the full interactive-perception repertoire: sweep to seek, touch the nose or tail (sharp drop in along-board position error), and drag the board (yaw estimate snaps into place). Blind policies reach **88.2–89.7%**—crucially, active search has variable duration, so time-aligned mimic methods cannot train this behavior.

| Policy | Success (%) mean ± std | Best | Pose err (m) mean ± std |
| --- | ---: | ---: | ---: |
| Privileged | 28.1 ± 39.1 | 95.9 | – |
| Distilled (DAgger) | 8.2 ± 6.3 | 18.2 | – |
| Blind-SE | 88.2 ± 1.4 | 89.3 | 0.110 ± 0.011 |
| Blind+SE | 89.7 ± 1.6 | 91.8 | 0.098 ± 0.007 |

### 4. Gentle blind suitcase lifting (Table IV)

The suitcase (randomized size, pose, table height) must be found by its recessed top handle and lifted without tipping—moderate exploration forces suffice to destabilize it. Fixed-stiffness blind policies tend to "tap" the suitcase until insertion; softer +VS policies slide a hand along the side until they feel the handle opening, cutting tipping by ~4–5 pp. Blind variants reach **83.5–88.3%** success with 17.9–22.5% tipping, versus 34.6% success and 77.4% tipping for the distilled student (95.5% success, 5.6% tipping for the privileged teacher). State-estimate feedback (+SE) shows no consistent benefit; +VS+SE holds the best single seed (90.3%) and lowest estimation error.

### 5. Cross-task findings

1. **Blind from scratch reliably beats distillation.** Distilled students exploit the object-spawn distribution and fail to learn search, breaking down in the pre-contact phase where no object information exists to imitate.
2. **Estimator feedback does not consistently help.** +SE effects are small or seed-sensitive across all three tasks; short raw histories already suffice for control, and early inaccurate estimates can bias exploration.
3. **Estimation error drops after informative contact** across all tasks, even though estimator accuracy is never rewarded—confirming that hidden object state becomes decodable from encoder histories the policy generates through contact.

## Strengths and limitations

**Strengths.** The contribution is an existence proof with clean experimental design: four qualitatively different tasks, one training recipe, an information ablation (-IMU, -PE, ±SE, ±VS), and the privileged/distilled/blind three-way comparison that isolates *why* RL succeeds where DAgger fails. Recasting compliant PD tracking residual as a tactile channel requires no new hardware—every commercial legged robot with joint encoders already has the sensor. The estimator-as-probe analysis turns an anecdote ("the robot seems to feel the ball") into a measured quantity (decodable pose from 0.1 s histories).

**Limitations.** Spatial resolution is extremely low: tracking errors live at joints, not at points on the robot surface, and different contact configurations can produce similar deflection patterns, making precise contact localization hard. All quantitative results are in simulation; real-robot trials are qualitative demonstrations establishing transfer feasibility, not reliability estimates, and sim-to-real fidelity of the contact channel depends on PD dynamics, friction, and compliance matching. Fixed-window MLPs cannot integrate evidence across distant contacts, and MSE-trained estimators collapse ambiguous beliefs to point estimates; the estimators are task- and object-family-specific, with no claim of category-level perception.

## Takeaways for research and practice

1. **Partial observability at deployment: prefer RL over distillation.** When the teacher needs state the student never gets, behavior cloning can only imitate the *distribution* of outcomes (foot near the spawn center), while epistemic-forced RL discovers search behaviors that exist in no demonstration.
2. **Withholding information is a cheap design lever.** Deleting object state from observations while keeping object-aware rewards converts a standard locomotion-style RL pipeline into an interactive-perception learner—no information-gain bonus, no auxiliary exploration module.
3. **Encoder residuals are a tactile channel you already own.** On compliant actuators, $q^{\text{des}} - q_t$ carries contact loading; low-resolution as it is, it supports localization to ~2 cm after a single informative touch.
4. **Previous actions matter.** The -PE ablations show the tracking-residual signal needs $a_{t-1}$ in the observation; dropping it collapses both control and estimability.
5. **Keep diagnostic estimators out of the loop by default.** Feeding state estimates back gave no consistent gain; the raw short history is already sufficient, and noisy early estimates can hurt optimization.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

人形机器人盲走早已成熟——仅凭本体感知就能上下楼梯、穿越崎岖地形——而同一平台上的操作研究却高度依赖相机、光学标记、力/扭矩传感器或触觉皮肤。**Blind Dexterity**（Humanoids 2026 最佳论文）反其道而行：在 Unitree G1 上，仅用**机载本体感知**（关节编码器、标配 IMU、上一步动作）训练策略，完成无 IMU 抗推行走、单脚控球、盲上滑板、轻拿行李箱提手四项任务。

关键设计是 **epistemic forcing（认知强制）**：从策略观测中删去任务相关状态（物体位姿、IMU），但完整保留依赖物体的奖励与终止条件。端到端 RL 在此约束下让策略把自身的关节跟踪残差当作**全身触觉通道**——柔顺接触下编码器读数的演化方式——策略因此学会扫、敲、拖、滑，主动制造自己需要的"感觉"，整个过程没有任何信息增益目标，主动搜索纯粹由奖励涌现。

三项操作任务（5 个随机种子、每项 4096 个评测回合）上，从零训练的盲策略对 DAgger 蒸馏的盲学生形成碾压：控球 **92.9% vs. 31.2%**、上滑板 **88.2–89.7% vs. 8.2%**、提行李箱 **83.5–88.3% vs. 34.6%**，并学到了全知的教师策略从未演示过的搜索行为。与策略并行训练（但从不向策略传梯度）的轻量状态估计器证实了机理：有效接触之后预测误差骤降（控球定位误差降到约 2 cm），说明隐藏的物体状态确实可以从 0.1 s 的本体感知历史中解码出来。

## 论文与阅读版本

**Blind Dexterity: Whole-Body Humanoid Manipulation via Pure Proprioception**，作者 Aditya Bhatt、Oleg Kaidanov、Puze Liu、Jan Peters（达姆施塔特工业大学 IAS 实验室、hessian.AI、德国人工智能研究中心 DFKI、Robotics Institute Germany、同济大学）。本笔记基于 2026 年 8 月 30 日提交的 **arXiv:2608.29487v1**（9 页，6 图）。该文获 **IEEE-RAS Humanoids 2026 最佳论文奖**，并收录于 CoRL 2026 "Everything Beneath the Policy" 研讨会。[arXiv 摘要](https://arxiv.org/abs/2608.29487) · [PDF](https://arxiv.org/pdf/2608.29487) · [HTML](https://arxiv.org/html/2608.29487v1) · [项目主页](https://aditya.bhatts.org/BlindDexterity/) · 代码：待发布

## 动机：为什么要刻意"盲"

腿式人形机器人早已能在无相机条件下穿越楼梯与复杂地形（RMA 一脉的工作），说明本体感知历史本身已编码丰富的接触与地形信息。而相似平台上的操作研究默认依赖外部感知，触觉皮肤与力/扭矩传感器则把"触觉"当作外挂的独立模态——脆弱、昂贵、且难以在 GPU 并行规模下忠实仿真。本文提出一个刻意反潮流的问题：仅凭内部传感，人形机器人的操作与感知究竟能走多远？

物理线索其实早已躺在腿式 RL 流水线里：由于指令关节角与实测关节角同时出现在观测中，策略可以恢复跟踪残差 $e_t = q^{\text{des}}_{t-1} - q_t$；在位置 PD 控制下 $\tau_t \approx K_p e_t - K_d \dot{q}_t$，接触引起的外载荷恰好扰动策略正在读取的信号。柔顺驱动把编码器变成了低分辨率的全身触觉通道——前提是给策略一个利用它的理由。

## 核心方法

### 1. 任务建模与策略结构

每个任务建模为 POMDP：actor 只能看到机载本体感知与历史动作，物体位姿与物理参数始终隐藏。单步观测 $o_t$ 包含编码器关节位置 $q_t$、速度 $\dot{q}_t$、IMU 投影重力与角速度、以及上一步动作 $a_{t-1}$（行走消融中移除 IMU，即"纯编码器"）。历史窗口 $h_t = \{o_{t-K+1}, a_{t-K+1}, \ldots, o_t\}$ 输入前馈 MLP actor（critic 在不对称 actor-critic 训练中额外获得躯干坐标系下的物体位姿速度等特权状态）。动作映射为目标关节位置 $q^{\text{des}}_t = q^{\text{default}} + 0.25\,a_t$，以 50 Hz 执行，由机器人内部高频 PD 控制器跟踪；操作策略用 $K=5$（0.1 s），行走策略用 $K=1$。

### 2. Epistemic forcing（认知强制）

训练配方刻意做减法：

1. **删除**任务状态——部署策略观测中的物体位姿（行走任务中还包括 IMU）。
2. **保留**依赖物体的奖励与终止条件。
3. **随机化初始条件**，让被动等待无从得分：足球均匀落在 $0.3 \times 0.4$ m 区域内；滑板中心采样于 $0.2 \times 0.5$ m、偏航角 $\pm 22.5^\circ$；行李箱采样于 $0.2 \times 0.2$ m、偏航 $\pm 45^\circ$，并随机化桌高、箱体高度与质量。

奖励仍然依赖被删去的状态，最大化回报的唯一途径就是主动接触环境、解码接触产生的编码器残差特征。交互式感知完全由端到端 PPO 涌现，不含任何显式信息增益项。

### 3. 诊断用状态估计器

为量化该通道承载的信息，每个任务并行训练一个紧凑估计器 $\phi$（MLP [256, 256, 256, 128]，ELU），以**完全相同**的历史 $h_t$ 预测潜变量任务状态 $z_t$（物体相对基座的位姿；滑板额外含 6D 朝向；行李箱额外含物体尺寸），用标准化仿真真值做 L2 回归，学习率与 PPO 自适应学习率同步。估计器完全独立：其损失不进入 PPO 目标，也没有估计器梯度回流到策略。变体：**-SE** 仅作诊断探针；**+SE** 将其上一步预测 $\hat{z}_{t-1}$ 拼接进策略输入作为消融。

```mermaid
flowchart TD
    A["Unitree G1 编码器 + IMU + 上一步动作"] --> B["历史窗口 h_t（K=5，0.1 s）"]
    B --> C["Actor MLP [1024,512,256] -> 目标关节位置 q_des"]
    C --> D["机载 PD 控制：跟踪残差 e_t = q_des - q_t"]
    D --> E["柔顺接触扰动编码器残差 = 全身触觉通道"]
    E --> F["Epistemic forcing：观测删物体状态、奖励保留物体感知"]
    F --> G["端到端 PPO（4096 并行环境，Isaac Sim + RSL-RL）-> 主动搜索、敲击、拖拽"]
    B --> H["独立估计器 MLP -> 预测物体位姿/尺寸"]
    H -.-> I["诊断结论：有效接触后误差骤降"]
```

### 4. 变刚度变体

行李箱任务的 **+VS** 变体额外输出逐关节增益缩放系数 $\alpha_t = \sigma(a_t^\alpha) \in (0,1)$，即 $\tau_t = \alpha_t [K_p(q^{\text{des}} - q_t) - K_d \dot{q}_t]$：探索性触摸时手臂更柔顺，插入与提升时更刚硬，低增益同时放大接触引起的跟踪偏差。

### 5. 训练配置

Isaac Sim + RSL-RL PPO；actor/critic 均为 [1024, 512, 256] ELU；4096 并行环境；$\gamma=0.99$、$\lambda=0.95$、clip 0.2、熵系数 0.001；学习率自适应逼近 KL 0.015；对连杆质量、摩擦系数与电机强度做域随机化。行走与控球训练 5000 次 PPO 迭代，行李箱 6000 次，滑板 8000 次。每项操作任务的定量结果聚合 5 个种子 × 4096 个评测回合。

## 实验与核心结果

### 1. 无 IMU 行走与抗推恢复（Table I）

三种观测配置（+IMU+PE、-IMU+PE、-IMU-PE）均在仿真中训练并迁移到真机。在相同速度冲量推扰下，去掉 IMU 会降低鲁棒性与速度跟踪精度；再去掉上一步动作（即失去跟踪残差）则两者基本崩溃。这是首个仅以关节编码器为输入的真机抗推双足行走策略——此前的无 IMU 工作依赖踝部力/扭矩传感器。

| 配置 | 存活率 (%) | 线速度误差 (m/s) | 估计器 MSE |
| --- | ---: | ---: | ---: |
| +IMU+PE | 96.1 ± 0.5 | 0.337 ± 0.004 | 0.212 ± 0.021 |
| -IMU+PE | 90.4 ± 1.1 | 0.387 ± 0.005 | 0.330 ± 0.015 |
| -IMU-PE | 89.1 ± 1.1 | 0.441 ± 0.015 | 0.406 ± 0.003 |

### 2. 主动足球定位与控球（Table II）

足球随机落在 $0.3 \times 0.4$ m 区域内，6 s 回合内脚球总接触超 1 s 记为成功。特权教师近乎完美；DAgger 蒸馏的盲学生退化为把脚踩在出生分布中心附近（**31.2%**）。从零训练的盲策略学会**主动搜索**：抬脚扭踝、系统性地扫过区域，接触后转向并控住球（**92.9%**）。首次接触（约 0.73 s）后，估计器定位误差骤降至约 2 cm——0.1 s 的本体感知历史已足以精确定位足球。

| 策略 | 成功率 (%) 均值 ± 标准差 | 最佳 | 定位误差 (cm) 均值 ± 标准差 |
| --- | ---: | ---: | ---: |
| Privileged | 99.8 ± 0.1 | 99.9 | – |
| Distilled（DAgger） | 31.2 ± 33.3 | 67.7 | – |
| Blind-SE | 92.9 ± 1.2 | 94.3 | 9.51 ± 1.11 |
| Blind+SE | 86.5 ± 22.3 | 99.3 | 13.16 ± 6.95 |

### 3. 盲上滑板（Table III）

滑板随机位置与朝向出生，且会在脚下滚动滑移；成功标准是双脚稳定站上桥钉区域 ≥ 2 s。此任务中*特权*基线自身种子敏感性极高（28.1 ± 39.1%，最佳 95.9%），DAgger 蒸馏再次失败（**8.2%**）。两个盲策略变体学齐了完整的交互式感知套路：扫动搜索、触碰板头或板尾（沿板长方向位置误差骤降）、拖动板面（偏航估计随之收敛）。盲策略达到 **88.2–89.7%**——关键在于主动搜索的完成时长可变，基于时间对齐参考轨迹的模仿方法根本无法训练这种策略。

| 策略 | 成功率 (%) 均值 ± 标准差 | 最佳 | 位姿误差 (m) 均值 ± 标准差 |
| --- | ---: | ---: | ---: |
| Privileged | 28.1 ± 39.1 | 95.9 | – |
| Distilled（DAgger） | 8.2 ± 6.3 | 18.2 | – |
| Blind-SE | 88.2 ± 1.4 | 89.3 | 0.110 ± 0.011 |
| Blind+SE | 89.7 ± 1.6 | 91.8 | 0.098 ± 0.007 |

### 4. 轻柔盲提行李箱（Table IV）

行李箱（尺寸、位姿、桌高均随机）必须找到其内凹顶部提手并提起且不失稳——中等探索力就足以推倒它。定刚度盲策略倾向于反复"敲击"箱体直到插入；更柔的 +VS 策略则沿侧面滑动直到摸到提手开口，倾倒率降低约 4–5 个百分点。盲策略成功率 **83.5–88.3%**、倾倒率 17.9–22.5%，而蒸馏学生仅 34.6% 成功率、77.4% 倾倒率（特权教师 95.5% / 5.6%）。状态估计反馈（+SE）没有稳定收益；+VS+SE 拿下最佳单种子（90.3%）与最低估计误差。

### 5. 跨任务结论

1. **从零盲训练稳定胜过蒸馏。** 蒸馏学生只会利用物体出生分布，没有学会搜索，且在完全不存在物体信息可模仿的接触前阶段直接崩溃。
2. **估计器反馈并非稳定有效。** +SE 在三项任务上的收益都小或种子敏感；短原始历史已足够支撑控制，训练早期的不准确估计反而可能带偏探索。
3. **有效接触后估计误差系统性下降**（三项任务皆然），尽管估计器精度从未被奖励——证实策略通过接触生成的编码器历史中确实可解码隐藏物体状态。

## 优势与局限

**优势。** 这是一份实验设计干净的"存在性证明"：四个质性不同的任务、一套训练配方、系统的信息消融（-IMU、-PE、±SE、±VS），以及特权/蒸馏/盲三方对比，清晰回答了"RL 为何赢 DAgger"。把柔顺 PD 跟踪残差重释为触觉通道不需要任何新硬件——每台带关节编码器的商用腿式机器人天然拥有这个传感器。"估计器作为探针"的分析把轶事（"机器人似乎摸得到球"）变成了可测量的量（0.1 s 历史即可解码位姿）。

**局限。** 该通道的空间分辨率极低：跟踪误差定义在关节上，不落在机器人表面点位，不同接触构型可能产生相似的偏转模式，精确接触定位远不如密集触觉皮肤。全部定量结果来自仿真；真机试验是定性演示，证明的是迁移可行性，尚不构成可靠性估计，且接触通道的 sim-to-real 保真度取决于 PD 动力学、摩擦与柔顺性的匹配程度。固定窗口 MLP 无法跨长时间跨度的接触累积证据，MSE 训练的估计器会把歧义信念坍缩为点估计；估计器绑定任务与训练物体族，不宣称品类级感知能力。

## 研究与工程实践启示

1. **部署端存在部分可观测性时，RL 优先于蒸馏。** 当教师需要的状态学生永远拿不到时，行为克隆只能模仿结果的*分布*（脚踩出生中心），而 epistemic forcing 下的 RL 能发现不存在于任何演示中的搜索行为。
2. **"删信息"是极廉价的设计杠杆。** 从观测中删去物体状态、保留物体感知奖励，就能把标准腿式 RL 流水线变成交互式感知学习者——无需信息增益奖励、无需辅助探索模块。
3. **编码器残差是你已经拥有的触觉通道。** 在柔顺执行器上，$q^{\text{des}} - q_t$ 携带接触载荷信息；分辨率虽低，一次有效接触后定位精度可达约 2 cm。
4. **历史动作不可省。** -PE 消融表明跟踪残差信号依赖观测中的 $a_{t-1}$，去掉它控制与可估计性同时崩溃。
5. **诊断估计器默认不要闭环。** 把状态估计喂回策略没有稳定收益；短原始历史已足够，早期噪声估计还可能损害优化。

</div>

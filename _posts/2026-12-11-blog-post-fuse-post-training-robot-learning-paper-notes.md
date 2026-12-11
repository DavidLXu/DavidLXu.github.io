---
title: "[Paper Notes] FUSE: A New Post-Training Paradigm for Robot Learning"
date: 2026-12-11
permalink: /posts/2026/12/fuse-post-training-robot-learning-paper-notes/
excerpt: "Flexion's FUSE (Flexion Unified Skill Engine) industrializes simulation-based RL post-training into a reusable skill factory powered by a custom Newton backend, generating ~300 robot-years of daily practice to unlock 91 skills across 15+ robot platforms with 98% real-world reliability and sub-10% median cross-embodiment porting time."
tags:
  - Paper Notes
  - Reinforcement Learning
  - Simulation to Real
  - Humanoid
  - Whole-Body Control
  - Manipulation
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

**FUSE (Flexion Unified Skill Engine)** frames large-scale reinforcement learning in physics simulation as the robot-learning counterpart to LLM post-training. Pre-training supplies broad priors, while RL practice in simulation produces deployment-grade reliability across physical edge cases. Flexion built FUSE as a unified production pipeline—covering real-to-sim capture, physics/scene variation, task specification, GPU-accelerated RL training, zero-shot sim-to-real transfer, and hardware evaluation—and shipped **Reflect v1.5** as the first intelligence release powered by it.

Powered by a custom RL trainer ($1.9\times$–$2.4\times$ faster updates than `rsl_rl`) and a kernel-customized **Newton** GPU physics backend ($1.7\times$–$4.8\times$ faster than Isaac Lab with PhysX), FUSE scaled from 44 robot-years of simulated practice per day in January 2026 to **326 robot-years/day** in November 2026. That throughput produced **91 unlocked skills** in 2026 (51 new skills, 40 cross-robot ports; 44 involving manipulation) across **15+ platforms** (humanoids, mobile manipulators, and fixed arms). Across 800 real-robot trials spanning 8 diverse skills, FUSE-trained policies achieved **98% overall success** (96%–100% per skill), while median porting time to a new embodiment fell below **10%** of the original build time.

## Report and reading version

**FUSE: A New Post-Training Paradigm for Robot Learning**, by the Flexion team (Flexion Robotics AG), published 3 December 2026. Primary source: [flexion.ai/news/fuse-a-new-post-training-paradigm-for-robot-learning](https://flexion.ai/news/fuse-a-new-post-training-paradigm-for-robot-learning). The report builds on the founders' earlier open-source simulation ecosystem (NVIDIA Isaac Gym, Isaac Lab, `legged_gym`, `rsl_rl`) and connects its compute-scaling results to OmniReset (arXiv:2603.15789) and AlphaNIST (arXiv:2610.13354).

## Motivation: turning RL skill building from craft into a factory

A single teleoperated demonstration records one nominal execution path, whereas reliable physical deployment demands handling combinatorial variations in mass, geometry, friction, pose, and disturbances. Picking up a box across ten values each for weight, size, friction, position, and approach angle yields $10^5 = 100{,}000$ combinations—roughly 1,700 hours of continuous teleoperation at one minute per trajectory, compared with a single parallel training batch in physics simulation.

Physical robots face hard hardware, maintenance, and wall-clock limits; simulation scales directly with GPU compute. Historically, however, sim-based RL remained an artisanal loop where an engineer manually built each task, tuned simulator parameters, diagnosed failures, and restarted from scratch. FUSE targets the surrounding workflow so that skill creation behaves like an industrial post-training line with shrinking human engineering overhead.

## Core system and training stack

### 1. Unified skill-factory pipeline

FUSE consolidates six stages into one shared infrastructure: real-to-sim capture, systematic variation generation, task/objective definition, parallel RL training, zero-shot sim-to-real deployment, and real-world evaluation. For an articulated task such as opening a door, a single recording of a person performing the task is replicated in simulation, retargeted across robot hands or bodies, and heavily augmented across scene layout, door mass, hinge stiffness, handle geometry, and approach angles. Hundreds of thousands of simulated robots then practice in parallel until the policy clears deployment reliability thresholds zero-shot.

### 2. Co-designed RL trainer and Newton physics backend

Reaching hundreds of robot-years per day required replacing bottlenecks in both policy optimization and physics simulation. Flexion built an internal policy update engine roughly twice as fast as `rsl_rl` and adopted the open-source GPU physics engine **Newton**, customizing it down to the kernel level to co-design environment physics, model architecture, and compute throughput while preserving sim-to-real accuracy.

- **Policy update speedups over `rsl_rl` (Figure 2, top):**
  - *Stateless policy* (no memory, 6.5M params): **1.9×** faster (226 ms → 122 ms per update).
  - *Stateful policy* (with memory, 20.4M params): **2.1×** faster (1,032 ms → 500 ms per update).
  - *Perceptive policy* (with vision, 8.2M params): **2.4×** faster (2,119 ms → 901 ms per update).
- **End-to-end training throughput over Isaac Lab + PhysX (Figure 2, bottom):**
  - *Rough-terrain walking* (Oli humanoid, vision policy): **1.7×** vs PhysX (stock Isaac Lab + Newton MJWarp reaches 1.4×).
  - *Tube insertion* (OpenArm, contact-rich): **3.4×** vs PhysX (Newton MJWarp: 2.4×).
  - *Ethernet plug insertion* (OpenArm, sub-millimeter fit): **4.8×** vs PhysX (Newton MJWarp: 3.0×).

### 3. Real-to-sim-to-real calibration for contact-rich fidelity

Because high simulation scores are meaningless if they fail to predict hardware outcomes, Flexion directly measures per-pose sim-to-real prediction gaps on contact-rich fixed-arm **tube insertion** (9 normal poses × 10 trials each, plus 1 unseen out-of-distribution pose):

- **Naive simulator** (no system ID, weak sensor-noise model): **98 pp** mean per-pose gap (predicted 98% success, achieved **0%** on real hardware) and **80 pp** gap on the unseen OOD pose.
- **Flexion starting point:** **12 pp** mean per-pose gap, **85%** real-robot success, and **73 pp** OOD gap.
- **After one real-to-sim-to-real loop:** mean per-pose gap dropped to **5 pp** (near measurement precision), real-robot success rose to **96%**, and the unseen-pose OOD gap narrowed from **73 pp to 4 pp**.

### 4. Embodiment-agnostic skill reuse

In FUSE, each unlocked skill leaves behind a shared training environment, reward objective, and evaluation harness decoupled from robot morphology. Porting a skill swaps only the robot asset and lets the factory run RL practice until the new body masters the task. By contrast, teleoperation trajectories remain coupled to a specific robot's kinematics, hands, and camera mounts, forcing fresh data collection whenever hardware changes.

## Empirical results and scaling trends

- **Simulation scale (Figure 1):** Monthly average daily experience grew nearly $7.5\times$ across 2026, from **44 robot-years/day** in January (42 in Feb–Mar, 71–75 in Apr–Jun) to 106 in July, 171 in August, 188 in September, 275 in October, and **326 robot-years/day** in November (roughly 2,000 simulated robot-hours per GPU hour).
- **Compute scaling to reliability (Figure 3):** Averaged over representative skills, success climbs smoothly with training compute: **25.8%** at 1 GPU hour, **71.9%** at 10 GPU hours, **96.2%** at 50 GPU hours, and **98.4%** at 100 GPU hours.
- **Real-world benchmark across 8 skills (Figure 5, 100 hardware trials each = 800 trials):** Overall real-robot success reached **98%** (all trained in simulation, zero-shot): rough terrain up/down (**100%**), box ground pickup (**99%**), door opening (**99%**), bottle table pickup (**98%**), KLT shelf stacking (**97%**), fridge opening and closing (**97%**), box opening (**96%**), and tube insertion (**96%**).
- **Skill library acceleration (Figure 6):** Cumulative unlocked skills reached **91** in 2026 (**51 new skills** + **40 cross-robot ports**): 22 from Jan–Jun, 69 added from Jul to mid-Nov, and ~30 in the final 30 days. Nearly half (**44 of 91**) involve manipulation, including screw picking/sorting, ring-on-peg assembly, medical tube insertion, towel folding, continuous box transport, and unloading a washing machine.
- **Declining engineering interventions (Figure 7):** Skills reaching their training target within **1–3 engineering interventions** rose from **6%** in Q1 (1/16) to **38%** in Q4 (14/37), and zero skills started after Q1 needed more than 100 interventions (down from 5/16 in Q1). Engineer-days per unlocked skill followed a power-law decay ($\approx 86.6\,n^{-0.885}$).
- **Cross-embodiment porting speed (Figure 8):** Every port finished faster than the original Unitree G1 build, with **median port time < 10%** of initial build time. Representative reductions include rough-terrain walking (208.3 days initial → ports in 25.9, 21.9, 11.0, and 1.5 days), loco-manipulation (98.5 days → down to 0.71 days), and door opening (20.9 days → 0.39 days). On an unseen **Unitree H2** unboxed with zero prior setup, FUSE produced flat-ground walking in **5 hours 54 minutes** (0.246 days) using **2.7% new code**, followed by rough-terrain walking two days later.

## Strengths and limitations

FUSE's clearest strength is empirical systems execution: measuring sim-to-real calibration directly in percentage-point gaps, tracking engineering interventions per skill across quarters, and validating 800 real-robot trials across locomotion, articulated interaction, and contact-rich insertion. Showing that shared task/reward/evaluation harnesses compress cross-embodiment porting by over an order of magnitude provides a compelling economic argument for simulation-first post-training over body-specific teleoperation fleets.

As an industry research release, the report also leaves significant technical gaps compared with a peer-reviewed paper. Algorithmic details behind the $2\times$ faster RL updates, exact Newton kernel modifications, reward design templates, real-to-sim asset reconstruction fidelity, perception/state-estimation assumptions on hardware, and failure analyses of the remaining 2% hardware failures are omitted. Furthermore, FUSE currently unlocks individual skills that a higher-level intelligence model (Reflect) must compose; scaling to open-ended, whole-body fine-grained manipulation and general long-horizon autonomy remains listed as future work.

## Takeaways

FUSE highlights a sharp structural shift in robot learning infrastructure: the bottleneck in simulation-based RL has moved from raw physics engines or isolated RL algorithms to **end-to-end engineering automation**—real-to-sim capture, automated domain variation, real-to-sim-to-real calibration, and embodiment-independent task definitions. Two lessons stand out for robotics teams. First, closing even a single real-to-sim-to-real identification loop can turn a brittle policy into a >95% reliable controller, especially on out-of-distribution poses (73 pp → 4 pp gap). Second, decoupling task environments from robot kinematics turns every unlocked skill into a fleet-wide asset—and the resulting hundreds of robot-years of daily RL rollouts can double as synthetic pre-training data for next-generation generalist policies.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**FUSE（Flexion Unified Skill Engine，统一技能引擎）**将物理仿真中的大规模强化学习定位为机器人学习领域的“后训练（Post-Training）”范式：预训练赋予模型广度，而仿真中的强化学习练习赋予机器人应对真实世界长尾扰动的可靠性。Flexion 将原本依赖人工逐项打磨的强化学习流程重构为端到端“技能工厂”——整合真到仿（Real-to-Sim）采集、场景与物理参数随机化、任务定义、GPU 并行 RL 训练、零样本仿到真（Sim-to-Real）部署及真机评测，并同步推出首个由 FUSE 驱动的智能模型 **Reflect v1.5**。

依托自研高速 RL 训练框架（相比 `rsl_rl` 策略更新提速 $1.9\times$–$2.4\times$）和内核级定制的开源 GPU 物理引擎 **Newton**（相比 Isaac Lab + PhysX 训练提速 $1.7\times$–$4.8\times$），FUSE 的日均仿真训练量从 2026 年 1 月的 44 机器人年提升至 11 月的 **326 机器人年/天**。2026 年内累计解锁 **91 项技能**（51 项新技能 + 40 次跨机型迁移，其中 44 项涉及操作任务），覆盖人形、移动操作臂与固定机械臂等 **15+ 种硬件平台**。在 8 项技能共计 800 次真机测试中平均成功率达到 **98%**（单项 96%–100%），且跨本体技能迁移的中位耗时低于首次开发的 **10%**。

## 报告信息

**FUSE: A New Post-Training Paradigm for Robot Learning**，作者为 Flexion 团队（Flexion Robotics AG），发布于 2026 年 12 月 3 日。原文链接：[flexion.ai/news/fuse-a-new-post-training-paradigm-for-robot-learning](https://flexion.ai/news/fuse-a-new-post-training-paradigm-for-robot-learning)。该工作延续了创始团队此前主导的 NVIDIA Isaac Gym、Isaac Lab、`legged_gym` 与 `rsl_rl` 等开源仿真生态，并与 OmniReset（arXiv:2603.15789）和 AlphaNIST（arXiv:2610.13354）的大规模仿真 RL 算力缩放结论相互呼应。

## 动机：将强化学习从手工作坊推向技能工厂

单条遥操作示教只能记录任务成功的一条特定轨迹，而真实部署必须应对重量、尺寸、摩擦系数、初始位姿与接触滑移的组合爆炸。以搬箱子为例，若重量、尺寸、摩擦、位置与接近角度各有 10 种取值，就构成 $10^5 = 100{,}000$ 种组合——按每条示教 1 分钟计算需要约 1,700 小时人工遥操作（接近一名操作员全职工作一年），而在物理仿真中只需单个并行训练批次即可覆盖。

真机练习受限于硬件数量、维护成本和物理时间流逝，而物理仿真可以直接随算力扩展。过去制约仿真 RL 规模化的核心瓶颈在于外围工程：每开发一个新技能都需要工程师手工搭建场景、调参、分析失败再重训。FUSE 的核心目标是把这套“手艺”改造成自动化生产线，持续压低单个技能的人工工程介入。

## 核心架构与训练栈

### 1. 统一技能工厂流水线

FUSE 将真到仿重建、大规模扰动生成、任务与奖励定义、并行 RL 训练、零样本仿到真迁移与真机评测整合为同一套基础设施。以开门技能为例，只需录制一段人类开门视频，工厂即可在仿真中复现场景并重定向至不同机器人构型，同时对布局、门重、铰链刚度、门把手样式及接近角度施加高强度增强，让数十万台虚拟机器人并行练习，直至策略达到零样本真机部署标准。

### 2. 协同设计的 RL 训练器与 Newton 物理后端

为了支撑每天数百机器人年的经验吞吐，团队同时重写了策略更新与物理仿真两层瓶颈。训练侧开发了速度约为 `rsl_rl` 两倍的新型学习算法；仿真侧全面转向开源 GPU 物理引擎 **Newton**，并深入到底层 CUDA/内核级进行定制，将环境物理、策略网络与算力排布联合优化，在提升吞吐的同时守住仿到真迁移精度。

- **相比 `rsl_rl` 的策略更新加速（图 2 上）：**
  - *无状态策略（Stateless，无记忆，6.5M 参数）：* 提速 **1.9×**（单次更新 226 ms → 122 ms）。
  - *有状态策略（Stateful，带记忆，20.4M 参数）：* 提速 **2.1×**（1,032 ms → 500 ms）。
  - *视觉感知策略（Perceptive，带视觉，8.2M 参数）：* 提速 **2.4×**（2,119 ms → 901 ms）。
- **相比 Isaac Lab + PhysX 的端到端训练加速（图 2 下）：**
  - *复杂地形行走（Oli 人形机器人，视觉策略）：* 提速 **1.7×**（原生 Isaac Lab + Newton MJWarp 为 1.4×）。
  - *插管装配（OpenArm，富接触任务）：* 提速 **3.4×**（Newton MJWarp 为 2.4×）。
  - *网线插头装配（OpenArm，亚毫米级精密配合）：* 提速 **4.8×**（Newton MJWarp 为 3.0×）。

### 3. 富接触任务的真到仿到真闭环校准

仿真里的 98% 成功率若无法预测真机表现就毫无意义。Flexion 在固定机械臂**插管装配（Tube insertion）**上，以相同初始位姿直接对比仿真预测成功率与真机实测成功率（9 个常规位姿各 10 次测试 + 1 个训练外 OOD 位姿）：

- **朴素仿真器**（无系统辨识、弱传感器噪声建模）：平均单姿仿真—真机差距高达 **98 个百分点（pp）**（仿真预测 98%，真机成功率 **0%**），未见位姿 OOD 差距为 **80 pp**。
- **Flexion 初始仿真配置：** 平均差距 **12 pp**，真机成功率 **85%**，未见位姿 OOD 差距 **73 pp**。
- **经过一轮 Real-to-Sim-to-Real 闭环校准后：** 平均差距收敛至 **5 pp**（接近统计测量误差上限），真机成功率跃升至 **96%**，未见位姿的 OOD 差距从 **73 pp 骤降至 4 pp**。

### 4. 与本体解耦的跨机型复用

在 FUSE 中，每个已解锁技能沉淀下来的核心资产是与具体机身解耦的训练环境、目标函数与评测体系。将技能迁移到新机器人时，只需替换机器人模型文件，由工厂重新跑通仿真练习即可。相比之下，遥操作数据强绑定于录制机型的关节结构、末端执行器与相机位姿，每更换一种硬件往往意味着重新采集数据。

## 实验结果与规模化趋势

- **日均仿真吞吐增长（图 1）：** 2026 年内月均日产出增长约 7.5 倍，从 1 月的 **44 机器人年/天**（2–3 月 42、4–6 月 71–75）攀升至 7 月 106、8 月 171、9 月 188、10 月 275，到 11 月达到 **326 机器人年/天**（按图 3 换算，每 GPU 小时约产生 2,000 机器人小时仿真经验）。
- **算力与可靠性的平滑缩放（图 3）：** 在代表性技能上取均值，策略成功率随训练算力稳步攀升：1 GPU 小时为 **25.8%**，10 GPU 小时达 **71.9%**，50 GPU 小时达 **96.2%**，100 GPU 小时达 **98.4%**。
- **8 项技能真机基准测试（图 5，每项 100 次真机实验，共 800 次）：** 所有策略均在仿真中训练并零样本上机，总体成功率 **98%**：复杂地形上下行走（**100%**）、地面箱体抓取（**99%**）、开门（**99%**）、桌面抓瓶（**98%**）、KLT 料箱货架堆叠（**97%**）、冰箱开关门（**97%**）、开箱（**96%**）以及插管装配（**96%**）。
- **技能库产出加速（图 6）：** 2026 年累计解锁 **91 项技能**（**51 项新技能** + **40 次跨机型迁移**），其中 1–6 月完成 22 项，7 月至 11 月中旬新增 69 项，最近 30 天新增约 30 项。91 项技能中有 **44 项涉及操作**，覆盖拧/分拣螺丝、套环装配、医疗插管、叠毛巾、连续箱体搬运与卸载洗衣机等任务。
- **工程介入持续下降（图 7）：** 仅需 **1–3 次人工工程介入**即可达标的技能占比从 Q1 的 **6%**（1/16）提升至 Q4 的 **38%**（14/37）；Q1 之后启动的技能无一超过 100 次介入（Q1 有 5/16 超过 100 次）。解锁单个技能所需的工程师人天呈幂律下降（拟合曲线 $\approx 86.6\,n^{-0.885}$）。
- **跨本体迁移效率（图 8）：** 所有跨机型迁移均快于最初在 Unitree G1 上的首次开发，**中位迁移耗时低于原始耗时的 10%**。典型案例包括复杂地形行走（首次 208.3 天 → 迁移 25.9 / 21.9 / 11.0 / 1.5 天）、移动操作（98.5 天 → 最快 0.71 天）与开门（20.9 天 → 0.39 天）。在 9 月首次开箱、零预先准备的 **Unitree H2** 人形机器人上，仅新增 **2.7% 代码**便在 **5 小时 54 分钟**（0.246 天）内完成平地行走训练并上机，两天后即实现复杂地形行走。

## 优势与局限

FUSE 最突出的价值在于扎实的系统工程与量化验证：直接用百分点差距度量仿到真校准效果，按季度追踪每项技能的人工介入次数，并在运动、铰接物体操作和精密插接等 8 项技能上拿出 800 次真机实测数据。通过共享环境、奖励与评测管线把跨本体迁移成本压低一个数量级，也为“以仿真后训练为核心”的路线提供了强有力的经济性论据。

作为企业技术发布报告，其在学术可复现性上仍有明显留白。相比同行评审论文，报告未披露 2 倍加速 RL 算法的具体更新规则、Newton 内核改动的实现细节、奖励函数模板、真到仿资产重建管线、真机感知与状态估计依赖，也未剖析剩余 2% 真机失败的具体归因。此外，FUSE 目前聚焦于高质量单技能生产，面向开放环境的全身精细操作与长时程组合泛化仍有赖更高层智能模型（Reflect）的统筹，属于下一阶段路线图目标。

## 启发与思考

FUSE 清晰折射出机器人仿真强化学习的主战场迁移：瓶颈正从单个物理引擎或孤立算法转向**全链路工程自动化**——包括真到仿资产捕获、自动化领域随机化、实测驱动的仿到真校准以及与本体无关的任务抽象。对机器人研发团队而言有两点直接启发：第一，哪怕仅执行一轮有针对性的 Real-to-Sim-to-Real 系统辨识闭环，就能在精密接触任务及分布外位姿上带来决定性改善（OOD 差距从 73 pp 压至 4 pp）；第二，一旦任务定义与机器人运动学解耦，每解锁一项技能都会沉淀为跨全机队复用的资产，而日均数百机器人年的仿真 RL 轨迹本身又能反哺下一代通用具身模型的预训练数据飞轮。

</div>

---
title: "[Reading Notes] Physical Alignment of Foundation Models: Beyond System 1 vs. System 2 in Robotics"
date: 2026-12-08
permalink: /posts/2026/12/physical-alignment-foundation-models-reading-notes/
excerpt: "Notes on Shuo Yang's December 2026 essay on CoRL 2026's System 1 vs. System 2 debate, defining General Physical Alignment (GPA), reframing code-as-policy as multimodal physical process supervision, and outlining three durable frontiers for roboticists."
tags:
  - Reading Notes
  - AI
  - Robotics
  - Foundation Models
  - Code-as-Policy
  - Embodied AI
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

## Introduction: The CoRL 2026 Anxiety and What Still Belongs to Roboticists

When roboticists gathered in Austin, Texas, for **CoRL 2026** in November 2026, an unusual shadow hung over the conference. Robotic manipulation had progressed slowly over five decades—roughly forty years getting industrial arms to grasp fixed parts on assembly lines, followed by ten years learning to grasp diverse materials and shapes in laboratories. Yet over the preceding three months, frontier general-purpose models from OpenAI (**GPT-6 Astra**) and Anthropic (**Claude Fable 5 / Fable 5.2**) began operating simulators directly, writing control programs, and driving physical robots. Some attendees voiced a blunt fear: foundation-model labs might solve real-time control for general-purpose robots within six to eight months.

In his December 7, 2026 X essay, [*Physical Alignment of Foundation Models*](https://x.com/ShuoYangAIR/status/2129968746865521130), **Shuo Yang** (`@ShuoYangAIR`, CTO & Co-founder of Mondo Robotics, CMU PhD, ex-Tesla and ex-DJI) pushes back against that fatalism. His core thesis is that even as robot intelligence leans more heavily on frontier-lab compute, robotics is shifting toward a foundational scientific problem—**physical alignment**—where traditional roboticists, academic labs, and hardware builders remain essential.

## 1. The Controller Architecture Debate: Will System 2 Absorb System 1?

By late 2026, deployed robotics systems had broadly converged on a three-layer control hierarchy separated by model size, training budget, and operating frequency:

| Layer | Typical Implementation | Scale & Monthly Training Cost | Operating Cadence | Functional Role |
| --- | --- | --- | --- | --- |
| **System 2** | Cloud foundation model API | 3T–10T parameters; hundreds of millions of yuan/month | Every few seconds | High-level task reasoning, language/vision/memory integration, path/plan revision |
| **System 1** | Local VLA / WAM neural network | 1B–50B parameters; ~10 million yuan/month | ~1 Hz (1–2 s horizon) | Real-time generation of joint-angle trajectories or body velocity commands |
| **System 0** | Physical model, MPC, or RL | Compact analytical or neural controller | ~50 Hz | Motor-level command synthesis and high-frequency disturbance rejection |

As you move downward from System 2 to System 0, models shrink while control frequencies rise so the robot can reject fast physical noise. For startups, System 1 (VLA/WAM) was attractive because its ~10M RMB/month training scale remained tractable compared with frontier cloud models.

The rapid leap from GPT-6 Astra to Fable 5.2 fractured that consensus at CoRL 2026, triggering hallway debates everywhere over whether System 2 would absorb System 1. Yang sharpens the debate by separating **two distinct meanings** of absorption:

1. **Direct action generation:** A general-purpose foundation model directly outputs robot actions.
2. **Controller synthesis:** A general-purpose model writes or trains a controller that runs locally on the robot, changing how controllers are authored while preserving System 1's runtime role.

At CoRL's closing ceremony on November 11 (Bass Concert Hall, UT Austin), UC Berkeley Professor **Ken Goldberg** spoke about the 1880s "aether" physicists later abandoned, **David Hilbert's** dream of a complete formal system, and **Kurt Gödel's** 1931 incompleteness theorems. The next day's packed **Agentic Robotics Workshop** spotlighted **code-as-policy**—having cloud models inspect a task and robot, build simulations, invoke classical algorithms (planning, FK, IK), verify transfer with simulators or checkers, and emit automated control programs—alongside Goldberg's group's **Graph-as-Policy**, which generates an explicit module graph before generating code. Reflecting on Goldberg's talk and the workshop led Yang to frame the deeper question beneath agentic robotics: **physical alignment**.

## 2. Physical Alignment and General Physical Alignment (GPA)

Yang anchors his definition in theoretical computer science: the 1936 **Church–Turing thesis** and its physical extension, the **physical Church–Turing thesis**, which asks whether computations performed by physical systems can be simulated by a universal computational model. Mature robots now provide concrete experimental testbeds for studying computational representations of physical processes.

To illustrate the core idea, consider picking up a glass of water while walking past a table. Performing the motion alone is shared with other primates; human intelligence also shows up in our ability to **quantify and express the same physical interaction across multiple representations**—natural language ("center of mass over right foot, hand stationary relative to the glass"), third-person sketches, physics principles (gentle acceleration to avoid spilling), and pseudocode (`if` proximity and relative velocity bounds hold, grasp; `else` adjust). Generating a long description takes much longer than executing a two-second reach, yet both encode equivalent task-relevant physics.

- **Physical Alignment:** A model's ability to describe physical object interactions across multiple modalities (language, images, code, actions) so that—given background knowledge and observations—one representation allows recovering the key task-relevant physical information in the others, enabling reproduction of the action within bounded error.
- **General Physical Alignment (GPA):** Extending this alignment to robots of arbitrary morphology—multi-rigid-body systems with arbitrary kinematic structure and arbitrary contact points.
- **Counterfactual Physical Consistency:** Matching descriptions on static cases is insufficient. Two visually identical glasses—one full of water and one empty—look nearly indistinguishable in language and RGB frames, yet require different control strategies. True GPA demands that when a physical condition changes, every representation (video prediction, simulation code, analytical prediction, and physical action) shifts consistently with measured physics. For a simple pendulum, doubling its length should produce coherent changes across a generated video, a simulation script, and the predicted oscillation period.

Yang contrasts this with NVIDIA **Jim Fan's Physical Turing Test** (returning home after a party to a tidy room and cooked dinner unable to tell whether a human or robot did it). The Physical Turing Test defines an intuitive behavioral destination; physical alignment asks what internal knowledge foundation models must hold—and preserve across language, vision, programs, and actions—to get there.

From this perspective, Yang diagnoses why recent **VLAs** (adding auxiliary heads for affordances, object poses, or depth), **WAMs** (predicting future camera features or frames), and even multi-level physical alignment efforts like NVIDIA's **Cosmos** have fallen short of their grandest claims. Under tight compute and parameter budgets, auxiliary heads provide narrow supervision: a WAM can forecast next frames from the robot's camera, yet fails to reconstruct the full interacting scene or predict novel viewpoints. Reaching stronger physical alignment requires broader cross-modal priors and richer physical supervision.

## 3. Code-as-Policy as Both Control Interface and Physical Supervision

General-purpose models already demonstrate early cross-modal alignment in other domains—for instance, generating an image directly or writing code that edits an image into the same result. In robotics, **code-as-policy** serves simultaneously as a measurement probe, an execution path, and a supervision mechanism.

Yang cites two prominent benchmarks where code-as-policy dominates leading agents:
- **[Embodied First Exam](https://www.embodied-first-exam.ai/):** Built by CMU Professor **Guanya Shi** (one of Yang's PhD advisors), covering **1,156** robot motion tasks up to highly dynamic scenarios such as humanoid soccer and aerial manipulation with a drone-mounted arm (for example, [this GR-1 RoboCasa task run](https://www.embodied-first-exam.ai/run/?r=robocasa-gr1-bottle-to-cabinet-close-i00-standard--gqk3rjh)).
- **RoboDojo:** Another recent robotics benchmark where top agents primarily execute via code-as-policy, and model rankings closely track rankings on general non-robotics benchmarks.

Critics object that agentic code-as-policy takes minutes or hours to synthesize—and in Embodied First Exam's interactive mode can even pause the simulator to debug—whereas the physical world never pauses. Yang separates **program generation time** from **program execution frequency**: as shown in [**Pixel Code Policy**](https://arxiv.org/abs/2611.40331) (released November 30, 2026), a coding agent can spend offline reasoning time discovering a clean visuomotor control program from image–action demonstrations that invokes **zero neural networks at runtime** and executes locally at high frequency. The true real-time bottleneck becomes whether the model can revise or regenerate code quickly enough when environmental shifts outrun the active program's operating envelope.

Conceptually, Yang proposes a **two-path execution model (Figure 3)**: a foundation model forms an explicit or implicit representation of a robot's finite-horizon physical interaction, then decodes either **Path A** (direct robot actions) or **Path B** (code-as-policy). Both paths should satisfy identical task goals, physical constraints, and disturbance margins without needing identical joint trajectories.

```mermaid
flowchart TD
    A["Foundation Model: Explicit / Implicit Finite-Horizon Physical Representation"] --> B["Path A: Direct Robot Actions (real-time continuous control)"]
    A --> C["Path B: Code-as-Policy (inspectable control program + local high-frequency execution)"]
    B --> D["Equivalence Check: Task Requirements, Physical Constraints & Disturbance Margins"]
    C --> D
    C --> E["Process Data Loop: Decomposition, Contact Reasoning, Sim Diagnosis, Failed Counterexamples & Revisions"]
    E --> A
```

Yang identifies **four urgent open problems** around code-as-policy:

1. **Formal verification without simulation:** Earlier work (*Code as Policies*, 2023) hit API ceilings and lacked pre-execution correctness checks; *Graph-as-Policy* enables static interface and structural checking via explicit module graphs, yet validation still relies on simulators. Under explicit physical assumptions and perception/disturbance bounds, which controller guarantees can be proved formally and composed across modules?
2. **Abstraction granularity:** Should synthesized control code call lightweight neural modules (CNNs, SAM), or strip neural networks out entirely at execution time as in *Pixel Code Policy* to maximize analyzability at the cost of reusing learned visual priors?
3. **Sim-to-real transfer:** How can synthesized policies bridge real-world physical discrepancies reliably?
4. **Process data as next-generation training supervision (the highest-leverage opportunity):** Standard behavior cloning logs only `(images, states, actions)`. Solving a task via code-as-policy records the full reasoning trace: task decomposition, geometric and contact-state judgments, algorithm selection, simulation failure diagnosis, iterative code patches, and real-world execution outcomes—including failed attempts paired with fixes as high-value counterexamples. Organizing and verifying this coupled `{language, images, physical parameters, programs, actions}` stream gives future foundation models dramatically richer physical supervision.

## 4. Three Durable Opportunities for the Robotics Community

Even without frontier-lab compute, Yang outlines three high-leverage contributions open to the wider robotics community:

1. **Traditional robotics knowledge for physical-alignment evaluation and verification:** For fifty years, roboticists have written controllers line by line in code grounded in physics. Experts in **A\***, **Kalman filtering**, **MPC**, and formal reasoning are uniquely positioned to design rigorous evaluation suites (like *Embodied First Exam*), audit the efficiency and stability of model-generated policies, and bring formal verification into code-as-policy loops.
2. **Low-GPU action experts and scale-transferable supervision science:** As open-source backbones gain stronger physical alignment, industry teams and universities can post-train compact **action experts** supervised on rollouts executed from code-as-policy—potentially outperforming direct backbone control on execution efficiency, success rate, and task-specific robustness. Equally important, training discoveries made on a **5B-parameter** lab model (for example, supervision over contact states, task progress, or physical constraints) retain lasting scientific value whenever they transfer across model scales and architectures.
3. **Hardware innovation and physical craftsmanship:** Outside basic wheeled dual-arm platforms, robot morphology remains far from converged—from dexterous hands and bipedal humanoids to wheeled-legged systems like Mondo's **Beni** gaining an arm or extended neck. General physical alignment requires real deployment data across genuinely diverse hardware. Yang highlights **Qiayuan Liao**, author of the CoRL 2026 Best Paper **Supermimic**, who built motors and mobile robots as an undergraduate and created the **Berkeley Humanoid** during his PhD. Feeling a motor hum in your palm or tracing uneven components on a circuit board remains irreplaceably human work—and essential fuel for embodied intelligence.

Yang closes with an interactive prompt inviting readers to study his essay alongside the source code of **Supermimic** and **Embodied First Exam** to derive concrete code-as-policy and physical-alignment research directions.

## 5. Blogger's Reflections: Physical Alignment, Process Data, and Embodied AI Research

*The observations in this section are my own interpretation connecting Shuo Yang's essay to embodied AI, post-training, and robotics systems research, separate from claims made in the original article.*

1. **Reframing the VLA vs. Agentic Robotics fight as a dual-representation problem is unusually productive.** Much of the 2026 robotics discourse treats end-to-end VLAs and agentic code-as-policy as zero-sum rivals. Yang's Path A / Path B framing treats them as two decoders of the same physical state representation—mirroring how strong coding and math reasoning models unify direct intuition (System 1) with verifiable symbolic programs (System 2) through distillation and execution feedback.
2. **"Code-as-policy process traces" look like the embodied analogue of verifiable RL reasoning traces.** In LLM post-training, breakthroughs accelerated once labs captured structured intermediate steps (search, tool output, error diagnosis, self-correction) instead of final answers alone. Recording why a controller failed in contact, how parameters or state machines were patched, and whether the patch survived sim-to-real transfer creates an inspectable, verifiable reasoning corpus that raw teleoperation trajectories lack.
3. **Counterfactual physical consistency exposes a blind spot in current video/world-model evaluations.** The full-vs.-empty glass and doubled-pendulum thought experiments cut straight to a major weakness in visual prediction benchmarks: pixel fidelity rewards surface plausibility, whereas robotic control lives on hidden inertial, mass, friction, and contact parameters. Evaluation suites that perturb latent physical parameters while holding appearance nearly constant could become a decisive benchmark for true physical alignment.

## Further Reading

- Shuo Yang, [*Physical Alignment of Foundation Models*](https://x.com/ShuoYangAIR/status/2129968746865521130) (X Article, December 7, 2026)
- [*Pixel Code Policy: Discovering Simple Visuomotor Programs from Demonstrations*](https://arxiv.org/abs/2611.40331) (`arXiv:2611.40331`, November 30, 2026)
- [Embodied First Exam](https://www.embodied-first-exam.ai/) (CMU, 1,156-task evaluation suite; [example GR-1 RoboCasa run cited in the article](https://www.embodied-first-exam.ai/run/?r=robocasa-gr1-bottle-to-cabinet-close-i00-standard--gqk3rjh))

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持 **English / 中文** 切换，可通过顶部导航栏的语言按钮切换。

## 引言：CoRL 2026 的焦虑，以及机器人研究者还能做什么

2026 年 11 月，全球机器人研究者齐聚美国得州奥斯汀参加 **CoRL 2026**，但会议尚未开幕便笼罩在一层罕见的焦虑之中。过去五十年，机器人的物体操作能力进展缓慢——前四十年才让工业机械臂在产线上稳定抓取固定位姿与形状的工件，后十年才逐步攻克实验室里多材质、多形状物体的抓取。然而就在会议前的短短三个月里，原本聚焦语言与视频生成的通用大模型公司 OpenAI（**GPT-6 Astra**）和 Anthropic（**Claude Fable 5 / Fable 5.2**）接连展现出新的涌现能力：直接操作仿真器、编写控制程序，进而控制真实机器人。会场上甚至流传着悲观预测：“通用基础模型公司将在六到八个月内解决通用机器人的实时控制。”

在 2026 年 12 月 7 日发表的 X 长文 [*Physical Alignment of Foundation Models*](https://x.com/ShuoYangAIR/status/2129968746865521130) 中，Mondo Robotics 联合创始人兼 CTO **杨硕（Shuo Yang**，`@ShuoYangAIR`，CMU 博士，前 Tesla / DJI）为同行提出了一份冷静而振奋的反驳。文章的核心判断是：即便机器人智能越来越依赖大厂算力，整个领域正在浮现一个更基础的科学问题——**物理对齐（Physical Alignment）**，传统机器人学者、高校实验室与硬件工程师在这一时代依然拥有广阔的贡献空间。

## 1. 控制器架构之争：System 2 会吸收 System 1 吗？

截至 2026 年 11 月，许多已部署机器人系统在控制分层上达成了共识，各层在模型规模、训练成本与运行频率上清晰区分：

| 层级 | 主流实现方式 | 规模与月度训练成本 | 运行频率 | 核心职责 |
| --- | --- | --- | --- | --- |
| **System 2** | 云端基础模型 API | 3T–10T 参数；数亿元/月 | 每数秒调用一次 | 融合语言、图像与记忆进行高层规划与路径修正 |
| **System 1** | 本地 VLA / WAM 神经网络 | 1B–50B 参数；约千万元/月 | 约 1 Hz（输出未来 1–2 秒指令） | 实时生成关节参考轨迹或本体速度指令 |
| **System 0** | 物理模型、MPC 或 RL | 紧凑解析模型或小型网络 | 约 50 Hz | 将上层指令转化为电机控制量，抑制高频噪声与扰动 |

沿控制链条向下，模型逐渐变小而运行频率逐步提高，从而有效抵抗高频物理扰动。对于创业公司而言，System 1（VLA/WAM）曾是最具可及性的切入点——约千万元级别的月度训练投入远低于云端万亿级模型。

然而 GPT-6 Astra 到 Fable 5.2 的跃升打破了这份平静，CoRL 2026 会场随处可见关于“System 2 是否会吸收 System 1”的激烈争论。杨硕敏锐地指出，“吸收”其实包含**两种截然不同的含义**：

1. **直接生成动作：** 通用大模型直接输出机器人底层动作。
2. **生成或训练本地控制器：** 通用大模型负责编写或训练运行在机器人本地的控制器。这改变了控制器的开发范式，却并未消除 System 1 在运行时所承担的功能角色。

11 月 11 日下午的 CoRL 闭幕式上（UT Austin 巴斯音乐厅），UC Berkeley 教授 **Ken Goldberg** 出人意料地从 1880 年代最终被证伪的“以太”讲起，谈到 **希尔伯特（David Hilbert）** 建立数学形式化公理体系的宏愿，以及 **哥德尔（Kurt Gödel）** 1931 年揭示形式证明边界的不完备定理。次日爆满的 **Agentic Robotics Workshop** 聚焦 **code-as-policy**——让云端模型分析任务与机器人特性、搭建仿真、结合规划与正/逆运动学等传统算法，并借助仿真器或静态检查工具验证可迁移性，最终生成自动化控制程序；Goldberg 团队也在会上展示了 **Graph-as-Policy**，先由语言模型生成显式模块图结构再生成代码。结合 Goldberg 的闭幕演讲与这场研讨会，杨硕提炼出 agentic robotics 背后更本质的科学议题：**物理对齐**。

## 2. 物理对齐与通用物理对齐（GPA）

杨硕把这一概念的理论源头追溯到 1936 年的 **丘奇-图灵论题（Church–Turing thesis）** 及其物理延伸——**物理丘奇-图灵论题**（物理系统执行的计算能否被通用计算模型模拟）。如今多样化机器人系统的成熟，为研究“物理过程的计算表征”提供了具体实验载体。

用一个日常例子即可理解核心含义：人可以边走过桌子边不停步地拿起一杯水。其他灵长类同样能完成这个动作，因此“会做动作”本身并不构成人类智能的全部；人类智能还体现在能**用多种等价方式量化和描述这一物理过程**——自然语言（“拿起杯子时重心在右脚上方，手相对杯子静止”）、第三视角草图、物理原理（控制手部平缓加速以免洒水），以及伪代码（若距离与相对速度满足阈值则抓取，否则调整位姿与速度）。完整写下描述远比两秒钟的动作耗时，但这不影响它们在任务语义上的等价性。

- **物理对齐（Physical Alignment）：** 模型以多种方式（语言、图像、代码、动作）描述物理空间中的物体交互，并令这些描述彼此“对齐”——在给定必要背景知识与观测的前提下，任一种描述都能恢复出其他描述中包含的关键任务物理信息，并让他人或机器人以有限误差复现满足要求的动作。
- **通用物理对齐（General Physical Alignment, GPA）：** 当这种对齐能力适用于任意构型的机器人（本质上是任意结构、任意接触点数量的多刚体系统）时，即构成通用物理对齐。
- **反事实物理一致性检验：** 仅仅让静态描述看起来一致远远不够。桌面上两个外观完全相同的玻璃杯，一个装满水、一个空着，它们的语言描述、视觉画面乃至控制程序外壳都高度相似，抓握控制策略却截然不同。真正的 GPA 必须在真实的机器人-物理世界交互中验证：当某个物理条件改变时，模型在获得必要观测后，其语言、图像、代码与动作应当遵循物理规律产生一致变化。例如单摆摆长加倍时，模型生成的视频、仿真程序以及周期预测应当同时给出物理自洽的变化。

杨硕将这一概念与英伟达 **Jim Fan** 提出的 **物理图灵测试（Physical Turing Test）** 做了对照（周末派对后回家，房间已收拾整齐、晚餐摆在桌上，却分不清是人还是机器人所为）。物理图灵测试刻画了通用机器人的直观终点，物理对齐则追问：基础模型需要掌握怎样的内部知识，并如何在语言、图像、程序与动作之间保持这些知识的一致性，才能一步步逼近那个终点。

从物理对齐的视角回看过去两年的机器人基础模型，许多 **VLA** 尝试在骨干网络外挂 affordance、物体位姿或深度解码头，2026 年初备受关注的 **WAM** 强调预测未来视觉特征或图像帧，英伟达 **Cosmos** 也显式强调多层级的物理对齐。杨硕认为，VLA 与 WAM 之所以尚未兑现最初的宏大承诺，根源在于**物理对齐仍不够充分**：受限于算力与模型规模，外挂解码头提供的监督过于狭窄——例如 WAM 虽能预测机器人相机下一帧画面，却无法完整重建交互场景，也难以预测任意新视角下的未来观测。真正强大的物理对齐需要更强的监督信号，以及更广泛的语言、视觉与交互先验。

## 3. Code-as-Policy：既是控制接口，更是物理监督

通用基础模型在其他领域已展现出跨表征对齐能力（如直接生成图像，或编写图像编辑代码得到同一画面）。在机器人领域，**code-as-policy** 同时承担了评测探针、执行路径与训练监督三重角色。

文章举了两个领先 Agent 普遍依赖 code-as-policy 的最新基准：
- **[Embodied First Exam](https://www.embodied-first-exam.ai/)：** 由杨硕的博士导师之一、CMU **史冠亚（Guanya Shi）** 教授团队构建，涵盖 **1,156** 项由易到难的机器人运动任务，包括人形踢足球、无人机机械臂空中操作等高动态场景（文中链接了一个 [GR-1 RoboCasa 实际运行任务示例](https://www.embodied-first-exam.ai/run/?r=robocasa-gr1-bottle-to-cabinet-close-i00-standard--gqk3rjh)）。
- **RoboDojo：** 近期机器人基准中头部 Agent 同样主打 code-as-policy，且各模型在机器人任务上的排名与它们在通用领域基准上的强弱顺序高度一致。

批评者常指出，code-as-policy 往往需要数分钟甚至数小时思考推理（Embodied First Exam 甚至提供暂停仿真、根据中间结果改代码的模式），而现实世界无法暂停。杨硕区分了**“生成控制程序”与“执行控制程序”**两件事：2026 年 11 月 30 日发布的 [**Pixel Code Policy**](https://arxiv.org/abs/2611.40331) 已经证明，给定图像与机器人运动演示，编程 Agent 可以离线花时间生成**运行时完全不调用神经网络**、却能在机器人本地高频运行的控制代码。真正的实时性问题因此转化为：当环境变化超出既有程序的处理边界时，模型能否足够快地修改或重新生成程序。

在此基础上，杨硕给出了 **双路径架构（原文 Figure 3）**：通用模型对机器人在有限时间窗口内的物理交互形成显式或隐式表征，随后既可直接解码出机器人动作（**Path A**），也可以通过 code-as-policy 描述整个交互过程（**Path B**）。两条路径无需输出完全一致的关节轨迹，但必须在任务目标、关键物理约束以及指定扰动范围内表现出等价的物理行为。

```mermaid
flowchart TD
    A["基础模型：有限时域内机器人-物理世界交互的显式/隐式表征"] --> B["Path A：直接生成机器人动作（实时连续控制）"]
    A --> C["Path B：Code-as-Policy（可检查控制程序 + 本地高频执行）"]
    B --> D["物理等价性检验：任务目标、关键物理约束与扰动边界"]
    C --> D
    C --> E["过程数据闭环：任务拆解、接触判断、仿真排错、失败反例与代码修正"]
    E --> A
```

围绕 code-as-policy，杨硕列出了 **四个亟待攻克的开放问题**：

1. **脱离仿真的形式化验证：** 早在 2023 年的 *Code as Policies* 就受限于感知/控制 API 且无法在执行前判断正确性；*Graph-as-Policy* 借助显式接口与数据依赖图提供了一定静态结构检查，但仍依赖仿真验证。在显式物理假设、感知误差与扰动边界下，哪些控制器性质能够不靠仿真直接形式化证明？不同模块的保证又该如何组合？
2. **代码抽象层级：** 生成的控制代码应否包含轻量神经网络（如 CNN）或调用 SAM 等视觉模型，还是像 *Pixel Code Policy* 那样在执行期彻底去掉神经网络，以换取极致可分析性？
3. **跨越 Sim-to-Real 鸿沟：** 如何确保仿真验证通过的 code-as-policy 稳定迁移到真实物理世界？
4. **把解题过程数据转化为下一代基础模型的训练数据（最具价值的研究机遇）：** 传统行为克隆只采集“图像—状态—动作”；而通用模型用 code-as-policy 解题时会产出大量可记录、可检查的中间过程——任务如何分解、几何与接触状态如何判断、选用何种控制算法、如何通过仿真定位失败原因并迭代改写代码。将这些过程、最终程序、真机执行结果，连同失败代码与修正轨迹（宝贵的反例）组织并校验为耦合的 `{语言、图像、物理参数、程序、动作}` 多重监督，将成为提升基础模型物理对齐能力的新燃料。

## 4. 机器人社区仍握在手里的三大机遇

即便不在 OpenAI 或 Anthropic 工作、没有万卡集群，杨硕认为整个机器人社区仍有三个含金量极高的主战场：

1. **用五十年传统机器人积累做评测与形式化验证：** 在传统机器人学者眼里，“code-as-policy”甚至有些俏皮——过去五十年，哪一个机器人控制器不是一行行代码写出来的？熟悉 **A\***、**卡尔曼滤波**、**MPC** 与形式化推理的研究者，天然擅长构建类似 *Embodied First Exam* 的高质量评测集、评估模型生成代码的效率与稳定性，并把形式化证明引入控制器生成。
2. **低算力 Action Expert 后训练与可跨尺度迁移的监督科学：** 随着开源骨干模型的物理对齐能力不断增强，产业界与高校只需针对特定机器人与任务微调一个 **action expert**（其训练数据可直接来自 code-as-policy 在仿真或真机上的执行轨迹），在执行效率、成功率与鲁棒性上就有机会超越骨干模型直接控制。更重要的是，高校在 **5B 参数**小模型上探索出的监督方法（如围绕接触状态、任务进度或物理约束的监督），只要能证明可跨模型规模与架构迁移，其科学价值就不会因下一代更大模型出现而归零。
3. **机器人硬件创新与手工打磨比以往更重要：** 除基础的轮式双臂外，从灵巧手到双足人形，最优机器人形态远未收敛——即使是像 Mondo 的 **Beni** 这样的双轮足机器人，也可以加上机械臂或更长的脖子以拓展交互方式。通用物理对齐需要基础模型接触来自更多样硬件的真实部署数据。杨硕特别提到 CoRL 2026 最佳论文 **Supermimic** 的作者 **廖恰源（Qiayuan Liao）**——本科时就从电机起步做移动机器人竞赛、博士期间打造出 **Berkeley Humanoid**。把运转的电机捧在掌心感受细微震动、用指尖拂过电路板上高低错落的元器件，这些切身体验是 AI 永远无法夺走的，也是推动物理对齐不可或缺的源头活水。

文末杨硕还留了一段给读者的 AI 科研提示词：鼓励以 UC Berkeley 机器人博士生视角，结合本文以及 **Supermimic** 与 **Embodied First Exam** 的源码，深入调研 code-as-policy 与物理对齐并提出可行研究课题。

## 5. 博主思考：物理对齐、过程数据与具身智能研究

*以下内容为博主结合具身智能、后训练与机器人系统工程所做的延伸解读，属于个人观点，独立于原文作者的论述。*

1. **把“端到端 VLA vs. Agentic 代码生成”改写为同一表征的双路径解码，思路非常清晰。** 2026 年的机器人争论很容易陷入非此即彼的路线站队；原文的 Path A / Path B 把实时连续控制与显式控制程序统一在“有限时域物理表征”之下，这与大语言模型在数学与编程领域通过执行反馈把可验证符号推理蒸馏进直觉策略的演进逻辑高度同构。
2. **Code-as-policy 的“过程数据”本质上是具身领域的可验证推理轨迹。** LLM 后训练的跃迁很大程度上得益于引入了带工具反馈、错因定位和自我修正的完整思维链，而不只是最终答案。在机器人里，单靠遥操作只能拿到“怎么做对了”；记录一次次接触失败、参数调优、状态机重构以及 sim-to-real 修正的全过程，才可能沉淀出真正教模型理解物理规律的高密度监督。
3. **反事实物理一致性直指当前世界模型评测的盲区。** “满杯 vs. 空杯”与“加倍单摆长度”两个例子点出了视觉世界模型的一大隐患：像素级预测指标偏爱表面合理，而机器人操作成败往往系于质量、惯量、摩擦和接触约束这些隐变量。构造外观几乎一致、隐物理参数系统变化的反事实评测集，很可能比堆叠画面逼真度更能检验模型的真实物理对齐水平。

## 延伸阅读

- Shuo Yang，[*Physical Alignment of Foundation Models*](https://x.com/ShuoYangAIR/status/2129968746865521130)（X 长文，2026 年 12 月 7 日）
- [*Pixel Code Policy: Discovering Simple Visuomotor Programs from Demonstrations*](https://arxiv.org/abs/2611.40331)（`arXiv:2611.40331`，2026 年 11 月 30 日）
- [Embodied First Exam](https://www.embodied-first-exam.ai/)（CMU 1,156 任务机器人评测集；[文中引用的 GR-1 RoboCasa 运行示例](https://www.embodied-first-exam.ai/run/?r=robocasa-gr1-bottle-to-cabinet-close-i00-standard--gqk3rjh)）

</div>

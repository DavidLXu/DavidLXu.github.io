---
title: "[Paper Notes] GrimoDex: How Far Can Robot-Use Agents Reach in Cross-Embodiment Dexterous Manipulation?"
title_zh: "[论文笔记] GrimoDex 换一双灵巧手，哪些抓取经验还能用？"
date: 2026-12-20
permalink: /posts/2026/12/grimodex-paper-notes/
excerpt: "GrimoDex uses hand geometry, tactile feedback and reusable motion primitives to write standalone controllers. Across 26 simulated Bench2Dex tasks and 12 arm–hand configurations, the programs achieved 80.3% success."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Bimanual Manipulation
  - Cross-Embodiment
  - Assembly
  - Code as Policies
  - Motion Planning
  - Tactile Sensing
  - Proprioception
  - RGB-D
  - Language Instructions
  - Simulation
---

<div data-lang="en" markdown="1">

Wenhui Huang, Tianyu Li, Yuman Gao, Daoyuan Zhu and Jianfei Yang · [arXiv, December 2026](https://arxiv.org/abs/2612.28344) · [PDF](https://arxiv.org/pdf/2612.28344) · [Project](https://oscarhuangwind.github.io/GrimoDex/)

**What carries over when the hand changes?** GrimoDex can reuse a rule like “stop lowering the can when joint deflection indicates contact.” It still has to work out which fingers can support the can and how their joints respond under load. Coding agents explore those choices in simulation and write a controller for each task. The frozen programs achieved **80.3% success** on Bench2Dex without calling a language model during execution.

## The puzzle piece that needed a free hand

For roughly 250 attempts across three sessions, the agents failed to assemble a jigsaw. They tried inserting pieces from above and moving them sideways. In all four lateral attempts the authors inspected, the hand dragged the piece while pinching it. One potentially decisive variable had stayed fixed across both strategies. **When should the fingers let go?**

A hint drawn from a public demonstration video suggested setting the piece down, releasing it and pushing with the fingertips. Now the table carried the weight. The hand could slide one edge into place, but a push that closed one seam could leave a perpendicular seam open. The agent changed the order of assembly. It joined two pieces into a row first, then slid the whole row along parallel seams.

Development success rose from 4.5% in session five to 46.2% in session six with the row strategy. The final policy reached 52.5% on the official jigsaw evaluation. Figure 6 makes the distinction worth remembering. The hint suggested letting go. The agent worked out the assembly order.

## How a trial becomes reusable code

**Start with the hand.** An offline script reads the robot description (URDF) and collision geometry to find opposing finger pairs, reachable spans and tactile pad locations. Standardized grasps on test objects reveal how joints deflect as a load shifts. A new hand goes through this process again. The explorer can then ask where the fingertips would land in a proposed posture before moving any joints.

**Check the intended contact.** For the puzzle, the thumb opposed the ring and little fingers. Both fingertips could trigger their sensors by pressing down on the top face. The controller recovered fingertip heights from joint positions and rejected a grasp if those fingers ended too high to be on the side. The same touch signal can mean a successful pinch or a failed approach. Geometry tells the controller which interpretation fits.

**Save the decision rule.** While placing cans, the agents learned to detect contact from the difference between commanded and measured joint positions. A developer agent added a stopping condition to the shared motion primitive. Six later tasks on five hand models reused it. The shared handbook records when a technique is useful. Each frozen controller must contain the checks it needs because it cannot consult the handbook at runtime.

At the start of each episode, the program aligns depth observations with the robot surface to locate the cameras, fits the tabletop and estimates object geometry. It can still respond to touch and joint motion. Freezing fixes the code and thresholds while leaving the feedback loop active.

## What the experiments establish

Bench2Dex assigns 26 bimanual tasks across 12 arm–hand configurations. Each task gets 50 trials with unseen assets in each of four conditions, for 5,200 trials overall. Table 1 reports the following success rates.

| Method | No perturbation | Geometry | Appearance and camera | Combined | Overall |
|:--|--:|--:|--:|--:|--:|
| PyRUA-Dex | 60.8% | 62.1% | 58.0% | 61.5% | 60.6% |
| TouchWAM-preview | 72.0% | 64.1% | 69.5% | 71.8% | 69.3% |
| GrimoDex | 79.5% | 80.0% | 82.1% | 79.8% | **80.3%** |

GrimoDex led TouchWAM-preview by 11 percentage points overall. Its efficiency on successful runs was lower (0.904 vs. 0.954). The small spread across conditions is consistent with recalibrating the scene each episode, though the comparison does not isolate the effect of calibration.

Figure 4 asks narrower questions using **64 matched development episodes per comparison**. On the citrus plate task, providing the physical layer raised successes from 27 to 63. On the hammer task, the handle bore against surfaces outside the tactile pads. Joint deflections suggested that the thumb was carrying most of the weight. Reshaping the grip so the hooked ring finger shared the load raised successes from 1 to 44. On the puzzle, holding through insertion yielded 0 successes, while releasing and pushing yielded 23.

## What I would carry into the next experiment

I would log which contacts a policy keeps throughout every attempt. If all variants keep the same pinch, changing the approach angle a hundred times still leaves the release strategy unexplored. The puzzle suggests a useful prompt for the next trial. **Which surface could take over the load, and what motion would that free the hand to make?**

The cost of finding these programs matters. The authors report about 12.3 billion explorer tokens across 26 tasks, roughly $7,600 at API list prices. The system used no Bench2Dex demonstration data, yet the puzzle benefited from outside guidance during development. The results measure what task-specific programs can achieve after exploration in simulation. Transfer to real hardware and immediate deployment on an unfamiliar hand remain open questions.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

Wenhui Huang、Tianyu Li、Yuman Gao、Daoyuan Zhu、Jianfei Yang · [arXiv，2026 年 12 月](https://arxiv.org/abs/2612.28344) · [论文 PDF](https://arxiv.org/pdf/2612.28344) · [项目主页](https://oscarhuangwind.github.io/GrimoDex/)

**换一双手，哪些经验还能用？** 放下罐头时，可以根据手指受力的变化判断罐底是否已经碰到桌面。这条经验能复用。至于哪几根手指托得住罐头、承重时关节会偏转多少，换手后还得重新摸清。GrimoDex 让编程智能体在仿真里反复试验，为各项任务写出控制程序。程序定稿后，执行时无需调用语言模型，在 Bench2Dex 上的平均成功率达到 **80.3%**。

## 拼图卡了约 250 次，手指一直没松开

前三轮探索里，智能体试了约 250 次，一次也没拼成。它试过从上方把拼块嵌进去，也试过沿桌面横推。作者回看了四次横向移动的尝试，发现每一次手指都捏着拼块在桌上拖。看起来换了好几种走法，却有一个决定始终没变。**手指该在什么时候松开？**

一段公开演示视频给了研究者一个提示，让智能体把拼块放到桌上，松手，再用指尖推。桌面接过了拼块的重量，手指沿着一个方向推，就能让一条拼缝咬合。可要是两条拼缝互相垂直，推好一边，另一边往往还卡着。智能体于是调整了拼装顺序，先把两块拼成一排，再沿着彼此平行的拼缝把整排推入。

采用整排推入的策略后，开发阶段的成功率从第五轮的 4.5% 升到第六轮的 46.2%。最终程序在正式拼图测试中达到 52.5%。论文图 6 把这两步突破分得很清楚。外部提示给出了“松手再推”的思路，智能体自己找到了先拼成排的顺序。

## 一次试验怎样变成另一双手能用的代码

**先摸清这双手的能力。** 离线脚本读取机器人描述文件（URDF）和碰撞几何，算出哪些手指能相对捏合、能张开多宽、触觉传感器覆盖了哪里。接着用一组标准物体验证抓法，记录负载变化时关节怎样偏转。换手后要重做这一步。有了这些信息，智能体可以在动手前先算出候选姿态下各个指尖的落点。

**再判断手指碰对了地方没有。** 抓拼块时，拇指要和无名指、小指从两侧夹住拼块。后两根手指如果压在拼块顶面，触觉传感器同样会有读数。程序于是根据实际关节位置反算指尖高度。指尖停得太高，够不到侧面，这次抓取就判为失败。触觉回答“碰到了吗”，运动学帮忙判断“碰到的是哪一面”。

**把判断写进可复用的动作里。** 摆放罐头时，智能体发现，比较关节的指令位置与实际位置，就能察觉物体落到桌面时的受力变化。负责实现的智能体把这个停止条件加入通用运动模块。后来有 5 种手型、6 项任务用到了它。共享手册记录何时适合用这条经验，最终程序则必须把执行所需的判断写进代码，运行时无法再翻手册。

每轮开始，程序都会把深度观测与机器人表面配准，估计相机位姿，再拟合桌面、估计物体的位置和尺寸。代码和阈值虽然已经固定，执行过程中仍会根据触觉和关节反馈调整动作。

## 80.3% 是怎样测出来的

Bench2Dex 的 26 项双手任务分布在 12 种机械臂与灵巧手组合上。每项任务在四种条件下各测试 50 次，使用此前未见的测试资产，共计 5,200 次。下表摘自论文表 1，数值均为任务成功率。

| 方法 | 无扰动 | 几何扰动 | 外观与相机扰动 | 综合扰动 | 平均 |
|:--|--:|--:|--:|--:|--:|
| PyRUA-Dex | 60.8% | 62.1% | 58.0% | 61.5% | 60.6% |
| TouchWAM-preview | 72.0% | 64.1% | 69.5% | 71.8% | 69.3% |
| GrimoDex | 79.5% | 80.0% | 82.1% | 79.8% | **80.3%** |

GrimoDex 的平均成功率比 TouchWAM-preview 高 11 个百分点，但在成功回合中的动作效率较低（0.904 对 0.954）。四种条件下成功率相近，可能与每轮重新估计场景有关。仅凭这组对比，还无法单独确定重新标定的贡献。

论文图 4 则用**每组相同的 64 个开发回合**，分别检验具体改动。柑橘装盘任务加上物理层后，成功次数从 27 次增至 63 次。握锤时，锤柄压在指尖触觉传感器覆盖范围之外，研究者从关节偏转推断出拇指承担了大部分重量。调整抓取姿态，让弯钩状的无名指分担重量，成功次数从 1 次增至 44 次。拼图时一直捏着插入，64 次全失败，放下再推则成功了 23 次。

## 下一次实验，我会多记一个变量

我会把每次尝试中始终保留的接触关系记下来。如果手指一直夹着拼块，哪怕换一百个接近角度，也没试过松手之后能做什么。下一轮探索时，可以直接问一句，**哪个表面能替手承重？腾出手以后，又能多做哪个动作？**

找到这批程序的代价也值得算进去。作者报告，26 项任务的探索共消耗约 123 亿个 token，按 API 标价折合约 7,600 美元。系统没有使用 Bench2Dex 提供的示范数据，拼图任务在开发时仍受益于外部提示。这里测到的是针对各项任务充分探索后，程序在仿真中的表现。换上陌生的手能否立即执行、到了真机上还能保留多少成功率，仍有待验证。

</div>

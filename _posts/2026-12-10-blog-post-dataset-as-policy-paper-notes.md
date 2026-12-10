---
title: "[Paper Notes] Dataset as Policy: Generalizing Dexterity through Agentic Composition"
date: 2026-12-10
permalink: /posts/2026/12/dataset-as-policy-paper-notes/
excerpt: "Dataset as Policy turns a teleoperation dataset into a reusable graph of contact snippets, then lets a coding agent adapt and compose those snippets with vision, touch, and task code. On a real dexterous robot it reaches 80% success across unseen bottles, flashing-light pick-and-place, and an eight-stage task, while its verified runs bootstrap a faster VLA policy."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Contact-Rich Manipulation
  - Coding Agents
  - Imitation Learning
  - Tactile Sensing
  - Robotics
---

<div data-lang="en" markdown="1">

## TL;DR

**Dataset as Policy (DaP)** treats a teleoperation dataset as a library of reusable contact motions. It segments demonstrations whenever hand–object contact changes, stores grasp, manipulation, and release segments as **contact snippets**, and links snippets whose hand states are compatible. For a new instruction, a coding agent plans a path through this graph, adapts each snippet to a new object with stereo vision and fingertip touch, and writes the missing wrist motions and recovery logic.

On a Sharpa dexterous robot, DaP transfers skills to three unseen bottles, pick-and-place under flashing colored light, and an eight-stage salt-and-cleaning task absent from the dataset. It succeeds in **40 of 50 trials (80%)**, compared with **18%** for a coding agent without contact snippets and **0%** for a VLA model fine-tuned on the same 59-task dataset. Fifty verified DaP executions also become demonstrations that train a VLA model to solve a new task in **9/10 trials**, faster than DaP itself.

## Paper and reading version

**Dataset as Policy: Generalizing Dexterity through Agentic Composition**, by Jingliang Li\*, Daoyuan Zhu\*, Jindou Jia\*, Jiahua Dong, Tuo An, Yuxuan Hu, Yuman Gao†, and Jianfei Yang†. The paper is arXiv:2612.14378v1, submitted 9 December 2026. The authors use the public **SharpaDex v1.0** dataset and provide a project page at [jingliangli.com/DaP](https://jingliangli.com/DaP/).

## Motivation: preserve contact skill while changing the task

Imitation learning gives multi-fingered hands precise motions, yet those motions remain tied to the objects, scenes, and task sequences present in the demonstrations. A new bottle or a new sequence can require more teleoperation and policy training. Code-as-policy agents can follow new instructions without robot data, but they must explore a 22-DoF hand and discover narrow, contact-rich motions from scratch.

DaP assigns these two roles to different sources. The dataset supplies reliable finger–object interaction. The coding agent supplies task-level composition, object-specific placement, missing motions, and recovery after failures. This separation lets a demonstrated grasp be reused on another object and lets snippets from different tasks form a new long-horizon program.

## Core method

### 1. Build a graph of contact snippets

Each hand state is either empty, $h=\emptyset$, or an object class and the fingertips holding it, $h=(c,K)$. A snippet is represented as

$$
p_i=(\tau_i,h_i^{\mathrm{in}},h_i^{\mathrm{out}}),
$$

where $\tau_i$ contains wrist poses, 22-DoF joint commands, and fingertip forces. Two snippets are connected when the output state of one is compatible with the input state of the next. Compatibility requires both hands to be empty or to hold the same object class. The exact fingertip sets may differ, which permits a grasp to transition into another manipulation pattern.

The public SharpaDex v1.0 corpus contains **28,993 demonstrations**, **59 tasks**, and **300 hours** of bimanual teleoperation. Contact-based segmentation produces **56,904 grasp**, **99,320 manipulation**, and **55,423 release** snippets.

### 2. Segment at force events

DaP detects contact changes from recorded fingertip forces using a 1 N threshold. A grasp starts with hand preshaping and ends at a stable contacted posture. A release covers the opening phase. Subtask annotations divide the interval between them into manipulation snippets. The approach motion before contact is excluded because it depends on the new scene and can be planned online.

This representation keeps the contact-rich part of a skill while removing the scene-specific path to the object. A snippet therefore behaves like a callable motion unit with a clear input and output hand state.

### 3. Adapt the snippet to a new object

DaP uses a contact frame whose origin is the centroid of the contacting fingertips. Stereo vision fits a simple shape to the target and estimates the object pose and size. The agent chooses a contact placement, such as a bottle-cap rim, and transforms the demonstrated wrist trajectory into the new object frame:

$$
{}^{b}T_{w,\mathrm{cmd}}(t)={}^b_oT\;{}^o_cT\;{}^c_wT(t).
$$

The fingers then adapt through touch. Each contacting finger scales its demonstrated closing motion. Bisection and bounded updates continue until every fingertip reaches a minimum force and the tactile deformation indicates a square contact. A failed contact triggers another placement attempt. If that attempt also fails, the coding agent receives the failure cause, forces, and images and can select another snippet or rewrite the program.

### 4. Compose snippets with agent-written code

For each hand, the coding agent plans a path through the snippet graph. Retrieval ranks grasp snippets by the size difference between the demonstrated and observed grasped part. Manipulation and release snippets are ranked by their adjacency to the selected grasp in the source demonstration. Collision-checked arm motion connects snippets, while the agent writes motions the dataset does not contain, such as stirring, hand separation, or return-to-holder trajectories.

The resulting task program also records successful snippet placements under the object. This object-centric memory allows later tasks involving the same object to reuse verified placements. A complete verified execution can be serialized back into the dataset format and used as a new demonstration.

## Experiments and main results

The robot is a Sharpa North with two 7-DoF arms, a 7-DoF torso, two 22-DoF hands, fingertip tactile sensors at 30 Hz, and head and wrist cameras. DaP, the coding-agent baseline RAX, and the fine-tuned $\pi_{0.5}$ VLA are evaluated for 10 trials per test case.

- **Unseen bottles:** cap unscrewing succeeds in 9/10, 4/10, and 9/10 trials for three bottles absent from the dataset.
- **Unseen lighting:** pick-and-place under flashing colored light succeeds in 10/10 trials.
- **New long-horizon task:** the eight-stage salt task succeeds in 8/10 trials. The right hand grasps, scoops, pours, and stirs. The left hand then grasps a towel, wipes the spoon, and the robot separates and returns it.
- **Overall comparison:** DaP reaches 80% over five test cases, RAX reaches 18%, and $\pi_{0.5}$ reaches 0%. RAX succeeds on the simple pick-and-place case but fails on the contact-rich unscrewing and salt tasks.

The data-engine test uses 50 DaP-generated demonstrations for an apple-and-lemon placement task. After fine-tuning, $\pi_{0.5}$ succeeds in 9/10 trials and completes the task faster than the agentic policy because it has no reasoning pauses.

## Strengths and limitations

DaP gives dexterous manipulation a useful interface between data and code. Contact snippets retain the difficult finger motion. Graph composition handles task structure. Vision and touch adapt the same motion to new geometry. The verified-run loop turns deployment into a source of new training data.

The evaluation is still centered on one robot family and a compact set of real-robot tasks. Snippet retrieval depends on object classes and compatible hand states, while contact adaptation assumes that stereo shape fitting and tactile force feedback can establish a stable grasp. Long-horizon performance also depends on the coding agent writing safe missing motions and recovery branches.

## Takeaways

DaP suggests a practical division of labor for dexterous robots. Demonstrations should preserve reusable contact mechanics. Agents should arrange those mechanics into programs that account for objects, scenes, task order, and failures. Once verified programs are available, they can seed a faster learned policy. In this view, a dataset can function as a policy substrate, while code supplies the composition layer that makes its local skills travel across tasks.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## 一句话总结

**Dataset as Policy（DaP）** 把遥操作数据集变成可复用的接触运动库。方法在手与物体的接触状态发生变化时切分示教，将抓取、操作和释放片段保存为**接触片段（contact snippets）**，再把手状态兼容的片段连成图。面对新指令时，编程智能体在图上规划路径，用立体视觉和指尖触觉把片段适配到新物体，并补写数据集中没有覆盖的腕部运动与失败恢复逻辑。

在 Sharpa 灵巧手上，DaP 将技能迁移到三个未见过的瓶子、闪烁彩灯下的抓取放置任务，以及一个数据集中不存在的八阶段任务。50 次试验中成功 **40 次，成功率 80%**，而没有接触片段的代码智能体成功率为 **18%**，在同一数据集上微调的 VLA 模型成功率为 **0%**。此外，50 次经过验证的 DaP 执行被转成示教数据后，可以把一个 VLA 模型训练到 **9/10** 的成功率，而且运行速度快于 DaP。

## 论文信息

**Dataset as Policy: Generalizing Dexterity through Agentic Composition**，作者为 Jingliang Li、Daoyuan Zhu、Jindou Jia、Jiahua Dong、Tuo An、Yuxuan Hu、Yuman Gao 和 Jianfei Yang。论文为 arXiv:2612.14378v1，提交日期为 2026 年 12 月 9 日。作者使用公开的 **SharpaDex v1.0** 数据集，项目主页为 [jingliangli.com/DaP](https://jingliangli.com/DaP/)。

## 动机：保留接触技能，同时改变任务

模仿学习让多指机械手获得精细操作能力，但这些动作往往和示教中出现的物体、场景及任务顺序绑定在一起。换一个瓶子或重新组合任务，通常就需要新的遥操作数据和策略训练。代码策略智能体可以在没有机器人数据的情况下遵循新指令，但它必须在 22 个自由度和大量手指—物体接触构型中从零搜索成功动作。

DaP 将这两类能力交给不同的来源。数据集提供可靠的手指—物体接触动作，编程智能体负责任务级组合、面向新物体的接触位置选择、缺失动作补写和失败恢复。这样，一个示教中的抓取动作可以迁移到另一个物体，不同任务中的片段也可以组成新的长时程程序。

## 核心方法

### 1. 用接触片段构建图

手状态可以是空手 $h=\emptyset$，也可以表示正在用某些指尖持有某类物体的状态 $h=(c,K)$。一个片段表示为

$$
p_i=(\tau_i,h_i^{\mathrm{in}},h_i^{\mathrm{out}}),
$$

其中 $\tau_i$ 包含腕部位姿、22 自由度关节指令和指尖力。一个片段的输出状态与下一个片段的输入状态兼容时，两者之间建立边。兼容意味着两只手都空着，或者都持有同一类物体。指尖集合可以不同，因此一个抓取动作可以自然衔接到另一种操作模式。

公开的 SharpaDex v1.0 包含 **28,993 条示教、59 个任务和 300 小时**双手遥操作数据。接触切分得到 **56,904 个抓取片段、99,320 个操作片段和 55,423 个释放片段**。

### 2. 在力事件处进行切分

DaP 使用记录到的指尖力，以 1 N 阈值检测接触变化。抓取片段从手部预成形开始，到指尖稳定接触结束。释放片段覆盖手指打开的过程。两者之间的阶段由子任务标注划分为操作片段。接触之前的靠近动作被排除，因为它依赖新场景，应当在线重新规划。

这种表示保留了技能中最难复用的接触运动，同时移除了示教场景特有的接近路径。每个片段都像一个带有明确输入和输出手状态的可调用运动单元。

### 3. 将片段适配到新物体

DaP 构造接触坐标系，其原点位于接触指尖的质心。立体视觉对目标拟合简单几何形状，估计物体位姿和尺寸。智能体选择接触位置，例如瓶盖边缘，再把示教中的腕部轨迹变换到新物体坐标系：

$$
{}^{b}T_{w,\mathrm{cmd}}(t)={}^b_oT\;{}^o_cT\;{}^c_wT(t).
$$

随后用触觉适配手指。每根参与接触的手指都缩放示教中的闭合动作。系统通过二分和有界增量不断调整，直到所有指尖达到最小接触力，且触觉形变表明接触方向正确。接触失败时会更换位置再次尝试。再次失败后，编程智能体会收到失败原因、力信息和图像，然后选择其他片段或改写程序。

### 4. 用智能体代码组合片段

编程智能体为每只手规划一条片段图路径。抓取片段按照示教物体与当前物体的尺寸差排序，操作和释放片段则根据它们在源示教中与抓取片段的邻接关系排序。经过碰撞检查的手臂运动连接不同片段，智能体负责补写数据集中没有的搅拌、双手分离和归位动作。

任务程序还会把成功的片段位置按物体保存下来。之后涉及同一物体的任务可以复用这些经过验证的位置。一次完整且经过验证的执行也可以序列化为数据集格式，回写成新的示教数据。

## 实验与主要结果

机器人平台是 Sharpa North，具有两条 7 自由度手臂、7 自由度躯干、两只 22 自由度灵巧手、30 Hz 指尖触觉传感器，以及头部和腕部相机。DaP、代码智能体基线 RAX 和微调后的 $\pi_{0.5}$ VLA 在每个测试案例上运行 10 次。

- **未见瓶子：** 三个数据集中没有出现过的瓶子，拧盖成功率分别为 9/10、4/10 和 9/10。
- **未见光照：** 闪烁彩灯下的抓取放置任务成功率为 10/10。
- **新长时程任务：** 八阶段盐处理任务成功 8/10。右手抓勺、舀盐、倒入水中并搅拌，左手随后抓毛巾擦拭勺子，双手分离后右手将勺子放回支架。
- **整体对比：** 五个测试案例上，DaP 为 80%，RAX 为 18%，$\pi_{0.5}$ 为 0%。RAX 能完成只需要抓取和释放的简单任务，却无法完成需要协调手指接触的拧盖与盐处理任务。

在数据引擎实验中，DaP 为苹果和柠檬放入不同高度的碗生成 50 条示教。微调后的 $\pi_{0.5}$ 在 10 次试验中成功 9 次，而且由于不需要智能体推理暂停，执行速度更快。

## 优点与局限

DaP 为灵巧操作建立了数据和代码之间的接口。接触片段保留了困难的手指动作，图组合负责任务结构，视觉和触觉负责新几何适配，经过验证的执行则可以继续产生训练数据。

当前评估仍集中在一个机器人系列和一组规模有限的真机任务上。片段检索依赖物体类别和兼容的手状态，接触适配也假设立体几何拟合和触觉反馈能够建立稳定抓取。长时程表现还取决于编程智能体能否正确补写缺失动作和恢复分支。

## 研究启示

DaP 展示了一种面向灵巧机器人的分工方式。示教数据负责保存可复用的接触机制，智能体负责把这些局部机制组织成能够处理物体、场景、顺序和失败的程序。当程序得到验证后，还可以进一步作为更快学习策略的训练数据。由此，数据集可以成为策略的底层材料，而代码提供跨任务组合这些局部技能的上层结构。

</div>

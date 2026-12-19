---
title: "Robotics in 2027 — From a Patchwork of Research Prototypes to an Embodied Operating System"
title_zh: "2027 年 Robotics 生态构想：从科研拼凑到具身操作系统"
date: 2026-12-20
permalink: /posts/2026/12/robotics-in-2027/
excerpt: "I picture a robot loading a grasping skill mid-stride, picking something up with its left hand, and unloading the skill while the kernel keeps it on its feet."
tags:
  - Personal Thoughts
  - Embodied Intelligence
  - Agentic Robotics
  - Reinforcement Learning
  - Whole-Body Control
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

I’ve spent a lot of time lately talking to friends in robotics. Between those conversations and what I’ve seen over the past year, I think the field is going through a fundamental shift. The days of cobbling robots together one research project at a time may soon be behind us. I think engineering is about to take the lead.

Here’s how I see the robotics software stack, the way we generate new skills, and the hardware ecosystem evolving in 2027.

## 1. Embodied AI is moving beyond the research prototype

I keep hearing people in robotics say, “Embodied AI is dead.” I think they’ve got it completely backwards. We’ve yet to see a single one of these robots deployed on a truly massive scale. That’s precisely why I’d say we’re just getting started.

“That’s just an engineering problem.” I hear people say this all the time to play down the work of getting robots out into the world. Think about how we got from punching holes in paper tape to hardware abstractions, operating systems, and compilers. Each generation of engineers solved problems so thoroughly that the next generation could forget they’d ever been problems.

Over the next few years, I suspect we’ll see diminishing returns from research alone. The payoff from engineering could be enormous. Between where we are today and a world where robots are as common as iPhones, there’s room for countless startups just in working out what to standardize and getting people to agree on it.

## 2. The squeeze on System 1 and the missing skill scheduler

More and more of the work in a robot’s brain is happening at opposite ends of the control stack.

**System 0** handles the low-level movements we make without thinking. We often train it with reinforcement learning (RL).

**System 2** is essentially a skill selector. An agent or a large language model decides which skill to call and invokes it on one of the systems below.

People say System 1, the layer in between, has been eliminated. The way I see it, RL controllers are working their way up the stack while increasingly capable agents are working their way down. Both are taking over work that used to belong to System 1.

What’s been missing all along is a general-purpose skill scheduling layer. It would route requests down to the appropriate skills and report their status back up to the agent. Once the skill library gets big enough, we won’t be able to hard-code every choice. We’ll need retrieval-augmented generation (RAG) or some other way to discover relevant skills.

What I want to know is whether a robot can draw on that library to compose new skills more quickly, or even write new ones itself.

## 3. Three ways for agents to control robots. Which one will win out?

So far, I see three main ways to bring an agent into the control loop.

### 3.1 Offline Code as Policies

There’s a feedback loop while the agent writes the program. It looks at the scene, writes some code, looks again, and revises the code. After a few tries, though, it runs the whole sequence in one go. Execution is still open-loop. It works, but the robot has little ability to recover if something knocks it off course halfway through.

### 3.2 A language model controls the end effector online

The model issues commands like `+X / -X / +Y / -Z` to move the end effector (EEF) of a robot arm. An inverse kinematics (IK) solver figures out how the joints should move.

I doubt this is where we’ll end up. For one thing, it’s too slow. For another, the model still controls only the end effector. When a joint hits its limit, the model is as much at a loss as you or I would be. It depends so heavily on the IK solver that it has little room to improvise.

### 3.3 The agent writes the reinforcement learning code

Language models are already remarkably good at setting up tasks and writing the RL code to train a policy. We can now train robots to pull off highly dynamic maneuvers that once seemed out of reach.

What if a robot could learn a new skill in five minutes or less? That would change things considerably. The robot could train wherever it happens to be and add the new skill to its library on the spot. I can even imagine a robot running a simulator inside its own brain, stepping through the physics, training a new skill, and loading it without stopping, all in real time.

## 4. ROS may give way to a split between kernel mode and user mode

When I look at how operating systems evolved, I get the sense that much of robot control is still at the stage of running bare-metal code on a microcontroller. Even for a single grasping task, transferring the entire policy from simulation to the real world is a complicated affair. We bolt the arm to a rock-solid table and spend ages on system identification and camera calibration.

I think we’ll end up rebuilding the robot control stack from the ground up. The Robot Operating System (ROS) as we know it may disappear.

Here’s how I imagine getting a robot moving. You write the embedded firmware, wire up the electronics, and make sure everything can communicate. A URDF file gives the robot a rough idea of how its body fits together. Plug in its brain and it can start controlling its whole body on its own, making a few tentative movements to feel out what it can do.

From there, I see a clear split between kernel mode and user mode.

**Kernel mode** would have to be extremely robust and run continuously. It would handle balance across different robot bodies, basic grasping, and whole-body control. Today, humanoids stumble and fall, their legs twitch, and we hardly dare let them walk alongside a wall or a table. I’d expect them to walk much more steadily. With better perception, they might even reach out as they walk and use the wall or the edge of the table for support.

**User mode** would let the robot load and unload task-specific policies on demand. An RL policy for a particular task, whether it belongs to System 0 or System 1, would run as a user-space program. Imagine a robot walking along, the kernel keeping it balanced. Without breaking stride, it loads a “grasp” program and picks something up with its left hand. The program exits and the robot settles back into its usual gait. When it reaches a door, it loads “open door.”

There’s a lot of messy, complicated, absolutely essential engineering between a bare-metal algorithm running on an arm bolted to a table and an embodied operating system that can load new skills into user space while the robot walks.

For embodied AI in the real world, 2027 is just the opening act.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持通过网站顶部语言切换按钮在 **English / 中文** 间切换。

最近和业内朋友聊了不少，结合这一年的观察，我觉得机器人行业正在经历一次彻底的范式转移。我们可能很快会告别现在这套“科研驱动”的拼凑模式，走向真正的工程时代。

以下是关于 2027 年 Robotics 软件栈、技能生成和硬件生态的几个核心判断。

## 1. 具身智能没有死，只是走出了科研拼凑时代

现在圈子里总有人说“具身智能不存在了”，我觉得这完全是误判。恰恰相反，它才刚刚开始——因为我们至今还没见到一个真正大规模落地的机器人。

很多人总喜欢用“这只是工程问题”来贬低落地工作，但回顾计算机科学的发展史，从最早打纸带，到后来演化出硬件抽象、操作系统、编译器，每一代都是工程人员硬生生填平的坑。未来几年，纯科研范式的边际意义可能会下降，而工程的意义会变得极大。从一个都没落地，到未来像 iPhone 一样普及，中间定义标准、建立共识的过程，足够催生出无数创业公司。

## 2. 被两面夹击的 System 1，与缺失的“技能调度层”

目前机器人的大脑架构正在分裂成两极：

**System 0**：底层下意识的物理动作，常用强化学习（RL）来做。

**System 2**：本质上是技能选择器，由 Agent/大模型担任，负责调用底下的 System。

大家都说中间的 System 1 被淘汰了，但准确地说，它是下面被强化学习往上打，上面被 Agent 的能力往下吃。

在这个过程中，系统其实一直缺一个通用的技能调度层——用来向下分发不同请求，向上返回技能状态。等未来技能库大到一定程度，光靠硬编码肯定不行，必须引入 RAG 或者技能发现机制：核心是能不能从过往的技能出发，更快地组合甚至写出新技能。

## 3. Agent 控机器人的三种范式：谁才是终局？

目前让 Agent 介入机器人控制，大致有三条路线：

### 3.1 离线的 Code as Policies

写代码的过程是宏观闭环的（看一眼环境写一眼代码），但多次尝试后一口气执行时，本质上依然是开环的。能用，但抗干扰能力有限。

### 3.2 在线大模型直控末端

直接输出 `+X / -X / +Y / -Z` 控机械臂末端（EEF），再靠 IK 求解。我认为这大概率不是最终答案：一方面太慢，另一方面大模型依然只控末端，遇到关节角约束时和人一样抓瞎，高度依赖 IK，不够灵活。

### 3.3 Agent 直接写强化学习代码

现在大模型直接写 RL 代码、布置任务的能力已经非常强了，过去很难想象的高动态任务都能训出来。

如果未来一个新技能在 5 分钟内就能训练出来，事情就会变得非常不同：机器人可以现场训练、现场把新技能加入技能库。甚至更进一步，未来的机器人大脑内部可以直接跑仿真器，实时结算、实时训练新技能、实时热加载。

## 4. ROS 可能会退场，迎来“内核态 + 用户态”分离

如果用计算机操作系统的演进来看，现在做机器人控制，很大程度上还停留在“在单片机上裸跑程序”的阶段——一个抓取 task，整个 policy 都要做复杂的 sim-to-real，机械臂必须死死固定在稳固的桌子上，系统辨识和相机标定极其繁琐。

我认为未来的机器人控制栈会彻底重构，传统的 ROS 可能会被淘汰：

只要底层嵌入式固件写好、电路接好、链路可达，再给它一个 URDF 让它知道自身结构大概是什么样，接入智能后，它就可以自发地控制整个躯体、试探着动一动。

在这个基础上，整个系统会分裂为清晰的内核态和用户态：

**内核态（常驻、极度鲁棒）**： 由 cross-embodiment（跨本体）的平衡机制、基础抓取机制以及全身运控（whole-body control）构成。它一直持续运行。这样人形机器人走路就不会像现在一样容易摔倒、腿部各种抽搐，甚至不敢靠着墙或桌子走。结合更强的感知能力，它以后甚至会顺势扶着墙、扶着桌子借力。

**用户态（按需热插拔）**： 具体的任务级 policy（RL、System 0/1）作为用户态程序来运行。想象一个场景：机器人边走边保持平衡（内核态持续运行），现场调取一个“抓取”的用户态程序，左臂执行抓取；抓完之后，这个用户态程序退出，系统平滑回归常规行走态；接下来需要开门，再加载“开门”的用户态程序。

从“固定桌面上的裸跑算法”，到“边走边热加载用户态技能的具身操作系统”，这中间还有大量肮脏、复杂但极其关键的工程工作要做。

2027 年，具身智能的落地大戏才刚刚开始。

</div>

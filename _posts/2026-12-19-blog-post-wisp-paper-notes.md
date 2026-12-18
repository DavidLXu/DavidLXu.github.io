---
title: "[Paper Notes] WISP: Dexterous Manipulation Policies from Scratch via Weight Space Programming"
title_zh: "[论文笔记] WISP 如何让视觉语言模型直接写权重，教灵巧手拧螺母"
date: 2026-12-19
permalink: /posts/2026/12/wisp-paper-notes/
excerpt: "WISP uses a vision-language model to write and revise a small neural network that controls a four-fingered hand at 20 Hz using joint and tactile feedback. The model developed a policy in 2–13 trials per task across six hardware tasks."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - In-Hand Manipulation
  - Assembly
  - Weight Space Programming
  - Vision-Language Models
  - Tactile Sensing
  - Proprioception
  - Language Instructions
  - Simulation
---

<div data-lang="en" markdown="1">

Watch the gap between the white nut and the black base in [these two recordings](https://um-arm-lab.github.io/wisp/#from-two-fingers-to-four). On the left, the robot uses two fingers to thread the nut for the first time on **trial 5**. On the right, all four fingers take turns on **trial 7**. After 9.8 seconds, the nut on the right has traveled farther down the bolt.

**Which part of the robot can see where the bolt is?**

The camera records both attempts. The small neural network moving the fingers never sees a frame. In [WISP](https://arxiv.org/abs/2612.29333v1), a vision-language model (VLM) reviews the footage **between attempts**. If the nut came down too far to the left, the model can write a correction into the next network’s weights. During the next attempt, that network adjusts the hand every **50 milliseconds** using fresh joint and fingertip readings.

That division of labor explains both how the hand can thread a nut 30 times in a row and why moving the bolt could give it trouble.

## What does the model actually write?

WISP stands for *Weight-space Iterative Synthesis of Policies*. The authors give the VLM a description of the task, including what counts as success, and a model of the hand’s joints and links. The VLM designs the first controller before it has seen the hand try the task. “From scratch” refers to this controller. The VLM brings its pretrained knowledge to the problem.

The [real tennis-ball prompt](https://um-arm-lab.github.io/wisp/#method) makes the interface concrete. In a Python sandbox, the model picks how much sensor history to keep, how many memory values to carry forward and which layers to use. It computes the weight matrices and biases and saves them with `save_network()`. It can use numerical tools to work out finger positions. The sandbox has no task simulator, and the instructions rule out training or fitting the weights.

Calling `run_trial()` spends one attempt, or **rollout**. On the four-fingered Allegro V5, the network’s first 16 outputs adjust the 16 joint targets. In the tennis-ball interface, the system clips each output to $[-1,1]$, divides it by 24 and adds it to the previous target, subject to joint limits. Extra outputs update memory. At 20 Hz, the hand gets **400 feedback updates** in 20 seconds without a call to the VLM.

Afterward, the model can inspect the recording frame by frame and line it up with the sensor and command traces. It knows the goal and has to judge the outcome itself. It receives no reward or success label. [Equation 2](https://arxiv.org/pdf/2612.29333v1#page=3) describes how it writes the next policy.

$$
\theta_{i+1} = \Pi(L,K,\theta_1,D_1,\ldots,\theta_i,D_i).
$$

Here $\Pi$ is the VLM, $L$ the task and $K$ the hand’s kinematics. Each pair $(\theta_i,D_i)$ contains a policy and its recording, **what the model tried and what happened**. The model can rewrite the weights without computing gradients, or even change the network architecture. When it decides to stop or runs out of trials, WISP returns the last policy.

## How can changing one weight delay a release?

Suppose finger A lets go before B has taken enough of the load. The paper gives this kind of mistimed contact as an example of a failure the VLM could diagnose. Here is my own one-neuron illustration. The authors don’t report the weights of the nut controller.

Let $p$ be B’s contact force scaled to the interval from 0 to 1. Give A a command $u=wp-0.6$. Positive means open a little, negative means close a little. Fix the bias and change just the weight $w$ from 1.2 to 0.8.

{% include wisp-contact.html lang="en" %}

At $p=0.60$, the original command is **+0.12** and the revised one is **−0.12**. With the scaling in the tennis-ball prompt, that would move one joint target by 0.005 radians in opposite directions. Drag the slider to increase the force. The first controller starts opening above 0.50. The second waits until the force exceeds 0.75. If B makes contact late, A waits longer, even without a timer.

The cost of that edit is visible at the right edge. At the maximum reading, the opening command has fallen from 0.60 to 0.20. If A now takes too long to get out of the way, the next recording gives the model a new problem to solve.

## What did seven trials buy?

WISP developed a separate policy for each of six tasks directly on the hand, without demonstrations or simulation. Each took **2–13 trials** and **3.3–20 minutes**, including reasoning, robot motion and resets. The team then froze each policy and tested it 30 times. [Table II](https://arxiv.org/pdf/2612.29333v1#page=5) excludes those tests from both development counts and times.

{% include wisp-hardware.html lang="en" %}

The **30/30** belongs to the faster four-finger nut policy. It measures how often that particular controller worked. To find out how reliably the VLM can produce such a controller in seven trials, we’d need to start the design process over with an empty history each time.

The screwdriver results show why it matters where a task starts. Getting the tip into the screw head succeeded **11 times**. Turning the screwdriver succeeded **26 times**. The team tested those skills separately. We don’t know how often the hand could do both in sequence.

## What counts as a good spin?

In [simulation](https://arxiv.org/pdf/2612.29333v1#page=4), the authors did repeat the design process. WISP and ASPIRE each started fresh ten times per condition. Both used ChatGPT Astra 6.3, the same observations and up to 32 rollouts per session. ASPIRE wrote controller code. WISP wrote a neural network. Each final controller faced the same 16 held-out starts, giving **160 tests** per method and condition.

For the tennis ball, a pass required holding on for 20 seconds and turning it clockwise by at least **half a turn**, subtracting any backward motion. The hardware prompt above asks for **one full turn** in the same time.

[Table I](https://arxiv.org/pdf/2612.29333v1#page=5) gives WISP **67.50%** on the simulated ball and ASPIRE **38.75%**. WISP also led on the nut (97.50% versus 88.13%) and screwdriver (88.13% versus 60.00%). ASPIRE stopped earlier on average on all three tasks. For the simulated nut, the threads were already engaged at the start.

The reinforcement learning baseline, proximal policy optimization (PPO), reached **68.75%** on the ball. Look at how far it turned. Including failed trials, PPO averaged **17.59 radians** and WISP **9.71**. That’s an extra $(17.59-9.71)/(2\pi)\approx1.25$ turns for PPO in the same 20 seconds. A pass counts the same whether the ball barely clears half a turn or spins several times.

Across the three tasks the reported success rates for WISP and PPO were within 2.5 percentage points. The authors [picked the earliest saved PPO checkpoint](https://um-arm-lab.github.io/wisp/#simulation-results) with comparable success on those 16 starts. PPO used ground-truth rotation for training and took 20,480 to 275,594 rollouts to reach the selected checkpoints. The comparison tells us how much interaction each method used to reach a similar score. It leaves the total cost of computation open.

## What if the bolt moves?

In a [separate simulation](https://um-arm-lab.github.io/wisp/#tennis-pokes), the authors jolted the ball sideways twice per run. WISP succeeded **71.88%** of the time and ASPIRE **30.00%**. The agents had already encountered jolts while developing these policies. [Section VI](https://arxiv.org/pdf/2612.29333v1#page=5) reports frequent failures when a change appeared for the first time at deployment.

Imagine shifting the bolt a few millimeters just before the fingers bring the nut down. Until contact, the hand can have exactly the same joint and fingertip history in both setups. **With identical inputs and memory, the network sends the same command in both places.** The VLM could spot the offset in the replay, one attempt too late.

I’d freeze the four-finger policy, shift the bolt left or right by a known distance and score two events separately. Does the nut catch the first thread? Once it catches, does the hand keep turning? That would tell us how much of the skill depends on knowing where the bolt was when the model wrote the weights.

**Paper** · [WISP, arXiv:2612.29333v1](https://arxiv.org/abs/2612.29333v1) · December 17, 2026 · [PDF](https://arxiv.org/pdf/2612.29333v1) · [Project and videos](https://um-arm-lab.github.io/wisp/)

Ziqian Wang, Haoyang Wu, Fan Yang and Dmitry Berenson. The first three authors contributed equally. University of Michigan and Samsung Research America.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

看[这两段并排播放的录像](https://um-arm-lab.github.io/wisp/#from-two-fingers-to-four)，先盯住白色螺母和黑色底座之间的空隙。左边是**第 5 次**试验，机器手用两根手指，第一次把螺母旋上了螺栓。右边是**第 7 次**，四根手指轮流拨动螺母。同样过了 9.8 秒，右边的螺母已经更靠近底座。

**在这套系统里，谁看得见螺栓在哪儿？**

相机把两次试验都拍了下来。真正控制手指的小网络，一帧画面也看不到。[WISP](https://arxiv.org/abs/2612.29333v1) 让视觉语言模型（VLM）在**两次试验之间**看回放。假如上一次螺母落得偏左，模型就可以把向右纠偏的动作写进下一版网络的权重。等手指再动起来，小网络每隔 **50 毫秒**就根据最新的关节和指尖读数调整一次动作。

理解了这层分工，就能明白为什么这只手能连续 30 次把螺母拧上去，换个螺栓位置却可能犯难。

## 大模型到底写了什么？

WISP 的全称是 *Weight-space Iterative Synthesis of Policies*，意思是在权重空间里反复改进控制策略。研究者先用文字写清任务目标和成功条件，再提供一份描述手指关节和连杆的运动学模型。机器手还没动过，大模型就得拿出第一版控制器。论文里的“从零开始”说的是这套控制器。负责写它的大模型已经经过预训练。

[项目页公开了真机转网球的部分提示词](https://um-arm-lab.github.io/wisp/#method)。在 Python 沙盒里，大模型要决定网络用哪些层、保留最近几步的传感器读数、用几个变量存储记忆。接着，它把各层的权重矩阵和偏置算出来，调用 `save_network()` 保存。它可以用数值计算工具推算指尖位置。沙盒里没有任务仿真器，提示词也明确要求它直接写权重，禁止训练或拟合。

调用一次 `run_trial()`，就花掉一次试验机会。论文把策略从头到尾执行一遍叫作一次 *rollout*。这只四指 Allegro V5 有 16 个关节，网络输出的前 16 个数分别调整各关节的目标角度。在转网球的任务中，系统把每个数限制在 $[-1,1]$ 内，除以 24，加到上一次的目标角度上，再检查关节限位。多出来的输出用来更新记忆。按 20 Hz 的控制频率算，转球 20 秒，小网络有 **400 次**机会根据反馈调整动作，全程不用等大模型回复。

试验结束，大模型可以逐帧看录像，对照同一时刻的传感器读数和控制指令。它知道怎样才算成功，系统却不给奖励信号，也不贴成败标签。这一次成没成、哪里出了问题，得自己判断。[论文公式 2](https://arxiv.org/pdf/2612.29333v1#page=3) 描述了大模型如何写出下一版策略。

$$
\theta_{i+1} = \Pi(L,K,\theta_1,D_1,\ldots,\theta_i,D_i).
$$

$\Pi$ 是视觉语言模型，$L$ 是任务描述，$K$ 是手的运动学模型。每一对 $(\theta_i,D_i)$ 都包含一版策略和相应的试验记录，记着**当时怎么做的，结果怎么样**。大模型可以直接改写权重，整个过程不用算梯度，必要时还能换掉网络结构。等模型决定收手，或试验次数用完，WISP 就取最后一版策略。

## 改一个权重，手指为什么就晚松开了？

假设 A 指松得太早，B 指还没来得及接住物体。论文用这个例子说明大模型能从回放里查出什么问题。作者没有公布拧螺母这套策略的具体权重，我用一个神经元来演示一种可能的改法。

把 B 指的接触力归一化到 0 和 1 之间，记作 $p$。让 A 指执行指令 $u=wp-0.6$。正值表示松开一点，负值表示收紧一点。偏置保持不变，只把权重 $w$ 从 1.2 改成 0.8。

{% include wisp-contact.html lang="zh" %}

当 $p=0.60$ 时，原来的指令是 **+0.12**，改完变成了 **−0.12**。按前面转网球的换算规则，关节目标角度会向相反的方向各调 0.005 弧度。拖动滑块，慢慢加大 B 指的接触力。第一版在读数超过 0.50 时就开始松手，第二版要等到超过 0.75 才松。哪怕 B 指这次晚了一点才碰到物体，A 指也会跟着多等一会儿，连计时器都用不上。

再看图的最右端。这样改也有代价。即使 B 指的读数已经到顶，A 指松开的指令也从 0.60 降到了 0.20。如果 A 指因此来不及让开，下一段回放里就有新问题要解决了。

## 试了 7 次，得到的是什么？

WISP 直接在真机上为六项任务各写了一套策略，没用示范，也没用仿真。每项试了 **2 到 13 次**，花了 **3.3 到 20 分钟**，包括模型思考、机器手执行和人工复位。策略定下来之后，研究者固定参数，每项再测 30 次。[表 II](https://arxiv.org/pdf/2612.29333v1#page=5) 里的开发次数和用时都不含这 30 次评测。

{% include wisp-hardware.html lang="zh" %}

拧螺母的 **30/30** 属于第 7 次试验时那套更快的四指策略。这个成绩衡量的是同一套策略反复执行时的稳定性。要知道大模型有多大把握在 7 次之内写出这么一套策略，还得把历史记录清空，从头独立做很多轮。

螺丝刀的两行值得放在一起看。把刀头对准螺钉槽口，30 次里成功了 **11 次**。转动螺丝刀，30 次里成功了 **26 次**。作者分别测了这两项技能。让机器手先对准、再拧动，连起来能做成几次，这张表还回答不了。

## 转网球，转了多远才算好？

到了[仿真实验](https://arxiv.org/pdf/2612.29333v1#page=4)，作者确实把策略开发过程从头重复了多次。每种条件下，WISP 和 ASPIRE 各自独立做 10 轮。两者都用 ChatGPT Astra 6.3，拿到相同的观测，每轮最多试 32 次。ASPIRE 写控制程序，WISP 写神经网络。每轮得到的最终策略都在同一组预留的 16 个初始状态下评测，每种方法在每个条件下共测 **160 次**。

仿真里的网球要在手上待满 20 秒，从上往下看，顺时针净转角至少达到**半圈**，反转要扣掉。前面那份真机提示词要求转满**一整圈**。两边的及格线不同。

[表 I](https://arxiv.org/pdf/2612.29333v1#page=5) 里，仿真转球的成功率是 WISP **67.50%**，ASPIRE **38.75%**。拧螺母（97.50% 对 88.13%）和转螺丝刀（88.13% 对 60.00%）两项也是 WISP 领先。三项任务里，ASPIRE 平均都更早结束试验。还要注意，仿真开始时螺母已经旋在螺栓上，省掉了真机演示里对准和咬合第一扣螺纹的过程。

用强化学习算法 PPO（近端策略优化）训练，转球成功率为 **68.75%**，和 WISP 很接近。再看转角。把失败的试验也算进去，PPO 平均转了 **17.59 弧度**，WISP 转了 **9.71 弧度**。同样 20 秒，PPO 平均多转了 $(17.59-9.71)/(2\pi)\approx1.25$ 圈。只看成功率，刚转过半圈和一口气转了好几圈，都只记一次成功。

三个任务里，论文报告的 WISP 和 PPO 成功率相差都在 2.5 个百分点以内。这个数字得结合[模型的选取方式](https://um-arm-lab.github.io/wisp/#simulation-results)来读。作者在那 16 个初始状态上，找出 PPO 保存的各版模型里最早达到与 WISP 相近成功率的一版。PPO 训练时能拿到仿真器给出的真实转角，到选中那一版为止，三个任务分别用了 20,480 到 275,594 次试验。这个对比能说明达到相近成绩花了多少次交互。总计算成本孰高孰低，还得另算。

## 把螺栓挪一下呢？

作者还[单独做了一组转球仿真](https://um-arm-lab.github.io/wisp/#tennis-pokes)，每次试验都从侧面推球两下。WISP 的成功率为 **71.88%**，ASPIRE 为 **30.00%**。两种方法在开发策略时就遇到过这类扰动。作者在[第 VI 节](https://arxiv.org/pdf/2612.29333v1#page=5) 提到，如果部署时遇到试验中从没出现过的变化，策略往往会失败。

回到开头的螺母。假设手指带着螺母往下落之前，有人把螺栓挪了几毫米。在碰到螺栓之前，两种摆法下的关节和指尖读数完全可能一模一样。**输入和记忆都相同，小网络就会发出相同的指令。** 等大模型从回放里看出偏差，这次试验已经结束了。

我想把四指策略固定下来，让螺栓向左或向右挪一段已知的距离，分两步记成绩。螺母能咬住第一扣螺纹吗？咬住以后，还能接着往下拧吗？这样就能看出，这套本领有多少依赖于大模型写权重时看到的那个螺栓位置。

**论文** · [WISP，arXiv:2612.29333v1](https://arxiv.org/abs/2612.29333v1) · 2026 年 12 月 17 日 · [PDF](https://arxiv.org/pdf/2612.29333v1) · [项目页与演示](https://um-arm-lab.github.io/wisp/)

作者为 Ziqian Wang、Haoyang Wu、Fan Yang 和 Dmitry Berenson，前三位贡献相同。作者单位为密歇根大学和三星美国研究院。

</div>

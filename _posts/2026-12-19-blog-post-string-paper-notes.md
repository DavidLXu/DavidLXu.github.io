---
title: "[Paper Notes] STRING: A Schema-Thinking Robot Agent That Learns from Embodied Experience in a Multiphysics World"
title_zh: "[论文笔记] STRING 从打绳结学到的经验，洗牌时也用得上吗？"
date: 2026-12-19
permalink: /posts/2026/12/string-paper-notes/
excerpt: "STRING rehearses one human demonstration in a multiphysics simulator. Its agent turns contact forces and motion into checks that a bimanual robot can perform with cameras. The rope and card experiments show what transfers and what remains untested."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Bimanual Manipulation
  - Deformable Objects
  - Long-Horizon Manipulation
  - Physical Schemas
  - Multiphysics Simulation
  - Retargeting
  - Motion Planning
  - Sim-to-Real
  - Human Video
  - RGB-D
  - Proprioception
---

<div data-lang="en" markdown="1">

Two robot hands lower a rope onto a table. At the last saved instant of one simulated attempt, the table pushes up on the rope with **10.85 N**. In another attempt the reading rounds to **10.85 N** again. In one of them, the robot scraped its little finger against the table.

I found the difference in [the collision log](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_d589ce939e062bcf52ea19156cb05a0f7a1e70b7c148322fa9c90765cc0467ca.json). The first and last contacts between the left little finger and the table were just **18 milliseconds** apart. The simulator checked collisions every 0.25 ms and flagged 73 steps. Of the force samples saved every 25 ms, only one fell inside that interval.

[STRING](https://string-1-0.github.io/) tries to turn experiences like this into advice a robot can use again. Suppose the hands are now holding two halves of a deck of cards. **How can they tell when it’s safe to pull away?**

## Who is holding up the rope?

The researchers tried [three ways of setting down the same rope](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/schemas/schema_environment_support_handoff.json) from the same starting state. In the shallow descent, the rope touched the table throughout, yet the left hand lost its grip. Lowering the hands farther kept the grip and introduced the scrape. Adjusting the idle little finger cleared the table.

Here are the [120 saved samples from that third descent](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_09ef767b75792227a0a97849d9b2e5dc3ed91dfbbf362cd35928e56d2101244f.json). Drag the slider back to the start, then follow the left hand through the last second.

{% include string-rope-forces.html lang="en" %}

At first, all three forces point up. As the table takes more of the load, the right hand’s contribution drops from 4.23 N to 1.13 N. The left hand keeps two contacts with the rope at every saved sample. By the end it is **pushing down with 1.65 N**. Add the three vertical components at that instant and you get $10.85+1.13-1.65=10.33$ N. The table is supporting some of the left hand’s push, too.

A rule that says “let go once the table force passes 10 N” would also accept [the failed shallow descent](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_a16bd5f2691a946612b5cc81eb86aa461864a665f4b9b80f23a0f376f99d08e5.json). I checked the order of events. The first sample with no left-hand contact comes at 2.025 s. The table force peaks at **13.90 N** at 2.175 s, a full 150 ms later. A high reading can come *after* the grasp has already failed.

The [record the agent saves](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/README.md#先完成支撑转移再撤去操作手) keeps the order of events. Check how the object lands, confirm that the surface has taken the load, make sure the idle fingers have room to leave, then withdraw in stages and inspect what stayed in place. The authors call this pattern **support redistribution**.

## What goes into a physical schema?

A person demonstrates each task once in front of three calibrated cameras. STRING reconstructs the hands and object over time, maps the motion to the robot’s fingers and tries it in simulation. During [rehearsal](https://arxiv.org/pdf/2611.39251v1#page=5), the agent varies the actions and fits the material parameters to the motion in the recording. One demonstration can lead to many attempts.

[STRING World](https://string-1-0.github.io/#simulator) gives the agent access to the calculations behind each frame. A thin-shell finite element model lets cards bend and slide against one another. A material point method tracks damage as bread tears and compaction as snow is squeezed. For a paper plane, the sheet deflects the air and the air pushes back on the sheet in the same simulation step. The agent can inspect contact forces, slip, damage and air impulses to diagnose a failed attempt.

That detail costs time. In [Table 2](https://arxiv.org/pdf/2611.39251v1#page=6), the card simulation takes 355 ms on an RTX 5090 to advance by 2 ms. At that rate, one simulated second takes almost **three minutes**. The physical robot shuffles the deck in 52 seconds on average. Rehearsal and execution run on very different clocks.

A **physical schema** names the roles in an interaction, the relations among them and the tests that tell the agent when those relations hold. It also records the order of phases, signs of failure and parameters such as force ranges. A force changing sign is an event. The pattern that links a series of events to a decision about releasing an object is a schema. [Appendix F](https://arxiv.org/pdf/2611.39251v1#page=18) shows how each piece of evidence points back to a run, a measured quantity and a range of samples.

To find a pattern it can reuse, the agent groups the active schemas into an assembly $A$. It compares the relations in the current task with those in a stored assembly $B$ using [Equation 14](https://arxiv.org/pdf/2611.39251v1#page=6).

$$
S(A,B)=\max_{\pi}\frac{|\{r\in\Phi_A:\pi(r)\in\Phi_B\}|}{|\Phi_A|}.
$$

Try each one-to-one assignment $\pi$ of roles and keep the one that matches the most relations. If three of four current relations match, the score is 0.75. That’s a retrieval score. It says nothing yet about the probability of a successful shuffle.

In [Figure 3](https://arxiv.org/pdf/2611.39251v1#page=5), the deck takes the rope’s role as the object being set down. The table still takes over from the hands. That gives the agent something to check at the **end** of a shuffle. It still has to work out how to interleave the cards.

## The real robot can’t read the simulator’s forces

The agent divides the knot into crossing the strands, threading an end through the loop and tightening. Each stage has a condition to check and a place to resume if it fails. During rehearsal, the agent and its reviewers can trace a failure to a particular contact pair, change the plan and retry from the last valid stage.

The two YAM arms and five-fingered Sharpa hands get a reference motion as well as these checks. [Three RGB-D cameras](https://arxiv.org/pdf/2611.39251v1#page=20) locate the rope in 3D. STRING shifts the plan to the measured crossing, fits the hand to the camera observations and solves again for the joint motion. In [one run](https://arxiv.org/pdf/2611.39251v1#page=6), the plan shifted by 5.8 cm. Two rounds of fitting reduced the predicted hand placement error from 5.9 cm to 0.5 cm.

Did the fist lift **both** strands? The cameras can check how much rope remains on the table at the crossing. In [the authors’ example](https://arxiv.org/pdf/2611.39251v1#page=6), **94%** of the rope voxels there were still on the table after the first attempt. The robot reset the crossing and closed its hand **1 cm lower**. The fraction fell to **0%**. The camera could check the consequence of a good grip without ever measuring grip force.

## How much of the lead comes from shuffling?

In [Table 3](https://arxiv.org/pdf/2611.39251v1#page=7), each of ten tasks gets 20 hardware trials. STRING succeeds in **100 of 200**. The strongest general-purpose agent, GPT-6 Astra, succeeds in **5 of 200**. Both had the demonstration, robot interface and STRING World. STRING also had a team of agents reviewing plans, diagnosing failures, retrieving schemas and verifying subgoals. The 50.0% and 2.5% scores compare two complete systems.

Even the two knot tasks differ. STRING tied the rope **13 times** and the shoelace **5 times**. The shoelace took 15.8 minutes per attempt on average. [The final pull](https://arxiv.org/pdf/2611.39251v1#page=22) was the hardest step.

[Table 4](https://string-1-0.github.io/#quantitative) compares four tasks with learned policies. The strongest, FACT, was fine-tuned per task on 10 teleoperated demonstrations and 90 human demonstrations. STRING used one human demonstration per task and trained no policy network.

{% include string-policy-results.html lang="en" %}

The four-task averages are **43.8%** for STRING and **27.5%** for FACT. Shuffling accounts for $50/(50+10+5+0)$, about **77% of the summed advantage**. Give the other three tasks equal weight on their own and the means are **31.7% and 26.7%**, five points apart. The shuffle deserves a closer look.

[Appendix I](https://arxiv.org/pdf/2611.39251v1#page=21) places all the shuffle failures in the riffle, when cards flew out. Once the packets interleaved and the hands released them, the deck settled and the hands withdrew every time. That last stage is precisely where the rope experience might help.

## Did the rope experience help?

The [public replay notes](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/historical_rope_to_shuffle_demo/schema-application.json) draw a useful boundary. The card replay shows the packet and the hands moving apart. It has no signed support forces for the cards, and the authors describe the schema recall in this replay as an illustration. The paper reports a successful shuffle in 16 of 20 trials. How many would have succeeded without the rope record?

I’d start both versions just after the cards interleave, with the same bend in each packet and the same finger positions. Give one version the rope record and withhold it from the other. Track how far the cards move while the hands retreat and how often a finger catches an edge. That would isolate the part of the shuffle the rope could plausibly teach.

**Paper** · [STRING, arXiv:2611.39251v1](https://arxiv.org/abs/2611.39251v1) · November 29, 2026 · [PDF](https://arxiv.org/pdf/2611.39251v1) · [Robot videos](https://string-1-0.github.io/#qualitative) · [Code and evidence](https://github.com/ExcitedButter/STRING)

Zhi Cao, Zesen Zhao, Zixuan Lu, Yining Hong, Peihao Li, Yin Yang, Zhuoqing Mao, Chenfanfu Jiang, Li Fei-Fei, Jiajun Wu and Huang Huang. The first four authors contributed equally. Jiajun Wu and Huang Huang advised the work jointly.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

两只机器手把绳子往桌上放。一次仿真的最后一个采样点，桌面对绳子的支撑力是 **10.85 牛**。换个动作再试，读数保留两位小数，还是 **10.85 牛**。可其中有一次，机器人的小指蹭到了桌面。

我翻了[那次仿真的碰撞记录](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_d589ce939e062bcf52ea19156cb05a0f7a1e70b7c148322fa9c90765cc0467ca.json)。从第一次到最后一次检测到左手小指碰桌，前后只差 **18 毫秒**。仿真器每 0.25 毫秒检查一次碰撞，记下了 73 个发生接触的时间步。受力数据每 25 毫秒才保存一次，落在这段时间里的采样点只有一个。

[STRING](https://string-1-0.github.io/) 想让机器人记住这次放绳子的经验，下次换个东西也能用上。比如两只手现在各捏着半副扑克牌，**怎么知道什么时候可以撤手了？**

## 绳子到底靠谁托着？

研究者从同一个起点出发，试了[三种放绳子的方法](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/schemas/schema_environment_support_handoff.json)。第一种下放得浅，绳子从头到尾都挨着桌面，左手却中途抓脱了。第二种再往下放一些，这回抓住了，小指又擦到了桌面。第三种调整了那根没参与抓握的小指，才避开桌面。

下图取自[第三次仿真保存的 120 个采样点](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_09ef767b75792227a0a97849d9b2e5dc3ed91dfbbf362cd35928e56d2101244f.json)。把滑块拖回起点，再慢慢往右推。最后一秒，留意左手那条线。

{% include string-rope-forces.html lang="zh" %}

一开始，三个力都向上。桌面逐渐接过重量，右手向上托的力从 4.23 牛降到 1.13 牛。左手在每个采样点上都和绳子有两处接触，到最后却在**向下压，压了 1.65 牛**。把这一刻的三个竖直分力加起来，得到 $10.85+1.13-1.65=10.33$ 牛。桌面还得托住左手往下压的那部分力。

如果定一条规矩，桌面支撑力一过 10 牛就可以松手，会怎么样？[第一种抓脱了的方案](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_a16bd5f2691a946612b5cc81eb86aa461864a665f4b9b80f23a0f376f99d08e5.json)也能过关。我把两件事按时间排了一下。第 2.025 秒，第一次记录到左手和绳子的接触数归零。又过了 150 毫秒，到第 2.175 秒，桌面支撑力冲到峰值 **13.90 牛**。看到这个高读数时，手早就抓脱了。

[智能体保存的这条经验](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/README.md#先完成支撑转移再撤去操作手)里，先后顺序很重要。先看物体怎么落到桌上，确认桌面接过了重量，再看闲着的手指有没有空间退出来。分步撤手，最后还要检查物体有没有留在原位。作者把这套关系叫作**支撑力的重新分配**。

## 一条“物理图式”里记了什么？

每项任务由人示范一次，三台标定过的相机从不同角度拍摄。STRING 逐帧重建人手和物体，把动作映射到机器手上，再进仿真里试。每次[仿真排练](https://arxiv.org/pdf/2611.39251v1#page=5)，智能体可以调整动作，也会对照录像里物体的运动，估计材料参数。人只示范一次，机器人可以反复练习。

[STRING World](https://string-1-0.github.io/#simulator) 把每一帧背后的物理量也交给智能体。洗牌时，薄壳有限元模型算每张牌怎样弯曲、怎样贴着别的牌滑动。切面包和捏雪球时，物质点法分别追踪面包怎样撕裂、雪怎样压实。轮到吹纸飞机，纸面让气流改道，气流又推着纸面变形，两边在同一个时间步里一起求解。动作失败了，智能体可以回头查接触力、滑移、材料损伤和空气施加的冲量。

算得这么细，要花多少时间？按[表 2](https://arxiv.org/pdf/2611.39251v1#page=6) 的数据，在一张 RTX 5090 上，洗牌仿真往前走 2 毫秒，实际要算 355 毫秒。照这个速度，仿真里过 1 秒，现实里要等**将近 3 分钟**。真机执行一次洗牌，平均用时 52 秒。读到“一次示范”时，别把排练的时间漏掉了。

作者把这类经验整理成**物理图式**（physical schema）。里面写清楚有哪些角色、角色之间是什么关系、怎样检验关系是否成立，还记下动作各阶段的顺序、失败的迹象和力的范围等参数。左手的力从向上变成向下，是一个事件。把一连串事件联系起来，用它判断能否撤手，就有了一条图式。[附录 F](https://arxiv.org/pdf/2611.39251v1#page=18) 里，每条证据都能追溯到哪次仿真、哪个物理量、哪一段采样点。

一项任务可以同时用到好几条图式。把当前任务用到的图式组合记作 $A$，记忆里存过的另一组记作 $B$。[公式 14](https://arxiv.org/pdf/2611.39251v1#page=6) 用两组图式里的关系来打分。

$$
S(A,B)=\max_{\pi}\frac{|\{r\in\Phi_A:\pi(r)\in\Phi_B\}|}{|\Phi_A|}.
$$

试着把两边的角色一一配对，找出能对上最多关系的配法 $\pi$。假设当前有四条关系，最好的配法能对上三条，就得 0.75 分。这个分数用来挑出值得参考的旧经验。至于洗牌能有几成把握，还得另测。

看[图 3](https://arxiv.org/pdf/2611.39251v1#page=5)，牌叠接替了绳子，扮演“被放下的物体”。桌面的角色没变，还是从双手那里接过重量。这条经验能提醒机器人在洗牌的**最后一步**检查什么。前面怎样让两叠牌交错落下，还得另外想办法。

## 真机读不到仿真里的力，怎么办？

打绳结可以分成几步。先让两股绳交叉，再把一端穿过绳圈，最后拉紧。每一步都要有验收条件，还要记住失败后能退回哪里。排练时，智能体和负责复核的助手可以查到哪一对接触出了问题，改完计划，从上一个仍然满足条件的阶段重试。

真机用两条 YAM 机械臂，各装一只五指 Sharpa 灵巧手。排练成功的参考轨迹和各阶段的检查条件都会带到真机上。[三台 RGB-D 相机](https://arxiv.org/pdf/2611.39251v1#page=20)重建绳子在三维空间里的位置。STRING 把原计划对齐到实测的交叉点，校准机器手的位置，再重新求解关节运动。[有一次](https://arxiv.org/pdf/2611.39251v1#page=6)，整套计划平移了 5.8 厘米。经过两轮校准，手的预计落点误差从 5.9 厘米缩小到 0.5 厘米。

拳头合拢再抬起来，**两股绳子都抓起来了吗？** 相机可以看交叉处还有多少绳子留在桌面上。[论文里的这次尝试](https://arxiv.org/pdf/2611.39251v1#page=6)，第一次抓完，交叉处仍有 **94%** 的绳子体素留在桌面上。机器人重新摆好交叉处，把手再往下移 **1 厘米**才合拢。这个比例降到了 **0%**。相机测不到握力，却看得见抓牢之后绳子应该去哪儿。

## 洗牌一项，贡献了多少优势？

[表 3](https://arxiv.org/pdf/2611.39251v1#page=7) 测了十项真机任务，每项 20 次。STRING 共成功 **100 次**，表现最好的通用智能体 GPT-6 Astra 成功 **5 次**。两边都有同一份示范、机器人接口和 STRING World。STRING 还配有一整套审查计划、诊断失败、检索图式和验收子目标的流程。50.0% 和 2.5% 这两个成绩，比较的是整套系统。

同样是打结，绳子成功了 **13 次**，鞋带只成功了 **5 次**。系鞋带平均要花 15.8 分钟，最难的是[最后拉紧的那一下](https://arxiv.org/pdf/2611.39251v1#page=22)。

[表 4](https://string-1-0.github.io/#quantitative) 另选四项任务，和训练出来的策略比较。其中成绩最好的 FACT 在每项任务上用 10 条遥操作示范和 90 条人类示范做微调。STRING 每项看一次人类示范，没有训练策略网络。

{% include string-policy-results.html lang="zh" %}

四项平均成功率，STRING 是 **43.8%**，FACT 是 **27.5%**。把末列的差值加起来，洗牌一项就占了 $50/(50+10+5+0)$，约 **77%**。单看其余三项，仍然每项等权，两边的平均成功率分别是 **31.7% 和 26.7%**，相差 5 个百分点。

那就回头细看洗牌。[附录 I](https://arxiv.org/pdf/2611.39251v1#page=21) 说，失败都发生在两叠牌交错落下的阶段，有牌飞了出去。一旦顺利交错、放开，后面让牌叠落稳、把手撤出来，每次都成功了。恰好是这最后一步，可能用得上放绳子的经验。

## 放绳子的经验到底帮了多大忙？

作者在[公开的回放说明](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/historical_rope_to_shuffle_demo/schema-application.json)里交代了证据的范围。画面能看到手和牌叠逐渐分开，这份回放里却没有记录牌叠受到的支撑力及其方向。回放中调出放绳子的图式，是为了演示这条经验可以怎样用。论文里的真机洗牌，20 次成功了 16 次。拿掉那条经验，还能成功几次？

我会从两叠牌刚好交错的那一刻开始做对照。把牌弯到同样的程度，手指也放在同样的位置。一组能查到放绳子的记录，另一组查不到。然后量两件事，撤手时牌叠挪了多远，手指又有几次勾住了牌边。这样才测得到打绳结的经验最可能帮上忙的那一步。

**论文** · [STRING，arXiv:2611.39251v1](https://arxiv.org/abs/2611.39251v1) · 2026 年 11 月 29 日 · [PDF](https://arxiv.org/pdf/2611.39251v1) · [真机演示](https://string-1-0.github.io/#qualitative) · [代码与实验记录](https://github.com/ExcitedButter/STRING)

作者为 Zhi Cao、Zesen Zhao、Zixuan Lu、Yining Hong、Peihao Li、Yin Yang、Zhuoqing Mao、Chenfanfu Jiang、Li Fei-Fei、Jiajun Wu 和 Huang Huang。前四位贡献相同，Jiajun Wu 和 Huang Huang 共同指导。

</div>

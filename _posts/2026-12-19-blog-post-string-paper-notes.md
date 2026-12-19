---
title: "[Paper Notes] STRING: A Schema-Thinking Robot Agent That Learns from Embodied Experience in a Multiphysics World"
title_zh: "[论文笔记] STRING 从打绳结学到的经验，洗牌时也用得上吗？"
date: 2026-12-19
permalink: /posts/2026/12/string-paper-notes/
excerpt: "STRING uses one human demonstration and repeated simulation to plan dexterous tasks. The robot checks each stage with cameras. I followed a lesson about releasing a rope from the agent’s logs to a deck of 54 cards."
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

[STRING](https://string-1-0.github.io/) starts with a single human demonstration. A coding agent rehearses in simulation and gives the robot a reference motion and a set of checks it can make with cameras. I wanted to follow one of those checks from a rope to a deck of cards. **How do the hands know when it’s safe to pull away?**

## Who is holding up the rope?

The researchers tried [three ways of setting down the same rope](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/schemas/schema_environment_support_handoff.json) from the same starting state. In the shallow descent, the rope touched the table throughout, yet the left hand lost its grip. Lowering the hands farther kept the grip and introduced the scrape. Adjusting the idle little finger cleared the table.

Here are the [120 saved samples from that third descent](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_09ef767b75792227a0a97849d9b2e5dc3ed91dfbbf362cd35928e56d2101244f.json). Drag the slider back to the start, then follow the left hand through the last second.

{% include string-rope-forces.html lang="en" %}

At first, all three forces point up. As the table takes more of the load, the right hand’s contribution drops from 4.23 N to 1.13 N. The left hand keeps two contacts with the rope at every saved sample. By the end it is **pushing down with 1.65 N**. Add the three vertical components at that instant and you get $10.85+1.13-1.65=10.33$ N. The table is supporting some of the left hand’s push, too.

Suppose I tell the robot to let go as soon as the table force exceeds 10 N. I tried that rule on [the shallow descent](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_a16bd5f2691a946612b5cc81eb86aa461864a665f4b9b80f23a0f376f99d08e5.json). It first fires at 2.050 s, when the table force jumps to 11.15 N. **The left hand had already lost contact** at the previous sample, 25 ms earlier.

What if I wait for the right hand to lose contact? In [the withdrawal after the corrected descent](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/events/event_78c829f4d75e3d533ff45f5eff2960140cc0bfea60b08fcdf2c8df51f6e36c8c.json), the first zero comes 1.000 s into the motion. I counted 16 consecutive zeros. At 1.400 s the hand touches the rope again and pushes up with **5.40 N**.

The [record the agent saves](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/README.md#先完成支撑转移再撤去操作手) keeps the order of events. Check how the object lands, confirm that the surface has taken the load, make sure the idle fingers have room to leave, then withdraw in stages and inspect what stayed in place. The authors call this pattern **support redistribution**.

## What does the agent write down?

I came to STRING with a question from [WISP]({{ '/posts/2026/12/wisp-paper-notes/' | relative_url }}). In that work, a vision-language model wrote the weights of a small network that controlled the fingers. What does STRING give the robot after practice?

Start with [the demonstration](https://string-1-0.github.io/#agent). Three calibrated cameras record a person performing the task once. STRING reconstructs the hands and object over time and maps the motion to the robot. A [Codex agent](https://arxiv.org/pdf/2611.39251v1#page=7) writes programs to try variations in simulation, fitting the material parameters to the motion in the recording as it goes. It can rehearse until it reaches every subgoal.

[STRING World](https://string-1-0.github.io/#simulator) exposes the calculations behind each frame. A thin-shell finite element model gives the agent bending and contact data for individual cards. A material point method lets it follow damage as bread tears. For a paper plane, the solver computes how the sheet deflects the air and how the air pushes back on the sheet in the same step.

That detail costs time. In [Table 2](https://arxiv.org/pdf/2611.39251v1#page=6), a 2 ms step of the card simulation takes 355 ms on an RTX 5090. That works out to almost **three minutes per simulated second**. The 52 seconds reported for a shuffle on the robot measure execution alone.

The [agent’s log](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/String_Agent/docs/EVENTS.md) separates a measurement from the lesson the agent draws from it. An *event* preserves a window of samples. Open [the support redistribution record](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/schemas/schema_environment_support_handoff.json) and look for `withdrawal`. The maximum right-hand contact count over samples 40–105 is **2**. Over samples 66–105 it is **0**. That change in the starting point tells you why the agent recommends checking again after the hand moves away.

The agent saves its recommendation in a **physical schema**, a JSON file that names the roles, the relations to check, the order of actions and the signs of failure. It cites the event, the measured quantity and the sample range behind each claim. It also says where the evidence runs out. Watching both hands leave the rope tells us little about how much load the knot can bear. [Table 11](https://arxiv.org/pdf/2611.39251v1#page=20) lists 105 events and 41 candidate schemas across seven tasks.

A task can use several schemas at once. Call that combination $A$ and its set of relations $\Phi_A$. To find a past task $B$ worth learning from, STRING scores how many of the current relations it can match using [Equation 14](https://arxiv.org/pdf/2611.39251v1#page=6).

$$
S(A,B)=\max_{\pi}\frac{|\{r\in\Phi_A:\pi(r)\in\Phi_B\}|}{|\Phi_A|}.
$$

Try each one-to-one assignment $\pi$ of roles and keep the one that matches the most relations. If three of four current relations match, the score is 0.75. That’s a retrieval score. It says nothing yet about the probability of a successful shuffle.

In [Figure 3](https://arxiv.org/pdf/2611.39251v1#page=5), the deck takes the rope’s role as the object being set down. The table still takes over from the hands. That gives the agent something to check at the **end** of a shuffle. It still has to work out how to interleave the cards.

## The real robot can’t read the simulator’s forces

The main agent keeps the plan and schema records. Three others review plans, diagnose failures and verify subgoals. The agent uses the closest match to set initial parameters for the current task. If the rope slips, the contact data can tell it which fingers lost which part of the rope. It can then adjust the grasp and try again from the last checkpoint that still passes its checks.

[Appendix G](https://arxiv.org/pdf/2611.39251v1#page=20) follows a simulated knot through 130 seconds and 64 motion segments. The agent keeps the paths between **four goal states** as templates. Those goals locate the crossed ends, the crossing under the fist, the point to hook with the index finger and the ends after tightening.

The first problem is finding the crossing. STRING combines depth readings from three RGB-D cameras into 1 cm cubes, or voxels. At least two cameras have to agree on each occupied cube. A single strand stands about 3.5 cm high and two stacked strands about 6 cm, so the robot looks for the tallest stack. It moves the plan to that spot, fits its hands to the camera views and solves again for the joints of the two YAM arms and Sharpa hands. In [one run](https://arxiv.org/pdf/2611.39251v1#page=6), the plan shifted by 5.8 cm. Two rounds of fitting reduced the predicted hand placement error from 5.9 cm to 0.5 cm.

The robot follows the adjusted trajectory at 30 Hz. After the lift, **did the fist pick up both strands?** In [the authors’ example](https://arxiv.org/pdf/2611.39251v1#page=6), the cameras still saw **94%** of the crossing’s rope voxels on the table. The robot reset the crossing and closed its hand **1 cm lower**. The fraction fell to **0%**. The cameras could check the consequence of a good grip without measuring grip force.

The authors also [changed the starting positions of the arms and rope](https://arxiv.org/pdf/2611.39251v1#page=25). With the same policy and no further rehearsal, the two runs finished in 13 min 43 s and 13 min 47 s. These examples show the plan adapting to different starting poses. Changing the object raises a harder question.

## How much of the lead comes from shuffling?

In [Table 3](https://arxiv.org/pdf/2611.39251v1#page=7), each of ten tasks gets 20 hardware trials. STRING succeeds in **100 of 200**. The strongest general-purpose agent, GPT-6 Astra, succeeds in **5 of 200**. Both had the demonstration, robot interface and STRING World. STRING also had a team of agents reviewing plans, diagnosing failures, retrieving schemas and verifying subgoals. The 50.0% and 2.5% scores compare two complete systems.

In a [separate simulation study](https://arxiv.org/pdf/2611.39251v1#page=24), the authors ran the same coding agent on its own, then with STRING’s planning and review process on MuJoCo, then with that process on STRING World. All three served two pieces of bread. Only STRING World modeled the loaf tearing and shedding crumbs. [Appendix J](https://arxiv.org/pdf/2611.39251v1#page=25) shows which physical effects the agent could observe. How much those effects improve performance on the real robot remains open.

[Table 4](https://string-1-0.github.io/#quantitative) compares four tasks with learned policies. The strongest, FACT, was fine-tuned per task on 10 teleoperated demonstrations and 90 human demonstrations recorded with a tactile glove. STRING used one human demonstration per task and trained no policy network.

{% include string-policy-results.html lang="en" %}

The four-task averages are **43.8%** for STRING and **27.5%** for FACT. Shuffling accounts for $50/(50+10+5+0)$, about **77% of the summed advantage**. Give the other three tasks equal weight on their own and the means are **31.7% and 26.7%**, five points apart. The shuffle deserves a closer look.

[Appendix I](https://arxiv.org/pdf/2611.39251v1#page=21) places all the shuffle failures in the riffle, when cards flew out. Once the packets interleaved and the hands released them, the deck settled and the hands withdrew every time. That last stage is precisely where the rope experience might help.

## Which card moved 7.42 mm?

What should the robot check as the hands leave a deck of cards? I looked at [an exploratory simulation]({{ site.data.string_card_motion.source }}) that tracked 54 cards for 40 ms. This is a separate recording from the 52-card benchmark in [Section 4.1](https://arxiv.org/pdf/2611.39251v1#page=7).

For each card the authors tracked a fixed point on the card and another on the thumb. I projected the relative displacement of each pair onto the initial tangent plane, then averaged the lengths of those projections over the 27 cards in each hand.

At 40 ms the means are **6.93 mm on the left and 7.42 mm on the right**, less than half a millimeter apart. Drag the slider from 20 to 40 ms and watch the gap open up *within* the right packet.

{% include string-card-motion.html lang="en" %}

On the left, all 27 values finish between 6.65 and 7.71 mm. On the right, **16 finish below 1.3 mm and the other 11 above 13 mm**. The average falls in a gap where there isn’t a single card.

The [card-specific schema](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/shuffle/experience/schemas/shuffle_layerwise_support.json) asks the agent to inspect individual layers before release. The recording ends at 40 ms. These point pairs tell us how differently the layers moved relative to the thumb. Establishing slip would also require knowing which surfaces were still touching.

## Did the rope experience help?

The [rope-to-cards replay](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/historical_rope_to_shuffle_demo/schema-application.json) shows how the old record could guide a new task. The authors describe the retrieval as an illustration. The replay shows the hands leaving the deck. It lacks the force measurements needed to tell when the table took the load. It also leaves open whether the agent used that record during the successful hardware trials.

**The robot shuffled successfully in 16 of 20 trials. How many would have succeeded without the rope record?**

I’d start just after the cards interleave, with the same bend in each packet and the same finger positions. Give one version the rope record and withhold it from the other. Then measure the **largest displacement of any one card** as the hands retreat, and count how often a finger catches an edge. One card can ruin a shuffle while the rest of the deck barely moves.

**Paper** · [STRING, arXiv:2611.39251v1](https://arxiv.org/abs/2611.39251v1) · November 29, 2026 · [PDF](https://arxiv.org/pdf/2611.39251v1) · [Robot videos](https://string-1-0.github.io/#qualitative) · [Code and evidence](https://github.com/ExcitedButter/STRING)

Zhi Cao, Zesen Zhao, Zixuan Lu, Yining Hong, Peihao Li, Yin Yang, Zhuoqing Mao, Chenfanfu Jiang, Li Fei-Fei, Jiajun Wu and Huang Huang. The first four authors contributed equally. Jiajun Wu and Huang Huang advised the work jointly.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

两只机器手把绳子往桌上放。一次仿真的最后一个采样点，桌面对绳子的支撑力是 **10.85 牛**。换个动作再试，读数保留两位小数，还是 **10.85 牛**。可其中有一次，机器人的小指蹭到了桌面。

我翻了[那次仿真的碰撞记录](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_d589ce939e062bcf52ea19156cb05a0f7a1e70b7c148322fa9c90765cc0467ca.json)。从第一次到最后一次检测到左手小指碰桌，前后只差 **18 毫秒**。仿真器每 0.25 毫秒检查一次碰撞，记下了 73 个发生接触的时间步。受力数据每 25 毫秒才保存一次，落在这段时间里的采样点只有一个。

[STRING](https://string-1-0.github.io/) 让人示范一次，再由编程智能体在仿真里反复练习。到了真机上，机器人手里有一套参考动作，还有一组用相机就能检查的条件。我想追着其中一条往下看。放绳子时学到的经验，换成两叠扑克牌还能用吗？两只手都得判断，**什么时候才可以撤手？**

## 绳子到底靠谁托着？

研究者从同一个起点出发，试了[三种放绳子的方法](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/schemas/schema_environment_support_handoff.json)。第一种下放得浅，绳子从头到尾都挨着桌面，左手却中途抓脱了。第二种再往下放一些，这回抓住了，小指又擦到了桌面。第三种调整了那根没参与抓握的小指，才避开桌面。

下图取自[第三次仿真保存的 120 个采样点](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_09ef767b75792227a0a97849d9b2e5dc3ed91dfbbf362cd35928e56d2101244f.json)。把滑块拖回起点，再慢慢往右推。最后一秒，留意左手那条线。

{% include string-rope-forces.html lang="zh" %}

一开始，三个力都向上。桌面逐渐接过重量，右手向上托的力从 4.23 牛降到 1.13 牛。左手在每个采样点上都和绳子有两处接触，到最后却在**向下压，压了 1.65 牛**。把这一刻的三个竖直分力加起来，得到 $10.85+1.13-1.65=10.33$ 牛。桌面还得托住左手往下压的那部分力。

假如我给机器人定条规矩，桌面支撑力一过 10 牛就松手，会怎么样？我拿[下放得浅的那次记录](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_a16bd5f2691a946612b5cc81eb86aa461864a665f4b9b80f23a0f376f99d08e5.json)试了一下。第 2.050 秒，读数第一次越过门槛，跳到了 11.15 牛。往前翻一个采样点，早在 25 毫秒前，**左手就已经抓脱了**。

那就等手和绳子分开，接触数归零了，总该算撤出来了吧？再看[调整小指后，右手往回撤的记录](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/events/event_78c829f4d75e3d533ff45f5eff2960140cc0bfea60b08fcdf2c8df51f6e36c8c.json)。从右手开始撤算起，第 1 秒接触数第一次归零。一连 16 个采样点都是零。到第 1.400 秒，右手又碰上了绳子，还往上托了 **5.40 牛**。

[智能体保存的这条经验](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/README.md#先完成支撑转移再撤去操作手)里，先后顺序很重要。先看物体怎么落到桌上，确认桌面接过了重量，再看闲着的手指有没有空间退出来。分步撤手，最后还要检查物体有没有留在原位。作者把这套关系叫作**支撑力的重新分配**。

## 智能体把什么写进了文件？

在 [WISP]({{ '/posts/2026/12/wisp-paper-notes/' | relative_url }}) 里，视觉语言模型直接写出一个小型神经网络的权重，交给这个网络控制手指。读 STRING 时，我也想知道，等智能体练完，机器人拿到的是什么？

先看[人示范的那一遍](https://string-1-0.github.io/#agent)。三台标定过的相机从不同角度拍摄。STRING 逐帧重建人手和物体，把动作映射到机器人身上。[负责排练的 Codex 智能体](https://arxiv.org/pdf/2611.39251v1#page=7)写程序，让机器人在仿真里试不同的动作，同时对照录像中物体的运动估计材料参数。直到仿真里的机器人逐一完成所有子目标，这场排练才算结束。

[STRING World](https://string-1-0.github.io/#simulator) 把每一帧背后的物理量也交给智能体。洗牌时，薄壳有限元模型能算出每张牌怎样弯曲、和别的牌在哪儿接触。切面包时，物质点法可以追踪面包从哪里开始撕裂。吹纸飞机时，纸面让气流改道，气流又推着纸面变形，两边在同一个时间步里一起求解。

算得这么细，要花多少时间？按[表 2](https://arxiv.org/pdf/2611.39251v1#page=6) 的数据，在一张 RTX 5090 上，洗牌仿真往前走 2 毫秒，实际要算 355 毫秒。照这个速度，仿真里过 1 秒，现实里要等**将近 3 分钟**。论文里说洗一次牌平均要 52 秒，只算了真机执行的时间。

翻开[智能体的记录](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/String_Agent/docs/EVENTS.md)，可以分两层看。第一层是**事件**，保留一段连续的采样数据。打开[支撑力重新分配这份记录](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/schemas/schema_environment_support_handoff.json)，搜一下 `withdrawal`，就能找到刚才右手撤离的那一段。取第 40 到 105 号采样点，右手和绳子的接触数最多有 **2** 个。把起点往后挪到第 66 号，最大值就变成了 **0**。为什么手撤开了还得再检查一次？把这两段数据放在一起就明白了。

第二层是**物理图式**（physical schema）。智能体把从事件里归纳出的经验写进一份 JSON 文件，记下有哪些角色、该检查它们之间的哪些关系、先做什么、出了差错有什么迹象。每条判断都能追溯到具体的事件、物理量和采样区间。文件里还专门留了一栏写这份证据能说明多少。比如两只手都撤干净了，绳结能承受多大的拉力，仍然不知道。[表 11](https://arxiv.org/pdf/2611.39251v1#page=20) 统计了七项任务，一共存下 105 个事件和 41 条候选图式。

一项任务可以同时用到好几条图式。把当前的图式组合记作 $A$，其中的关系集合记作 $\Phi_A$。要判断以前存下来的另一组图式 $B$ 值不值得借鉴，STRING 用[公式 14](https://arxiv.org/pdf/2611.39251v1#page=6) 算一算，当前这些关系里，有多大比例能在 $B$ 里找到对应。

$$
S(A,B)=\max_{\pi}\frac{|\{r\in\Phi_A:\pi(r)\in\Phi_B\}|}{|\Phi_A|}.
$$

试着把两边的角色一一配对，找出能对上最多关系的配法 $\pi$。假设当前有四条关系，最好的配法能对上三条，就得 0.75 分。这个分数用来挑出值得参考的旧经验。至于洗牌能有几成把握，还得另测。

看[图 3](https://arxiv.org/pdf/2611.39251v1#page=5)，牌叠接替了绳子，扮演“被放下的物体”。桌面的角色没变，还是从双手那里接过重量。这条经验能提醒机器人在洗牌的**最后一步**检查什么。前面怎样让两叠牌交错落下，还得另外想办法。

## 真机读不到仿真里的力，怎么办？

主智能体负责制定计划、管理图式，另外三个助手分别负责审查计划、诊断失败、验收子目标。主智能体先用最匹配的旧经验给新任务设定初始参数。要是绳子滑了，它可以回查仿真记录，找出哪几根手指丢了哪一段绳子。改好抓法，再从上一个仍然满足条件的检查点接着试。

[附录 G](https://arxiv.org/pdf/2611.39251v1#page=20) 里，打绳结的仿真轨迹长 130 秒，分成 64 段。智能体从中挑出 **4 个目标状态**，依次记下两端怎么交叉、交叉点在拳头下的哪个位置、食指要钩住绳尾的哪一点，以及结打好后两端在哪儿。目标之间的运动轨迹也保留下来，供真机调整。

真机首先得找到交叉点。STRING 把三台 RGB-D 相机测得的空间划成边长 1 厘米的小立方格，每一格叫作一个体素。至少两台相机都认为这格里有绳子，系统才保留它。单股绳高约 3.5 厘米，两股叠起来约 6 厘米，找体素堆得最高的地方，就找到了交叉点。机器人把原计划平移到这里，对照相机画面校准手的位置，再为两条 YAM 机械臂和两只 Sharpa 灵巧手重新求解关节运动。[有一次](https://arxiv.org/pdf/2611.39251v1#page=6)，整套计划平移了 5.8 厘米。经过两轮校准，手的预计落点误差从 5.9 厘米缩小到 0.5 厘米。

机器人按 30 Hz 执行调整后的轨迹。拳头合拢再抬起来，**两股绳子都抓起来了吗？** [论文里的这次尝试](https://arxiv.org/pdf/2611.39251v1#page=6)，第一次抓完，相机看见交叉处仍有 **94%** 的绳子体素留在桌面上。机器人重新摆好交叉处，把手再往下移 **1 厘米**才合拢。这个比例降到了 **0%**。相机测不到握力，却看得见抓牢之后绳子应该去哪儿。

作者还[换了绳子和机械臂的起始位置](https://arxiv.org/pdf/2611.39251v1#page=25)，沿用同一套策略，没再排练。两次分别用了 13 分 43 秒和 13 分 47 秒，都打成了结。这说明起手的位置变了，计划还有办法跟着调。要是连手里的东西都换了呢？

## 洗牌一项，贡献了多少优势？

[表 3](https://arxiv.org/pdf/2611.39251v1#page=7) 测了十项真机任务，每项 20 次。STRING 共成功 **100 次**，表现最好的通用智能体 GPT-6 Astra 成功 **5 次**。两边都有同一份示范、机器人接口和 STRING World。STRING 还配有一整套审查计划、诊断失败、检索图式和验收子目标的流程。50.0% 和 2.5% 这两个成绩，比较的是整套系统。

[图 9](https://arxiv.org/pdf/2611.39251v1#page=24) 里还有一组切面包的仿真对照。第一轮让编程智能体自己想办法。第二轮加上 STRING 的规划和复核流程，在 MuJoCo 里试。第三轮换成 STRING World。三轮都把两块面包端上了盘子，只有第三轮能看到面包撕裂、碎屑掉下来。[附录 J](https://arxiv.org/pdf/2611.39251v1#page=25) 展示了各个仿真器能让智能体观察到哪些物理现象。多看到这些细节，真机能多成功几次，这组实验没测。

[表 4](https://string-1-0.github.io/#quantitative) 另选四项任务，和训练出来的策略比较。其中成绩最好的 FACT 在每项任务上用 10 条遥操作示范和 90 条戴着触觉手套录制的人类示范做微调。STRING 每项看一次人类示范，没有训练策略网络。

{% include string-policy-results.html lang="zh" %}

四项平均成功率，STRING 是 **43.8%**，FACT 是 **27.5%**。把末列的差值加起来，洗牌一项就占了 $50/(50+10+5+0)$，约 **77%**。单看其余三项，仍然每项等权，两边的平均成功率分别是 **31.7% 和 26.7%**，相差 5 个百分点。

那就回头细看洗牌。[附录 I](https://arxiv.org/pdf/2611.39251v1#page=21) 说，失败都发生在两叠牌交错落下的阶段，有牌飞了出去。一旦顺利交错、放开，后面让牌叠落稳、把手撤出来，每次都成功了。恰好是这最后一步，可能用得上放绳子的经验。

## 到底哪张牌挪了 7.42 毫米？

放绳子的经验提醒机器人，手撤开时要看东西留在了哪儿。可手里有一叠牌，**该看整叠，还是一张一张看？**

[论文第 4.1 节](https://arxiv.org/pdf/2611.39251v1#page=7) 测仿真速度时用的是 52 张牌。我翻到[另一段仿真记录]({{ site.data.string_card_motion.source }})，用的是 54 张牌，只录了 40 毫秒。作者在每张牌上选一个点，在对应的拇指上也选一个点，一直跟踪这对点。两点相对移动时，一部分运动让牌靠近或远离拇指，另一部分沿着起始时刻的切平面。图里量的是后一部分有多长。

我把左右手各自 27 张牌的读数取了平均。第 40 毫秒，**左边 6.93 毫米，右边 7.42 毫米**，只差了不到半毫米。试着把滑块从 20 毫秒拖到 40 毫秒，留意右边那叠牌里面发生了什么。

{% include string-card-motion.html lang="zh" %}

左边 27 张牌的读数都落在 6.65 到 7.71 毫米之间。右边呢？**16 张低于 1.3 毫米，剩下 11 张全都超过了 13 毫米。** 均值 7.42 毫米，正好落在一张牌也没有的空当里。

作者给洗牌单独记了一条[逐层检查支撑的图式](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/shuffle/experience/schemas/shuffle_layerwise_support.json)，提醒智能体松手前看看哪些牌最缺支撑。这 40 毫秒能看出各张牌相对拇指的运动差别。要断定哪张牌真的在指尖打了滑，还得知道当时哪些地方贴在一起。

## 放绳子的经验到底帮了多大忙？

作者在[回放说明](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/historical_rope_to_shuffle_demo/schema-application.json)里说，画面里调出放绳子的图式，是为了演示旧经验可以怎样用。回放能看到机器手逐渐离开牌叠，却没有记录支撑力的大小和方向，单凭它看不出桌面什么时候接过了重量。真机那几次成功的洗牌，智能体当时有没有查这条记录，回放也回答不了。

**真机洗牌 20 次，成功了 16 次。拿掉放绳子的经验，还能成功几次？**

我会从两叠牌刚交错的那一刻开始做对照。把牌弯到同样的程度，手指也放在同样的位置。一组能查到放绳子的记录，另一组查不到。撤手时，量一量**挪得最远的那张牌**走了多远，再数数有几次手指勾住了牌边。整叠牌看起来纹丝不动，只要带走一张，这次洗牌就可能白费了。

**论文** · [STRING，arXiv:2611.39251v1](https://arxiv.org/abs/2611.39251v1) · 2026 年 11 月 29 日 · [PDF](https://arxiv.org/pdf/2611.39251v1) · [真机演示](https://string-1-0.github.io/#qualitative) · [代码与实验记录](https://github.com/ExcitedButter/STRING)

作者为 Zhi Cao、Zesen Zhao、Zixuan Lu、Yining Hong、Peihao Li、Yin Yang、Zhuoqing Mao、Chenfanfu Jiang、Li Fei-Fei、Jiajun Wu 和 Huang Huang。前四位贡献相同，Jiajun Wu 和 Huang Huang 共同指导。

</div>

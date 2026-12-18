---
title: "[Project Notes] Why a 4 cm Shift Makes DexTutor’s Robot Switch Hands"
title_zh: "[项目笔记] 笔筒挪了 4 厘米，DexTutor 的机器人为什么就换手了？"
date: 2026-12-19
permalink: /posts/2026/12/dextutor-project-notes/
excerpt: "DexTutor uses coding agents to write success checks and generate demonstrations for dexterous hands. Two marker replays reveal what triggers a handoff. Training curves from four tasks show how the source of the demonstrations affects learning speed."
tags:
  - Project Notes
  - Dexterous Manipulation
  - Bimanual Manipulation
  - Coding Agents
  - Imitation Learning
  - Reinforcement Learning
  - Vision-Language-Action
  - Sim-to-Real
---

<div data-lang="en" markdown="1">

Watch the right hand take a marker out of a black pen holder. In [one replay](https://dextutor.github.io/viewer/index.html?task=marker_to_blue_holder&cell=c122&autoplay=1), it carries the marker straight to the blue holder. In [the other](https://dextutor.github.io/viewer/index.html?task=marker_to_blue_holder&cell=c123&autoplay=1), it stops near the middle of the table and passes the marker to the left hand.

The blue holder moved just **4 cm** between setups. Pause both replays at **9 seconds** and the two marker positions are almost **29 cm apart** along that same axis.

{% include dextutor-marker.html lang="en" %}

I sampled the marker’s lateral position every 0.2 seconds in both simulations. Drag the slider from 8 to 9.4 seconds and follow the dashed line. The marker barely moves sideways while the left fingers close around it and the right fingers let go.

Both runs come from the same **teacher program**. The [simplified program](https://dextutor.github.io/viewer/data/tasks/marker_to_blue_holder/program.json) calls for a handoff when the destination is more than 30 cm past the robot’s midline. The blue holder sits 46.8 cm forward in both runs. At exactly 30 cm to the left, the right hand keeps the marker. At 34 cm, the program takes the handoff branch.

In [DexTutor](https://dextutor.github.io/), a coding agent writes that program. A separate **student policy** learns from its demonstrations. The teacher can read the holder’s coordinates. The student has to decide what to do from images, its own joint state and a sentence. How much of the teacher’s skill survives that change?

## Who decides whether the handoff worked?

The instruction asks for the marker to end up in the blue holder. Either hand can put it there. The [agent’s check](https://dextutor.github.io/viewer/data/tasks/marker_to_blue_holder/manifest.json) requires the holder to be upright at the end and the marker to rest inside it, supported by the holder, with the robot letting go. A hand must have touched the marker along the way. The 30 cm rule belongs to the teacher alone. A student that finds a good one-handed reach at 34 cm can still pass.

Change the verb and the path can matter. To **pour** a brick from a small bowl into a large one, a robot could get the right final picture by picking up the brick and dropping it in. [DexTutor’s pouring check](https://dextutor.github.io/#method) rules out gripping or pushing the brick. It also checks that the small bowl tilts at least 30° when the brick leaves and that the brick stays still in the large bowl for the final third of a second.

DexTutor freezes the check before the solver writes a line of code. One agent builds randomized scenes in Genesis and reserves some layouts for evaluation. A second agent writes the check and verifies that doing nothing fails. The solver can read the check while developing its program. A reviewer from a different model family looks for shortcuts and unsafe contacts. Only the agent that wrote the check can amend it. Of 16 accepted changes, 14 made the checks stricter.

One reason to audit the checks is visible in the [marker replay list](https://dextutor.github.io/viewer/data/tasks/marker_to_blue_holder/manifest.json). I counted **seven** entries where the original task check passed and the agent’s check failed. The [viewer’s selection code](https://dextutor.github.io/viewer/viewer.js) skips those entries. Dragging the holder selects the nearest of **233** retained successes, including **48** handoffs. Those counts describe the replay collection. They cannot tell us how often a random placement will work.

The authors also [compared the checks with human judgments](https://dextutor.github.io/#checks) on 950 trials. Cohen’s κ, a measure of agreement adjusted for chance, was **0.72** between the checks and people and **0.75** between two people. Even “pick up” leaves a choice for the grader. Does a brief lift count if the object falls back down?

## What the teacher can demonstrate

The teacher can query exact poses, velocities, mesh geometry and contact forces. For a grasp, the program can specify where each finger should touch and the surface normal there. Inverse kinematics places the fingertips, and force readings tell the program whether they made contact. If the pen slips, the marker program waits for it to stop rocking and approaches again along its axis.

Once a program works, the team can run it on more layouts and keep the trials that pass. DexTutor reports [over 150 tasks](https://dextutor.github.io/#tasks) solved by teacher programs. In a [comparison on 66 generated tasks](https://dextutor.github.io/#reach), programs succeeded at least once on **58**, and human teleoperators managed **40** in one collection round with the same scenes and hand controller. When the authors required success on at least nine of ten unseen layouts, **27 programs** cleared that bar.

Now put the student in control. The team fine-tunes a pretrained vision-language-action policy with one first-person view, two wrist camera views, joint states and the instruction. The robot runs this policy without calling a coding agent. During development, an agent can review failed attempts and change the teacher, add examples or adjust the reward.

Consider two tasks in the [fine-tuning results](https://dextutor.github.io/#chart-table). The marble and jar teachers each passed **20 of 20** held-out trials. Their students managed **72 of 100** and **17 of 100** respectively. On the jar task, replaying recorded commands without feedback led to drift, so the team filtered demonstrations by replay. A teacher’s perfect record gives little indication of how easily a student can imitate it.

## Where the 44% saving comes from

With just **five demonstrations per task** across 29 tasks, fine-tuning gave **12.7%** success with program demonstrations and **14.1%** with teleoperation. The 95% confidence interval for the difference ran from −8.5 to +6.0 percentage points. This experiment leaves the ranking open.

The [reinforcement learning experiment](https://dextutor.github.io/#learning) asks a different question. Start two students with **50 demonstrations each** per task. Give both the same staged rewards and the same reinforcement learning (RL) algorithm, proximal policy optimization (PPO). How many steps does each need to reach 90% success for the first time?

{% include dextutor-steps.html lang="en" %}

I took the first qualifying evaluation from each [published training curve](https://dextutor.github.io/data/rl_curves.json). On the marker task, the program-trained student saved 15 of 36 steps, or **41.7%**. Giving each task equal weight yields **44.4%** on average. Adding up the steps first gives **105 versus 174**, a **39.7%** reduction. The first calculation gives the quick marble task as much weight as the much longer pouring task.

There is one run per curve, and a first crossing can be brief. At step 69 the pouring student trained on program demonstrations succeeded **116 times in 128 trials**. At step 72 it managed **115**. One fewer success put it back below 90%. Requiring three consecutive evaluations at or above 90% would move its first qualifying streak to steps **99, 102 and 105**. The teleoperation curve shows no such streak through its last evaluation at step 126.

Can the check itself supply the reward? In a [separate pouring experiment](https://dextutor.github.io/#beyond), the authors built a reward from the frozen check. It matched the staged reward at **86.7%** success at the same training step. That gives the check a third use, alongside filtering demonstrations and grading students.

## Did the student learn when to switch hands?

The authors report that RL raised average success across four pilot tasks from **62% to 97% in simulation**. Look at the last evaluation for each single-task student trained on program demonstrations in the [curve data](https://dextutor.github.io/data/rl_curves.json). On pouring, the student beat the teacher, **123 to 100** successes out of 128. On the marker task, the teacher still led, **125 to 120**. Neither score tells us which hand placed the pen.

Layout matters too. In a [separate experiment](https://dextutor.github.io/#beyond), pouring reached **97%** on default layouts and **37.5%** on more widely spaced starting positions after 90 RL steps. The [real robot videos](https://dextutor.github.io/#real) show policies transferred directly to two Tianji Marvin arms with Wuji five-finger hands. The team matched starting positions to simulation within about 1 cm. The videos give examples of transfer, with no aggregate hardware success rate reported.

I’d go back to the two pen holders. Keep the forward distance fixed, move the blue holder from 26 to 38 cm left of center in 1 cm increments, and repeat each placement. Plot **how often the student switches hands** alongside **how often it succeeds**. If handoffs start at 31 cm, the student matches the teacher’s rule on this grid. If the student keeps reaching with one hand and still places the marker reliably, it has found another solution the check allows.

**Source** · Junyi Cao, Sikai Li and colleagues, [*DexTutor: Coding Agents Are Scalable Teachers for Dexterous Visuomotor Policies*](https://dextutor.github.io/#cite), project blog, 2026.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

机器人要把一支记号笔从黑色笔筒移到蓝色笔筒。[第一次回放](https://dextutor.github.io/viewer/index.html?task=marker_to_blue_holder&cell=c122&autoplay=1)里，机器人用右手抽出笔，直接送进蓝色笔筒。[第二次回放](https://dextutor.github.io/viewer/index.html?task=marker_to_blue_holder&cell=c123&autoplay=1)里，右手把笔送到桌子中间就停了下来，等左手接过去。

蓝色笔筒只挪了 **4 厘米**。把两段回放都停在**第 9 秒**，笔的横向位置却相差将近 **29 厘米**。

{% include dextutor-marker.html lang="zh" %}

我从两段仿真记录里每隔 0.2 秒取一次笔的横向坐标，画出了上面两条线。把滑块从第 8 秒拖到第 9.4 秒，留意虚线。笔几乎没有左右移动。这段时间里，左手合拢手指握住笔，右手才松开。

两次运行的是同一个**教师程序**。作者给出的[简化代码](https://dextutor.github.io/viewer/data/tasks/marker_to_blue_holder/program.json)里有个条件，蓝色笔筒在机器人中线左侧**超过 30 厘米**时才换手。两次笔筒都摆在机器人前方 46.8 厘米处。第一次恰好偏左 30 厘米，右手拿到底。第二次偏左 34 厘米，触发了换手动作。

在 [DexTutor](https://dextutor.github.io/) 里，编程智能体负责写这段程序，**学生策略**跟着程序的示范学。老师能直接读取笔筒坐标，学生拿到的只有相机画面、自身关节状态和一句文字指令。换了这套输入，学生能学到老师的几分本事？

## 换不换手，谁说了算？

任务只要求把记号笔从黑色笔筒移到蓝色笔筒。[智能体写的判定条件](https://dextutor.github.io/viewer/data/tasks/marker_to_blue_holder/manifest.json)要求结束时蓝色笔筒直立，笔在筒内静止，由笔筒支撑，机械手已经松开。过程中还得有一只手碰过笔。至于偏左多少厘米需要换手，那是老师自己的解法。笔筒偏左 34 厘米时，学生如果能用一只手稳稳把笔放进去，照样得分。

换个动词，过程就重要了。假设任务是把小碗里的积木**倒**进大碗。机器人要是直接捏起积木放进大碗，光看最后一帧也挑不出毛病。[这道题的判定程序](https://dextutor.github.io/#method)禁止手抓取或推动积木，还要检查积木离开小碗的瞬间，碗是否至少倾斜了 30°，以及最后三分之一秒里积木是否一直静止在大碗内。

DexTutor 先定评分标准，再写解题程序。一个智能体在 Genesis 里随机摆放物体，留出部分布局做测试。另一个智能体把任务要求写成可执行的检查，确认机器人原地不动或空等都无法过关，然后冻结规则。负责求解的智能体能读规则。团队再用另一系列的模型来审查代码和执行记录，检查机器人有没有钻空子，接触物体时有没有危险动作。遇到争议，只有写规则的智能体可以改规则。作者报告的 16 次获准修改中，14 次收紧了条件。

我在[记号笔任务的回放清单](https://dextutor.github.io/viewer/data/tasks/marker_to_blue_holder/manifest.json)里数到了 **7 条**有分歧的记录。任务原有的判定程序给了通过，智能体写的判定程序却判了失败。[回放器的筛选逻辑](https://dextutor.github.io/viewer/viewer.js)会跳过这几条。拖动蓝色笔筒时，它会从保留的 **233 条**成功记录里找位置最近的一条播放，其中 **48 条**有换手动作。这些回放能让我们看清机器人怎么换手。想知道笔筒随便一摆有多大把握成功，还得另做测试。

作者还把[950 次执行的结果交给人来评判](https://dextutor.github.io/#checks)。用 Cohen’s κ 衡量判断的一致性，扣除偶然吻合的影响后，程序与人的一致性为 **0.72**，两位评审之间为 **0.75**。有些分歧得回到指令本身。比如“拿起来”，刚离开桌面又掉下去，算不算拿起来过？

## 老师会做，学生能学会多少？

教师程序可以查物体的精确位姿、速度、网格几何和接触力。写抓取动作时，智能体为每根手指指定接触点和表面法向，逆运动学求解器把指腹送到位，再根据各指受力确认有没有碰到。记号笔要是滑了，程序会等笔不再晃动，沿着笔身的轴线重新下探，再捏一次。

一段程序跑通后，就能换一批布局继续跑，留下通过检查的示范。DexTutor 报告教师程序已完成 [150 多项任务](https://dextutor.github.io/#tasks)。在[人机都尝试过的 66 项生成任务](https://dextutor.github.io/#reach)中，程序至少成功过一次的有 **58 项**。人类操作员用相同的场景和机械手控制器，经过一轮遥操作采集，完成了 **40 项**。把要求提高到 10 个未见过的布局中至少成功 9 次，能过关的程序有 **27 个**。

轮到学生，团队用示范微调一个预训练的视觉语言动作模型（VLA）。输入包括一路第一视角画面、两路腕部相机画面、关节状态和文字指令。真机运行时，策略直接控制机器人。训练期间，编程智能体还可以查看失败回放，修改教师程序、补示范或调整奖励。

看[微调后的成绩](https://dextutor.github.io/#chart-table)。弹珠和罐子两项任务，老师在留出的布局上都是 **20 次全部成功**。学生各试 100 次，弹珠成功了 **72 次**，罐子只成功了 **17 次**。罐子任务中，关掉反馈、照着记录重放动作，轨迹就会逐渐偏离。团队已经根据重放结果筛过一遍示范。单看老师的满分，很难猜到哪项任务更难学。

## 训练步数减少 44%，怎么算出来的？

在 29 项任务上，每项只给 **5 条示范**做微调，用程序示范的学生成功率为 **12.7%**，用遥操作示范的学生为 **14.1%**。两组之差的 95% 置信区间从 −8.5 到 +6.0 个百分点，单凭这组实验还分不出高下。

接下来的[强化学习实验](https://dextutor.github.io/#learning)换了一个问法。每项任务给两组学生**各 50 条示范**做微调，再用相同的分阶段奖励和近端策略优化算法（PPO）做强化学习。两组学生分别要练多少步，评估成功率才会第一次达到 90%？

{% include dextutor-steps.html lang="zh" %}

我从[公开的训练曲线](https://dextutor.github.io/data/rl_curves.json)里找出每组第一次达标的评估点。拿记号笔来说，用程序示范少练了 15 步，以遥操作组的 36 步为基准，省下 **41.7%**。四道题各算一次再取平均，得到 **44.4%**。如果先把步数加起来，两组分别用了 **105 步和 174 步**，节省比例是 **39.7%**。区别在于，按任务平均时，捡弹珠和倒积木各占四分之一。按总步数算，训练更久的倒积木占比就大了。

每条曲线只来自一次训练，第一次过线也可能只维持一次评估。倒积木时，用程序示范的学生在第 69 步做了 128 次测试，成功 **116 次**。第 72 步成功 **115 次**，少这一次就又跌回了 90% 以下。我试着把标准改成连续三次评估都达到 90%，这组学生第一次满足要求是在第 **99、102、105 步**。遥操作组的曲线记录到第 126 步，期间没有出现过连续三次达标。

能用判定程序直接设计奖励吗？作者在[另一组倒积木实验](https://dextutor.github.io/#beyond)里试过。用冻结的判定条件构造奖励，在相同训练步数下，成功率与分阶段奖励持平，都是 **86.7%**。这样一来，同一套规则就有了三种用途，既能筛选示范、给学生打分，也能在强化学习时提供奖励。

## 学生学会判断何时换手了吗？

作者报告，经过强化学习，四项试点任务的**仿真平均成功率从 62% 提高到 97%**。再看[训练曲线数据](https://dextutor.github.io/data/rl_curves.json)里用程序示范训练的单任务学生。取各自最后一次评估，同样是 128 次测试，倒积木时，学生成功 **123 次**，超过了老师的 **100 次**。移动记号笔时，老师仍以 **125 次**领先学生的 **120 次**。光看成功次数，我们还是不知道学生用哪只手放的笔。

物体怎么摆也会影响结果。在[另一组实验](https://dextutor.github.io/#beyond)里，经过 90 步强化学习，倒积木在默认布局上的成功率为 **97%**，扩大初始摆放范围后为 **37.5%**。[真机视频](https://dextutor.github.io/#real)展示了仿真策略直接迁移到两条 Tianji Marvin 机械臂和两只 Wuji 五指手上的效果。团队把实物初始位置和仿真对齐到约 1 厘米以内。项目页给出了真机案例，未报告真机总体成功率。

我想把开头的两个笔筒再摆回去。固定前后距离，让蓝色笔筒从中线左侧 26 厘米移到 38 厘米，每隔 1 厘米多试几次，画出**换手率**和**任务成功率**两条曲线。如果学生从 31 厘米开始换手，就和老师在这组位置上的选择一致。如果学生一路用右手，仍能稳稳地把笔放进去，那它也找到了一种评分规则允许的解法。

**原文** · Junyi Cao、Sikai Li 等，[《DexTutor: Coding Agents Are Scalable Teachers for Dexterous Visuomotor Policies》](https://dextutor.github.io/#cite)，项目博客，2026 年。

</div>

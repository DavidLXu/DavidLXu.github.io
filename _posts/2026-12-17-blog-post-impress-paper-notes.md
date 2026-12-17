---
title: "[Paper Notes] ImPress: Imitation Learning from VR Human Demonstrations via Contact Pressure-Guided Retargeting"
title_zh: "[论文笔记] ImPress 如何用接触压力把 VR 里的人手示范迁移到夹爪和灵巧手"
date: 2026-12-17
permalink: /posts/2026/12/impress-paper-notes/
excerpt: "ImPress uses simulated pressure from VR demonstrations to guide grasp search and keep insertion surfaces clear. Successful robot grasps then supply a contact reward for fine-tuning diffusion policies."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Bimanual Manipulation
  - Retargeting
  - Imitation Learning
  - Model Predictive Control
  - Diffusion Policy
  - Reinforcement Learning
  - Contact Pressure
  - Virtual Reality
  - Simulation
---

<div data-lang="en" markdown="1">

**Can a robot fail an insertion the moment it picks up the peg?**

In ImPress, a square peg has to enter a socket by at least **50 mm**. Imagine closing a parallel gripper so that only 30 mm sticks out past the jaws. The grasp can be perfectly stable. Push straight ahead and the jaws hit the rim with 20 mm still to go. Try moving the grip back along the peg.

{% include impress-peg.html lang="en" %}

ImPress uses a human demonstration to anticipate that problem. **Where the hand pressed** suggests where to try a grasp. **Where the peg later pressed against the socket** tells the robot which surfaces to leave clear. A two-jaw gripper can use both clues without deciding which jaw corresponds to the human thumb.

That is how ImPress approaches **retargeting**, the problem of turning a human demonstration into commands a different hand can execute. Once the robot succeeds, its own contact history becomes the reference for training a policy.

In [Figure 5](https://arxiv.org/pdf/2612.22931v1#page=8), look down the first column at the different grasps, then down the last at the exposed end of the peg. The [project's retargeting viewer](https://vr-impress.github.io/#stage-2) lets you replay *Square Peg Insertion* with all three robots. The 50 mm threshold comes from [Table 5](https://arxiv.org/pdf/2612.22931v1#page=16). The 30 mm grip above is my example.

## Where does the pressure come from?

An operator wearing a Meta Quest closes an empty hand in the air. The headset tracks the motion and drives a **target hand**. A second, simulated hand follows it through a force-limited controller. When the simulated fingertips meet the peg, they stop. The target fingers keep closing. The controller turns the growing gap into grip force.

The [collection system](https://vr-impress.github.io/#stage-1) runs Isaac Lab with Newton. Its hydroelastic contact model assigns pressure to small patches of overlapping surfaces according to local penetration depth. That makes the reading useful for comparing which patches carried more load. Its absolute value depends on the simulated material, so ImPress never asks a robot to match the human pressure in pascals.

The same solver can tell us where the peg rubs the inside of the socket. ImPress records hand and object states alongside those patches at **250 Hz**. The dataset contains **7,100 successful demonstrations**, 100 for each of 71 tasks. Of these, 4,193 include contact between objects. A recording of the fingertips alone would miss this part of the interaction.

## How pressure changes the search

ImPress divides the demonstration into contact windows. For each window, it generates candidate grasps using the human wrist pose and the load on the object. A candidate is discarded if a pad would occupy a patch that touches another object during that window. The remaining grasps still have to satisfy joint limits, avoid collisions and support the forces and moments needed to move the object. The best candidates get a full simulated trial before planning begins. [Appendix B.3](https://arxiv.org/pdf/2612.22931v1#page=17)

The planner adjusts the contacts directly. With $P$ pads, each grasp has $2P+2$ variables. Two slide the whole pattern along the surface. With one pad as an anchor, each of the others gets two more directions of adjustment. The last two variables control roll and finger closure. Contact inverse kinematics turns the proposed changes into wrist and finger targets.

**How much more often will the planner try a heavily loaded patch?** The authors divide the object surface into 160 regions. For nearby regions with compatible surface normals, the probability of proposing a shift toward region $r$ follows this rule.

$$
q_{\rm demo}(r) \propto L_r\exp\!\left(-\frac{\|\delta_r-\mu\|^2}{2h^2}\right).
$$

Here $L_r$ is the accumulated load on the region, $\delta_r$ is the shift that would put the grasp center there, $\mu$ is the current shift and $h$ sets the search radius. I've dropped the index for the current grasp update in [Equation 1](https://arxiv.org/pdf/2612.22931v1#page=5).

Suppose two equally close patches carried loads in a ratio of four to one. The heavier one gets four times the sampling weight. Now put that patch two bandwidths from the current proposal and the lighter one right at the center. Within this proposal, the ratio falls to $4e^{-2}\approx0.54$. **Even the human's strongest contact can lose to a nearby alternative.**

Model predictive path integral control (MPPI) mixes this proposal with a Gaussian fitted to the eight best samples from the previous update. The human contribution starts at 70% and falls to a floor of 15%. Each replanning step runs three rounds of 32 candidates over a three-second horizon, then executes 0.25 seconds.

For the peg, the score includes alignment relative to the socket, contact gaps and insertion depth. The planner can change its grip as long as the object moves appropriately. The final success rule is applied only after execution. [Appendix B.5–B.8](https://arxiv.org/pdf/2612.22931v1#page=18)

## How much of the gain comes from pressure?

[Table 2](https://arxiv.org/pdf/2612.22931v1#page=7) covers **eight tasks**, with 100 demonstrations per task retargeted once each to a Robotiq 2F-140 gripper, a four-finger Allegro and a five-finger Sharpa. Across 2,400 attempts per method, ImPress reaches **72.4%** and the strongest overall baseline, SPIDER with contact guidance, reaches **32.0%**. That gap of **40.4 percentage points** compares two complete systems.

Even the word “guidance” means different things here. SPIDER uses temporary virtual actuators to pull the object along the demonstration during optimization. ImPress uses the pressure map to decide which grasps to try.

The [ablation in Section 4.2](https://arxiv.org/pdf/2612.22931v1#page=8) asks a narrower question. The authors remove pressure guidance from grasp proposals, MPPI sampling and the missing-contact cost. They keep the human wrist seed and contact timing. Average success drops by **2.2 percentage points**.

{% include impress-ablation.html lang="en" %}

The three gains at the top of the chart account for more than the overall improvement. With equal weight per task, the other five average $(8\times2.2-9.3-9.0-4.3)/5=-1.0$ points. That estimate uses the rounded numbers in the paper. It leaves the individual effects on the two peg tasks unknown.

On square peg insertion alone, the full system succeeds **88 times out of 100** with Robotiq, **16** with Allegro and **36** with Sharpa. All three baselines score zero on this task. The peg makes it easy to see why a grasp needs to leave room. Dish racking and cube handover give the clearest evidence for the added value of the pressure signal.

## Whose grip does the policy learn?

What if the gripper found a steadier hold a few millimeters from where the human pressed? The policy gets to keep that discovery. For each task and robot, ImPress uses **that robot's successful executions** to find the smallest set of surface regions carrying 80% of the accumulated normal load on each object part. The median force on those regions during contact becomes the reference force.

The authors train a diffusion policy by behavior cloning (BC) on successful robot trajectories, including trials replayed successfully in new layouts. The [policy](https://arxiv.org/pdf/2612.22931v1#page=21) predicts 16 steps of wrist and finger commands. It executes eight at 50 Hz before observing again, an interval of 0.16 seconds. It sees the wrist and fingers, object-relative poses and task progress. **Pressure enters training through the reward. The policy can run without reading a pressure sensor.**

For reinforcement learning (RL), the authors use [DPPO](https://arxiv.org/pdf/2612.22931v1#page=23) to fine-tune the diffusion model's denoising steps. They add a contact reward to the rewards for task progress and completion. For a part in contact, let $\eta$ be the fraction of normal force on the selected regions, $F$ the force there and $\hat F$ the reference. Its contribution to [Equation 5](https://arxiv.org/pdf/2612.22931v1#page=5) is

$$
(2\eta-1)+\beta\min(F/\hat F,1).
$$

The coefficient $\beta$ weights the second term. Put 90% of the force on the selected regions and the first term gives +0.8. Put 10% there and it gives −0.8. Once $F$ reaches the reference, squeezing harder earns nothing extra from the second term. A robot that takes a little longer to reach the mug can still earn the same contact reward when it gets there.

[Table 3](https://arxiv.org/pdf/2612.22931v1#page=8) reports policy results for turning a handle, opening a mixer, flipping a mug and placing a dish in a rack. Peg insertion is absent from this test. Each task–robot pair gets three seeds and 300 trials per seed on unseen layouts with perturbed mass and friction.

BC averages **32.9%**, motion-guided RL **52.1%** and contact-guided RL **55.7%**. Both RL variants start from the same pretrained policy. Their reported means differ by **3.6 percentage points**. Contact guidance has a higher mean in 10 of 12 pairs. On Sharpa, motion guidance edges it out on handle turning and mug flipping.

## What I would test next

All three robots have floating wrists in simulation. Add an arm and a perfectly good grasp might bring the elbow down onto the table. I'd repeat the peg experiment with an arm attached and count how many attempts survive each step of the task. Can the arm reach the grasp, lift the peg and still advance the full 50 mm? That would tell me how often a grasp that leaves enough room for the socket also leaves enough room for the robot.

**Paper** · [ImPress, arXiv:2612.22931v1](https://arxiv.org/abs/2612.22931v1) · December 14, 2026 · [Project and videos](https://vr-impress.github.io/) · [PDF](https://arxiv.org/pdf/2612.22931v1)

Yuemin Mao, Richard Xu, Uksang Yoo, Romina Mir, Kalie Ching, Jonathan Francis and Jeffrey Ichnowski. The first three authors contributed equally.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

**方销抓得很稳，为什么还没对准孔就已经知道插不进去了？**

ImPress 有个任务，要求把一根方销插进孔里至少 **50 毫米**。假设平行夹爪夹得很稳，销头却只露出 30 毫米。对得再准，往前一推，夹爪也会先撞上孔口，还差 20 毫米。拖动下面的滑块，把夹爪往后挪一点试试。

{% include impress-peg.html lang="zh" %}

ImPress 的做法是，先把人的整段示范看完，再决定从哪儿下手。**人手在哪儿使过劲**，告诉机器人可以先试着抓哪里。**稍后方销又在哪儿碰到了孔壁**，告诉机器人抓的时候要给哪些地方腾出空间。两指夹爪也能用上这两条信息，连哪一边算人的拇指都不用指定。

把人做的动作变成另一只手能执行的指令，这一步叫**重定向**。ImPress 先用人手的接触记录帮机器人找到抓法。等机器人做成了，再用它自己的接触记录训练策略。

看[论文图 5](https://arxiv.org/pdf/2612.22931v1#page=8) 时，可以先竖着看第一列，比较人和三种机器手各自抓住了哪里，再看最后一列，注意它们都给销头留出了多少空间。[项目页的重定向演示](https://vr-impress.github.io/#stage-2)里选 *Square Peg Insertion* 就能看到完整动作。插入 50 毫米是[表 5](https://arxiv.org/pdf/2612.22931v1#page=16) 的成功判据，露出 30 毫米是我为解释原理举的例子。

## 人在空中捏了一下，压力从哪儿来？

操作员戴着 Meta Quest，空手做一个捏合动作。头显跟踪手指，驱动仿真里的一只**目标手**。另一只受物理约束的手通过限力控制器跟着它动。碰到方销时，仿真手指停在表面，目标手指还在往里收。两者之间的偏差就这样变成了夹持力。

[这套采集系统](https://vr-impress.github.io/#stage-1)在 Isaac Lab 里用 Newton 做物理仿真。它采用水弹性接触模型，把两个表面相互挤压的区域分成许多小面片，按局部穿透深度计算压力。头显测到的是动作，压力来自仿真。哪块地方承受的载荷更大，可以拿来比较。至于具体有多少帕，还取决于仿真里的材料参数，ImPress 也就没有要求机器人照着这个数去捏。

同一个求解器还能算出孔里发生了什么。ImPress 以 **250 Hz** 同步记录手和物体的状态，以及接触面上的压力。71 个任务各采集 100 条成功示范，共 **7,100 条**，其中 4,193 条包含物体之间的接触。如果只在指尖装传感器，方销和孔壁之间的这次接触就看不到了。

## 有了压力分布，机器人怎么选抓点？

ImPress 先按人手与物体持续接触的时段，把示范切成若干个窗口。每个窗口里，算法根据人的手腕位姿和物体表面的受力分布提出一批抓法。如果某块指垫会挡住方销在这段时间里要与孔壁接触的地方，算法就淘汰这个抓法。剩下的还要检查关节限位、碰撞，以及这些接触能否提供搬动物体所需的力和力矩。得分靠前的抓法先在仿真里从头到尾试一遍，再进入规划。[附录 B.3](https://arxiv.org/pdf/2612.22931v1#page=17)

规划器直接调整接触位置。假设有 $P$ 块指垫，一次抓取就有 $2P+2$ 个变量。整组接触点沿物体表面平移，用掉两个变量。留一块指垫作基准，其余每块各有两个方向可以微调。最后两个变量分别管绕夹持轴转多少、手指再收紧多少。接触逆运动学负责把这些调整换算成腕部位姿和手指关节目标。

**人手在某处压得更重，机器人选中这里的概率能增加多少？** 作者把物体表面划成 160 个区域。先挑出离当前抓取中心够近、表面法向又适合夹持的区域，再按下面的权重抽样。我把[公式 1](https://arxiv.org/pdf/2612.22931v1#page=5) 里表示当前这次抓取调整的下标省掉了。

$$
q_{\rm demo}(r) \propto L_r\exp\!\left(-\frac{\|\delta_r-\mu\|^2}{2h^2}\right).
$$

$L_r$ 是区域 $r$ 上累积的载荷，$\delta_r$ 是把抓取中心移到这里所需的位移，$\mu$ 是当前位移，$h$ 控制搜索范围。

举个例子。两块区域离当前方案一样远，甲承受的载荷是乙的 4 倍，甲被抽中的概率也就是乙的 4 倍。现在把乙放在采样中心，甲放在距离中心 $2h$ 的位置，单看示范给出的采样分布，两者的概率比就变成了 $4e^{-2}\approx0.54$。**哪怕人手在甲处压得最重，机器人也更可能先试近处的乙。**

模型预测路径积分控制（MPPI）还会挑出上一轮代价最低的 8 个样本，拟合成高斯分布，跟上面的人手示范分布混合。示范的权重从 70% 逐渐降到最低 15%。每次重规划都向前看 3 秒，做 3 轮采样，每轮试 32 个候选方案，选好后先执行 0.25 秒。

插销时，算法会看方销相对孔座的位姿、接触面的间隙和插入深度。机器人可以边走边调抓法，最后才用任务的成功判据打分。[附录 B.5–B.8](https://arxiv.org/pdf/2612.22931v1#page=18)

## 成功率提高了多少，能归功于压力的又有多少？

[表 2](https://arxiv.org/pdf/2612.22931v1#page=7) 测了 **8 个任务**。每个任务的 100 条示范，分别给 Robotiq 2F-140 平行夹爪、四指 Allegro 和五指 Sharpa 各做一次重定向。每种方法共试 2,400 次。ImPress 的平均成功率为 **72.4%**，最强基线 SPIDER 加接触引导为 **32.0%**。两套完整系统相差 **40.4 个百分点**。

连“引导”这两个字，在两套系统里指的也是两件事。SPIDER 在优化时用临时的虚拟执行器，沿示范轨迹牵引物体。ImPress 则用压力分布决定优先试哪些抓法。

要看压力贡献多少，得翻到[第 4.2 节的消融实验](https://arxiv.org/pdf/2612.22931v1#page=8)。作者保留初始腕部位姿和接触时机，在生成候选抓法、给 MPPI 采样、惩罚本该接触却没接触的情况时，都去掉了压力引导。平均成功率下降 **2.2 个百分点**。

{% include impress-ablation.html lang="zh" %}

图中前三项带来的提升，加起来已经超过了八项的总提升。八个任务等权，扣掉图中前三项，其余五项的平均差值约为 $(8\times2.2-9.3-9.0-4.3)/5=-1.0$ 个百分点。这是我根据论文四舍五入后的数字反推的结果。单看这个均值，还无从判断两项插销任务各自受益多少。

回到开头的方销。用完整的 ImPress，每种手各试 100 次，Robotiq 成功 **88 次**，Allegro **16 次**，Sharpa **36 次**，三种基线在这项任务上全是零。方销很适合用来解释为什么抓东西要给下一步留位置。要找压力信号本身有用的直接证据，我会先看盘子入架和方块交接。

## 训练策略时，究竟学谁的抓法？

假如夹爪偏离人手的抓点几毫米，反倒夹得更稳，训练策略时要把它纠正回来吗？ImPress 会把这个新抓点也记下来。

针对每种任务、每种机器手，ImPress 从**这台机器人自己成功的轨迹**里，逐个物体部件统计法向载荷。把表面区域按累计载荷从高到低排列，取最少的几个，直到覆盖总载荷的 80%。接触期间，这些区域承受的法向力中位数就是参考力。

作者先用成功轨迹做行为克隆（BC），训练扩散策略。换个物体布局重新执行还能成功的轨迹，也会加入训练集。[策略](https://arxiv.org/pdf/2612.22931v1#page=21)每次预测 16 步腕部和手指指令，以 50 Hz 执行前 8 步，过 0.16 秒再观察一次。策略能看到手腕和手指状态、相对物体的位姿以及任务进度。**压力通过奖励影响训练，执行策略时无需读取压力传感器。**

强化学习阶段用 [DPPO](https://arxiv.org/pdf/2612.22931v1#page=23) 微调扩散模型的去噪过程。除了任务进度和完成奖励，作者还加了一项接触奖励。对正在接触的一个部件，设落在选定区域上的法向力是 $F$，占该部件总法向力的比例是 $\eta$，参考力是 $\hat F$。这个部件对[公式 5](https://arxiv.org/pdf/2612.22931v1#page=5) 的贡献为

$$
(2\eta-1)+\beta\min(F/\hat F,1).
$$

这里的 $\beta$ 决定第二项的权重。如果 90% 的力落在选定区域，第一项就得 +0.8 分。只有 10% 落在那里，就得 −0.8 分。达到参考力之后，继续捏紧也拿不到第二项的额外奖励。这样一来，机器人就算晚一点才抓到马克杯，只要抓的位置和力度合适，依然能拿到同样的接触奖励。

[表 3](https://arxiv.org/pdf/2612.22931v1#page=8) 的策略评测只包括转动把手、抬起搅拌机机头、翻转马克杯和盘子入架。开头的方销插孔没有参加这轮测试。作者换用训练时没见过的初始布局，还扰动了质量和摩擦。每种任务和机器手的组合用 3 个随机种子，每个种子试 300 次。

行为克隆平均成功率为 **32.9%**，用运动轨迹引导强化学习为 **52.1%**，用接触引导为 **55.7%**。两种强化学习方法从相同的预训练策略出发。按论文给出的均值相减，更换引导奖励带来的差距是 **3.6 个百分点**。12 组对照里，有 10 组的平均成功率是接触引导更高。Sharpa 转动把手和翻转马克杯时，运动引导略好。

## 下一步我想看什么

论文里的三种机器手都只在仿真中测试，手腕可以自由移动。装上机械臂以后，一个看似合适的抓法可能会让肘部撞上桌面。我想再做一次开头的插销实验，分别统计有多少次能完成下面这三步。机械臂够得到这个抓点吗？能把销拿起来吗？接下来还能沿孔轴往前送满 50 毫米吗？这样才能知道，给孔口留足了空间的抓法，有多少也给机械臂留足了空间。

**论文** · [ImPress，arXiv:2612.22931v1](https://arxiv.org/abs/2612.22931v1) · 2026 年 12 月 14 日 · [项目与视频](https://vr-impress.github.io/) · [论文全文](https://arxiv.org/pdf/2612.22931v1)

作者为 Yuemin Mao、Richard Xu、Uksang Yoo、Romina Mir、Kalie Ching、Jonathan Francis 和 Jeffrey Ichnowski。前三位作者贡献相同。

</div>

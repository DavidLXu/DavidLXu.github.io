---
title: "[Paper Notes] WorldString: Differentiable Neural Objects from Geometry to Action"
title_zh: "[论文笔记] WorldString 如何从物体表面算出手指该往哪儿动？"
date: 2026-12-20
permalink: /posts/2026/12/worldstring-paper-notes/
excerpt: "WorldString predicts surface geometry from sparse keypoints and uses its gradients to plan dexterous grasps. I moved the wrist by one millimeter in the authors’ duck example. Four fingers got closer, yet the grasp loss rose."
tags:
  - Paper Notes
  - Dexterous Grasping
  - Representation Learning
  - Signed Distance Fields
  - Trajectory Optimization
  - Behavior Cloning
  - Sim-to-Real
  - Single Arm
  - Motion Capture
  - RGB-D
---

<div data-lang="en" markdown="1">

I moved a robot hand **one millimeter** sideways in the authors’ [duck grasp example](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/examples/05_grasp_optimization.py). Four fingertips got closer to the duck’s surface. The average distance across all five fell by about a third. The gradient of the grasp loss told me to move the hand back.

[WorldString](https://arxiv.org/abs/2605.18743v3) learns how an object’s surface changes as a few landmarks move. The authors freeze the network, use its gradients to find grasps and train a robot controller on the successful motions. The network describes the shape at a given pose. A simulator still has to check whether the duck will stay in the hand during a lift.

## What did the fifth finger do?

I ran the released XHand solver on CPU. It tries four starting poses, takes 360 Adam steps from each and picks the one with the lowest final loss. The loss rewards contact and penalizes overlap with the duck or the table. In my run the second start won, with a loss of **3.877**. The thumb sits on one side of the duck and the other fingers wrap around the opposite side.

I kept the joint angles and wrist orientation fixed and shifted the whole hand along the duck’s local $y$ axis, toward the thumb for positive offsets. At each of 17 positions I [recomputed the loss](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/src/worldstring/grasp.py#L55-L146) and used automatic differentiation to get its slope along that axis. I saved [all 17 readings](https://github.com/DavidLXu/DavidLXu.github.io/blob/main/_data/worldstring_wrist.json) from this run. The example stops before any attempt to lift the duck.

{% include worldstring-wrist.html lang="en" %}

At **+1 mm**, the index finger’s distance drops from 0.96 to 0.29 mm. The thumb moves farther away, from 0.91 to **1.64 mm**. The mean still falls from 1.03 to 0.67 mm. Try moving the slider to −1 mm and watch which finger benefits.

The bars measure absolute distances, so a point just inside the duck looks as good as one just outside. The [solver](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/src/worldstring/grasp.py#L110-L130) also checks for overlap in both directions and allows for clearance around the hand. At +1 mm the two weighted penetration penalties together rise from **0.346 to 1.465**. That increase alone more than accounts for the rise in total loss from **3.877 to 4.972**.

At that position the slope is **+2.24 loss units per millimeter**. That positive sign says to try a smaller offset. A quarter millimeter back, at +0.75 mm, the loss falls to **4.479**. That checks the model against its own score. How would we know if a better score meant a better hand pose?

## A distance and two directions

Imagine the index finger hovering beside a toy duck. Pick a point $p$ on the finger pad. The duck’s *signed distance field* (SDF) gives a positive distance outside the duck, zero on the surface and a negative value inside. If the reading is +2 mm, the finger has a small gap to close. Which way should it move?

The spatial gradient $\nabla_x d$ tells us which way the distance increases fastest. On a smooth surface it points outward. To reach the duck, move against it. The finger, though, can only follow paths allowed by its joints. Bending a knuckle might bring the pad closer while pushing another part of the hand into the duck.

For a simplified example, take a single contact loss $L=\tfrac{1}{2}d_{\mathrm{duck}}(p(q))^2$, where $q$ is the hand configuration. The chain rule gives

$$
\nabla_q L =
d_{\mathrm{duck}}(p)\,J_p(q)^\top\,\nabla_x d_{\mathrm{duck}}(p).
$$

Here $J_p$ describes how each joint moves the sample point. If the finger passes through the surface, the distance changes sign and the update pushes it back out. A model can get the **2 mm** right yet give a poor direction for the next move.

[Figure 3](https://arxiv.org/pdf/2605.18743v3#page=4) and [Equation 8](https://arxiv.org/pdf/2605.18743v3#page=5) also run the query in reverse. Hold a point on the duck fixed and ask how far it is from the changing hand surface. This time the hand’s keypoints change the field itself. Both paths contribute to the same update. In the [XHand implementation](https://arxiv.org/pdf/2605.18743v3#page=14), forward kinematics converts joint angles into keypoints at every step. That keeps the points on a hand the robot can actually form.

## What the network learns about a surface

Imagine opening a laptop. A few points along the lid and base tell you how far it is open. To locate the rest of the lid, you also need to know which laptop it is. [WorldString separates those inputs](https://arxiv.org/pdf/2605.18743v3#page=3) into keypoints $K$ for the current configuration and a shape code $z$ for identity. The released code includes [30 laptop poses](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/docs/VALIDATION.md#motion-clips).

The network starts with a learned description of the object in a reference state. Cross-attention lets each part of that description pull information from the keypoints. Self-attention then shares the changes across the object. A decoder takes a spatial query $x$ and predicts occupancy and signed distance. The authors [train one shared model per family](https://arxiv.org/pdf/2605.18743v3#page=13), covering 100 articulated objects, 70 skinned bodies and 30 soft objects. They test new poses for articulated and soft objects, and previously unseen identities for skinned bodies such as animals.

Training starts with inside versus outside, then adds distances. Finally the authors [supervise the spatial derivative directly](https://arxiv.org/pdf/2605.18743v3#page=14), penalizing the squared difference between $\nabla_x d$ and the reference surface normal. On the articulated objects, [that last stage](https://arxiv.org/pdf/2605.18743v3#page=8) cuts mean normal error from **49.11° to 18.53°**.

## Would the reference mesh agree?

Freeze the hand just before it grasps a trophy. Compute the gradient of the grasp loss with respect to the hand configuration twice, once with the learned fields and once with the reference meshes. [Table S5](https://arxiv.org/pdf/2605.18743v3#page=18) compares their directions using cosine similarity. A value of 1 means perfect agreement. For a given pose, a negative value means that a small step downhill on the learned loss would go uphill on the reference loss.

| Geometry training | Gradient agreement on the trophy | Successful simulated grasps across four objects |
| --- | ---: | ---: |
| A · Fit a distance head on a frozen occupancy network | −0.338 | 171 / 360 |
| B · Train the backbone and distance head together, with other refinements | 0.781 | 310 / 360 |
| C · Add normal supervision to B | 0.949 | 355 / 360 |

[Appendix C.4](https://arxiv.org/pdf/2605.18743v3#page=16) explains why I’d compare B with C. Adding normal supervision produced **45 more successful grasps in 360 trials**. A to B changed several things at once, including which weights the optimizer could update.

The authors also run a [one-step check](https://arxiv.org/pdf/2605.18743v3#page=17). Start from the same pose, take one step of size 0.002 using C’s gradient, then rescore the pose on the reference meshes. On the trophy, the reference loss fell **95.56%** of the time. That checks the direction before a long optimization can correct an early mistake.

## What finally lifts the duck?

In the paper, the authors give four geometry models the same optimizer, starting poses, budget and objective for each object. A grasp has to lift the object and hold it steady in simulation. Across 90 trials each on a duck, a piggy bank, a trophy and an apple, [Table 4](https://arxiv.org/pdf/2605.18743v3#page=7) reports **98.3%** for WorldString and **75.6%** for direct mesh distance queries. Mean time to generate a trajectory was 19.17 and 47.08 seconds, respectively.

Why can a learned approximation beat the mesh that defines the surface? Near an edge, a small motion can switch which face is closest. [Figure 6](https://arxiv.org/pdf/2605.18743v3#page=7) shows the mesh gradients changing abruptly in some patches around the duck. The learned field varies more smoothly there. That’s a plausible explanation for easier optimization. The comparison changes both distance values and derivatives, so it leaves their individual contributions open.

The robot doesn’t spend 19 seconds solving for every grasp. The team [replays successful solutions in simulation](https://arxiv.org/pdf/2605.18743v3#page=16) to create demonstrations of approaching, closing, lifting and holding. In the last two seconds the object must stay more than 20 mm above the table with less than 5 mm of drift and sustained contact. For each object, 80 simulated demonstrations and 160 augmented ones train a separate recurrent policy. On hardware, it reads motion-capture state and outputs 12 hand joint coordinates plus six for the wrist.

The researchers trained on placements in an 8 × 8 cm square. They also tested positions outside that square, within a larger 24 × 24 cm square. I converted the percentages in [Table 5](https://arxiv.org/pdf/2605.18743v3#page=8) back into counts. Each object got 13 attempts per region.

| Real robot | Inside the training square | Outside the training square |
| --- | ---: | ---: |
| Duck | 13 / 13 | 13 / 13 |
| Piggy bank | 11 / 13 | 10 / 13 |
| Trophy | 10 / 13 | 9 / 13 |
| Apple | 11 / 13 | 9 / 13 |
| **Total** | **45 / 52 (86.54%)** | **41 / 52 (78.85%)** |

If you watched only the duck, you’d see a perfect score in both regions. **Two of the four extra misses came from the apple.** With 13 attempts per cell, one miss moves the rate by 7.69 percentage points. I’d want more placements before ranking the objects by difficulty.

Keeping the same motion-capture inputs and policy architecture, the researchers changed how they generated the demonstrations. The policies trained on MuJoCo and Isaac Lab demonstrations succeeded outside the square **4/52 and 5/52** times, respectively. ACT and π₀.₅ used RGB-D instead, so that comparison also changes what the robot can see. The [three-phone RGB demonstration](https://arxiv.org/pdf/2605.18743v3#page=8) in this paper reconstructs a human hand. It’s a separate experiment.

**The test moved familiar objects.** Each one kept its own controller. I’d take the next step with a second trophy whose stem is a little wider. Keep the original policy, measure whether one gradient step improves the grasp on the new mesh, then check whether the robot can lift it. That would help locate where a change in shape first causes trouble.

**Paper** · [WorldString, arXiv:2605.18743v3](https://arxiv.org/abs/2605.18743v3) · December 13, 2026 · [PDF](https://arxiv.org/pdf/2605.18743v3) · [Code and models](https://github.com/IEILab/worldstring/tree/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2)

Shaoqiu Zhang, Kunqi Xu, Jingchen Nie, Tianshu Tang, Jiaxin Wu, Sirui Li, Guangqi Jiang, Isabella Liu, Jianglong Ye, Sifei Liu, Ziwei Liu and Xueyan Zou. The [first version](https://arxiv.org/abs/2605.18743v1) appeared on May 18, 2026 as *Actionable World Representation*. The December revision adds the grasp optimization and robot policy experiments.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

我在作者公开的[抓小鸭示例](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/examples/05_grasp_optimization.py)里，把灵巧手横着挪了 **1 毫米**。四根手指比原来更贴近小鸭，五指到表面的平均距离也缩短了约三分之一。按抓取损失的梯度来判断，这只手却该往回挪。

[WorldString](https://arxiv.org/abs/2605.18743v3) 让神经网络根据几个关键点的位置，推算出整个物体的表面。作者再冻结网络，利用梯度算出抓取动作，把抓成功的轨迹拿去教机器人。网络能描述手摆成某个姿势时的形状。抬手时小鸭会不会掉下来，还得放进仿真器里验证。

## 第五根手指怎么了？

我用 CPU 跑了一遍作者发布的 XHand 求解器。它从四个不同的姿态出发，各用 Adam 优化 360 步，最后选损失最低的那个。手指贴近小鸭，损失会降低，手穿进了小鸭或桌面，损失就会增加。这次跑下来，第二个起点胜出，最终损失为 **3.877**。拇指在小鸭身体的一侧，另外四根手指从对面包过来。

我固定所有手指的关节角和手腕朝向，让整只手沿小鸭自身坐标系的 $y$ 轴平移，往拇指一侧为正。我选了 17 个位置，分别[重新计算抓取损失](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/src/worldstring/grasp.py#L55-L146)，再用自动微分求出损失沿这一方向的斜率。图里用的是我这次算出的 [17 组数据](https://github.com/DavidLXu/DavidLXu.github.io/blob/main/_data/worldstring_wrist.json)。示例只算到摆好抓姿为止，小鸭还没离桌。

{% include worldstring-wrist.html lang="zh" %}

把手移到 **+1 毫米**，食指到表面的距离从 0.96 降到 0.29 毫米，拇指的距离却从 0.91 增加到 **1.64 毫米**。五指平均下来，距离依然从 1.03 降到 0.67 毫米。试着把滑块拉到 −1 毫米，看看这回是哪根手指更近了。

图里画的是距离的绝对值。一个点刚刚穿进小鸭体内，另一个点还差同样的距离才碰到表面，两根柱子会一样长。[求解器](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/src/worldstring/grasp.py#L110-L130) 还会从手和小鸭两边检查有没有互相穿进去，并且给手的表面留出一定间隙。横移 +1 毫米后，两个方向的穿透惩罚加权之和从 **0.346 涨到 1.465**，增加了 1.119。总损失从 **3.877 涨到 4.972**，只增加了 1.095。其他项合在一起还抵消了一小部分。

这时，损失曲线的斜率是 **每毫米 +2.24**。照这个方向判断，往回挪一点，损失应该就会降。往回挪四分之一毫米，停在 +0.75 毫米处，损失果然降到了 **4.479**。不过，到这里一直是模型自己给自己打分。换一套独立的几何模型来打分，这一步还算进步吗？

## 指腹离小鸭还有两毫米，该弯哪个关节？

在食指指腹上选一个点 $p$，查一下它到玩具鸭表面的距离。小鸭的**有符号距离场**（SDF）给出的数值，在体外为正，表面上为零，体内为负。读数是 +2 毫米，说明中间还隔着一条小缝。

往哪边动才能碰到小鸭？距离对空间位置的梯度 $\nabla_x d$ 指向距离增大最快的方向。在光滑的物体表面，它沿法线朝外。指腹想靠近小鸭，就得朝反方向走。可手指只能绕关节转。弯一下指根，指腹靠近了，指节却可能已经挤进了小鸭的身体。

只看这一个采样点，用 $q$ 表示手的姿态。把接触损失简化成 $L=\tfrac{1}{2}d_{\mathrm{duck}}(p(q))^2$。按链式法则，

$$
\nabla_q L =
d_{\mathrm{duck}}(p)\,J_p(q)^\top\,\nabla_x d_{\mathrm{duck}}(p).
$$

从右往左读。最右边给出空间里的方向，雅可比矩阵 $J_p$ 记录各个关节转一点会把指腹带到哪里，左边的距离项决定这次该往里收还是往外退。一旦指腹穿过表面，距离变号，更新方向也随之反转。模型即便把 **2 毫米**报得很准，也可能把方向算偏。

[图 3](https://arxiv.org/pdf/2605.18743v3#page=4) 和[公式 8](https://arxiv.org/pdf/2605.18743v3#page=5) 还把问题倒过来问了一遍。固定小鸭身上的一点，查它离手的表面有多远。手指一弯，手的关键点变了，描述整只手的距离场也跟着变。两条路径算出的梯度汇到同一次更新里。[XHand 的具体实现](https://arxiv.org/pdf/2605.18743v3#page=14) 每更新一次关节角，就用正向运动学重新算出关键点的位置。这样各个点就会跟着手指的机械结构一起动。

## 怎么教网络认方向？

想象一下掀开笔记本电脑的屏幕。在屏幕和底座上标几个点，就能看出开合角度。要算出屏幕边缘在哪儿，还得知道是哪一款电脑。[WorldString 把这两类信息分开](https://arxiv.org/pdf/2605.18743v3#page=3)，关键点 $K$ 表示当前姿态，形状编码 $z$ 表示物体身份。作者在代码里放了[同一台笔记本的 30 个姿态](https://github.com/IEILab/worldstring/blob/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2/docs/VALIDATION.md#motion-clips)。

网络先学出一组描述物体初始形态的向量。每个向量通过交叉注意力，从关键点里读取和自己有关的信息，再通过自注意力，把变化传到物体的其他部位。给定空间中的任意一点 $x$，解码器就能判断它在物体里面还是外面，并估计有符号距离。[三类物体各训练一个共享模型](https://arxiv.org/pdf/2605.18743v3#page=13)，分别覆盖 100 个铰接物体、70 个人或动物的蒙皮模型，以及 30 个软体物体。铰接物体和软体物体考的是同一物体的新姿态，蒙皮模型考的是训练时没见过的人或动物个体。

训练分三步。先学内外，再学距离，最后[直接监督距离场的空间梯度](https://arxiv.org/pdf/2605.18743v3#page=14)，让它尽量接近参考表面的单位法向量。在铰接物体上，[最后一步](https://arxiv.org/pdf/2605.18743v3#page=8)把法向平均角误差从 **49.11° 降到了 18.53°**。

## 换成参考网格，方向还对吗？

把画面停在灵巧手即将抓住奖杯的一刻。对同一个抓取目标，把损失对手部姿态的梯度算两遍。一遍用神经网络，另一遍用手和奖杯的参考网格。[附录表 S5](https://arxiv.org/pdf/2605.18743v3#page=18) 用余弦相似度比较这两个方向。完全一致时是 1。对某个给定姿态，如果算出来是负数，沿网络建议的方向走一小步，参考网格上的损失反而会升高。

| 几何模型的训练方式 | 奖杯上的梯度余弦相似度 | 四种物体的仿真抓取成功次数 |
| --- | ---: | ---: |
| A · 冻结判断内外的主干网络，只训练距离预测头 | −0.338 | 171 / 360 |
| B · 主干和距离预测头一起训练，并调整训练细节 | 0.781 | 310 / 360 |
| C · 在 B 的基础上加入法向监督 | 0.949 | 355 / 360 |

[附录 C.4](https://arxiv.org/pdf/2605.18743v3#page=16) 里最值得单独看的是 B 到 C。只加上法向监督，**360 次仿真里就多抓成功了 45 次**。从 A 到 B 同时改了好几处，没法把全部收益都归给解冻主干。

作者还做了一个[单步检验](https://arxiv.org/pdf/2605.18743v3#page=17)。从同一个初始姿态出发，沿 C 版给出的下降方向走一步，步长取 0.002，随即换回参考网格重新打分。在奖杯上，**95.56%** 的试验走完这一步，参考损失就降了。只走一步，后面的优化就没机会把第一步走错的方向补回来。

## 真正把小鸭拎起来的是谁？

论文里，作者让四种方法用同一套优化器、初始姿态和计算预算。对每件物体，抓取目标也相同，只换查询几何信息的方式。小鸭、存钱罐、奖杯和苹果各试 90 次，仿真里得把东西提起来并拿稳才算成功。[表 4](https://arxiv.org/pdf/2605.18743v3#page=7) 中，WorldString 的成功率是 **98.3%**，直接查三角网格距离的 Mesh-SDF 是 **75.6%**。平均生成一条轨迹，前者花 19.17 秒，后者花 47.08 秒。

既然网格是参考答案，为什么用近似模型反倒更容易找到能抓稳的姿势？想象指尖在一道棱旁边挪动。只挪一点点，最近的面就可能从棱的一侧换到另一侧。[图 6](https://arxiv.org/pdf/2605.18743v3#page=7) 里，小鸭附近有些区域的网格梯度会突然转向，学出来的距离场在这些地方平滑得多。这能解释优化为什么可能更容易。不过换掉几何模型时，距离值和导数都变了，单看这组实验还分不清各自贡献了多少。

真机每抓一次，需要等上 19 秒吗？这些时间花在了提前生成示范上。作者把优化成功的抓姿放回仿真，生成[靠近、合拢、提起、拿稳的动作序列](https://arxiv.org/pdf/2605.18743v3#page=16)。最后两秒里，物体得持续离桌超过 20 毫米，漂移小于 5 毫米，手还得一直碰着它。每件物体用 80 条仿真示范和 160 条增强示范，单独训练一套循环神经网络策略。到了真机上，策略读取动作捕捉系统测得的状态，输出 12 个手指关节量和 6 个手腕位姿参数。

训练时，物体放在一个 8 × 8 厘米的正方形内。测试时，作者还把物体摆到了这个方框外，但仍在同心的 24 × 24 厘米大方框内。每件物体在每个区域各试 13 次。我把[表 5](https://arxiv.org/pdf/2605.18743v3#page=8) 的百分比换回了成功次数。

| 真机抓取 | 训练区域内 | 训练区域外 |
| --- | ---: | ---: |
| 小鸭 | 13 / 13 | 13 / 13 |
| 存钱罐 | 11 / 13 | 10 / 13 |
| 奖杯 | 10 / 13 | 9 / 13 |
| 苹果 | 11 / 13 | 9 / 13 |
| **合计** | **45 / 52（86.54%）** | **41 / 52（78.85%）** |

只看小鸭的录像，很难猜出换位置之后哪儿出了问题。小鸭两边都是满分。**区域外总共多失败了 4 次，其中 2 次来自苹果。** 每格只有 13 次，失手一次就差 7.69 个百分点，凭这张表给物体排难度还早了点。

对照组里，最方便比较的是同样用动作捕捉、策略网络结构也相同的两组。改用 MuJoCo 和 Isaac Lab 生成示范，训练出来的策略在区域外分别成功了 **4/52 和 5/52** 次。ACT 和 π₀.₅ 用的是 RGB-D 相机，连机器人能看见什么都变了。论文里[三台手机拍视频](https://arxiv.org/pdf/2605.18743v3#page=8)那组实验，展示的是从 RGB 视频重建人手，和这里的真机控制分属两个实验。

**这次换的是摆放位置，四件物体都很熟悉，各自也有专用策略。** 我想接下来换一只杯柄稍粗的奖杯，保留原来的策略。先用新奖杯的网格检查，沿模型建议的方向走一步，抓取损失还能不能降下来？再看真机能不能拿稳。把这两次检查分开，才有机会看出换了形状之后，问题最早出在哪一步。

**论文** · [WorldString，arXiv:2605.18743v3](https://arxiv.org/abs/2605.18743v3) · 2026 年 12 月 13 日 · [PDF](https://arxiv.org/pdf/2605.18743v3) · [代码和模型](https://github.com/IEILab/worldstring/tree/e844f9d35eb4c4586faeba0d285ee0917ddd4fd2)

作者为 Shaoqiu Zhang、Kunqi Xu、Jingchen Nie、Tianshu Tang、Jiaxin Wu、Sirui Li、Guangqi Jiang、Isabella Liu、Jianglong Ye、Sifei Liu、Ziwei Liu 和 Xueyan Zou。2026 年 5 月 18 日发布的[第一版](https://arxiv.org/abs/2605.18743v1)题为 *Actionable World Representation*。12 月的修订版加入了抓取优化和真机策略实验。

</div>

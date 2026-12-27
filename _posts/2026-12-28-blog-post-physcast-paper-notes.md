---
title: "[Paper Notes] PhysCast: Accurate and Efficient Neural Simulation for Rigid Bodies"
title_zh: "[论文笔记] PhysCast 的最后一帧只差几毫米，两颗球怎么会重叠近 5 厘米？"
date: 2026-12-28
permalink: /posts/2026/12/physcast-paper-notes/
excerpt: "PhysCast predicts rigid-body poses for a whole trajectory in parallel. Measuring two spheres in the MOVi-S demo shows how millimeter-scale final errors can coexist with substantial overlap during a collision."
tags:
  - Paper Notes
  - Neural Simulation
  - Rigid Body Dynamics
  - World Model
  - Transformer
  - Point Cloud
  - Single Arm
  - Humanoid
  - Robotic Manipulation
  - Whole-Body Motion
  - Simulation
---

<div data-lang="en" markdown="1">

Pause the [PhysCast demo](https://physicalvision.github.io/physcast/#interactive-demo) at the end of **MOVi-S, Example 1**. The predicted centers of balls 4 and 9 are just **4.00 mm and 4.97 mm** from their reference positions. Rewind to 0.24 seconds. The reference simulation shows 45.6 mm of daylight between the balls. In the prediction, they overlap by almost 50 mm.

[Dhrubo Saha and Chuanxia Zheng's PhysCast](https://arxiv.org/abs/2612.41311v1) (NTU Singapore, December 2026) predicts two seconds of rigid-body motion in about six milliseconds on one H200 GPU. Two design choices make that possible. Each object gets a single rotation and translation at each instant, and the network predicts all those instants together. The two balls make a useful test of exactly what those choices guarantee.

## Follow one collision through 101 frames

In the original viewer, turn on **Object trails** to identify Obj 4 and Obj 9. The viewer plays back precomputed trajectories. I took the [three sets of 3D coordinates](https://github.com/physicalvision/physcast/blob/d8d9ef32be3591414d234e6d52f435bac897bdc8/resources/interactive/scenes/movi_s/simulation_00.js) and calculated the signed gap between the surfaces. Both [spheres](https://github.com/physicalvision/physcast/blob/d8d9ef32be3591414d234e6d52f435bac897bdc8/resources/interactive/geometry.js) have radius $r=100$ mm.

$$
g(t)=\lVert c_4(t)-c_9(t)\rVert_2-2r
$$

Each row below rotates the line joining the centers to the horizontal and holds its midpoint fixed. The distance comes from all three coordinates, so a negative value means the solids overlap even after accounting for depth. Try frames **3, 12 and 100**.

{% include physcast-contact.html lang="en" %}

At frame 3 (0.06 s), the reference balls are almost touching, with a slight overlap of 0.14 mm. PhysCast still leaves 25.32 mm between them. By frame 12 the reference balls have separated, while PhysCast puts their centers just 150 mm apart. RigidFormer is closer on this particular frame. By frame 100 its two centers are off by 56 and 114 mm, and PhysCast has caught up to within 5 mm on both.

By the triangle inequality, the error in the gap can be at most the sum of the two center errors **at that same instant**. At frame 100 that gives a bound of 8.97 mm. At frame 12 the bound is 98.0 mm, and the actual gap error is 95.6 mm.

I picked the **deepest PhysCast overlap** I could find among the [five public MOVi-S examples](https://github.com/physicalvision/physcast/tree/d8d9ef32be3591414d234e6d52f435bac897bdc8/resources/interactive/scenes/movi_s). Each has 45 pairs and 100 future frames. Only 11 of those 22,500 pair measurements exceeded 10 mm of overlap. Consecutive frames can count the same event repeatedly. These numbers describe the demo clips alone.

## What stays rigid when two balls collide?

Imagine painting a dot on each ball. A rigid transform keeps the distance from each dot to its own center exactly 100 mm. Keeping the **two centers** at least 200 mm apart requires a separate constraint.

[PhysCast's pose decoder](https://arxiv.org/pdf/2612.41311v1#page=4) implements the first guarantee by predicting one rigid transform, an element of $SE(3)$, per object and time. One head predicts a displacement from the initial center. Another predicts a six-dimensional offset from the identity rotation. Gram–Schmidt turns two predicted vectors into orthogonal unit axes, and their cross product gives the third. For a point $p$ in the object's local coordinates, the predicted world position at time $t$ is

$$
\hat x_i(t,p)=c_i(0)+\Delta c_i(t)+\Delta R_i(t)R_i(0)p.
$$

Subtract the positions of two points on the same object. The translation cancels, and the rotation preserves the length of their difference. Try the same subtraction across objects and the translations no longer cancel. Training penalizes normalized translation error and squared angular error with weights 0.9 and 0.1. The model has to learn from examples when to keep two objects apart.

## Why predict both sides of an impact together?

Suppose a collision happens halfway between two recorded frames. Dividing displacement by elapsed time gives an average velocity that mixes the approach and the rebound. Feeding that average into the next step can send an object in the wrong direction.

In a [separate experiment with two cubes](https://arxiv.org/pdf/2612.41311v1#page=7), the simulator updates velocity every 0.4 ms. The predictor sees poses 20 ms apart. At frame 10 the two-frame estimate of velocity along the x-axis is **2.90 m/s** and the instantaneous value is **1.56 m/s**. Even an exact measurement of both positions leaves a timing problem.

PhysCast starts with a structured 3D scene. PointNet++ encodes each object's surface point cloud once. A small network combines that shape with the initial pose, velocity, friction and restitution to form $e_i$. A second network maps Fourier features of the normalized time $t_k/H$ to a time embedding $q_k$, where $H$ is the prediction horizon. Adding the embeddings gives one token $z_{i,k}=e_i+q_k$ for each object and time.

Think of a grid with objects down the rows and times across the columns. Each of six layers first lets one object exchange information across time, then lets objects at the same instant interact. **A future token initially contains a time query and the object's starting state.** The network can look in both directions without seeing a future observation. In the cube experiment, blocking attention across the impact increased final-frame error by a factor of 14.9.

## Where the six milliseconds go

[Table 2](https://arxiv.org/pdf/2612.41311v1#page=6) varies the output representation and the prediction schedule independently on MOVi-A. The errors are mean position and orientation RMSE. Time covers all 100 future frames.

| Prediction | Output | Position | Angle | Time |
|:--|:--|--:|--:|--:|
| Parallel | Pose | **10.6 mm** | **1.44°** | **5.76 ms** |
| Parallel | Points, then fit | 22.4 mm | 3.47° | 6.32 ms |
| Sequential | Pose | 113 mm | 10.2° | 538 ms |
| Sequential | Points, then fit | 142 mm | 13.8° | 587 ms |

Read down the first two rows. Predicting poses directly more than halves the position error and saves 0.56 ms. Compare the two pose rows and the much larger time saving appears. The sequential model runs 100 times, using its previous two predictions to estimate motion.

Across the four [MOVi datasets](https://arxiv.org/pdf/2612.41311v1#page=11), the mean time per trajectory is 5.93 ms for PhysCast and 1,822 ms for RigidFormer. Each dataset provides a million simulated training trajectories. Geometry matters even at that scale. PhysCast's mean position RMSE rises from **3.54 mm** on spheres to **33.5 mm** on MOVi-C's scanned objects, reaching **77.4 mm** on the last frame of MOVi-C.

## Would I trust the gap between a gripper and a handle?

[Appendix F](https://arxiv.org/pdf/2612.41311v1#page=15) measures how much solid material intersects over time. The authors add up intersection volumes for every object pair and the floor, integrate over time and average over trajectories. On MOVi-S the reference scores **1.97 cm³·s**, PhysCast **14.1** and RigidFormer **266**. A large improvement on this average is entirely consistent with the single deep overlap above.

For the 23 rigid bodies of a walking or running humanoid, the complementary question is whether adjacent links stay connected. The authors reconstruct each joint from both links. On the SOMA motion benchmark the two estimates of the same joint are 1.94 mm apart on average for PhysCast, against 0.094 mm in the reference.

In the [Franka Panda experiments](https://arxiv.org/pdf/2612.41311v1#page=12), an RLBench expert executes predefined waypoints and gripper actions. Training uses successful simulations. PhysCast predicts the resulting motion with [0.570 mm mean position RMSE](https://arxiv.org/pdf/2612.41311v1#page=8) across the tracked bodies. On the same benchmark, its mean positional violation of joint constraints is 0.789 mm. Neither number tells us whether the fingers cleared the handle before closing.

So far the authors have [evaluated PhysCast only in simulation and within the trained time horizon](https://arxiv.org/pdf/2612.41311v1#page=8). I'd use its speed to narrow down candidate motions. Before choosing a grasp, I'd check the finger-to-handle gap at each frame around closure and replay the contact in a physics solver. Just as with balls 4 and 9, the frame that decides whether a motion works can come long before the last one.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

打开 [PhysCast 的交互演示](https://physicalvision.github.io/physcast/#interactive-demo)，选 **MOVi-S → Example 1**，把画面停在最后一帧。4 号球和 9 号球的球心离参考位置分别只差 **4.00 毫米和 4.97 毫米**。把时间倒回到 0.24 秒，参考仿真里，两球之间已经空出了 45.6 毫米。PhysCast 预测的两颗球却还嵌在一起，重叠了近 50 毫米。

南洋理工大学的 Dhrubo Saha 和 Chuanxia Zheng 在 2026 年 12 月发布了 [PhysCast 预印本](https://arxiv.org/abs/2612.41311v1)。用一张 H200，模型花大约 6 毫秒就能预测接下来两秒的刚体运动。它给每个物体在每个时刻预测一组旋转和平移，再把所有时刻放在一起并行求解。拿刚才这两颗球做个小实验，正好能看清这种设计在几何上保证了什么。

## 把一次碰撞拆成 101 帧

在原演示里打开 **Object trails**，可以找到标成 Obj 4 和 Obj 9 的两颗球。网页播放的是预先算好的轨迹。我取出[三组轨迹的三维坐标](https://github.com/physicalvision/physcast/blob/d8d9ef32be3591414d234e6d52f435bac897bdc8/resources/interactive/scenes/movi_s/simulation_00.js)，再根据[球体模型](https://github.com/physicalvision/physcast/blob/d8d9ef32be3591414d234e6d52f435bac897bdc8/resources/interactive/geometry.js)的半径 $r=100$ 毫米，逐帧计算球面间隙。用两个球心之间的距离减去直径，就得到

$$
g(t)=\lVert c_4(t)-c_9(t)\rVert_2-2r
$$

下图把每对球的球心连线转到水平方向，固定中点，保留真实的三维距离。正数表示两球之间还有空隙，负数表示球体已经相互穿入。这样就排除了镜头角度造成的遮挡。可以依次点一下**第 3、12、100 帧**。

{% include physcast-contact.html lang="zh" %}

第 3 帧是 0.06 秒。参考仿真里的两球几乎相切，只有 0.14 毫米的轻微穿入。此时 PhysCast 还给它们留了 25.32 毫米的间隙。到了第 12 帧，参考仿真里的球已经分开，PhysCast 给出的球心距离却只有 150 毫米。这一帧，RigidFormer 算得更准。再往后拖到第 100 帧，RigidFormer 的两个球心分别偏了 56 毫米和 114 毫米，PhysCast 的误差则都回到了 5 毫米以内。

用三角不等式就能看出，球面间隙的误差不会超过**同一时刻**两个球心的位置误差之和。第 100 帧算出来的上限是 8.97 毫米。回到第 12 帧，上限放宽到 98.0 毫米，实际的间隙误差达到了 95.6 毫米。

我特意挑了[演示中 5 个 MOVi-S 场景](https://github.com/physicalvision/physcast/tree/d8d9ef32be3591414d234e6d52f435bac897bdc8/resources/interactive/scenes/movi_s)里 **PhysCast 穿入最深的一帧**。每个场景有 45 对球，初始帧之后还有 100 帧，合计测了 22,500 次。穿入超过 10 毫米的只有 11 次，同一次碰撞还可能连续占好几帧。这组数只描述网页上的 5 段演示。

## 球一直是圆的，为什么还会重叠？

想象在每颗球上各点一个墨点。只要做刚体变换，墨点到自己球心的距离就永远是 100 毫米。要让**两个球心之间**的距离始终不小于 200 毫米，还需要另一条约束。

[PhysCast 的位姿解码器](https://arxiv.org/pdf/2612.41311v1#page=4)给每个物体在每个时刻预测一个刚体变换，也就是 $SE(3)$ 中的一个元素，这就保证了第一件事。一个输出头预测物体中心相对初始位置的位移，另一个预测旋转的六维表示相对单位旋转的偏移。把还原出的两个三维向量做 Gram–Schmidt 正交归一化，再叉乘得到第三根轴，就有了旋转矩阵。物体局部坐标系中的点 $p$ 在时刻 $t$ 的世界坐标为

$$
\hat x_i(t,p)=c_i(0)+\Delta c_i(t)+\Delta R_i(t)R_i(0)p.
$$

把同一物体上两个点的坐标相减，平移项恰好消掉，旋转又保持向量长度，所以两点的距离不变。换成两个物体，平移项就消不掉了。训练时，归一化后的平移平方误差和旋转角度平方误差分别占 0.9 和 0.1 的权重。两个物体相遇时该在哪里停住、从何时开始分开，要靠模型从轨迹里学。

## 为什么要把碰撞前后的帧一起算？

假设一次碰撞恰好发生在两帧之间。拿两帧的位移除以时间差，得到的平均速度里既有撞上去的那段，也有弹回来的那段。拿这个速度继续往下推，连运动方向都可能算错。

作者还让[两个立方体迎面相撞](https://arxiv.org/pdf/2612.41311v1#page=7)，专门做了一组对照实验。仿真器每 0.4 毫秒更新一次速度，预测模型看到的两帧却隔了 20 毫秒。到第 10 帧，用两帧位置差估出来的 x 方向速度是 **2.90 米每秒**，那一刻的实际值只有 **1.56 米每秒**。即使把两次位置都量准了，平均速度和瞬时速度之间仍有差距。

PhysCast 从已知的三维场景出发。先用 PointNet++ 给每个物体的表面点云做一次编码，再把形状、初始位姿、速度、摩擦系数和恢复系数合成物体特征 $e_i$。另一条分支把归一化时刻 $t_k/H$ 的傅里叶特征编码成时间特征 $q_k$，其中 $H$ 是预测时长。两者相加，每个物体在每个查询时刻就有了一个 token $z_{i,k}=e_i+q_k$。

把这些 token 排成一张表，每行是一个物体，每列是一个时刻。六层 Transformer 中，每层先沿行看同一个物体在不同时间的运动，再沿列看同一时刻各个物体的相互作用。**未来那一格最初只有物体的初始信息和要查询的时间。** 时间注意力可以双向传递信息，推理时也无须提供未来的观测。在立方体实验中，作者切断碰撞前后两段的注意力连接，末帧误差就变成了原来的 14.9 倍。

## 预测两秒运动，时间省在哪一步？

论文[表 2](https://arxiv.org/pdf/2612.41311v1#page=6)在 MOVi-A 上分别改动了预测顺序和输出形式。位置和角度两列给出各帧均方根误差的平均值，耗时覆盖完整的 100 个未来帧。

| 预测方式 | 输出 | 位置 | 角度 | 耗时 |
|:--|:--|--:|--:|--:|
| 并行 | 位姿 | **10.6 mm** | **1.44°** | **5.76 ms** |
| 并行 | 点云再拟合 | 22.4 mm | 3.47° | 6.32 ms |
| 逐帧 | 位姿 | 113 mm | 10.2° | 538 ms |
| 逐帧 | 点云再拟合 | 142 mm | 13.8° | 587 ms |

先看前两行。直接预测位姿，位置误差降了一半多，节省了 0.56 毫秒。再对比第一行和第三行，同样输出位姿，耗时从 538 毫秒降到了 5.76 毫秒。大头就省在这里。逐帧模型每次都要从自己预测的前两帧估计运动，串行跑满 100 步。

在[四组 MOVi 数据](https://arxiv.org/pdf/2612.41311v1#page=11)上取平均，PhysCast 预测一条轨迹用时 5.93 毫秒，RigidFormer 用时 1,822 毫秒。每组都有 100 万条仿真训练轨迹。物体形状复杂起来，精度仍会明显下降。全是球的 MOVi-S 上，PhysCast 的平均位置误差是 **3.54 毫米**。换成用实物扫描模型做仿真的 MOVi-C，平均误差升到 **33.5 毫米**，最后一帧达到 **77.4 毫米**。

## 夹爪和把手之间，到底还剩多少空间？

论文[附录 F](https://arxiv.org/pdf/2612.41311v1#page=15)也量了穿透。作者把所有物体两两相交的体积和穿进地面的体积加起来，沿时间积分，再对轨迹取平均。在 MOVi-S 上，参考仿真是 **1.97 cm³·s**，PhysCast 是 **14.1**，RigidFormer 是 **266**。按这个指标，PhysCast 的整体改善很大。开头那次最深的穿入，量的是一对球在某一帧的距离，两者可以同时成立。

换成由 23 个刚体组成的 SOMA 人形模型，问题正好反过来。该连在一起的两段肢体，跑起来会不会分开？从关节两侧的连杆分别推算同一个关节的位置，PhysCast 给出的两个位置平均相距 1.94 毫米，参考仿真里这个距离是 0.094 毫米。

再看 [Franka Panda 机械臂实验](https://arxiv.org/pdf/2612.41311v1#page=12)。RLBench 的专家控制器按预设路点和夹爪指令执行任务，训练只保留成功的仿真轨迹。PhysCast 预测这些运动时，被跟踪物体的[平均位置均方根误差为 0.570 毫米](https://arxiv.org/pdf/2612.41311v1#page=8)，关节连接偏离位置约束的平均幅度为 0.789 毫米。单看这两个数，仍然回答不了夹爪合拢前，手指有没有顺利绕到把手后面。

目前作者[只在仿真中做过评估，预测时长也受训练范围限制](https://arxiv.org/pdf/2612.41311v1#page=8)。如果用它来选抓取方案，我会先利用预测速度快的优势，初筛一批候选动作。确定方案前，再逐帧量合爪前后指尖与把手的间隙，把接触过程交给物理求解器复核。就像 4 号球和 9 号球，决定动作能否成立的那一帧，可能早在终点之前就过去了。

</div>

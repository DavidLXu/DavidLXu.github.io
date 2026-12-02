---
title: "[Paper Notes] SoftMimicGen: A Data Generation System for Scalable Robot Learning in Deformable Object Manipulation"
date: 2026-10-24
permalink: /posts/2026/10/softmimicgen-paper-notes/
excerpt: "How non-rigid registration turns a few deformable-object demonstrations into training data, what the public TPS implementation assumes, and what survives sim-to-real transfer."
tags:
  - Deformable Manipulation
  - Data Generation
  - Imitation Learning
  - Sim-to-Real
  - Robot Learning
  - Paper Notes
---

<div id="softmimicgen-en" data-lang="en" markdown="1">

## A rope bends, and the reference frame stops being enough

A demonstration that grasps the end of a straight rope can miss after just half of the rope bends. Moving the entire robot trajectory with the rope's center cannot correct this local change. SoftMimicGen uses a deformation field to adapt the demonstrated motion to the new geometry, executes the result in simulation, and retains successful episodes for imitation learning.

The clearest experiment isolates this problem: with one source demonstration and 50 generation attempts on a rope task, MimicGen succeeds **4 times**, while SoftMimicGen succeeds **49 times**. These are trajectory-generation results. The policy trained from those trajectories is evaluated separately. [Paper, §V-D](https://arxiv.org/html/2603.25725v1#S5.SS4)

My interest in this work is the division of labor: use detailed simulator state to produce demonstrations, then train a policy whose observations are available at deployment. That design is useful when simulation exposes object geometry reliably. Its appeal weakens when building the deformable asset or specifying task success costs more than collecting additional demonstrations.

## Paper and code examined

**SoftMimicGen: A Data Generation System for Scalable Robot Learning in Deformable Object Manipulation** is by Masoud Moghani, Mahdi Azizian, Animesh Garg, Yuke Zhu, Sean Huver, and Ajay Mandlekar, with affiliations at NVIDIA, the University of Toronto, and Georgia Tech. The [project page](https://softmimicgen.github.io/) lists ICRA 2026.

These notes use [arXiv:2603.25725v1](https://arxiv.org/abs/2603.25725v1), dated March 26, 2026, and the public [NVlabs/SoftMimicGen repository](https://github.com/NVlabs/SoftMimicGen), inspected on October 24, 2026 at commit [`c9d146b`](https://github.com/NVlabs/SoftMimicGen/tree/c9d146ba57358a544167de8ebe946caaac8f6220). Code observations below come from source inspection; I have not reproduced the simulator experiments.

## Replace the rigid transform with a spatially varying map

MimicGen divides a demonstration into object-centric subtasks. For a rigid object, let $T_o$ and $T'_o$ denote its source and target poses, with both transforms mapping object coordinates into the world frame. An end-effector target $T_t$ can be transferred as

$$
T'_t=T'_oT_o^{-1}T_t.
$$

Every waypoint receives the same rigid transform. This preserves the gripper's relationship to a rigid object, but a towel corner can move independently of the towel center. A single pose cannot describe that change.

SoftMimicGen represents the object's configuration with 3D node positions. It fits a smooth map $f:\mathbb R^3\rightarrow\mathbb R^3$ between the source and target configurations. To explain the fitting problem, when node correspondences are already known, a schematic objective is

$$
\min_f\sum_i\lVert f(a_i)-b_i\rVert^2+\lambda\mathcal R(f),
$$

where $a_i$ and $b_i$ are corresponding nodes and $\mathcal R$ penalizes excessive deformation. This is an explanatory form, not a claim that every registration implementation uses exactly this objective. General non-rigid registration can also estimate correspondences. [Paper, §IV](https://arxiv.org/html/2603.25725v1#S4)

For a source waypoint with position $p_t$ and orientation $R_t$, the transfer becomes

$$
p'_t=f(p_t),\qquad
R'_t=\operatorname{orth}\!\left(J_f(p_t)R_t\right).
$$

The Jacobian describes how the surrounding space changes locally. Applying it to the gripper axes adjusts their orientation, but it can introduce stretching and shear, so the result must be projected back to a valid rotation. The public implementation uses SVD and corrects a negative determinant. This matters for a narrow grasp: moving the gripper to the right point while leaving its approach direction unchanged can still miss the object. [Trajectory transformation code](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/datagen/data_generator.py#L135)

The map is estimated at the start of each subtask. The system transforms that segment, interpolates from the robot's current pose to its start, and executes it before proceeding to the next subtask. There is no promise that a geometrically plausible warp preserves contact forces or produces the same dynamics. Simulation execution and success filtering remain necessary.

```mermaid
flowchart TD
    A["Human demonstrations segmented into subtasks"] --> B["Source segment library"]
    C["Current object nodes at subtask start"] --> D["Fit registration maps and score candidates"]
    B --> D
    D --> E["Select a segment and warp end-effector poses"]
    E --> F["Interpolate and execute in simulation"]
    F --> G{"More subtasks?"}
    G -->|Yes| C
    G -->|No| H{"Task successful?"}
    H -->|Yes| I["Save observations and actions"]
    H -->|No| J["Discard this attempt"]
    I --> K["Train policy using deployment observations"]
```

## The public implementation makes narrower assumptions

Two details change how I would approach a new asset.

The default soft-object branch calls `transform_source_data_segment_using_nodal_registration`. It fits a thin-plate spline through `tps_fit2`, explicitly checks that source and target have the same number of nodes, and supplies the node arrays as paired fitting targets. In practice, meaningful node correspondence must survive between configurations. The file also contains a scaled TPS-RPM-BIJ implementation, but the branch selecting it is set to `False` in the inspected commit. The paper's general discussion of unequal point counts and unknown correspondences therefore should not be read as the default code path's input contract. [Default branch](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/datagen/data_generator.py#L762)

Source selection also has a small but consequential detail. The paper describes choosing the lowest registration cost. The code's `RegistrationCostStrategy` can sample uniformly from the lowest-cost `nn_k` candidates; the Franka rope configuration sets `nn_k=3`. With several demonstrations, this introduces variation among plausible source segments. With only one demonstration, selection collapses to that source. [Selection implementation](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/datagen/selection_strategy.py#L323), [rope configuration](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/envs/franka_rope_ik_rel_mimic_env_cfg.py)

For reproduction, I would start with a supplied annotated dataset and inspect the generated rollouts before training. The repository separates recording, subtask annotation, and generation; the relevant entry point is `scripts/imitation_learning/isaaclab_mimic/generate_dataset.py`. Moving to a new task still requires an asset, reset distribution, subtask definitions, controller integration, and a success condition. The annotated examples remove some of this setup burden, but the framework cannot infer those choices from an arbitrary demonstration. [Repository instructions](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/README.md)

## Strong generation does not guarantee a strong policy

The simulation study uses **1–3 source demonstrations per task**, generates **1,000 demonstrations per task**, and trains BC-RNN-GMM and Diffusion Policy. Ten tasks cover GR1 humanoid, Franka, surgical, and bimanual YAM platforms. The suite includes towels, rope, tissue, a plush toy, bag loading, and a rigid-cube control task. [Experimental setup and tasks](https://arxiv.org/html/2603.25725v1#S5.SS1)

Selected policy success rates from Table I are below, in percent. The source-data column uses BC-RNN-GMM, so it is not a matched source-only baseline for Diffusion Policy.

| Task | Source data, BC-RNN-GMM | Generated data, BC-RNN-GMM | Generated data, Diffusion Policy |
|---|---:|---:|---:|
| Franka rope | 2.0 ± 2.0 | 99.3 ± 0.9 | 100.0 ± 0.0 |
| Franka Jenga whipping | 4.0 ± 3.3 | 89.3 ± 15.1 | 80.0 ± 3.3 |
| Surgical threading | 5.3 ± 1.9 | 98.7 ± 1.9 | 58.7 ± 1.9 |
| Humanoid teddy | 0.0 ± 0.0 | 32.0 ± 3.3 | 42.0 ± 2.0 |
| YAM towel | 4.0 ± 3.3 | 13.3 ± 3.8 | 52.0 ± 18.2 |
| YAM bag loading | 12.0 ± 6.5 | 14.7 ± 5.0 | 29.3 ± 5.0 |

The paper says it reports the **maximum over three training seeds**, while also printing ± values. I preserve its entries without interpreting them as mean ± standard deviation across those seeds; the relationship between the stated selection rule and the uncertainty terms is not explained clearly in the cited setup and caption. [Table I](https://arxiv.org/html/2603.25725v1#S5.T1)

These results leave a substantial gap between producing a successful trajectory with simulator state and learning to act from observations. The paper reports generation success of 70–100% across tasks, yet bag loading remains at 29.3% for the stronger of the two evaluated policies. Conversely, diffusion is not uniformly better: BC-RNN-GMM performs much better on surgical threading. Dataset generation and policy architecture need separate evaluation.

The size ablation is also uneven. Franka rope reaches 100.0% with 250 demonstrations and 93.3% with 750; humanoid towel reaches 70.7% at 250 and 64.0% at 750. These entries do not invalidate the value of extra data, but they do prevent a claim of monotonic improvement for each task. [Table II](https://arxiv.org/html/2603.25725v1#S5.T2)

## Real-world transfer uses Point Bridge

The real-world experiment changes the observation pipeline. Simulation policy results above use images; real deployment uses **Point Bridge** with task-relevant point observations. Simulated points come from depth maps and ground-truth masks. At deployment, a VLM-guided pipeline extracts relevant object points from RGB-D observations. The learned policy consumes those points and outputs actions; it does not run non-rigid registration as an online controller. [Paper, §V-E](https://arxiv.org/html/2603.25725v1#S5.SS5)

For each real-world task, one source demonstration produces 1,000 synthetic demonstrations. Table III compares the following training sets; all entries are success percentages.

| Task | 30 real demos | 1,000 sim demos, zero-shot | 1,000 sim + 30 real demos |
|---|---:|---:|---:|
| Franka towel | 76.6 | 70.0 | 76.6 |
| Franka rope | 46.7 | 33.3 | 76.6 |
| YAM bag loading | 33.3 | 63.3 | 93.3 |

Co-training helps rope and bag loading relative to real-only training, while towel ties the real-only result. Zero-shot transfer is feasible here, but it trails the real-only baseline on rope and towel. These results belong to the combined data-generation and Point Bridge pipeline; they do not establish that the image policies from Table I transfer unchanged. [Table III](https://arxiv.org/html/2603.25725v1#S5.T3)

## Where I would expect the approach to struggle

The fixed subtask sequence is a substantial constraint, acknowledged in the paper. A towel that needs a second grasp or a bag that closes again may require a conditional retry. Warping the next scheduled segment cannot by itself decide to revisit an earlier step. [Paper, §VI](https://arxiv.org/html/2603.25725v1#S6)

There is also a difference between matching shape and matching mechanics. My inference from the method is that two states can register well but respond differently because of friction, stiffness, tension, or contact history. Geometric fit is a useful criterion for proposing a motion; its physical validity still depends on execution. Success filtering then creates another question: which initial conditions keep getting rejected? A large accepted dataset can remain sparse exactly where the task is hardest.

For a new deformable task, I would first measure generation yield across the intended reset distribution, then inspect which failures disappear from the saved dataset. Only after that would I scale the number of successful episodes. That check would tell me more about the next bottleneck than the final HDF5 file's episode count.

</div>

<div id="softmimicgen-zh" data-lang="zh" markdown="1" style="display: none;">

## 绳子一弯，单个参考坐标系就不够用了

一段演示原本能抓住直绳的末端，但只要绳子的一半弯曲，抓取点就可能错位。把整段机器人轨迹随绳子中心一起平移、旋转，无法补偿这种局部变化。SoftMimicGen 用形变场将原有动作迁移到新几何形态，在仿真中执行，再把成功回合保存下来训练模仿学习策略。

论文中最直接的对照实验只考察这个问题：从一条源演示出发，在绳索任务上尝试生成 50 条轨迹，MimicGen 成功 **4 次**，SoftMimicGen 成功 **49 次**。这是轨迹生成的结果，训练后策略能否完成任务，需要另行评估。[论文 §V-D](https://arxiv.org/html/2603.25725v1#S5.SS4)

我更关注这项工作的分工方式：利用仿真器可见的详细物体状态生成演示，再用部署时能获得的观测训练策略。当仿真能可靠提供物体几何信息时，这种设计很有价值；但如果制作软体资产、定义成功条件的成本已经超过多采一些演示，它的收益就需要重新计算。

## 论文与代码版本

论文 **SoftMimicGen: A Data Generation System for Scalable Robot Learning in Deformable Object Manipulation** 的作者是 Masoud Moghani、Mahdi Azizian、Animesh Garg、Yuke Zhu、Sean Huver 和 Ajay Mandlekar，来自 NVIDIA、多伦多大学和佐治亚理工学院。[项目主页](https://softmimicgen.github.io/)标注为 ICRA 2026。

本文依据 2026 年 3 月 26 日的 [arXiv:2603.25725v1](https://arxiv.org/abs/2603.25725v1)，并在 2026 年 10 月 24 日检查了公开仓库 [NVlabs/SoftMimicGen](https://github.com/NVlabs/SoftMimicGen)，对应提交为 [`c9d146b`](https://github.com/NVlabs/SoftMimicGen/tree/c9d146ba57358a544167de8ebe946caaac8f6220)。下文的实现分析来自源码阅读，未在本地复现实验。

## 用随空间位置变化的映射迁移动作

MimicGen 会将演示拆成围绕物体展开的子任务。对于刚体，设 $T_o$ 和 $T'_o$ 分别为源场景和新场景中的物体位姿，均表示从物体坐标系到世界坐标系的变换。源演示中的末端目标 $T_t$ 可以迁移为

$$
T'_t=T'_oT_o^{-1}T_t.
$$

整段轨迹的每个路径点都应用同一个刚性变换，夹爪与刚体之间的相对关系得以保持。但毛巾中心不动，边角也可能折起；单个位姿描述不了这个变化。

SoftMimicGen 用一组三维节点位置表示物体构型，并拟合平滑映射 $f:\mathbb R^3\rightarrow\mathbb R^3$，将源构型映射到目标构型。为便于理解，在节点对应关系已知时，可以把配准目标概括为

$$
\min_f\sum_i\lVert f(a_i)-b_i\rVert^2+\lambda\mathcal R(f),
$$

其中 $a_i$ 与 $b_i$ 是对应节点，$\mathcal R$ 用来惩罚过度形变。这个式子用于解释拟合与正则化的关系，不代表所有配准实现都使用完全相同的目标；一般非刚性配准还可以估计节点对应关系。[论文 §IV](https://arxiv.org/html/2603.25725v1#S4)

对于源轨迹中位置为 $p_t$、朝向为 $R_t$ 的末端路径点，迁移方式为

$$
p'_t=f(p_t),\qquad
R'_t=\operatorname{orth}\!\left(J_f(p_t)R_t\right).
$$

Jacobian 描述路径点附近的空间如何变形，把它作用到夹爪坐标轴上，就能调整夹爪朝向。但这个变换可能带入拉伸和剪切，因此还需要将结果投影回合法的旋转矩阵。公开代码使用 SVD，并修正负行列式。对于狭窄的抓取位置，这一步很实际：夹爪即使到达了正确位置，接近方向不对，仍然可能抓空。[轨迹变换实现](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/datagen/data_generator.py#L135)

配准发生在每个子任务开始时。系统变换当前片段，在机器人当前位姿与片段起点之间插值，然后执行，进入下一个子任务。几何上合理的形变并不保证接触力或运动动力学也保持不变，因此仿真执行与成功筛选仍然不可省略。

```mermaid
flowchart TD
    A["将人工演示切分为子任务"] --> B["源轨迹片段库"]
    C["子任务开始时的物体节点"] --> D["拟合配准映射并计算候选代价"]
    B --> D
    D --> E["选择片段并变换末端位姿"]
    E --> F["插值衔接并在仿真中执行"]
    F --> G{"还有子任务？"}
    G -->|是| C
    G -->|否| H{"任务成功？"}
    H -->|是| I["保存观测与动作"]
    H -->|否| J["丢弃本次尝试"]
    I --> K["用部署时可获得的观测训练策略"]
```

## 默认代码的输入假设更具体

有两处实现细节，会影响我如何接入新的物体资产。

默认软体分支调用 `transform_source_data_segment_using_nodal_registration`，通过 `tps_fit2` 拟合薄板样条（TPS），显式检查源物体和目标物体的节点数量相同，并将两组节点直接作为成对拟合目标。这意味着构型之间还需要保留有意义的节点对应关系。同一文件里提供了带缩放的 TPS-RPM-BIJ 实现，但在所检查的提交中，选择该路径的变量设为 `False`。因此，论文关于“点数可以不同、对应关系可以未知”的一般性讨论，不能直接当作默认代码接受输入的条件。[默认分支](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/datagen/data_generator.py#L762)

源片段选择也有一个值得保留的差别。论文描述的是选择配准代价最低的演示；代码中的 `RegistrationCostStrategy` 可以从代价最低的 `nn_k` 个候选中均匀随机采样，Franka 绳索配置设置的是 `nn_k=3`。当源演示较多时，这允许系统在几种几何上较合适的动作之间变化；只有一条源演示时，选择自然退化为使用该演示。[选择策略实现](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/datagen/selection_strategy.py#L323)、[绳索任务配置](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/source/softmimicgen/softmimicgen/envs/franka_rope_ik_rel_mimic_env_cfg.py)

如果要复现，我会先用仓库提供的已标注数据生成少量回合，查看执行结果，再开始训练。仓库将录制、子任务标注和生成分开，生成入口是 `scripts/imitation_learning/isaaclab_mimic/generate_dataset.py`。迁移到新任务仍然需要准备资产、初始状态分布、子任务定义、控制器接口和成功条件。已有标注样例能减轻部分工作，但框架无法从任意一段演示中自动推断这些设定。[仓库说明](https://github.com/NVlabs/SoftMimicGen/blob/c9d146ba57358a544167de8ebe946caaac8f6220/README.md)

## 轨迹容易生成，不等于策略容易学会

仿真实验为每个任务采集 **1–3 条源演示**，生成 **1,000 条演示**，随后训练 BC-RNN-GMM 和 Diffusion Policy。10 个任务覆盖 GR1 人形机器人、Franka、手术机器人和双臂 YAM，包括毛巾、绳索、组织、毛绒玩具、装袋，以及刚体方块对照任务。[实验设置与任务](https://arxiv.org/html/2603.25725v1#S5.SS1)

下面摘录 Table I 中的部分策略成功率，单位为百分比。源数据列使用 BC-RNN-GMM，因此不能把它当作 Diffusion Policy 同架构、仅使用源演示的对照。

| 任务 | 源演示，BC-RNN-GMM | 生成数据，BC-RNN-GMM | 生成数据，Diffusion Policy |
|---|---:|---:|---:|
| Franka 绳索 | 2.0 ± 2.0 | 99.3 ± 0.9 | 100.0 ± 0.0 |
| Franka 鞭打 Jenga | 4.0 ± 3.3 | 89.3 ± 15.1 | 80.0 ± 3.3 |
| 手术机器人穿线 | 5.3 ± 1.9 | 98.7 ± 1.9 | 58.7 ± 1.9 |
| 人形机器人抓取玩具熊 | 0.0 ± 0.0 | 32.0 ± 3.3 | 42.0 ± 2.0 |
| YAM 毛巾折叠 | 4.0 ± 3.3 | 13.3 ± 3.8 | 52.0 ± 18.2 |
| YAM 装袋 | 12.0 ± 6.5 | 14.7 ± 5.0 | 29.3 ± 5.0 |

论文写明报告的是 **3 个训练随机种子中的最大成功率**，表中又同时列出了 ± 数值。这里保留原表数据，不将其解释为这 3 个种子的均值与标准差；所引用的实验设置和表注没有清楚交代“取最大值”与这些不确定性数值的关系。[Table I](https://arxiv.org/html/2603.25725v1#S5.T1)

借助仿真状态完成轨迹生成，与从观测中学会动作，仍有明显距离。论文报告各任务的生成成功率在 70–100% 之间，但装袋任务中，两种策略里较好的一个也只有 29.3%。策略架构的排序同样随任务变化：在手术穿线中，BC-RNN-GMM 明显优于 Diffusion Policy。数据生成能力与策略学习能力需要分别衡量。

数据规模消融也并非逐项单调提升。Franka 绳索在 250 条演示时达到 100.0%，750 条时为 93.3%；人形机器人毛巾任务从 250 条时的 70.7% 变为 750 条时的 64.0%。这些结果不否定增加数据的价值，但不足以支持“每个任务都会随数量增加持续变好”。[Table II](https://arxiv.org/html/2603.25725v1#S5.T2)

## 真机迁移使用了 Point Bridge

真机实验改变了观测处理流程。前面的仿真策略实验使用图像，真实部署则使用 **Point Bridge** 提供的任务相关点表示。仿真侧从深度图和真值掩码提取点云；部署侧由 VLM 引导的流程从 RGB-D 观测中提取相关物体点。学习到的策略读取这些点并输出动作，非刚性配准不作为在线控制器运行。[论文 §V-E](https://arxiv.org/html/2603.25725v1#S5.SS5)

每个真机任务从一条源演示生成 1,000 条仿真演示。Table III 比较以下训练数据组合，表中均为成功率百分比。

| 任务 | 30 条真实演示 | 1,000 条仿真演示，零样本迁移 | 1,000 条仿真 + 30 条真实演示 |
|---|---:|---:|---:|
| Franka 毛巾 | 76.6 | 70.0 | 76.6 |
| Franka 绳索 | 46.7 | 33.3 | 76.6 |
| YAM 装袋 | 33.3 | 63.3 | 93.3 |

与纯真实数据训练相比，混合训练提高了绳索和装袋任务的表现，毛巾任务则持平。零样本迁移在这里确实可行，但在绳索与毛巾上低于纯真实数据基线。这些结果对应数据生成与 Point Bridge 组合后的流程，不能据此认为 Table I 中的图像策略原样迁移到了真机。[Table III](https://arxiv.org/html/2603.25725v1#S5.T3)

## 我预期它会在哪些地方遇到困难

固定的子任务顺序是一项实质约束，论文也明确承认了这一点。毛巾可能需要再抓一次，袋口也可能在抓取物体前重新闭合，这些情况需要条件分支或重试。仅仅变换原定的下一个动作片段，不能自动决定回到先前步骤。[论文 §VI](https://arxiv.org/html/2603.25725v1#S6)

几何对齐与力学行为一致之间也有距离。根据方法本身，我的推断是：两个状态即使配准得很好，也可能因为摩擦、刚度、张力或接触历史不同而产生不同响应。几何拟合适合用来提出候选动作，物理有效性仍要靠执行检查。成功筛选随之带来另一个问题：哪些初始条件一直被拒绝？最终保存的数据集很大，也可能恰好缺少最难的那部分状态。

面对一个新的可变形物体任务，我会先统计目标初始状态分布下的生成成功率，再检查哪些失败情况从保存的数据中消失了，然后才扩大成功回合数。比起最终 HDF5 文件里有多少条演示，这项检查更能帮助判断下一步该解决什么问题。

</div>

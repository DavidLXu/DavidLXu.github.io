---
title: "[Paper Notes] ODE Policy: Robot Learning via Action Dynamics, Not Actions"
title_zh: "[论文笔记] ODE Policy 如何让机械臂平滑地接上下一段动作？"
date: 2026-12-28
permalink: /posts/2026/12/ode-policy-paper-notes/
excerpt: "ODE Policy integrates a learned velocity field from the last commanded target. A LIBERO drawer demonstration shows how a visuomotor policy can keep pressing down while its target moves up."
tags:
  - Paper Notes
  - Neural ODE
  - Action Chunking
  - Imitation Learning
  - Reinforcement Learning
  - Vision-Language-Action
  - Single Arm
  - Bimanual Manipulation
  - Dexterous Hands
  - Humanoid
  - Proprioception
  - Simulation
  - LIBERO
---

<div data-lang="en" markdown="1">

At step 104 of a drawer-opening demonstration, the gripper's target rises by **0.133 mm**. At that same instant, the controller gets a command to push **down** at 93.75% of full scale. How can both be true?

[ODE Policy](https://ntumars.github.io/ODE/) learns how a robot's command changes over physical time. In the LIBERO experiments, each time the policy looks at the scene, it starts the next eight commands from the last target it issued. The controller still checks where the gripper actually is at every step. The drawer makes it easy to see why both positions matter.

## Two heights at the same instant

I took the first demonstration of [opening the middle drawer in LIBERO-Goal](https://huggingface.co/datasets/yifengzhu-hf/LIBERO-datasets/blob/f13aa24a3da8c43c7225569f28c562979fa0e35a/libero_goal/open_the_middle_drawer_of_the_cabinet_demo.hdf5) and [reconstructed the targets](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/libero/build_ode_zarr.py#L100-L111) from the recorded commands. In this simulator, a vertical command $u_t$ between −1 and 1 shifts the measured height $p_t$ by up to 50 mm to give the target height $r_t$.

$$
r_t = p_t + (50\,\mathrm{mm})\,u_t
$$

Move the slider from step 84 to 104. The solid line barely moves while the dashed line drops. Both curves come from the same recorded demonstration (`demo_0`, counting from zero). The dashed line shows the target when the command was issued.

{% include ode-policy-drawer.html lang="en" %}

At step 104, the measured height is 1032.313 mm. The command $u_t=-0.9375$ places the target at 985.438 mm, **46.875 mm below the gripper**. The previous target was slightly lower still, at 985.305 mm. Two subtractions explain the apparent reversal.

- The policy needs to advance its target by $r_t-r_{t-1}=+0.133$ mm.
- The [tracking controller](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/libero/pose.py#L47-L53) sees $r_t-p_t=-46.875$ mm and keeps commanding downward motion.

Imagine starting a new chunk here. Resetting its initial height to the sensor reading would erase a **47.008 mm** gap between the previous target and the gripper. The policy would have to recreate that gap in one step to reproduce the demonstration. Carrying the target forward preserves it. The gap tells us what the controller was asked to do. Measuring the contact force would require additional information.

## Which clock does the ODE follow?

Flow matching also solves an ordinary differential equation. In FM-DiT, its time variable runs from noise to a finished block of actions. The robot can sit still throughout that computation. In [ODE Policy, Eqs. 2–3](https://arxiv.org/pdf/2611.01729v2#page=6), advancing the integration by one unit advances the reference by **one robot control step**.

In the LIBERO visuomotor model, the encoder reads eight image frames, the instruction and proprioception once per chunk. The resulting features $z_t$ modulate a four-layer MLP through FiLM. Its input $a$ is the current command target, with $r$ above as one coordinate. The field predicts the rate of change of that target. With a unit Euler step, the first prediction in a new chunk is

$$
\begin{aligned}
\dot a &= f_\theta(a,z_t), \\
\hat a_t &= \hat a_{t-1} + f_\theta(\hat a_{t-1},z_t).
\end{aligned}
$$

Each subsequent step feeds the new target back into the same network. This is the key difference from predicting eight increments in one pass. Across eight steps, $z_t$ stays fixed. At 20 Hz that gives **400 ms of motion** per visual update. The [execution loop](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/libero/eval_ode_policy.py#L211-L247) reads the live pose at each step to track the reference, then saves the reference for the next integration. A fresh observation can change the slope at the boundary. Continuity of the target alone puts no bound on acceleration or jerk.

One way to test what that time variable means is to halve the step size. The authors [took a model trained at 20 Hz](https://arxiv.org/pdf/2611.01729v2#page=37) and sent every intermediate target to the controller. In this one-seed test, success was 94.0% at 20 Hz, 94.0% at 40 Hz and 93.3% at 80 Hz. A finer command stream still uses the same camera history.

## How the field learns to correct drift

Carrying the last prediction forward also carries its mistakes. During training, the authors shift the starting target of half the LIBERO segments by a Gaussian offset $\delta$ with scales of 1 cm in position and 0.03 rad in rotation. They integrate from $a_{t-1}+\delta$ and ask the offset to shrink by a factor of $\rho=0.7$ per step. For the other half, $\delta=0$. With $H=8$, the loss compares each integrated target to its shifted demonstration point $y_j$.

$$
\begin{aligned}
y_j &= a_{t+j-1} + \rho^j\delta, \\
\mathcal L_{\mathrm{path}} &=
\frac{1}{H}\sum_{j=1}^{H}
\left\|\hat a_{t+j-1} - y_j\right\|_2^2 .
\end{aligned}
$$

For a 10 mm shift along one axis, the training target is 7 mm off the demonstration after one step, 4.9 mm after two and 0.58 mm after eight. The [loss backpropagates through the integration steps](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/policies/ode/ode_image_policy.py#L579-L600), so the demonstration supplies every supervision point without needing velocity labels. This teaches recovery near the demonstrated path. The decay schedule specifies a training target, with no guarantee that every disturbance will decay at that rate.

[Figure C10 and Appendix C.10](https://arxiv.org/pdf/2611.01729v2#page=36) isolate two decisions in a single-seed ablation with 10 episodes per task. Removing the perturbation cuts first-epoch success from 80.0% to 67.5%. Restarting each chunk at the measured pose cuts it to 50.8%.

By epoch 20, the carry and restart variants both reach **94.0% success**. Yet restarting takes 18–21% more control steps and produces 1.7–2.5 times the measured end-effector jerk. Jerk measures how quickly acceleration changes. A scorecard with only a success column would hide the cost of resetting the target.

## What improves most?

In the [main LIBERO comparison](https://arxiv.org/pdf/2611.01729v2#page=39), each policy learns all 40 tasks with 50 demonstrations per task. The means below cover three seeds and 20 evaluation episodes per task, a different protocol from the ablation above.

| Policy | Epoch 1 | Epoch 10 | Epoch 100 |
|:--|--:|--:|--:|
| ODE-MLP | **75.8%** | **93.4%** | **93.1%** |
| A2A-DiT | 42.2% | 86.9% | 85.6% |
| FM-DiT | 13.5% | 80.1% | 85.4% |

The lead over FM-DiT shrinks from 62.3 to 7.7 percentage points. On [robomimic](https://arxiv.org/pdf/2611.01729v2#page=28), the two finish nearly level at epoch 50, 83.5% and 83.3% in a one-seed run. The clearest benefit is how soon a useful policy emerges.

The [speedup](https://arxiv.org/pdf/2611.01729v2#page=15) depends on how much of the computation happens in the action head. Generating eight actions on LIBERO took 5.7 ms with Euler, 10.8 times faster than FM-DiT. A2A-DiT was about as fast as ODE-MLP on an idle RTX 4090. In the larger $\pi_{0.5}$ model, replacing the 430M-parameter action expert with a 13.7M-parameter ODE head cut head latency from 31.8 to 2.2 ms. **The full model went from 66.6 to 42.4 ms** because it still had to process the images and language.

## Which arm picks up the tomato?

In a [real bimanual task](https://arxiv.org/pdf/2611.01729v2#page=10), either arm can put a tomato into a drawer while the other closes it. There are 25 demonstrations of each assignment. Averaging the two motions could leave both hands short of the tomato.

The optional diversity head picks a direction $\epsilon$ from a Gaussian mixture once per chunk. It adds $\lambda_k\odot\epsilon$ to the velocity field. All steps share the same $\epsilon$, with a separate scale for each coordinate at each step. Its loss fits residuals from the plain ODE with gradients stopped at the field. On the [project page](https://ntumars.github.io/ODE/#results), the left arm takes the tomato in eight trials and the right in twelve. **Both strategies work**, with five and seven successes respectively.

Across 18 hardware tasks, ODE Policy had the highest observed success rate on each. With 20 trials per method per task, [10 of the 18 differences](https://arxiv.org/pdf/2611.01729v2#page=8) reached the authors' individual two-sided Fisher test threshold of 0.05. The range matters. On Sharpa North, the robot [righted a fallen cup](https://arxiv.org/pdf/2611.01729v2#page=11) in 17 of 20 trials using 50 demonstrations from another lab. After just ten demonstrations of handing over a deck and dealing four cards, it completed the sequence in two of 20 trials.

## Where continuity helps, and where timing matters more

In [SuperMimic](https://arxiv.org/pdf/2611.01729v2#page=35), the same idea works with a chunk length of one. The reinforcement learning actor takes one Euler step from its previous noise-free command and learns through the return on imagined rollouts. The authors bound both the step and each joint target after an unbounded run drifted and collapsed.

A binary gripper poses a different problem. The authors turn each switch into a short ramp for training, then threshold the integrated value during execution. They suspect this delays release by about four steps. On [LIBERO-Long](https://arxiv.org/pdf/2611.01729v2#page=36), a separate gripper classifier reached 89% at epoch five against 74% for the ramp. Both reached 87% at epoch 20.

For a contact task, I'd log three signals together at every chunk boundary — the target, the measured pose and the instant the gripper switches. In the drawer trace, a nearly stationary hand is still being told to press down. In a regrasp, a beautifully smooth hand can still let go too late.

**Paper** · Jindou Jia, Jingliang Li, Kuangji Zuo, Tuo An, Yuxuan Hu, Mengfei Zhao, Bofan Lyu, Jiaqi Bai, Daoyuan Zhu, Hengyu Dai, Junpeng Zhang and Jianfei Yang · MARS Lab, Nanyang Technological University · [arXiv v2, December 11, 2026](https://arxiv.org/abs/2611.01729v2) · [PDF](https://arxiv.org/pdf/2611.01729v2) · [Code](https://github.com/NTUMARS/ODE-POLICY)

</div>

<div data-lang="zh" markdown="1" style="display: none;">

在一段开抽屉的示范里，到了第 104 步，夹爪的目标高度往**上**调了 **0.133 毫米**。同一时刻，控制器收到的竖直指令却仍然朝**下**，幅度达到了满量程的 93.75%。这两个数字怎么会同时成立？

[ODE Policy](https://ntumars.github.io/ODE/) 学的是控制目标随时间变化的规律。在 LIBERO 实验里，策略每看一次新画面，就从上一次给出的目标出发，往后推算八步。底层控制器则每一步都要读出夹爪实际到了哪里。把开抽屉的过程拆开看，就能明白为什么这两个位置都得保留。

## 同一时刻，夹爪有两个高度

我取了 LIBERO-Goal 里[打开柜子中层抽屉](https://huggingface.co/datasets/yifengzhu-hf/LIBERO-datasets/blob/f13aa24a3da8c43c7225569f28c562979fa0e35a/libero_goal/open_the_middle_drawer_of_the_cabinet_demo.hdf5)的第一条示范，按照作者的[数据转换代码](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/libero/build_ode_zarr.py#L100-L111)，从记录下来的指令反推出目标高度。在这个仿真环境中，竖直指令 $u_t$ 的取值范围是 −1 到 1。给定实测高度 $p_t$，控制器会把目标高度 $r_t$ 设在它上下 50 毫米的范围内。

$$
r_t = p_t + (50\,\mathrm{mm})\,u_t
$$

试着把滑块从第 84 步拖到第 104 步。实线几乎没动，虚线却往下走了一大截。两条曲线都来自同一条示范（`demo_0`，从第 0 步开始计数），虚线画的是每条指令发出时对应的目标。

{% include ode-policy-drawer.html lang="zh" %}

第 104 步，夹爪实测高度为 1032.313 毫米。指令 $u_t=-0.9375$ 把目标设在 985.438 毫米，**比夹爪低 46.875 毫米**。再往前看一步，上一个目标还要低一点，只有 985.305 毫米。分别算两次减法，方向就清楚了。

- 策略要把上一个目标往上挪一点，$r_t-r_{t-1}=+0.133$ 毫米。
- [底层跟踪控制器](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/libero/pose.py#L47-L53) 算出的是 $r_t-p_t=-46.875$ 毫米，仍然要求夹爪往下压。

假设恰好在这里开始下一段动作。把积分起点重置到实测高度，会抹掉上一个目标与夹爪之间 **47.008 毫米**的间距。要复现示范，策略就得在一步之内重新拉开这段距离。沿用上一个目标，只需做那次很小的上调。这个间距反映了控制器接到的运动要求。要知道实际接触力有多大，还需要额外信息。

## ODE 里的时间指什么？

流匹配（flow matching）也要求解常微分方程。以 FM-DiT 为例，积分从噪声走到一整段动作，这段计算期间机器人可以一直停在原地。[ODE Policy 的公式 2–3](https://arxiv.org/pdf/2611.01729v2#page=6) 用的是机器人执行动作的时间，积分向前推进一个单位，参考轨迹就向前走了**一个控制周期**。

在 LIBERO 的视觉运动策略中，编码器每段读取一次最近八帧图像、语言指令和本体感觉信息，得到条件向量 $z_t$。它通过 FiLM 调制一个四层 MLP。网络输入 $a$ 是当前控制目标，上文的高度 $r$ 是其中一个分量。网络输出这个目标的变化率。用单位步长做一次欧拉积分，新一段的第一个目标就是

$$
\begin{aligned}
\dot a &= f_\theta(a,z_t), \\
\hat a_t &= \hat a_{t-1} + f_\theta(\hat a_{t-1},z_t).
\end{aligned}
$$

算下一步时，同一个网络会读入刚积分出来的新目标。这也解释了它和一次性预测八个增量的区别。八步之内，$z_t$ 保持不变。控制频率为 20 Hz，一次视觉更新对应 **400 毫秒的动作**。[执行代码](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/libero/eval_ode_policy.py#L211-L247) 每步都用实时位姿跟踪目标，同时保存参考位姿，留给下一段继续积分。新观测可以改变轨迹的斜率，所以即使目标轨迹连续，加速度和加加速度（jerk）仍可能很大。

把积分步长减半，就能检验这条时间轴的含义。作者把[同一个在 20 Hz 下训练的模型](https://arxiv.org/pdf/2611.01729v2#page=37)算出的中间目标也逐个发给控制器。在这组单种子实验里，20 Hz、40 Hz、80 Hz 对应的成功率依次为 94.0%、94.0%、93.3%。指令发得更密了，策略看到的图像历史仍然一样。

## 上一步预测偏了，下一步怎么办？

沿用上一次预测，也会把误差带到下一段。训练时，作者随机选取一半的 LIBERO 片段，给起点加上高斯扰动 $\delta$，位置和旋转的标准差分别为 1 厘米和 0.03 弧度。积分从 $a_{t-1}+\delta$ 开始，监督目标与示范之间的偏差每步都乘以 $\rho=0.7$。其余片段取 $\delta=0$。每段有 $H=8$ 步，损失函数逐步比较积分得到的目标与加上扰动后的示范点 $y_j$。

$$
\begin{aligned}
y_j &= a_{t+j-1} + \rho^j\delta, \\
\mathcal L_{\mathrm{path}} &=
\frac{1}{H}\sum_{j=1}^{H}
\left\|\hat a_{t+j-1} - y_j\right\|_2^2 .
\end{aligned}
$$

假设起点沿某个方向偏了 10 毫米，第一步的监督目标仍偏离示范 7 毫米，第二步偏 4.9 毫米，到第八步只剩 0.58 毫米。[训练代码](https://github.com/NTUMARS/ODE-POLICY/blob/cea26d9409841255c78b80febd8f8140dd6415f3/ode_policy/policies/ode/ode_image_policy.py#L579-L600) 沿积分过程反向传播，省去了给示范标注速度的步骤。这让策略有机会练习如何从示范附近回到原轨迹。0.7 是训练时设定的衰减系数，部署时遇到任意扰动，误差未必会按这个速度收敛。

[附录 C.10 和图 C10](https://arxiv.org/pdf/2611.01729v2#page=36) 用一个随机种子、每个任务 10 次测试，分别检验了这两个设计。去掉起点扰动，第一轮训练后的成功率从 80.0% 降到 67.5%。改成每段从实测位姿重新起步，成功率降到 50.8%。

到了第 20 轮，沿用上一个目标和从实测位姿重启的两组，**成功率都达到 94.0%**。但重启那组完成任务多用了 18%–21% 的控制步，实测末端加加速度是前者的 1.7–2.5 倍。加加速度描述加速度变化得有多快。只看成功率，很难发现每次重置目标付出的代价。

## 收益最大的是哪一项？

[LIBERO 主实验](https://arxiv.org/pdf/2611.01729v2#page=39) 中，每个策略都同时学习 40 个任务，每个任务有 50 条示范。下表是三个随机种子的平均结果，每个任务测试 20 次，评测设置与上面的消融实验不同。

| 策略 | 第 1 轮 | 第 10 轮 | 第 100 轮 |
|:--|--:|--:|--:|
| ODE-MLP | **75.8%** | **93.4%** | **93.1%** |
| A2A-DiT | 42.2% | 86.9% | 85.6% |
| FM-DiT | 13.5% | 80.1% | 85.4% |

相对 FM-DiT，ODE-MLP 的领先幅度从 62.3 个百分点缩小到 7.7 个百分点。在 [robomimic 的单种子实验](https://arxiv.org/pdf/2611.01729v2#page=28)中，第 50 轮两者几乎打平，分别为 83.5% 和 83.3%。最明显的收益是训练早期就能拿到一个可用的策略。

[推理能快多少](https://arxiv.org/pdf/2611.01729v2#page=15)，取决于动作头在整个模型里占了多少计算时间。在 LIBERO 上，用欧拉法生成八步动作耗时 5.7 毫秒，速度是 FM-DiT 的 10.8 倍。在空闲的 RTX 4090 上，A2A-DiT 和 ODE-MLP 的速度相当。换到更大的 $\pi_{0.5}$ 模型，用 1370 万参数的 ODE 动作头替换 4.3 亿参数的动作专家，动作头耗时从 31.8 降到 2.2 毫秒。图像和语言仍要处理，**整个模型的耗时从 66.6 降到 42.4 毫秒**。

## 哪只手去拿番茄？

在一项[双臂真机实验](https://arxiv.org/pdf/2611.01729v2#page=10)中，一只手把番茄放进抽屉，另一只手负责关抽屉。左右手各有 25 条负责放番茄的示范。把两种动作平均一下，可能两只手都伸不到番茄跟前。

作者给策略加了一个可选的多样性预测头。它在每段开始时从高斯混合分布中选取一个方向 $\epsilon$，再给速度场加上 $\lambda_k\odot\epsilon$。一段之内共用同一个 $\epsilon$，每步可以调节各分量的幅度。这个预测头学习基础 ODE 轨迹与示范之间的残差，训练它的梯度不会传回基础速度场。[项目页](https://ntumars.github.io/ODE/#results)记录了 20 次测试的分工。左手去拿番茄 8 次，成功 5 次。右手去拿 12 次，成功 7 次。**两种分工都能完成任务**。

在 18 项有基线对照的真机任务上，ODE Policy 的实测成功率都排第一。每种方法在每项任务上试 20 次，逐项与最强基线做双侧 Fisher 精确检验，[其中 10 项](https://arxiv.org/pdf/2611.01729v2#page=8)的差异达到 0.05 的显著性水平。具体任务的难度差别很大。Sharpa North 只用另一家实验室采集的 50 条示范学习[扶正倒下的杯子](https://arxiv.org/pdf/2611.01729v2#page=11)，20 次里成功了 17 次。双手交接一副牌再发出四张的任务只有 10 条示范，20 次测试里只有 2 次做完。

## 连续动作和离散开关各有什么难点？

在 [SuperMimic](https://arxiv.org/pdf/2611.01729v2#page=35) 里，动作段长度可以缩到一步。强化学习的策略网络从上一个未加探索噪声的指令出发，做一步欧拉积分，通过世界模型预测的轨迹回报来训练。作者曾在一次没有限幅的训练中遇到动作漂移，回报随之崩溃。随后他们对单步变化量和各关节目标都做了限幅。

二值夹爪的难点在于开合时机。训练时，作者把瞬间开关改成一小段线性过渡。执行时，再用阈值把积分结果转回开关指令。作者推测这会让松手晚约四个控制步。在 [LIBERO-Long](https://arxiv.org/pdf/2611.01729v2#page=36) 上，第五轮时，单独用分类头预测夹爪开合的成功率为 89%，线性过渡方案为 74%。到第 20 轮，两者都是 87%。

如果要排查接触任务里的失败，我会在每段动作交接时，把目标位姿、实测位姿和夹爪切换时刻放在一起看。开抽屉时，手几乎没动，控制器仍在要求它往下压。换手重抓时，即使整条轨迹很平滑，夹爪也可能松得太晚。

**论文** · Jindou Jia、Jingliang Li、Kuangji Zuo、Tuo An、Yuxuan Hu、Mengfei Zhao、Bofan Lyu、Jiaqi Bai、Daoyuan Zhu、Hengyu Dai、Junpeng Zhang、Jianfei Yang · 南洋理工大学 MARS 实验室 · [arXiv v2，2026 年 12 月 11 日](https://arxiv.org/abs/2611.01729v2) · [论文 PDF](https://arxiv.org/pdf/2611.01729v2) · [代码](https://github.com/NTUMARS/ODE-POLICY)

</div>

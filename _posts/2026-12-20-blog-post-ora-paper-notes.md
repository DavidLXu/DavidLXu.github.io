---
title: "[Paper Notes] Ora: Real-Time, Long-Context Robot Intelligence"
title_zh: "[论文笔记] Ora 以 30 Hz 控制双臂，用的是多久以前的画面？"
date: 2026-12-20
permalink: /posts/2026/12/ora-paper-notes/
excerpt: "Ora generates five tokens for five steps of 30 Hz bimanual control. A trace of 104 action chunks shows how a text turn changes the age of the camera frame behind a command."
tags:
  - Paper Notes
  - Vision-Language-Action
  - Bimanual Manipulation
  - Long-Horizon Manipulation
  - Action Tokenization
  - Imitation Learning
  - Reinforcement Learning
  - Teleoperation
  - Proprioception
  - Simulation
---

<div data-lang="en" markdown="1">

In [this real-robot recording](https://ora-omni.github.io/#gallery/spell-agi-2), Ora has to spell **AGI**. The left gripper gets A and G, the right gets I. As the left arm moves the red A, two consecutive requests for motion take **91.4 and 91.9 milliseconds** to return. By the time each reply arrives, the camera frame behind it is **99.0 and 266.8 milliseconds** old, respectively.

Where did the extra sixth of a second go?

[Ora](https://ora-omni.github.io/) is a 9-billion-parameter model built on Qwen3.5-9B. It writes short plans and commands both arms in the same sequence of tokens. Between those two requests, Ora picked a spot for the A, described it in words and image coordinates, then used **the same frame twice**. That choice affects both how quickly Ora reacts and which images it can look back at.

## How five tokens move two arms

The robot takes a new target every 33.3 ms. Ora supplies five targets at a time. That gives it **5 / 30 of a second, about 167 ms**, to prepare the next chunk while the arms execute the current one. The nominal rate is six chunks per second.

At each decision, Ora reads an overhead view, two wrist views, the state of both arms and any new user instruction. Its [first output token](https://ora-omni.github.io/#fig-arch) can start an action, open a text turn with `<think>` or end the task with `<|robot_task_done|>`.

For the motion after Ora picks the A’s destination, the five action codes in the log are `65 4067 3433 2369 1048`. Each comes from a vocabulary of 4,096 codes. A frozen [finite scalar quantization (FSQ) decoder](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/ora/models/tokenizers/fsq_action.py#L368-L381) reads all five together to produce a **5 × 20** array. Each row gives each arm three translation values, six numbers encoding rotation and one gripper setting. The first code alone won’t tell you where the left arm goes on the first step.

The [policy predicts ahead](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/docs/workflows/trt-inference.md#policy-contract). Given the observation at frame `t`, it targets frames `t+5` through `t+9`. All five poses use the measured pose at `t` as their reference. A small error in the first predicted displacement therefore doesn’t automatically shift the next four targets.

## How old is the picture when the reply arrives?

I numbered the 104 action chunks in the [AGI log](https://ora-omni.github.io/demos/spell-agi-2/episode.json) from 1. Move the slider between **13 and 14**. The orange line barely moves. The green one jumps.

{% include ora-spell-agi.html lang="en" %}

For chunk 13, just **7.6 ms** elapsed between the observation and the action request. For chunk 14, that interval grew to **174.9 ms**. In between, on turn 14 of the transcript, Ora identified the start of the row at image coordinates `[397, 653]`. On turn 15 it requested motion using the observation from turn 14. The [released evaluation loop](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/ora/playground/suite.py#L210-L245) also resubmits the observation after a text turn.

I measured frame age at receipt as `recv − obsT`. The request round trip, `recv − sent`, covers only the last part of that interval and already includes action inference. All 104 round trips took less than 167 ms. **Eight replies used frames older than one chunk**, including all seven that reused a frame after reasoning. Median age was **104.5 ms** for the 97 fresh observations and **263.2 ms** for the seven repeats, including the opening plan.

The authors’ [separate B200 benchmark](https://ora-omni.github.io/#fig-speed) used BF16, TensorRT-LLM and DFlash2 speculative decoding. They report a median of 58.6 ms end to end for an action chunk and 78.8 ms for decoding a mid-episode plan after processing its input. Those medians come from different samples. To tell whether the robot actually paused, we’d also need to know when the controller ran out of queued targets. The green line ends at receipt.

## Which copy of the frame survives?

Look at the same two turns in the log’s `transcript.segs`. Each contains 510 image tokens from the overhead camera and 220 from each wrist. The three images on action turn 15 carry an eviction timestamp of **5.1615 s**. Their counterparts on reasoning turn 14 have no eviction timestamp.

That is how Ora [allocates memory](https://ora-omni.github.io/#fig-cache). Eight full-attention layers keep instructions, corrections and reasoning turns together with the images that prompted them. Routine observation–action pairs leave that cache by the next turn. Another 24 layers use Gated DeltaNet, updating a fixed-size recurrent state on every turn. Training applies the [same visibility rules](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/ora/models/qwen3_5/eviction.py#L293-L307).

I summed the image token counts across 112 turns. Of **106,400** image tokens processed, **7,600** across eight turns had no eviction timestamp. These counts include repeated views and exclude text and robot state. Ora can process a million tokens over an episode while keeping only selected views available for direct lookup. **Choosing when to write a plan also chooses which pictures to keep.**

## What a reward at the end teaches

The team started with [about 13,000 hours of robot experience](https://ora-omni.github.io/#fig-data), roughly 96% from real bimanual teleoperation. During next-token training, Ora can see an operator’s failed move in the history, but the loss skips that move. The recovery still provides a target. In [Agentic DAgger](https://ora-omni.github.io/#dagger), a supervisor with access to simulator state can rewind a failed attempt and suggest a correction in words. Ora generates the corrective motion.

Because words and action codes both have token probabilities, the team could update both with the same reinforcement learning (RL) algorithm, Dr. GRPO. They froze the vision encoder and ran 200 updates. The reward checks whether the goal holds at the end. A well-worded plan earns no extra points.

The [main simulation comparison](https://ora-omni.github.io/#fig-rl-gains) uses the same 20 starting conditions per task before and after RL. The tabletop tasks require the robot to carry out its answer physically.

| Simulation tasks | Before RL | After RL |
|:--|--:|--:|
| ABC manipulation (29) | 263 / 580 · 45.3% | 421 / 580 · 72.6% |
| Tabletop reasoning (75) | 157 / 1,500 · 10.5% | 543 / 1,500 · 36.2% |
| **All 104** | **420 / 2,080 · 20.2%** | **964 / 2,080 · 46.3%** |

On ABC, 168 failures became successes and ten successes became failures. Counting and memory went from 47 to 100 successes in 120 trials. Conveyor picking, balancing a ball on a tray and setting up chess pieces each finished at **0/20**. The real-robot AGI recording illustrates how Ora runs. The percentages in the table measure performance in simulation.

## The mugs were upright at 19 seconds

The authors also analyzed a [separate set of FP8 runs](https://ora-omni.github.io/#fig-rl-behavior), where the post-RL policy solved **400 of 580** ABC trials. On the 251 starts both policies solved, median time to first success fell from **25.1 to 18.6 seconds**. Yet the share of all runs in which Ora explicitly ended the task fell from **62.4% to 3.8%**.

In the [mug trial with seed 7](https://ora-omni.github.io/rl/traces.json), the earlier policy first met the goal at 36.4 seconds and ended the episode at 59.6. After RL, the mugs were upright at **19.0 seconds**. At 20.5 seconds Ora wrote that it would move its arms aside and stop. It never issued the stop token. The simulation ran to **128.4 seconds**, another **109.4 seconds** after success.

The reward gives no bonus for finishing early. With the mugs upright, waiting can preserve the score. For a robot sharing a workbench, I’d measure when it can accept the next job. I’d record three times on each trial — when the mugs stand upright, when the grippers clear them and when the controller hands the station back. A faster first grasp can still leave the next person waiting.

**Sources** · Haoru Xue, Tonghe Zhang, Douglas Chen, Wenli Xiao and colleagues at UC Berkeley, Carnegie Mellon University and Amazon FAR. [Project and author list](https://ora-omni.github.io/#cite-as) · [Code](https://github.com/amazon-far/Ora/tree/c7198cb8c6ff0d595ae7601c99a8643bfa03511e) · [Model weights](https://huggingface.co/collections/Amazon-FAR/ora). As of December 20, 2026, the [technical report](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/README.md) was still forthcoming. These notes use the project write-up, code and public recordings.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

在[这段真机录像](https://ora-omni.github.io/#gallery/spell-agi-2)里，Ora 要用积木拼出 **AGI**。左手负责 A 和 G，右手负责 I。左手挪动红色 A 时，连续两次向模型请求动作，分别等了 **91.4 毫秒和 91.9 毫秒**就收到了回复。可要从拍到画面的那一刻算起，第一条回复到达时，画面已经过去了 **99.0 毫秒**，第二条则过去了 **266.8 毫秒**。

多出来的六分之一秒花在哪儿了？

[Ora](https://ora-omni.github.io/) 从 Qwen3.5-9B 训练而来，有 90 亿参数。它把文字计划和双臂动作写进同一串 token。两次动作请求之间，Ora 先选好 A 的落点，用文字和图像坐标记下来，再看着**同一帧画面**生成动作。这一帧用了两次，既影响机器人能多快作出反应，也关系到它以后还能回头看哪些画面。

## 5 个 token 怎么控制两条机械臂？

机器人每隔 33.3 毫秒就需要一组新的双臂目标。Ora 一次给出五组，合起来叫一个动作块。机械臂执行当前这一块时，模型有 **5/30 秒，约 167 毫秒**来准备下一块。按这个节奏，机械臂每秒执行 30 步，模型每秒要交付 6 个动作块。

每次决策，Ora 读入一幅俯视图、两幅腕部相机图像、双臂状态和用户新发来的指令。[输出的第一个 token](https://ora-omni.github.io/#fig-arch) 决定接下来做什么。输出动作码就继续生成动作，输出 `<think>` 就写一段计划，输出 `<|robot_task_done|>` 就宣布任务结束。

选好 A 的落点后，日志里出现了五个动作码 `65 4067 3433 2369 1048`，每个都有 4,096 种取值。采用有限标量量化（FSQ）的[动作解码器](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/ora/models/tokenizers/fsq_action.py#L368-L381)参数冻结，一次读完五个码，解出一个 **5 × 20** 的数组。每行对应一步，每条手臂占十个数，其中三个表示平移，六个表示旋转，一个控制夹爪开合。单看第一个码 65，猜不出左手第一步会往哪儿走。

还得给计算留出时间。按[控制策略的定义](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/docs/workflows/trt-inference.md#policy-contract)，模型看到第 `t` 帧时，预测的是第 `t+5` 到 `t+9` 帧的目标。五步都以第 `t` 帧实测的末端位姿为基准。第一步的位移哪怕预测偏了一点，后面四个目标也不会跟着一起偏。

## 动作传回来时，画面已经过去了多久？

我把[拼字日志](https://ora-omni.github.io/demos/spell-agi-2/episode.json)里的 104 个动作块从 1 开始编号。把滑块从 **13 拖到 14**，橙线几乎没动，绿线却跳了起来。

{% include ora-spell-agi.html lang="zh" %}

第 13 个动作块，从记录画面到发出动作请求，只隔了 **7.6 毫秒**。到了第 14 个动作块，这段时间拉长到 **174.9 毫秒**。翻开对话记录就能看到，编号为 14 的那一轮，Ora 在俯视图上选了 `[397, 653]` 作为整排字母的起点。到了第 15 轮，系统沿用刚才的画面请求动作。[公开的评测代码](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/ora/playground/suite.py#L210-L245)也会在文字推理结束后重新提交同一次观测。

绿线取接收动作的时刻减去观测时刻，即 `recv − obsT`。请求往返时间 `recv − sent` 只占最后一段，已经包含了橙线所示的动作推理耗时。104 次请求往返都在 167 毫秒以内。可从观测时刻算起，**有 8 次超过了一个动作块的时长**，其中 7 次都复用了推理时的画面。用新画面的 97 次，中位数是 **104.5 毫秒**。复用画面的 7 次，算上开场计划，中位数是 **263.2 毫秒**。

作者另做了一组 [B200 延迟测试](https://ora-omni.github.io/#fig-speed)，使用 BF16、TensorRT-LLM 和 DFlash2 推测解码。生成一个动作块的端到端耗时中位数为 58.6 毫秒。任务中途写计划，处理完输入后，解码耗时中位数为 78.8 毫秒。两个中位数来自不同样本。图里的绿线只量到收到动作为止。要判断机械臂有没有停下来等，还得知道控制器排队等着执行的目标在什么时候用完。

## 同一帧画面，哪一份会留下来？

回到日志的 `transcript.segs`，对照第 14 和第 15 轮。每轮的俯视图占 510 个图像 token，左右腕部各占 220 个。第 15 轮生成动作，三幅图都标着同一个移出缓存的时间 **5.1615 秒**。第 14 轮写计划，对应的三幅图都没有这个标记。

这正是 Ora [分配记忆的方式](https://ora-omni.github.io/#fig-cache)。8 层全注意力保留用户指令、中途纠正、文字推理，以及触发推理的画面。普通观测和动作到下一轮就从这部分缓存移出。另外 24 层采用 Gated DeltaNet，每一轮都会更新一份大小固定的递归状态。训练时也用[同样的规则](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/ora/models/qwen3_5/eviction.py#L293-L307)决定哪些历史信息仍然可见。

把 112 轮的图像 token 加起来，一共处理了 **106,400 个**，其中 **7,600 个**没有移出标记，分布在 8 轮里。这里重复画面按出现次数计入，文字和机器人状态另算。Ora 能在一次任务中处理上百万个 token，留给全注意力随时回看的画面却经过了选择。**模型决定什么时候写计划，也就选出了以后能直接回看的画面。**

## 只在结束时打分，模型学到了什么？

团队用了[约 1.3 万小时的机器人数据](https://ora-omni.github.io/#fig-data)，约 96% 来自双臂真机遥操作。训练模型预测下一个 token 时，操作员失手的动作会留在上下文里，计算动作损失时跳过这几步。模型看得到错误经过，还能跟着操作员学怎么补救。在 [Agentic DAgger](https://ora-omni.github.io/#dagger) 中，监督模型能读取仿真器状态，把一次失败的尝试倒回去，用文字提醒 Ora 怎么改。具体怎么动手，仍由 Ora 生成。

文字和动作码都有各自的生成概率，团队就用同一种强化学习算法 Dr. GRPO 同时更新两者。视觉编码器保持冻结，策略更新了 200 次。奖励只看结束时任务目标是否仍然成立，计划写得再漂亮也不额外加分。

[仿真主评测](https://ora-omni.github.io/#fig-rl-gains)为每个任务固定了 20 个初始场景，强化学习前后各跑一遍。桌面推理题也要求机器人动手把答案做出来。

| 仿真任务 | 强化学习前 | 强化学习后 |
|:--|--:|--:|
| ABC 操作（29 项） | 263 / 580 · 45.3% | 421 / 580 · 72.6% |
| 桌面推理（75 项） | 157 / 1,500 · 10.5% | 543 / 1,500 · 36.2% |
| **合计 104 项** | **420 / 2,080 · 20.2%** | **964 / 2,080 · 46.3%** |

逐一对照 ABC 的初始场景，原先失败的有 168 次转为成功，原先成功的有 10 次转为失败。计数与记忆这组一共 120 次，成功次数从 47 增至 100。传送带抓取、用托盘平衡小球、摆放国际象棋棋子这三项，训练后仍各为 **0/20**。开头拼 AGI 的录像展示了真机怎么运行。表里的成功率都来自仿真。

## 第 19 秒，杯子就已经扶正了

作者还用[另一组 FP8 运行记录](https://ora-omni.github.io/#fig-rl-behavior)分析了行为变化。这组 ABC 评测中，强化学习后的策略成功了 **400/580** 次。挑出前后两个策略都成功的 251 个场景，首次达标的时间中位数从 **25.1 秒缩短到 18.6 秒**。可在全部试验里，Ora 主动宣布结束的比例也从 **62.4% 降到了 3.8%**。

看[扶正杯子的第 7 号种子记录](https://ora-omni.github.io/rl/traces.json)。原策略在第 36.4 秒首次达标，第 59.6 秒结束。强化学习后，两个杯子在**第 19.0 秒**就都立好了。第 20.5 秒，Ora 在计划里说要把双臂移开，然后停下。它一直没发出结束任务的 token。仿真跑到**第 128.4 秒**才超时，离首次达标又过去了 **109.4 秒**。

提前结束没有额外奖励。杯子立稳后，等到超时也能保住这次得分。如果下一位操作者正在等这张工作台，我会为每次试验记下三个时刻，分别是杯子立稳、夹爪撤开、控制器交还工作台。即使机器人更早扶正了杯子，排队的人也可能要等得更久。

**资料来源** · 加州大学伯克利分校、卡内基梅隆大学和 Amazon FAR 的 Haoru Xue、Tonghe Zhang、Douglas Chen、Wenli Xiao 等人。[项目原文与作者名单](https://ora-omni.github.io/#cite-as) · [代码](https://github.com/amazon-far/Ora/tree/c7198cb8c6ff0d595ae7601c99a8643bfa03511e) · [模型权重](https://huggingface.co/collections/Amazon-FAR/ora)。截至 2026 年 12 月 20 日，作者的[代码仓库](https://github.com/amazon-far/Ora/blob/c7198cb8c6ff0d595ae7601c99a8643bfa03511e/README.md)仍将技术报告标为待发布。本文依据项目说明、代码和公开运行记录整理。

</div>

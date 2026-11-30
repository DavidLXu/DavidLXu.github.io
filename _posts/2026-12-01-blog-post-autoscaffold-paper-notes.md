---
title: "[Paper Notes] AutoScaffold: AI-Guided Scaffolding for Reinforcement Learning of Language Models"
date: 2026-12-01
permalink: /posts/2026/12/autoscaffold-paper-notes/
excerpt: "AutoScaffold uses a frozen LLM teacher to turn a student's RLVR rollouts into adaptive, validated prompt scaffolds—combining class-level strategies and instance-level hints—that are removed at evaluation, lifting scaffold-free performance across ALFWorld, search QA, math reasoning, and GPU kernel generation."
tags:
  - Paper Notes
  - Reinforcement Learning
  - RLVR
  - LLM Post-Training
  - Scaffolding
  - GRPO
  - Curriculum Learning
  - AI-for-AI
---

<div data-lang="en" markdown="1">

## TL;DR

Outcome-based reinforcement learning with verifiable rewards (RLVR) discards almost everything inside a rollout trajectory—reasoning steps, invalid actions, recurring dead ends—and collapses each attempt to a scalar score. On tasks where every rollout in a group fails, group-relative algorithms such as GRPO receive zero advantage and zero gradient. **AutoScaffold** closes this loop by pairing an RL student with a frozen LLM teacher (**GPT-5.5**) that periodically inspects training statistics, trajectories, and its own decision memory, then writes, validates, and adapts temporary prompt-level **scaffolds**.

The teacher operates at two granularities: **class-level strategies** injected probabilistically ($q[C] \le q_{\max} = 0.5$) so the student keeps practicing unscaffolded, and **instance-level hints** (solution-prefix ratios in math) targeting persistently unsolved problems. Every proposed class-level edit is checked on held-out tasks against both the current scaffold and no scaffold before deployment, and all scaffolds are stripped at evaluation. Across four domains and four RL algorithms (GiGPO, GRPO, DAPO, rubric-based GRPO), AutoScaffold raises scaffold-free performance over every RL baseline: **+7.2 points** on ALFWorld (**93.9%** vs. **86.7%**), **+4.0 points** average EM on search-based QA (**46.1%** vs. **42.1%**), **+5.0 points** on KernelBench Level 2 $\text{Fast}_1$ (**25%** vs. **20%**), and **62.4%** on competition math in **350 student steps** vs. QuestA's **61.1%** in **1,100 steps**.

## Paper Info

**AutoScaffold: AI-Guided Scaffolding for Reinforcement Learning of Language Models**, by Zijian Zhang, Rizhen Hu, Jiangweizhi Peng, Shiyang Li, Sujay Bhatt, Sihan Zeng, and Mingyi Hong (University of Minnesota, Twin Cities & JPMorgan AI Research). Submitted November 10, 2026 (**arXiv:2611.14515v1**). [arXiv abstract](https://arxiv.org/abs/2611.14515v1) · [PDF](https://arxiv.org/pdf/2611.14515v1) · [HTML](https://arxiv.org/html/2611.14515v1)

## Problem Statement and Learning-Signal Analysis

In group-relative RL (GRPO, DAPO, GiGPO), the policy samples $G$ rollouts for task $x$ and normalizes rewards within the group. Under binary rewards $R(x, \tau) \in \{0, 1\}$ with per-rollout success probability $p = p_\theta(x)$, a group produces nonzero advantage only when it contains mixed outcomes. That event occurs with probability ([§3.1](https://arxiv.org/html/2611.14515v1#S3.SS1), [Appendix A](https://arxiv.org/html/2611.14515v1#A1)):

$$
u(p) = \Pr[s > 0] = 1 - (1 - p)^G - p^G,
$$

while the expected within-group reward variance is $\mathbb{E}[V \mid x] = \frac{G-1}{G} p(1 - p)$. Both quantities are strictly concave, vanish at $p \in \{0, 1\}$, and peak at $p = \frac{1}{2}$. For hard tasks with $G p \ll 1$, $u(p) \approx G p$, creating a **learning cliff** where all-failure groups produce zero gradient. Conversely, an overly strong scaffold that pushes $p_\theta(x, S) \to 1$ creates all-success degenerate groups and lets the student rely on privileged prompt text that disappears at test time.

Existing scaffolding approaches (such as QuestA, Scaf-GRPO, SAGE, Skill0, and SkillRL) rely on human-authored hint tiers, domain-specific skill pipelines, or fixed withdrawal schedules. Because the student's capability shifts throughout training, static guidance quickly goes stale: a scaffold that lifts a weak class early can saturate or misdirect the student later. AutoScaffold asks whether a frozen teacher LLM can diagnose failure modes from live RL logs, generate domain-appropriate scaffolds, verify their effect on the current student, and withdraw them automatically without human intervention.

At the class level (Appendix A, Propositions 3–4), if tasks in class $C$ have unscaffolded mean success $s_C$ and a class-level scaffold shifts them uniformly to $\sigma_C$, the change in class-average reward variance is

$$
\bar{V}_C^S - \bar{V}_C = \frac{G-1}{G}(\sigma_C - s_C)(1 - \sigma_C - s_C),
$$

which is strictly positive if and only if $s_C < \sigma_C < 1 - s_C$, peaking at $\sigma_C = \frac{1}{2}$ and turning negative once $s_C \ge \frac{1}{2}$. Meanwhile, zero-success tasks $\mathcal{Z}_C = \{x \in C : p_\theta(x) = 0\}$ (fraction $\alpha_C$) contribute zero signal under class strategies alone; an instance-level hint lifting $p_x^S \in (0, 1)$ adds $\frac{G-1}{G}\alpha_C \mathbb{E}_{x \in \mathcal{Z}_C}[p_x^S(1 - p_x^S)] > 0$. The same variance collapse holds for bounded rubric rewards in $[0, 1]$ whenever one reward value dominates.

## Core Method

AutoScaffold keeps the underlying RL optimizer untouched and wraps it in a periodic teacher-in-the-loop outer cycle ([§3.1–3.2](https://arxiv.org/html/2611.14515v1#S3)).

```mermaid
flowchart TD
    A["RL Training Block (K = 10 steps)<br/>Sample z_x ~ Bernoulli(q[C(x)]) & build prompt x̃"] --> B["Rollouts {τ_i} ~ π_θ(·|x̃) scored by original R(x, τ_i)<br/>Log trajectories, class stats, injection flags"]
    B --> C["Held-out Evaluation on V_C<br/>Compute v_C^none and v_C^cur"]
    C --> D["Frozen Teacher Investigation (≤ B = 15 calls)<br/>Query Q_stat, Q_traj, Q_group, and Memory M"]
    D --> E["Teacher Diagnosis & Proposed Edits<br/>ΔS = (ΔS_class, Δq, ΔS_inst)"]
    E --> F["Validate Proposed S_class on V_C<br/>Compare v_C^none, v_C^cur, v_C^new"]
    F --> G["Teacher Finalizes Edits & Logs to Memory M<br/>Deploy S for Block k + 1"]
    G --> A
```

### Two-Level Scaffolds and Controlled Injection

A scaffold state is the triple $S = (S_{\text{class}}, q, S_{\text{inst}})$. Class-level strategies $S_{\text{class}}[C]$ capture reusable workflows, recurring pitfalls, and verification checks for dataset-defined task classes $C(x)$ (six household types in ALFWorld, NQ/HotpotQA sources in search QA, six kernel categories in KernelBench, and a single class in math). Instance-level hints $S_{\text{inst}}[x]$ target individual unsolved problems—implemented in math as prepending the first $r_x \in [0, 50]\%$ of a verified reference solution.

For each rollout group of task $x$, AutoScaffold draws $z_x \sim \mathrm{Bernoulli}(q[C(x)])$ and forms the prompt

$$
\tilde{x} = \mathrm{augment}\!\left(x,\; S_{\text{class}}^{(z_x)}[C(x)],\; S_{\text{inst}}[x]\right),
$$

where $S_{\text{class}}^{(1)}[C] = S_{\text{class}}[C]$ and $S_{\text{class}}^{(0)}[C]$ is empty. All $G$ rollouts in the group share $\tilde{x}$ so their rewards are compared under identical guidance, and each rollout is scored by the original task reward $R(x, \tau_i)$. Using GRPO as the representative update, the objective maximizes

$$
\mathcal{J}(\theta) = \mathbb{E}\!\left[\frac{1}{G}\sum_{i=1}^{G}\frac{1}{|\tau_i|}\sum_{t=1}^{|\tau_i|}\min\!\Bigl(\rho_{i,t} A_i,\; \mathrm{clip}(\rho_{i,t}, 1 - \varepsilon_{\text{clip}}, 1 + \varepsilon_{\text{clip}}) A_i\Bigr)\right],
$$

with likelihood ratios $\rho_{i,t} = \frac{\pi_\theta(\tau_{i,t} \mid \tilde{x}, \tau_{i,<t})}{\pi_{\theta_{\text{old}}}(\tau_{i,t} \mid \tilde{x}, \tau_{i,<t})}$ conditioned on $\tilde{x}$; scaffold tokens sit in the prompt and receive no gradient. Crucially, the injection probability is capped at $q[C] \le q_{\max} = 0.5$ (privileged information dropout). At least half of every class's rollout groups train unscaffolded, forcing transfer to independent execution while giving the teacher live paired statistics with and without the scaffold.

### Periodic Teacher Update Loop

Training starts with empty class-level scaffolds. Every $K = 10$ RL steps (one block), a frozen **GPT-5.5** teacher executes four phases using domain-agnostic instructions that vary across domains only in the short domain description and class list:

- **Evidence gathering:** Starting from held-out validation scores $(v_C^{\text{none}}, v_C^{\text{cur}})$ on reserved training subsets $V_C$, the teacher runs a multi-turn investigation (at most $B = 15$ tool calls) over three log tools—$Q_{\text{stat}}$ (class-level scaffolded vs. unscaffolded rates and all-fail/all-pass counts), $Q_{\text{traj}}$ (individual trajectories filtered by class and outcome), and $Q_{\text{group}}$ (all $G$ rollouts of one task)—plus its memory $M$ of the last three diagnoses and decisions.
- **Diagnosis and edit proposal:** Guided by two principles from the theoretical analysis—prioritize low-success or high all-failure classes, and begin withdrawing class scaffolds once unscaffolded success exceeds 50%—the teacher outputs a diagnosis $D$ and edit $\Delta S = (\Delta S_{\text{class}}, \Delta q, \Delta S_{\text{inst}})$.
- **Held-out validation:** Every proposed class-level rewrite $S'_C$ is evaluated on $V_C$ with the current checkpoint $\pi_{\theta_k}$ using matched seeds to obtain $v_C^{\text{new}}$. Comparing $(v_C^{\text{none}}, v_C^{\text{cur}}, v_C^{\text{new}})$, the teacher decides whether to adopt, keep, combine, or drop the text. Instance-level math prefixes skip validation because they are slices of verified solutions.
- **Deployment and memory logging:** Accepted edits update $S$ for block $k + 1$, and $(k, D, \Delta S)$ is appended to $M$.

## Experiments and Main Results

All AutoScaffold models are evaluated **without scaffolds** across three random seeds on 4–8 H200 GPUs ([§4.1–4.2](https://arxiv.org/html/2611.14515v1#S4)).

| Domain | Student & RL Algorithm | RL Baseline (No Scaffold) | Best Prior Scaffold Method | AutoScaffold (No Scaffold Eval) | Key Gain vs. RL Baseline |
| :--- | :--- | ---: | ---: | ---: | :--- |
| **ALFWorld** (6 classes) | Qwen2.5-1.5B-Instruct · GiGPO | 86.7% | 90.6% (SkillC, 7B†) | **93.9 ± 0.3%** | **+7.2 pts** overall (Look +19.7, Cool +16.2, Pick2 +15.3) |
| **Search-based QA** (7 benchmarks) | Qwen2.5-3B-Instruct · GiGPO | 42.1% | 40.8% (Skill0, 3B) / 44.4% (7B†) | **46.1 ± 0.6%** | **+4.0 pts** avg EM (+3.8 ID, +4.1 OOD) |
| **Math (SAGE setup)** (6 benchmarks) | Qwen3-4B-Instruct · GRPO | 68.7% | 70.0% (SAGE) | **70.1 ± 0.3%** | **+1.4 pts** avg acc; matches hand-crafted SAGE |
| **Math (QuestA setup)** (5 benchmarks) | Nemotron-1.5B · DAPO | 60.4% (2K steps) | 61.1% (QuestA, 1.1K steps) | **62.4%** (350 steps) | **+2.0 pts** vs. DAPO; beats QuestA in ~1/3 student steps |
| **KernelBench** (L1 / L2 / L3 pass@3) | Qwen3-8B · StitchCUDA (rubric GRPO) | Corr: 59 / 50 / 32%<br/>$\text{Fast}_1$: 17 / 20 / 13% | – | **Corr: 63 / 54 / 33%**<br/>**$\text{Fast}_1$: 19 / 25 / 14%** | **+4 / +4 / +1** Corr; **+2 / +5 / +1** $\text{Fast}_1$ |

*†7B reference models are larger than AutoScaffold's 1.5B/3B students; SkillRL also keeps its skills in the prompt at evaluation.*

On **ALFWorld**, gains concentrate on the exact classes where GiGPO struggles with sparse success—Look (67.5% → 87.2%), Cool (79.8% → 96.0%), and Pick2 (76.4% → 91.7%)—and the 1.5B student surpasses 7B SkillRL (89.9%) and SkillC (90.6%). On **search-based QA** (trained only on NQ and HotpotQA), out-of-domain gains across TriviaQA, PopQA, 2Wiki, MuSiQue, and Bamboogle (+4.1 EM) match in-domain gains (+3.8 EM), indicating that the student internalizes general retrieval and synthesis habits. On **math**, Qwen3-4B matches hand-tuned SAGE (70.1% vs. 70.0%), whereas naive off-policy trace guidance (LUFFY, 60.6%) falls 5.2 points below the 65.8% base model. With Nemotron-1.5B, AutoScaffold reaches 62.4% in 350 student steps (exceeding DeepSeek-R1-Distill-32B at 58.1%), though this step ratio counts student RL updates and omits teacher diagnosis and validation overhead. On **KernelBench**, rubric-based rewards confirm that AutoScaffold extends beyond binary outcomes, lifting Level 2 kernels that are both correct and faster than PyTorch from 20% to 25%.

### Ablations, Adaptation Dynamics, and Cost

ALFWorld ablations ([Table 8](https://arxiv.org/html/2611.14515v1#S4.T8)) reveal that every architectural piece prevents failure modes worse than vanilla RL:

| Configuration (ALFWorld, Qwen2.5-1.5B-Instruct) | Scaffold-Free Success (%) | $\Delta$ vs. Full |
| :--- | ---: | ---: |
| **Full AutoScaffold** ($K=10$, $q_{\max}=0.5$) | **93.9** | – |
| GiGPO (RL baseline, no scaffold) | 86.7 | −7.2 |
| Update interval $K = 20$ | 90.4 | −3.5 |
| Update interval $K = 5$ | 90.1 | −3.8 |
| Always inject class scaffold ($q_{\max} = 1.0$) | 86.0 | −7.9 |
| Replace query tools & memory with fixed failure sample | 85.3 | −8.6 |
| Skip held-out validation of class scaffolds | 79.8 | −14.1 |
| Static scaffold (Skill0's published ALFWorld bank) | 78.6 | −15.3 |

Skipping held-out validation drops performance by **14.1 points** (to 79.8%, well below GiGPO), because a bad class-level prompt corrupts an entire 10-step block. Appendix B.1 documents a real step-30 ALFWorld update where the teacher's proposed Pick2 scaffold scored 10.0% vs. 13.3% unscaffolded on 30 held-out games and was immediately rejected, while Heat (40.0% vs. 30.0%) and Look (30.0% vs. 30.0%) were adopted. Always injecting scaffolds ($q_{\max} = 1$) drops accuracy to 86.0%, confirming that unscaffolded training rollouts are required for independent transfer. Using Skill0's fixed skill bank degrades accuracy to 78.6%.

Trajectory analyses ([§4.4](https://arxiv.org/html/2611.14515v1#S4.SS4)) show clear curriculum emergence. On ALFWorld, scaffolds progress from step-by-step workflows in steps 0–50 (rising mean $q$), through broad withdrawal in steps 50–80 (mean $q$ dropping near zero), to surgical reminders in steps 80–150 (such as naming the exact lamp in Look or leaving the first placed object alone in Pick2). Branching experiments at steps 20–80 verify that training 20 more steps with the teacher's revised scaffold consistently beats both freezing the previous scaffold and switching to vanilla RL. In math (Nemotron-1.5B), the teacher first raises the mean solution-prefix ratio from **28.7% to 33.7%** over steps 0–100 to rescue all-fail problems, then anneals solved and high-accuracy problems down to **26.7%** by step 350—discovering an individualized rise-then-wean schedule around the same step where QuestA hardcodes a global 50% → 25% drop.

Teacher overhead ([Appendix D, Table 11](https://arxiv.org/html/2611.14515v1#A4)) is modest in API dollars (**$2.35–$5.57 per full run**), taking **3–5 minutes** per update for teacher API calls and **11–21 minutes** per update for GPU-side held-out validation rollouts. Validation time therefore dominates update latency.

## Strengths and Limitations

AutoScaffold's main strength is turning qualitative RL failure traces into an automated, verified control loop without changing the RL algorithm or hand-crafting domain schedules. Its empirical discipline—evaluating strictly without scaffolds, running multi-seed averages, and exposing how badly unvalidated or always-on scaffolds fail—makes the design choices unusually clear.

Several limitations stand out. First, **validation latency is non-trivial**: 11–21 minutes of GPU rollouts every 10 training steps adds significant wall-clock overhead, so step-count comparisons (such as 350 vs. 1,100 steps against QuestA) understate total compute and wall-clock cost. Second, **the theory stops at scaffolded signal**: Appendix A explicitly notes that the variance analysis models gradient availability under $\pi_\theta(\cdot \mid x, S)$ and does not formally explain transfer to the unscaffolded policy $\pi_\theta(\cdot \mid x)$—where the linear model would naively prefer $q = 1$, contradicting the empirical need for $q_{\max} = 0.5$. Third, **instance-level scaffolding still relies on external reference solutions** in the math experiments, and the teacher is a frontier proprietary model (GPT-5.5); how performance scales with weaker or open-weight teachers, or in domains lacking natural task classes and verified reference traces, remains open. Finally, gains on KernelBench Level 3 full-network tasks are small (+1 point), suggesting that short prompt hints struggle when tasks require deep, multi-file structural optimization.

## Takeaways for Research and Practice

- **Diagnostic quality matters less without gated validation.** Even a frontier teacher regularly writes plausible prompts that hurt the current student checkpoint; gating edits on a small held-out rollout check is the single highest-leverage safeguard (−14.1 pts without it).
- **Treat privileged hints like dropout.** Capping scaffold injection ($q_{\max} \le 0.5$) simultaneously forces independent policy generalization and gives the outer loop a clean A/B signal of when to withdraw support.
- **Separate class-level strategy from instance-level rescue.** Broad behavioral mistakes respond to reusable prompt strategies that move partial-success classes toward $p \approx 0.5$, while zero-success problems need per-instance hints to cross the learning cliff before group-relative RL can act.
- **Evaluate step efficiency alongside outer-loop overhead.** Adaptive scaffolding can cut student RL steps dramatically, making the bottleneck shift toward validation rollouts; asynchronous or lower-variance validation is an obvious next optimization.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

## TL;DR

基于可验证奖励的强化学习（RLVR）每次采样都会产生丰富的轨迹信息——推理过程、无效动作与反复踩坑——但结果奖励把整条轨迹压缩成单一标量，丢弃了绝大部分诊断信号。遇到难题整组采样全错时，GRPO 等组相对算法的组内优势为零，梯度完全消失。**AutoScaffold** 引入一个冻结的大模型教师（**GPT-5.5**），在强化学习训练过程中周期性查阅统计数据、具体轨迹和历史决策记忆，自动编写、验证并调整临时性的提示词**脚手架（scaffold）**，并在评测阶段将其彻底撤除。

教师在两个层级提供支持：按概率注入的**类别级策略**（注入上限 $q[C] \le q_{\max} = 0.5$，保证学生持续练习无提示独立完成），以及针对长期零成功率单题的**实例级提示**（数学任务中表现为逐步调整参考解答前缀比例）。每条新提出的类别级策略在上线前都必须在留出任务上与“无脚手架”和“当前脚手架”做对照验证。在四个领域、四种 RL 算法（GiGPO、GRPO、DAPO、基于评分标准的 GRPO）上，AutoScaffold 在**无脚手架评测**下全部超越对应 RL 基线：ALFWorld 成功率提升 **7.2 个百分点**（**93.9%** vs. **86.7%**），搜索问答平均精确匹配率提升 **4.0 个百分点**（**46.1%** vs. **42.1%**），KernelBench Level 2 正确且快于 PyTorch 参考实现的比例（$\text{Fast}_1$）提升 **5.0 个百分点**（**25%** vs. **20%**），数学推理上 1.5B 模型仅用 **350 步**学生训练就达到 **62.4%**，超过 QuestA 的 **1,100 步 / 61.1%**。

## 论文信息

**AutoScaffold: AI-Guided Scaffolding for Reinforcement Learning of Language Models**，作者 Zijian Zhang、Rizhen Hu、Jiangweizhi Peng、Shiyang Li、Sujay Bhatt、Sihan Zeng、Mingyi Hong（明尼苏达大学双城分校 & JPMorgan AI Research）。提交于 2026 年 11 月 10 日（**arXiv:2611.14515v1**）。[arXiv 摘要](https://arxiv.org/abs/2611.14515v1) · [PDF](https://arxiv.org/pdf/2611.14515v1) · [HTML 原文](https://arxiv.org/html/2611.14515v1)

## 问题背景与学习信号分析

在 GRPO、DAPO、GiGPO 等组相对强化学习中，模型对每个任务 $x$ 采样一组 $G$ 条轨迹，并在组内做奖励标准化。对于二值奖励 $R(x, \tau) \in \{0, 1\}$，设单条轨迹成功率为 $p = p_\theta(x)$，只有组内同时出现成功与失败时才会产生非零优势，其发生概率为（[§3.1](https://arxiv.org/html/2611.14515v1#S3.SS1)、[附录 A](https://arxiv.org/html/2611.14515v1#A1)）：

$$
u(p) = \Pr[s > 0] = 1 - (1 - p)^G - p^G,
$$

组内奖励方差的期望为 $\mathbb{E}[V \mid x] = \frac{G-1}{G} p(1 - p)$。两者均为严格凹函数，在 $p \in \{0, 1\}$ 处归零，并在 $p = \frac{1}{2}$ 处达到唯一最大值。对难题而言，当 $Gp \ll 1$ 时 $u(p) \approx Gp$，几乎所有采样组都全败，形成零梯度的**学习悬崖（learning cliff）**；反之，过强的脚手架若把成功率推向 $p_\theta(x, S) \to 1$，组内全胜同样导致梯度消失，还会让学生依赖测试时不存在的特权提示。

现有脚手架方法（如 QuestA、Scaf-GRPO、SAGE、Skill0、SkillRL）高度依赖人工预设提示层级、固定退火表或领域专用技能管线。随着学生能力演化，早期有效的提示很快过时。AutoScaffold 的核心问题是：能否让一个冻结的 LLM 教师直接从在线 RL 训练日志中诊断瓶颈，跨领域自动设计、验证并按需撤出脚手架，全程无需人工介入？

在类别层面（附录 A 命题 3–4），若任务类 $C$ 无脚手架的平均成功率为 $s_C$，类别级脚手架将其整体提升至 $\sigma_C$，则该类的平均组内奖励方差变化为

$$
\bar{V}_C^S - \bar{V}_C = \frac{G-1}{G}(\sigma_C - s_C)(1 - \sigma_C - s_C)。
$$

该增量严格为正的充要条件是 $s_C < \sigma_C < 1 - s_C$，在 $\sigma_C = \frac{1}{2}$ 时最大；一旦 $s_C \ge \frac{1}{2}$，继续靠脚手架拉高成功率反而削弱学习信号。对于零成功率任务集合 $\mathcal{Z}_C = \{x \in C : p_\theta(x) = 0\}$（占比 $\alpha_C$），通用类别策略往往仍无法破零，此时实例级提示把单题成功率抬升至 $p_x^S \in (0, 1)$，可带来额外信号增量 $\frac{G-1}{G}\alpha_C \mathbb{E}_{x \in \mathcal{Z}_C}[p_x^S(1 - p_x^S)] > 0$。当奖励为 $[0, 1]$ 区间内的有界评分（如 GPU kernel 评分标准）时，只要某一分值占主导，同样的退化与破局机制依然成立。

## 核心方法

AutoScaffold 保持底层 RL 优化器不变，在外层套入一个周期性的“教师诊断—编辑—验证—部署”闭环（[§3.1–3.2](https://arxiv.org/html/2611.14515v1#S3)）。

```mermaid
flowchart TD
    A["RL 训练块（每 K = 10 步）<br/>采样 z_x ~ Bernoulli(q[C(x)]) 构造提示词 x̃"] --> B["采样组轨迹 {τ_i} ~ π_θ(·|x̃)，按原始奖励 R(x, τ_i) 评分<br/>记录轨迹、类别统计与注入标记"]
    B --> C["留出集 V_C 评测<br/>计算无脚手架 v_C^none 与当前脚手架 v_C^cur"]
    C --> D["冻结教师多轮取证（最多 B = 15 次调用）<br/>查询 Q_stat、Q_traj、Q_group 与历史记忆 M"]
    D --> E["教师输出诊断并提出修改<br/>ΔS = (ΔS_class, Δq, ΔS_inst)"]
    E --> F["在 V_C 上验证新类别级脚手架<br/>对照 v_C^none、v_C^cur、v_C^new"]
    F --> G["教师敲定最终修改并写入记忆 M<br/>部署至第 k + 1 个训练块"]
    G --> A
```

### 双层脚手架与受控概率注入

完整的脚手架状态记为 $S = (S_{\text{class}}, q, S_{\text{inst}})$。类别级策略 $S_{\text{class}}[C]$ 面向数据集自带的任务分类 $C(x)$（ALFWorld 的 6 类家务、搜索问答的 NQ/HotpotQA 来源、KernelBench 的 6 类算子、数学的单一大类），总结共享流程、避坑要点与终态检查；实例级提示 $S_{\text{inst}}[x]$ 面向个别极难题目，在数学实验中具体表现为在题干前展示已验证参考解答的前 $r_x \in [0, 50]\%$ 内容。

对任务 $x$ 的每一个采样组，训练流程按 $z_x \sim \mathrm{Bernoulli}(q[C(x)])$ 决定是否注入类别级脚手架，并构造增强提示词：

$$
\tilde{x} = \mathrm{augment}\!\left(x,\; S_{\text{class}}^{(z_x)}[C(x)],\; S_{\text{inst}}[x]\right),
$$

其中 $S_{\text{class}}^{(1)}[C] = S_{\text{class}}[C]$，$S_{\text{class}}^{(0)}[C]$ 为空。同组 $G$ 条轨迹共享同一提示词 $\tilde{x}$ 以保证组内对比公平，且始终使用原始任务奖励 $R(x, \tau_i)$ 打分。以 GRPO 为例，学生最大化如下目标：

$$
\mathcal{J}(\theta) = \mathbb{E}\!\left[\frac{1}{G}\sum_{i=1}^{G}\frac{1}{|\tau_i|}\sum_{t=1}^{|\tau_i|}\min\!\Bigl(\rho_{i,t} A_i,\; \mathrm{clip}(\rho_{i,t}, 1 - \varepsilon_{\text{clip}}, 1 + \varepsilon_{\text{clip}}) A_i\Bigr)\right],
$$

重要性采样比率 $\rho_{i,t} = \frac{\pi_\theta(\tau_{i,t} \mid \tilde{x}, \tau_{i,<t})}{\pi_{\theta_{\text{old}}}(\tau_{i,t} \mid \tilde{x}, \tau_{i,<t})}$ 以 $\tilde{x}$ 为条件，脚手架作为提示词一部分不参与梯度回传。关键约束在于**注入概率上限** $q[C] \le q_{\max} = 0.5$（特权信息 dropout）：每个类别至少有一半采样组在无脚手架条件下训练，既迫使学生把策略内化为独立能力，也让教师能够实时对比同一阶段“有/无脚手架”的成功率差异。

### 周期性教师更新闭环

训练从零类别级脚手架启动，每过 $K = 10$ 步（一个 block），冻结教师 **GPT-5.5** 依据跨领域统一的通用指令（各领域仅替换简短领域描述与类别清单）执行四个步骤：

- **主动取证：** 教师先收到当前学生在各留出验证集 $V_C$ 上的无脚手架与当前脚手架成功率 $(v_C^{\text{none}}, v_C^{\text{cur}})$，随后在最多 $B = 15$ 次工具调用预算内自主组合三类日志工具——$Q_{\text{stat}}$（各类别有/无脚手架成功率及全败/全胜题数）、$Q_{\text{traj}}$（按类别和结果筛选的单条轨迹）、$Q_{\text{group}}$（单题的全部 $G$ 条对比轨迹）——并查阅记录最近三次诊断与决策的记忆 $M$。
- **诊断与编辑：** 教师遵循理论分析给出的两条通用原则（优先攻克低成功率或全败组密集的类别；无脚手架成功率超过 50% 后开始逐步撤出支持），输出故障诊断 $D$ 与更新提案 $\Delta S = (\Delta S_{\text{class}}, \Delta q, \Delta S_{\text{inst}})$。
- **留出集验证：** 每条新提出的类别级策略 $S'_C$ 都会用当前检查点 $\pi_{\theta_k}$ 在留出任务 $V_C$ 上以匹配随机种子实测成功率 $v_C^{\text{new}}$。教师对照 $(v_C^{\text{none}}, v_C^{\text{cur}}, v_C^{\text{new}})$ 决定采纳、保留原版、合并或直接删除。数学中的实例级解答前缀取自已验证真解，因此跳过文本验证。
- **部署与入库：** 生效的修改自动写入下一训练块 $k + 1$，并将 $(k, D, \Delta S)$ 记入记忆 $M$，供后续轮次评估自身干预效果。

## 实验设置与主要结果

所有 AutoScaffold 模型均在 **4–8 张 H200 GPU** 上跑 3 个随机种子取均值，且评测阶段**完全移除脚手架**（[§4.1–4.2](https://arxiv.org/html/2611.14515v1#S4)）。

| 领域 | 学生模型与 RL 算法 | 无脚手架 RL 基线 | 最强既有脚手架基线 | AutoScaffold（无脚手架评测） | 相对 RL 基线的主要提升 |
| :--- | :--- | ---: | ---: | ---: | :--- |
| **ALFWorld**（6 类家务） | Qwen2.5-1.5B-Instruct · GiGPO | 86.7% | 90.6%（SkillC，7B†） | **93.9 ± 0.3%** | 总计 **+7.2**（Look +19.7、Cool +16.2、Pick2 +15.3） |
| **搜索问答**（7 个基准） | Qwen2.5-3B-Instruct · GiGPO | 42.1% | 40.8%（Skill0，3B）/ 44.4%（7B†） | **46.1 ± 0.6%** | 平均 EM **+4.0**（域内 +3.8，域外 +4.1） |
| **数学（SAGE 设置）**（6 个基准） | Qwen3-4B-Instruct · GRPO | 68.7% | 70.0%（SAGE） | **70.1 ± 0.3%** | 平均准确率 **+1.4**；持平人工设计的 SAGE |
| **数学（QuestA 设置）**（5 个基准） | Nemotron-1.5B · DAPO | 60.4%（2K 步） | 61.1%（QuestA，1.1K 步） | **62.4%**（350 步） | 超 DAPO **+2.0**；约 1/3 学生步数超越 QuestA |
| **KernelBench**（L1 / L2 / L3 pass@3） | Qwen3-8B · StitchCUDA（评分标准 GRPO） | 正确率：59 / 50 / 32%<br/>$\text{Fast}_1$：17 / 20 / 13% | – | **正确率：63 / 54 / 33%**<br/>**$\text{Fast}_1$：19 / 25 / 14%** | 正确率 **+4 / +4 / +1**；$\text{Fast}_1$ **+2 / +5 / +1** |

*†7B 参考方法使用更大规模学生模型，且 SkillRL 在评测阶段仍保留提示技能。*

在 **ALFWorld** 上，增益集中在 GiGPO 成功轨迹最稀缺的三个弱类——Look（67.5% → 87.2%）、Cool（79.8% → 96.0%）和 Pick2（76.4% → 91.7%）——1.5B 学生甚至超过 7B 规模的 SkillRL（89.9%）与 SkillC（90.6%）。在**搜索问答**上，训练仅使用 NQ 与 HotpotQA，但模型在五个域外多跳/单跳基准上的平均增益（+4.1 EM）与域内增益（+3.8 EM）相当，表明脚手架教会了可迁移的检索与信息整合策略。在**数学推理**上，Qwen3-4B 达到 70.1%，与手工制定提示层级与调度规则的 SAGE（70.0%）持平；相比之下，直接引入离策略参考轨迹的 LUFFY（60.6%）反而低于基座模型（65.8%）。Nemotron-1.5B 用 350 步达到 62.4%，超越 DeepSeek-R1-Distill-32B（58.1%），但需注意此处 350 步对 1,100 步仅统计学生 RL 步数，未折算教师诊断与验证开销。在 **KernelBench** 上，AutoScaffold 在非二值的评分标准奖励下依然全面提升，Level 2 中既正确又快于 PyTorch 参考实现的比例从 20% 升至 25%。

### 消融实验、动态演化与教师成本

ALFWorld 消融实验（[表 8](https://arxiv.org/html/2611.14515v1#S4.T8)）清晰拆解了每个组件的必要性——拿掉任何一项关键机制，最终成绩都会跌破原始 RL 基线：

| 配置（ALFWorld，Qwen2.5-1.5B-Instruct） | 无脚手架成功率 (%) | 相对完整版的落差 $\Delta$ |
| :--- | ---: | ---: |
| **完整 AutoScaffold**（$K=10$，$q_{\max}=0.5$） | **93.9** | – |
| GiGPO（无脚手架 RL 基线） | 86.7 | −7.2 |
| 更新间隔 $K = 20$ | 90.4 | −3.5 |
| 更新间隔 $K = 5$ | 90.1 | −3.8 |
| 始终注入类别级脚手架（$q_{\max} = 1.0$） | 86.0 | −7.9 |
| 取消查询工具与记忆，改用固定失败样本 | 85.3 | −8.6 |
| 取消类别级脚手架的留出集验证 | 79.8 | −14.1 |
| 静态脚手架（直接套用 Skill0 公开技能库） | 78.6 | −15.3 |

**跳过留出集验证**造成教师端最大跌幅（暴跌 **14.1 个百分点**至 79.8%），原因在于一条糟糕的类别级提示会污染整整 10 步全类训练。附录 B.1 记录了一个典型案例：第 30 步更新中，教师为 Pick2 撰写的提示在 30 个留出游戏上反而低于无提示表现（10.0% vs. 13.3%），验证环节直接将其拦截，同时放行了显著有效的 Heat（40.0% vs. 30.0%）与持平的 Look（30.0% vs. 30.0%）。**全量注入**（$q_{\max} = 1$）降至 86.0%，证明必须保留无提示训练才能完成独立能力迁移。直接复用 Skill0 静态技能库则跌至 78.6%，说明脱离当前学生瓶颈的固定文本会起反作用。

全流程轨迹分析（[§4.4](https://arxiv.org/html/2611.14515v1#S4.SS4)）展示了自适应课程的自然涌现。ALFWorld 上，教师在 0–50 步撰写完整分步流程并提高注入概率；50–80 步随着成功率上升撤除宽泛流程、将平均注入概率降至接近零；80–150 步针对残余错误给出精准纠偏（如 Look 中使用台灯准确名称、Pick2 中放好第一件后直接去找第二件）。在第 20–80 步的多个检查点分叉续训 20 步的对照实验表明，采用教师最新修订版脚手架持续优于“沿用旧脚手架”和“退回纯 RL”。数学任务（Nemotron-1.5B）中，教师先在前 100 步把平均参考解答前缀比例从 **28.7% 抬升到 33.7%** 以拯救全败题，随后针对已掌握题目逐题退火，到训练结束时降至 **26.7%**——自发走出了与 QuestA 人工硬编码切换点相近的“先升后降”曲线，同时保留了单题粒度控制。

在成本方面（[附录 D 表 11](https://arxiv.org/html/2611.14515v1#A4)），单次完整训练的教师 API 费用仅 **$2.35–$5.57**，每轮教师调用耗时 **3–5 分钟**，但 GPU 端的留出集验证采样每轮需要 **11–21 分钟**，验证开销是当前的主要时间瓶颈。

## 优势与局限

AutoScaffold 最大的优势在于把 RL 训练中原本被丢弃的过程经验转化为可自动诊断、可验证、可退出的外层反馈回路，且完全不改动底层 RL 算法，也不依赖人工领域调度。实验设计严谨，全程坚持无脚手架评测、多随机种子汇报，并用消融清晰揭示了“未验证提示”与“全量注入”各自为何失效。

其局限同样明确。首先，**验证时间开销不可忽视**：每 10 步插入 11–21 分钟的 GPU 验证采样会拉长整体挂钟时间，因此 350 步对 1,100 步的效率对比只反映学生 RL 步数，不能直接等同于总算力缩减至三分之一。其次，**理论分析尚未覆盖无脚手架迁移**：附录 A 坦承，方差分析只刻画了带提示策略 $\pi_\theta(\cdot \mid x, S)$ 的单步梯度信号，按该线性模型会推出 $q = 1$ 最优，与实验中必须设 $q_{\max} = 0.5$ 的现象存在理论缺口。再次，**实例级提示仍依赖外部参考解答**（数学实验基于 QuestA 的已验证解答前缀），且教师固定为闭源前沿模型 GPT-5.5；若换成更弱或开源教师，或应用于既无自然任务分类又无参考解答的新领域，效果仍有待验证。最后，KernelBench Level 3 整网级任务仅提升 1 个百分点，说明短文本提示对需要跨算子深层结构重构的复杂代码任务带动有限。

## 对研究与实践的启示

- **没有验证门控的 AI 提示生成风险极高。** 即便是前沿大模型教师，也会写出看似合理、实则拖累当前学生检查点的提示；用小规模留出集实测对比后再放行，是整个系统收益最高的保护机制（缺席会掉 14.1 个百分点）。
- **把特权提示当作 dropout 来用。** 给注入概率设上限（$q_{\max} \le 0.5$）一举两得：既迫使学生练习独立解题以防过拟合提示，又为外层诊断提供持续的“有/无提示”实时 A/B 参照。
- **区分“类别策略纠偏”与“单题破零救援”。** 共享性行为错误适合用类别级文本策略把部分可解题推向 $p \approx 0.5$ 的高信号区；而全败难题必须依靠实例级提示先跨过学习悬崖，组相对 RL 才能开始工作。
- **评估训练效率时要一并计入外层验证成本。** 自适应脚手架能大幅压缩学生 RL 步数，接下来的工程瓶颈已转移到留出验证采样本身，异步验证或低方差小样本估计是直接的优化方向。

</div>

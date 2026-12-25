---
title: "[Reading Notes] A Primer on RL Post-Training for LLMs (2022–2026)"
title_zh: "[阅读笔记] LLM 强化学习后训练五年演进全览（2022–2026）：从 RLHF、DPO、GRPO 到 Agentic RL 与 Kimi K3"
date: 2026-12-26
permalink: /posts/2026/12/rl-post-training-primer-gaurav-reading-notes/
excerpt: "Notes on Gaurav Jain's December 2026 primer tracing five years of LLM RL post-training—from InstructGPT RLHF and DPO through RLVR, GRPO, and its 2025 fixes (DAPO, Dr. GRPO, CISPO) to asynchronous agentic sandboxes and Kimi K3's nine-specialist MOPD pipeline."
tags:
  - Reading Notes
  - AI
  - Reinforcement Learning
  - LLM Post-Training
  - Agentic RL
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

## 1. Introduction: Three Questions Behind Five Years of RL Post-Training

In late December 2026, **Gaurav Jain** (`@gauravisnotme`, formerly at SpaceX Starlink and d-Matrix) published an end-to-end overview on X titled [*A Primer on RL-Post-Training for LLMs !*](https://x.com/gauravisnotme/status/2135783379501240609) (December 23, 2026). Distilling two months of reading across the post-training literature—and paired with a companion script (`rl_walk.py`) running simplified loss functions on a 100k-parameter toy model—the essay walks through how reinforcement learning for language models evolved from 2022 to 2026: **RLHF → DPO → RLVR & GRPO → the 2025 GRPO fixes → Agentic RL → Kimi K3**.

At a high level, the modern LLM training stack divides cleanly into three roles: pretraining teaches next-token prediction, supervised fine-tuning (SFT) teaches imitation of desirable responses, and reinforcement learning improves problem-solving capability by learning from feedback on the model's own generations, with gains carrying over to unseen tasks. Between 2022 and 2026, that feedback expanded from static human rankings over single replies to multi-turn trajectories spanning thousands of tool calls and millions of context tokens.

To map classical RL onto a language model, the primer starts from a five-row translation table:

| RL Term | Meaning for a Language Model |
| --- | --- |
| **State ($s_t$)** | The prompt plus every token generated so far (and, in agentic RL, tool observations) |
| **Action ($a_t$)** | The next sampled token |
| **Policy ($\pi_\theta$)** | The language model itself, with weights $\theta$ |
| **Episode** | One generated reply (and from agentic RL onward, one full multi-turn task) |
| **Reward ($R$)** | A scalar score for the episode, typically assigned at the end |

RL post-training alternates between **rollout** (sampling responses from the current policy) and **update** (shifting token probabilities via policy gradient). Maximizing expected reward $J(\theta) = \mathbb{E}_{y \sim \pi_\theta(\cdot \mid x)}[R(x, y)]$ yields the REINFORCE gradient estimator (Williams, 1992):

$$
\nabla_\theta J(\theta) = \mathbb{E}_{y \sim \pi_\theta} \left[ \sum_{t=1}^{T} A_t \cdot \nabla_\theta \log \pi_\theta(a_t \mid s_t) \right]
$$

Here $A_t$ is the **advantage**—for a terminal reward, $R(x, y) - b(s_t)$ relative to an action-independent baseline $b(s_t)$. Tokens with positive advantage become more likely; tokens with negative advantage are suppressed:

```python
logp = policy.log_prob(tokens)               # one number per sampled token
loss = -(advantage.detach() * logp).sum()    # minimizing raises logp when advantage > 0
```

The primer's sharpest structural insight is that nearly five years of algorithmic churn boil down to **three recurring engineering questions**:

1. **Reward:** who scores a response or trajectory?
2. **Advantage:** better than what baseline?
3. **Reuse:** how many gradient steps can one batch of rollouts safely support before policy staleness breaks training?

## 2. From RLHF (2022) to DPO (2023): Cutting Four Networks Down to Two

### PPO-Based RLHF (InstructGPT, 2022)

InstructGPT (OpenAI, March 2022) brought together three building blocks—learning rewards from human pairwise rankings (Christiano et al., 2017), applying that setup to language summarization (Stiennon et al., 2020), and optimizing the policy with PPO (Schulman et al., 2017) plus Generalized Advantage Estimation (GAE; Schulman et al., 2016).

Starting from an SFT model, the pipeline generates 4 to 9 candidate replies per prompt, has human labelers rank them, and trains a **reward model** (a 6B-parameter LM with a scalar head in InstructGPT) using a Bradley–Terry pairwise ranking loss:

```python
def reward_model_loss(rm_winner, rm_loser):
    return -F.logsigmoid(rm_winner - rm_loser).mean()
```

During online PPO training, the system keeps **four separate networks** active in memory:

| Network | Role in RLHF | Updated During RL? |
| --- | --- | --- |
| **Policy (Actor)** | Generates responses and is optimized for expected reward | Yes |
| **Reward Model** | Scores completed responses with a scalar reward | Frozen (trained beforehand) |
| **Critic (Value Model)** | Predicts expected final return after each token for GAE | Yes, alongside the policy |
| **Reference Model** | Frozen copy of the SFT policy providing the $-\beta \log(\pi / \pi_{\text{SFT}})$ KL penalty | No |

Each rollout batch is split into mini-batches across multiple gradient steps, so later updates operate on slightly stale samples. PPO handles this via the probability ratio $\rho_t = \exp(\log \pi_\theta - \log \pi_{\text{old}})$ and symmetric clipping ($\varepsilon = 0.2$): once a token's probability moves 20% in the advantage's direction, its gradient drops to zero.

```python
def ppo_loss(lp, lp_old, adv, values, returns, m, eps=0.2):
    ratio = (lp - lp_old).exp()
    policy = torch.min(ratio * adv, ratio.clamp(1 - eps, 1 + eps) * adv)
    critic = (values - returns) ** 2
    return ((-policy + 0.5 * critic) * m).sum() / m.sum()
```

RLHF proved the paradigm worked, yet faced clear scaling friction: maintaining four models created heavy memory and compute overhead, human rankings were expensive to collect, and optimizing aggressively against a learned proxy reward invited **reward hacking** (higher predicted scores without genuinely better answers), which KL regularization only partially contained.

### Direct Preference Optimization (DPO, 2023)

[DPO (Rafailov et al., 2023)](https://arxiv.org/abs/2305.18290) asked a direct question: if we already have pairwise preference data $(x, y_w, y_l)$, why train an intermediate reward model, a critic, and an online rollout loop? Because the KL-regularized reward objective $\max_{\pi_\theta} \mathbb{E}[R(x, y)] - \beta D_{\text{KL}}(\pi_\theta \| \pi_{\text{ref}})$ admits a closed-form optimal policy, the implicit reward can be expressed directly via the log-probability ratio against the frozen reference model:

$$
\mathcal{L}_{\text{DPO}}(\theta) = -\mathbb{E}_{(x, y_w, y_l) \sim \mathcal{D}} \left[ \log \sigma \left( \beta \log \frac{\pi_\theta(y_w \mid x)}{\pi_{\text{ref}}(y_w \mid x)} - \beta \log \frac{\pi_\theta(y_l \mid x)}{\pi_{\text{ref}}(y_l \mid x)} \right) \right]
$$

```python
def dpo_loss(lp_w, lp_l, ref_w, ref_l, beta=1.0):
    return -F.logsigmoid(beta * ((lp_w - ref_w) - (lp_l - ref_l))).mean()
```

DPO looks structurally identical to the RLHF reward model loss, with `lp - ref` acting as the implied reward—and requires only forward passes over two models (policy + frozen reference) with zero online sampling.

Its central limitation is **offline distribution shift**: the preference dataset stays static while the policy updates, leaving the model unable to explore alternative reasoning paths and learn from live feedback. [Llama 3 (2024)](https://arxiv.org/abs/2407.21783) mitigated this by running multiple iterative rounds of SFT and DPO on fresh data from top checkpoints (alongside a reward model for rejection sampling), showing DPO beat PPO on instruction-following with lower compute. Even so, for domains like mathematics and programming—where many valid solution paths exist and correctness is objectively checkable—offline preference pairs were still too narrow.

## 3. Verifiable Rewards and GRPO (2024–25): Trading the Critic for Inference

Two breakthroughs in 2024 made online RL dramatically simpler to scale on reasoning tasks:

1. **RL with Verifiable Rewards (RLVR):** Formalized in [Tülu 3 (Lambert et al., AI2, November 2024)](https://arxiv.org/abs/2411.15124), RLVR replaces learned reward models with programmatic checks—unit test suites for code, exact-answer verification for math. Tülu 3 initially paired RLVR with PPO.
2. **Group Relative Policy Optimization (GRPO):** Introduced in [DeepSeekMath (2024)](https://arxiv.org/abs/2402.03300) (initially with a learned reward model) and scaled with rule-based verifiers in DeepSeek-R1-Zero, GRPO removes the value critic completely. Alongside DeepSeek, [Ahmadian et al. (Cohere, 2024)](https://arxiv.org/abs/2402.14740) proposed a closely related critic-free baseline using REINFORCE Leave-One-Out (**RLOO**), which averages the remaining $G - 1$ responses in the group instead of all $G$.

In GRPO, for each prompt $x$, the rollout engine samples a group of $G$ replies ($G = 64$ in DeepSeekMath, $G = 16$ in DeepSeek-R1-Zero), evaluates each with a reward function to obtain $\{r_1, \dots, r_G\}$, and normalizes within the group:

$$
A_i = \frac{r_i - \operatorname{mean}(r_1, \dots, r_G)}{\operatorname{std}(r_1, \dots, r_G) + \varepsilon}
$$

For outcome-based rewards, every token in reply $i$ inherits the scalar advantage $A_i$. In the primer's worked example (`17 × 24`), four sampled replies yield binary verifier rewards `[1, 0, 1, 0]`, giving group mean `0.5`, sample standard deviation `~0.577`, and advantages `[+0.866, -0.866, +0.866, -0.866]`.

```python
def grpo_loss(lp, lp_old, r, m, eps=0.2):
    adv = (r - r.mean(1, keepdim=True)) / (r.std(1, keepdim=True) + 1e-6)
    A = adv[..., None]
    ratio = (lp - lp_old).exp()
    surr = torch.min(ratio * A, ratio.clamp(1 - eps, 1 + eps) * A) * m
    return -(surr.sum(-1) / m.sum(-1)).mean()
```

*(The original formulation also includes a reference-policy KL term, omitted in the snippet for clarity.)*

GRPO eliminates the memory and compute footprint of training a separate critic network, shifting cost into inference-time rollouts. That trade-off soon exposed a new failure mode: whenever all $G$ responses in a group receive the exact same reward (all right or all wrong), every advantage collapses to zero, wasting the rollout compute entirely.

## 4. The 2025 Fixes: Patching Four Structural Flaws in GRPO

As labs scaled reasoning RL in 2025, four distinct flaws inside `grpo_loss`—summarized vividly in Figure 7 of the primer—prompted a wave of targeted fixes across **DAPO**, **Dr. GRPO**, **CISPO**, and sequence-level methods such as **GSPO**:

| Flaw in Vanilla GRPO | Concrete Failure Mechanism (Primer Examples) | 2025 Fixes & Key Results |
| --- | --- | --- |
| **1. Symmetric clipping silences rare tokens & collapses entropy** | A low-probability exploratory token ($p = 0.01$) with positive advantage hits $\varepsilon = 0.2$ clipping as soon as $p$ reaches $0.0120$, zeroing its gradient and shrinking policy entropy $H(\pi_\theta(\cdot \mid s_t))$. | **[DAPO](https://arxiv.org/abs/2503.14476)** raises $\varepsilon_{\text{high}}$ from `0.20` to `0.28` (`0.0128` threshold) to preserve exploration. **[CISPO (MiniMax-M1)](https://arxiv.org/abs/2506.13585)** clips only the detached IS weight so gradients keep flowing through `lp`. |
| **2. Dead groups teach nothing** | As training progresses, more prompts become trivially easy (100% pass) or impossible (0% pass); $r - \bar{r} = 0$ shrinks effective batch size. | **DAPO Dynamic Sampling** oversamples prompts and filters out 0% / 100% groups until every prompt in the batch is mixed (still paying rollout cost for discarded prompts), helping lift AIME 2024 `avg@32` from **42% to 50%**. |
| **3. Per-response length division rewards rambling** | Dividing by `m.sum(-1)` spreads negative advantage over more tokens: for two wrong replies of 5 vs. 10 tokens, per-token penalty drops from `0.100` to `0.050`—halving the penalty on longer wrong outputs. | **Dr. GRPO** divides by a constant; **DAPO** normalizes across all tokens in the batch (token-level loss). |
| **4. Dividing by group `std` amplifies lopsided groups** | In an 8-rollout group, dividing by `std` gives a 1-of-8 lucky success advantage `+2.47` (vs. `+0.88` without `÷ std`), compared to `+0.94` (vs. `+0.50`) for a 4-of-8 group—giving outliers the loudest updates. | **Dr. GRPO** drops `÷ std` entirely (as Kimi later also adopts); **DAPO** keeps `÷ std`. |

CISPO's trick is especially clean mathematically. Because differentiating the unclipped PPO surrogate $\rho_t A_t$ gives $\rho_t A_t \nabla_\theta \log \pi_\theta(a_t \mid s_t)$, `-(ratio * A)` and `-(ratio.detach() * A * lp)` produce the exact same gradient. CISPO uses the second form and clamps only the weight:

```python
ratio = (lp - lp_old).exp()
w = ratio.detach().clamp(max=1 + eps_is_high)
loss = -(w * A * lp * m).sum() / m.sum()
```

Because `w` is detached, backprop still flows through `lp` even after clamping—bounding step magnitude while preventing high-value exploratory tokens from losing their gradient altogether.

## 5. Agentic RL (2025–26): Sandboxes, Stale Rollouts, and Credit Assignment

In 2025–26, RL moved from scoring a single text answer to letting the policy interact with live environments—editing repositories, executing test suites, reading stack traces, and iterating across multi-turn tool calls until a hidden verifier checks the final sandbox state.

The policy gradient itself stays intact, while the state expands to include environment observations:

$$
s_t = (x, a_1, o_1, \dots, a_{t-1}, o_{t-1})
$$

Crucially, **loss masking separates policy actions from tool observations**: both enter the context window, yet policy tokens carry mask $m = 1$ (trained on) while tool outputs carry $m = 0$ (read-only context). In a toy 0–31 number-guessing loop, every `obs = env.step(guess)` (`HIGHER`, `LOWER`, `FOUND`) is appended to `ctx`, while `lps` records only `dist.log_prob(guess)`.

### Infrastructure Bottlenecks and Off-Policy Staleness

Running agentic environments at frontier scale shifts the bottleneck into systems engineering:

- **Massive sandbox fleets:** [Kimi K2 (July 2025)](https://arxiv.org/abs/2507.20534) supported **10,000+ concurrent sandboxes**; training and evaluating [Kimi K3 (July 2026)](https://arxiv.org/abs/2607.24653) spun up roughly **51.2 million sandboxes** across **1.5 million images**, with up to **98% of sandbox time spent waiting on inference**.
- **Stragglers break synchronous batches:** A single long trajectory can stall an entire training step. Two systems patterns emerged:
  1. **Asynchronous training ([AReaL](https://arxiv.org/abs/2505.24298)):** decouple rollout workers from the trainer so policy weights keep updating while slow trajectories finish.
  2. **Partial rollouts ([Kimi k1.5](https://arxiv.org/abs/2501.12599) → Kimi K3):** pause unfinished trajectories mid-task, checkpoint the live sandbox state, and resume in later iterations. Using **Firecracker microVMs**, Kimi K3 reports checkpoint and resume latencies as low as **133 ms** and **49 ms**.

Both asynchronous updates and partial rollouts mean policy weights advance *before* a trajectory finishes, so the importance ratio already deviates from `1.0` on the very first gradient step. To stay stable under heavy staleness, [Kimi K2.5 (February 2026)](https://arxiv.org/abs/2602.02276) and **SAO** use **two-sided hard masking**, zeroing out tokens whose ratio leaves `(lo, hi)` regardless of advantage sign:

```python
def hard_masked_actor(lp, lp_rollout, adv, m, lo, hi):
    ratio = (lp - lp_rollout).detach().exp()
    keep = (ratio > lo) & (ratio < hi)
    w = torch.where(keep, ratio, 0.0)
    return -(w * adv.detach() * lp * m).sum() / m.sum()
```

### Three Ways to Handle Multi-Step Credit Assignment

When a coding agent runs six tool calls—including a wasted edit that fails tests before a later edit fixes the bug—and receives a single terminal reward $r = 1$, how should credit be divided? The primer compares three active designs:

| Strategy | Representative Systems | How Credit Is Assigned | Core Trade-Off |
| --- | --- | --- | --- |
| **Trajectory-level group baseline** | GRPO, Kimi K2–K3 | Every policy token in a winning trajectory receives $A_i = R_i - \bar{R}$ (e.g., `+0.5`), wasted edits included. | Simple and critic-free; Kimi k1.5 notes that failed intermediate steps can be useful exploration when recovery succeeds, though group waits add staleness. |
| **Bringing back the critic** | **[SAO](https://arxiv.org/abs/2607.07508)** (July 2026, GLM-5.2) | Samples **one trajectory per prompt** and uses a value critic ($V_{\text{after}} - V_{\text{before}}$) to score every token, pushing down only the wasted step (`-0.20`). | Eliminates group-level straggler waiting in async RL, at the cost of re-introducing a critic network. |
| **Step-level state groups** | **[GiGPO](https://arxiv.org/abs/2505.10978)** | Groups actions taken from the *same* environment state across rollouts and blends $A_{i,t} = A_i^{\text{episode}} + \omega A_{i,t}^{\text{step}}$. | Finer-grained credit without a critic, relying on overlapping intermediate states across rollouts. |

Notably, Kimi K3 still kept the simple trajectory-level group baseline even across trajectories with thousands of tool calls and millions of accumulated context tokens.

## 6. Putting It Together: Kimi K3's Three-Stage Post-Training Pipeline (2026)

The primer culminates with [Kimi K3 (July 2026)](https://arxiv.org/abs/2607.24653) as a concrete synthesis of the entire five-year trajectory. Its post-training pipeline runs in three stages:

### Stage 1: SFT Cold Start

Earlier domain-specialized Kimi models generate candidate trajectories that go through multi-round verification and human annotation before fine-tuning pretrained K3. Good initialization is essential for RL: if the initial policy fails 100% of rollouts on hard tasks, group-relative RL starts with zero gradient.

### Stage 2: Nine Specialist RL Policies (3 Domains × 3 Effort Levels)

Moonshot trains separate RL specialists across **three domains**—*General tasks* (reasoning, vision, search, knowledge work), *General agents* (long-horizon assistants, deep research, writing), and *Coding agents* (software engineering, GPU kernel optimization, web development)—each at **three reasoning-effort tiers** (`max`, `high`, `low`), producing **nine specialists**. Reasoning effort is shaped by a token budget: trajectories exceeding $\tau \times \text{budget}$ automatically receive reward `-1` (smaller $\tau$ yields lower effort).

Rewards combine two pipelines:
- **Graded verifiable rewards:** In GPU kernel optimization, exceeding numerical error tolerance scores `0`, matching an expert baseline earns `0.5`, and faster kernels scale continuously toward `1` as they approach the hardware roofline.
- **Agentic generative reward models (open-ended tasks):** An agentic judge drafts a rubric, scores each candidate on a scorepad, and runs pairwise tournaments to derive group rewards.

Each specialist optimizes the **Kimi K2.5/K3 objective**:

```python
def kimi_loss(lp, lp_old, r, m, lo, hi, reg):
    adv = (r - r.mean(dim=1, keepdim=True))[..., None]
    log_ratio = lp - lp_old.detach()

    policy = log_ratio.exp().clamp(lo, hi) * adv
    penalty = reg * log_ratio.square()

    return ((penalty - policy) * m).sum() / m.sum()
```

Three design choices stand out: (1) group-mean baseline **without** `÷ std`, (2) two-sided ratio clamping **without** PPO's `min`, zeroing the policy gradient outside `(lo, hi)` regardless of advantage sign, and (3) a **per-token squared log-ratio penalty** `reg * (lp - lp_old.detach())²` that remains active even outside the clip band and anchors the model to the *rollout* policy (`lp_old`) instead of the frozen SFT checkpoint—credited by K3 with stabilizing highly stale rollouts.

### Stage 3: Multi-Teacher On-Policy Distillation (MOPD)

To merge all nine specialists back into one model without losing effort controllability, Kimi K3 adopts **MOPD**, introduced in Xiaomi's [MiMo-V2-Flash (January 2026)](https://arxiv.org/abs/2601.02780). The student generates its own on-policy rollouts; depending on task domain and target reasoning effort, the matching frozen specialist scores every generated token:

```python
def mopd_reward(lp_teacher, lp_student, r_max=2.0):
    return (lp_teacher - lp_student).detach().clamp(-r_max, r_max)
```

In the primer's three-token illustration:
- `read_file` (student `0.20`, teacher `0.60`) → reward `+1.10` (reinforce).
- `utils` (student `0.30`, teacher `0.30`) → reward `0.00` (already aligned).
- `delete` (student `0.30`, teacher `0.01`) → reward `-2.00` (clipped from `-3.40`, suppress).

Because every token gets an immediate on-policy reward in the states the student actually visits, MOPD completely sidesteps sparse credit assignment while letting one student learn both `low`-effort and `max`-effort policies for the same prompt.

### Five-Year Evolution Summary (2022–2026)

| Approach | Reward / Supervision | Advantage Estimation | Training Sample | Policy Update & Regularization |
| --- | --- | --- | --- | --- |
| **PPO-based RLHF (2022)** | Reward model trained on human preferences | Critic-based GAE | Single response | PPO clipping + KL penalty relative to SFT |
| **DPO (2023)** | Pairwise preference labels | N/A | Preferred / rejected pair | Reference-relative preference loss (implicit KL) |
| **GRPO (2024–25)** | Learned reward model or programmatic verifier | Group-mean subtraction + std normalization | Multiple responses per prompt | PPO-style clipping + reference KL penalty |
| **GRPO Variants (2025)** | Task-dependent rewards | Group-relative advantage with varied normalization | Multiple responses per prompt | Asymmetric clipping, clipped IS weights (CISPO), or sequence-level clipping (GSPO) |
| **Agentic RL (2025–26)** | Environment feedback, verifiers, or learned judges | Group-relative, critic GAE (SAO), or step-level (GiGPO) | Multi-turn trajectory with tool calls | Algorithm-dependent, often with off-policy staleness corrections |
| **Kimi K3 RL (2026)** | Verifiers, agentic judges, and token budgets | Group-mean subtraction (no std division) | Multiple trajectories per prompt | Two-sided masking + squared log-ratio penalty to `lp_old` |
| **Kimi K3 MOPD (2026)** | Teacher vs. student token log-probabilities | Dense per-token distillation signal | Student-generated on-policy trajectory | Clipped teacher–student log-ratio reward |

## 7. Blogger's Reflections: Three Patterns Beneath the Algorithmic Churn

*The takeaways below are my own interpretation connecting the primer to broader post-training and robotics trends, separate from claims made by the original author.*

First, **complexity did not vanish—it migrated from neural networks into systems infrastructure.** Between 2022 and 2024, the headline story was model simplification: four networks in RLHF shrank to two in DPO and then to a single policy plus a deterministic verifier in GRPO. By 2025–26, the heavy lifting moved into the surrounding runtime—51.2 million sandboxes, Firecracker microVM checkpointing in tens of milliseconds, asynchronous staleness budgets, and multi-stage agentic judges. Post-training has quietly become a distributed systems discipline as much as an RL algorithm problem.

Second, **specialize with sparse RL, then consolidate with dense on-policy distillation (MOPD) is emerging as a general recipe beyond LLMs.** Sparse terminal rewards over long horizons struggle when a single policy tries to juggle conflicting domains and latency/compute budgets simultaneously. Training domain-and-effort specialists with verifiable RL and then unifying them via on-policy teacher-student token rewards echoes an increasingly common pattern in embodied AI and robot manipulation (where specialized policies or privileged teachers are distilled into a single generalist student on student-visited states to avoid covariate shift).

Third, **the primer's three-axis framing (*reward, advantage, reuse*) is an unusually durable reading lens.** As Gaurav acknowledges at the end, a single overview cannot cover everything—process reward models, full derivations of GSPO and off-policy IS estimators, or subtle reward-hacking dynamics in agentic judges all merit deeper dives. Yet anchoring every new paper to those three questions immediately reveals whether a method actually changes the supervision signal, the variance-reduction baseline, or the staleness tolerance.

## Further Reading

- **Primary Source:** [Gaurav Jain (`@gauravisnotme`), *A Primer on RL-Post-Training for LLMs !*](https://x.com/gauravisnotme/status/2135783379501240609) (X Article, December 23, 2026).
- **Policy Gradient Foundations:** [OpenAI Spinning Up, *Intro to Policy Optimization*](https://spinningup.openai.com/en/latest/spinningup/rl_intro3.html).
- **Preference & Verifiable Post-Training:** [DPO (Rafailov et al., 2023)](https://arxiv.org/abs/2305.18290); [Llama 3 Herd of Models (Meta, 2024)](https://arxiv.org/abs/2407.21783); [Tülu 3 / RLVR (Lambert et al., 2024)](https://arxiv.org/abs/2411.15124); [RLOO (Ahmadian et al., 2024)](https://arxiv.org/abs/2402.14740); [DeepSeekMath / GRPO (Shao et al., 2024)](https://arxiv.org/abs/2402.03300).
- **2025 GRPO Improvements:** [DAPO (Yu et al., 2025)](https://arxiv.org/abs/2503.14476); [MiniMax-M1 / CISPO (2025)](https://arxiv.org/abs/2506.13585).
- **Agentic RL, Systems, & Credit Assignment:** [Kimi k1.5 (2025)](https://arxiv.org/abs/2501.12599); [AReaL (2025)](https://arxiv.org/abs/2505.24298); [GiGPO (2025)](https://arxiv.org/abs/2505.10978); [Kimi K2 (2025)](https://arxiv.org/abs/2507.20534); [MiMo-V2-Flash / MOPD (2026)](https://arxiv.org/abs/2601.02780); [Kimi K2.5 (2026)](https://arxiv.org/abs/2602.02276); [SAO (2026)](https://arxiv.org/abs/2607.07508); [Kimi K3 (2026)](https://arxiv.org/abs/2607.24653).

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持 **English / 中文** 切换，可通过顶部导航栏的语言按钮切换。

## 1. 引言：串联 LLM 强化学习后训练五年的三个核心问题

2026 年 12 月 23 日，前 SpaceX Starlink 与 d-Matrix 工程师 **Gaurav Jain**（`@gauravisnotme`）在 X 上发表了一篇系统性的技术长文 [《A Primer on RL-Post-Training for LLMs !》](https://x.com/gauravisnotme/status/2135783379501240609)。作者花了两个月把近五年大语言模型 RL 后训练的演进脉络端到端梳理了一遍，并配了一个在 100k 参数小模型上演示各代损失函数的脚本 `rl_walk.py`，按时间线串联了 **RLHF → DPO → RLVR 与 GRPO → 2025 年 GRPO 修复潮 → Agentic RL → Kimi K3** 六个关键阶段。

放在整个大模型训练流水线里看，三个阶段分工清晰：预训练（Pretraining）让模型学会预测下一个 token，监督微调（SFT）让模型模仿高质量回答，而强化学习（RL）则让模型在**自身生成的输出上通过反馈持续提升解题能力**，并且增益能迁移到未见过的分布内任务。2022 年时，这种反馈主要来自人类对单轮回复的偏好排序；到了 2026 年，一次生成已经变成包含数千次工具调用、数百万上下文 token 的完整轨迹，奖励则由环境验证任务是否真正完成来给出。

把传统 RL 概念映射到语言模型上，只需一张五行的对照表：

| 传统 RL 术语 | 语言模型中的对应含义 |
| --- | --- |
| **状态（State, $s_t$）** | 提示词加上截至目前已生成的所有 token（在 Agentic RL 中还包含环境返回的工具观测） |
| **动作（Action, $a_t$）** | 模型采样的下一个 token |
| **策略（Policy, $\pi_\theta$）** | 语言模型本身及其参数 $\theta$ |
| **回合（Episode）** | 单条回复（从 Agentic RL 开始，指一次完整的多轮任务轨迹） |
| **奖励（Reward, $R$）** | 对整个回合的标量打分，通常只在结束时给出 |

RL 后训练在 **Rollout（采样）** 和 **Update（更新）** 两个阶段之间交替运行。最大化期望奖励 $J(\theta) = \mathbb{E}_{y \sim \pi_\theta(\cdot \mid x)}[R(x, y)]$ 对应的 REINFORCE 策略梯度估计器（Williams, 1992）为：

$$
\nabla_\theta J(\theta) = \mathbb{E}_{y \sim \pi_\theta} \left[ \sum_{t=1}^{T} A_t \cdot \nabla_\theta \log \pi_\theta(a_t \mid s_t) \right]
$$

其中 $A_t$ 是**优势函数（Advantage）**——对终局奖励而言，可写成 $R(x, y) - b(s_t)$，即实际奖励相对与动作无关基线 $b(s_t)$ 的差值。正优势提高对应 token 的采样概率，负优势则将其压低：

```python
logp = policy.log_prob(tokens)               # 每个采样 token 的对数概率
loss = -(advantage.detach() * logp).sum()    # 最小化 loss 会提高正优势 token 的 logp
```

全文最提纲挈领的框架在于：过去五年几乎所有后训练算法迭代，都可以归结为对**三个问题**的重新回答：

1. **奖励（Reward）：** 谁来给模型回复打分？
2. **优势（Advantage）：** 相对什么基线才算“更好”？
3. **复用（Reuse）：** 一批采样出来的 rollout 数据，在策略变旧之前最多能安全做几步梯度更新？

## 2. 从 RLHF（2022）到 DPO（2023）：把四套网络精简为两套

### 基于 PPO 的 RLHF（InstructGPT, 2022）

OpenAI 在 2022 年 3 月的 InstructGPT 中把三条既有技术路线拼成了完整的 LLM RLHF 范式：用人类成对偏好训练奖励模型（Christiano et al., 2017）、将该方案迁移到文本摘要（Stiennon et al., 2020），以及用 PPO（Schulman et al., 2017）配合 GAE（Schulman et al., 2016）优化策略。

流程从 SFT 模型出发：先对同一提示词采样 4 到 9 条回复，由人类标注员排序，再把一个语言模型的输出层替换成标量头（InstructGPT 中为 6B 参数）作为**奖励模型（Reward Model）**，用成对排序损失训练：

```python
def reward_model_loss(rm_winner, rm_loser):
    return -F.logsigmoid(rm_winner - rm_loser).mean()
```

进入在线 PPO 阶段后，显存里需要同时维护**四个网络**：

| 网络模块 | 在 RLHF 中的职责 | RL 阶段是否更新？ |
| --- | --- | --- |
| **策略模型（Policy / Actor）** | 生成回复并被优化以最大化期望奖励 | 是 |
| **奖励模型（Reward Model）** | 为完整回复输出标量奖励 | 否（提前训练好） |
| **价值模型（Critic / Value Model）** | 在每个 token 处预测预期终局回报，用于计算 GAE | 是（与策略同步训练） |
| **参考模型（Reference Model）** | 冻结的 SFT 副本，提供逐 token 的 KL 惩罚 $-\beta \log(\pi / \pi_{\text{SFT}})$ | 否 |

采样引擎产出的每批 rollout 通常会拆成多个 mini-batch 连续更新，因此后续梯度步面对的是已经略有滞后的旧策略数据。PPO 通过重要性采样比率 $\rho_t = \exp(\log \pi_\theta - \log \pi_{\text{old}})$ 与对称裁剪（$\varepsilon = 0.2$）兜底：一旦某 token 的概率朝优势方向移动超过 20%，梯度即归零，从而允许对同一批样本安全复用多步。

```python
def ppo_loss(lp, lp_old, adv, values, returns, m, eps=0.2):
    ratio = (lp - lp_old).exp()
    policy = torch.min(ratio * adv, ratio.clamp(1 - eps, 1 + eps) * adv)
    critic = (values - returns) ** 2
    return ((-policy + 0.5 * critic) * m).sum() / m.sum()
```

RLHF 的工程与扩展瓶颈同样明显：四套模型带来沉重的显存和算力开销，人类偏好标注成本高昂；更关键的是，奖励模型只是人类偏好的近似代理，过度优化会诱发 **Reward Hacking（奖励作弊）**——模型学会刷高预测分数，回复质量却原地踏步，KL 约束只能缓解而难以根治。

### 直接偏好优化 DPO（2023）

[DPO（Rafailov et al., 2023）](https://arxiv.org/abs/2305.18290) 抓住了关键痛点：既然手里已经有了成对偏好数据 $(x, y_w, y_l)$，为什么还要绕道训练奖励模型、价值模型再跑在线采样？KL 正则化的奖励最大化目标 $\max_{\pi_\theta} \mathbb{E}[R(x, y)] - \beta D_{\text{KL}}(\pi_\theta \| \pi_{\text{ref}})$ 存在闭式最优解，把奖励反解出来后，策略与冻结参考模型的对数概率差本身就充当了隐式奖励：

$$
\mathcal{L}_{\text{DPO}}(\theta) = -\mathbb{E}_{(x, y_w, y_l) \sim \mathcal{D}} \left[ \log \sigma \left( \beta \log \frac{\pi_\theta(y_w \mid x)}{\pi_{\text{ref}}(y_w \mid x)} - \beta \log \frac{\pi_\theta(y_l \mid x)}{\pi_{\text{ref}}(y_l \mid x)} \right) \right]
$$

```python
def dpo_loss(lp_w, lp_l, ref_w, ref_l, beta=1.0):
    return -F.logsigmoid(beta * ((lp_w - ref_w) - (lp_l - ref_l))).mean()
```

从代码上看，DPO 几乎就是 RLHF 阶段的奖励模型损失，只不过把显式奖励换成了 `lp - ref`，直接省掉了奖励模型、Critic 与在线 rollout，只需两套模型做前向计算。

离线 DPO 的短板在于**数据静止而策略在动**：偏好数据集固定不变，策略无法在训练中主动探索新解法并获得即时反馈。[Llama 3（2024）](https://arxiv.org/abs/2407.21783) 采用迭代式方案部分弥补了这一点——用最新 checkpoint 重新采样收集偏好数据，交替执行多轮 SFT 与 DPO（同时保留一个奖励模型用于拒绝采样），结果在指令遵循基准上用更少算力超越了 PPO。不过，在数学推理和代码生成这类存在多种可行路径、且对错可客观校验的任务上，静态偏好对仍显得力不从心。

## 3. 可验证奖励与 GRPO（2024–25）：用推理采样换掉 Critic

2024 年的两项进展彻底简化了推理任务的在线 RL 流水线：

1. **可验证奖励强化学习（RLVR）：** 由 AI2 在 [Tülu 3（Lambert et al., 2024 年 11 月）](https://arxiv.org/abs/2411.15124) 中正式命名。在代码和数学领域，直接用单元测试套件或标准答案比对作为程序化验证器给出奖励，省去了学习型奖励模型（Tülu 3 当时仍使用 PPO 优化）。
2. **组相对策略优化（GRPO）：** 由 DeepSeek 在 [DeepSeekMath（2024）](https://arxiv.org/abs/2402.03300) 中提出（最初搭配奖励模型），随后在 DeepSeek-R1-Zero 中与规则验证器结合展现出惊人的规模效应。同期 Cohere 的 [Ahmadian et al.（2024）](https://arxiv.org/abs/2402.14740) 也提出了相近的无 Critic 基线 **RLOO（REINFORCE Leave-One-Out）**，区别在于 RLOO 计算某条回复的优势时，基线取组内其余 $G - 1$ 条回复的均值，而非全部 $G$ 条的均值。

GRPO 的做法直观明了：对每个提示词 $x$ 采样一组 $G$ 条回复（DeepSeekMath 取 64，DeepSeek-R1-Zero 取 16），由验证器打分得到 $\{r_1, \dots, r_G\}$，再做组内标准化得到优势：

$$
A_i = \frac{r_i - \operatorname{mean}(r_1, \dots, r_G)}{\operatorname{std}(r_1, \dots, r_G) + \varepsilon}
$$

对终局奖励而言，一条回复中的所有 token 共享同一个标量优势 $A_i$。以原文的 `17 × 24` 为例：4 条回复中答对 2 条，奖励为 `[1, 0, 1, 0]`，组均值 `0.5`，样本标准差约 `0.577`，算出的优势为 `[+0.866, -0.866, +0.866, -0.866]`。

```python
def grpo_loss(lp, lp_old, r, m, eps=0.2):
    adv = (r - r.mean(1, keepdim=True)) / (r.std(1, keepdim=True) + 1e-6)
    A = adv[..., None]
    ratio = (lp - lp_old).exp()
    surr = torch.min(ratio * A, ratio.clamp(1 - eps, 1 + eps) * A) * m
    return -(surr.sum(-1) / m.sum(-1)).mean()
```

*（原始 GRPO 还包含相对参考模型的 KL 项，此处简化略去。）*

GRPO 卸掉了 Critic 网络的显存与训练负担，把代价转移到了推理侧的多样本生成。这种设计很快暴露了一个典型问题：如果组内所有回复拿到完全相同的奖励（全对或全错），所有优势都会归零，这批推理算力等于白白浪费。

## 4. 2025 年修复潮：逐个修补 GRPO 损失里的四个结构缺陷

随着各家实验室在 2025 年大规模扩展推理模型 RL，原版 `grpo_loss` 中的四个具体缺陷集中爆发。原文图 7 把这四个问题以及 **DAPO**、**Dr. GRPO**、**CISPO**（以及序列级裁剪 **GSPO**）各自的解法梳理得非常清楚：

| 原版 GRPO 的缺陷 | 具体失效机制（原文数值案例） | 2025 年的修复方案与效果 |
| --- | --- | --- |
| **1. 对称裁剪扼杀低概率探索 token，引发熵坍塌** | 对采样概率仅 $0.01$、且优势为正的探索性 token，沿用 $\varepsilon = 0.2$ 时概率涨到 $0.0120$ 就触发裁剪、梯度归零，导致策略熵 $H(\pi_\theta(\cdot \mid s_t))$ 过早坍塌、思路趋同。 | **[DAPO](https://arxiv.org/abs/2503.14476)** 将上界 $\varepsilon_{\text{high}}$ 从 `0.20` 提高到 `0.28`（阈值放宽至 `0.0128`）；**[CISPO（MiniMax-M1）](https://arxiv.org/abs/2506.13585)** 改为只裁剪分离梯度的权重，让 `lp` 始终保有梯度。 |
| **2. “死组”零梯度浪费批次** | 训练推进后越来越多题目全对（100%）或全错（0%），$r - \bar{r} = 0$ 使有效 batch size 缩水。 | **DAPO 动态采样（Dynamic Sampling）** 过采样题目并过滤全对/全错组，直到凑满全部为混合结果的 batch（丢弃轨迹的推理成本仍在），推动 AIME 2024 `avg@32` 从 **42% 提升至 50%**。 |
| **3. 按单条长度做平均，变相鼓励答错时啰嗦** | 除以单条回复长度 `m.sum(-1)` 会稀释长错答的惩罚：两条错误回复分别为 5 个和 10 个 token 时，逐 token 惩罚从 `0.100` 降到 `0.050`，更长的错误回答反而罚得更轻。 | **Dr. GRPO** 改为除以固定常数；**DAPO** 改为除以整个 batch 的总 token 数（token 级损失）。 |
| **4. 除以组标准差 `std`，过度放大极端偏斜组** | 8 条回复一组时，除以 `std` 会让“8 选 1 蒙对”拿到 `+2.47` 的优势（不除仅 `+0.88`），远高于“8 选 4 答对”的 `+0.94`（不除为 `+0.50`），极端组主导了梯度更新。 | **Dr. GRPO** 直接去掉 `÷ std`（后续 Kimi 系列同样采用）；**DAPO** 选择保留。 |

其中 CISPO 的改写尤为精巧：对未裁剪的 PPO 代理目标 $\rho_t A_t$ 求导可得 $\rho_t A_t \nabla_\theta \log \pi_\theta(a_t \mid s_t)$，因此 `-(ratio * A)` 与 `-(ratio.detach() * A * lp)` 的策略梯度完全等价。CISPO 选用后者，并把裁剪直接施加在常量化的重要性权重上：

```python
ratio = (lp - lp_old).exp()
w = ratio.detach().clamp(max=1 + eps_is_high)
loss = -(w * A * lp * m).sum() / m.sum()
```

由于 `w` 已经 `detach()`，即便权重触顶被截断，反向传播依然能穿过 `lp` 更新模型——既限制了单步更新幅度，又不会把高价值稀有 token 的梯度直接清零。

## 5. Agentic RL（2025–26）：沙盒基础设施、陈旧采样与信用分配

进入 2025–26 年，RL 的交互对象从“一次性写完文本”变成了“在真实沙盒里多轮操作环境”——修改代码仓库、运行测试、读取报错再二次修改，直到回合结束由隐藏测试集对最终仓库状态给出 0/1 奖励。

策略梯度公式本身并未改变，只是状态 $s_t$ 扩充为包含历史动作与环境观测的序列：

$$
s_t = (x, a_1, o_1, \dots, a_{t-1}, o_{t-1})
$$

实现上的核心细节是 **Token 掩码（Loss Masking）**：模型自己生成的 token 置为 $m = 1$ 计入损失，而工具返回的观测（如测试日志、文件内容）虽然进入上下文影响下一步决策，却置为 $m = 0$ 只读不训。在原文的 0–31 猜数字小循环里，`guess` 和环境返回的 `obs`（`HIGHER` / `LOWER` / `FOUND`）都会追加进 `ctx`，但 `lps` 只记录 `dist.log_prob(guess)`。

### 大规模沙盒并发与离策略陈旧性（Staleness）

把 Agentic RL 推到前沿规模，真正的瓶颈迅速转向系统工程：

- **百万级沙盒调度：** [Kimi K2（2025 年 7 月）](https://arxiv.org/abs/2507.20534) 支持超过 **10,000 个并发沙盒**；到 [Kimi K3（2026 年 7 月）](https://arxiv.org/abs/2607.24653) 的训练与评测期间，累计创建了约 **5,120 万个沙盒**、涉及 **150 万个镜像**，且高达 **98% 的沙盒时间都在等待模型推理**。
- **长尾拖慢同步批次：** 一条超长轨迹就可能卡住整个 batch。业界衍生出两条系统解法：
  1. **异步训练（[AReaL](https://arxiv.org/abs/2505.24298)）：** 将采样引擎与训练器解耦，其他轨迹仍在执行时策略权重照常更新。
  2. **分段采样（Partial Rollouts，[Kimi k1.5](https://arxiv.org/abs/2501.12599) → Kimi K3）：** 暂停尚未跑完的长尾轨迹，把沙盒状态做快照留到下一轮迭代继续跑。借助 **Firecracker microVM**，Kimi K3 将快照保存与恢复延迟压低到了 **133 ms** 和 **49 ms**。

无论异步训练还是分段采样，都会导致同一条轨迹还没跑完时策略权重就已经更新——于是哪怕在 batch 的第一步梯度更新上，重要性采样比率也已经不等于 1。为防止陈旧 rollout 把训练拉崩，[Kimi K2.5（2026 年 2 月）](https://arxiv.org/abs/2602.02276) 与 **SAO** 采用了**双边硬掩码（Two-sided Hard Masking）**：只要 token 的比率落出 `(lo, hi)` 区间，无论优势正负，直接屏蔽其策略梯度贡献：

```python
def hard_masked_actor(lp, lp_rollout, adv, m, lo, hi):
    ratio = (lp - lp_rollout).detach().exp()
    keep = (ratio > lo) & (ratio < hi)
    w = torch.where(keep, ratio, 0.0)
    return -(w * adv.detach() * lp * m).sum() / m.sum()
```

### 多步轨迹的三种信用分配（Credit Assignment）路线

当智能体经过六次工具调用最终通过测试（其中第三次是误改代码、第五次才改对），面对唯一的终局奖励 $r = 1$，功劳该怎么分？原文对比了三条代表方案：

| 信用分配路线 | 代表系统 | 分配机制 | 核心权衡 |
| --- | --- | --- | --- |
| **轨迹级组基线** | GRPO、Kimi K2–K3 | 成功轨迹里的每个策略 token 拿到统一优势 $A_i = R_i - \bar{R}$（如 `+0.5`），包括那次无效修改。 | 无需 Critic、实现极简；Kimi k1.5 认为若模型能从失误中自行恢复，中间弯路本身属于有效探索，缺点是等整组跑完会增加异步陈旧度。 |
| **请回 Critic** | **[SAO](https://arxiv.org/abs/2607.07508)**（2026 年 7 月，GLM-5.2） | 每个提示词只采 **1 条轨迹**，用 Critic 估计每步状态价值差（$V_{\text{after}} - V_{\text{before}}$），精准只惩罚浪费步骤（`-0.20`）。 | 彻底摆脱组内长尾等待，适合高异步度训练；代价是重新引入价值网络。 |
| **步骤级状态分组** | **[GiGPO](https://arxiv.org/abs/2505.10978)** | 把多条轨迹中从**相同环境状态**出发的动作单独成组算步级优势，再叠加：$A_{i,t} = A_i^{\text{episode}} + \omega A_{i,t}^{\text{step}}$。 | 兼顾细粒度信用分配与无 Critic 设计，前提是不同 rollout 在中间状态有足够重合。 |

有意思的是，即便面对数千次工具调用与数百万上下文 token，Kimi K3 最终依然坚持了简洁的轨迹级组基线。

## 6. 集大成案例：Kimi K3 的三阶段后训练流水线（2026）

原文用 2026 年 7 月发布的 [Kimi K3](https://arxiv.org/abs/2607.24653) 收束全文，展示上述所有技术如何在前沿模型里合流。整个后训练分为三个阶段：

### 阶段一：SFT 冷启动

先用前代 Kimi 领域专精模型生成大量轨迹，经多轮自动验证与人工标注筛选后，对预训练 K3 做监督微调。这一步直接决定 RL 能否启动：如果初始模型在难题上全组零通过，组相对 RL 根本产生不了梯度。

### 阶段二：九个专精 RL 策略（3 领域 × 3 推理档位）

Moonshot 在三个领域分别训练专精策略——**通用任务**（推理、视觉、搜索与知识工作）、**通用智能体**（长程助手、深度研究与写作）、**编程智能体**（软件工程、GPU Kernel 优化与 Web 开发）——每个领域再按推理投入度分为 `max`、`high`、`low` 三个变体，合计 **9 个专家模型**。推理档位通过 token 预算惩罚调控：轨迹一旦超过 $\tau \times \text{budget}$ 即直接判为 `-1` 分（$\tau$ 越小，推理越精简）。

奖励体系双轨并行：
- **分级可验证奖励：** 以 GPU Kernel 优化为例，数值误差超限得 `0` 分，追平专家实现得 `0.5` 分，性能越逼近硬件 Roofline 得分越趋近于 `1`。
- **智能体生成式裁判（开放式任务）：** 由 Agentic Judge 先动态生成评分细则（Rubric），逐条在记分板上打分，再通过成对锦标赛汇总出组内奖励。

优化目标沿用 **Kimi K2.5/K3 损失函数**：

```python
def kimi_loss(lp, lp_old, r, m, lo, hi, reg):
    adv = (r - r.mean(dim=1, keepdim=True))[..., None]
    log_ratio = lp - lp_old.detach()

    policy = log_ratio.exp().clamp(lo, hi) * adv
    penalty = reg * log_ratio.square()

    return ((penalty - policy) * m).sum() / m.sum()
```

这段 7 行代码凝结了三个关键取舍：（1）组均值基线**不做标准差归一化**；（2）双边直接裁剪且**不取 PPO 的 `min`**，越界后无论优势正负策略项梯度均归零；（3）逐 token **平方对数比率正则项** `reg * (lp - lp_old.detach())²`，它在裁剪区间之外仍然提供拉回梯度，而且锚定的是**采样旧策略** `lp_old`（而非早期冻结的 SFT 模型）——K3 报告将高陈旧度 rollout 下的训练稳定性归功于此项正则。

### 阶段三：多教师在策略蒸馏（MOPD）

如何把 9 个专家模型合为一体，同时保留推理档位可控性？Kimi K3 引入了源自小米 [MiMo-V2-Flash（2026 年 1 月）](https://arxiv.org/abs/2601.02780) 的 **多教师在策略蒸馏（MOPD）**。训练时由学生模型自己采样轨迹，再按任务领域和目标推理档位路由到对应的冻结专家教师，给学生写出的**每一个 token** 打出稠密奖励：

```python
def mopd_reward(lp_teacher, lp_student, r_max=2.0):
    return (lp_teacher - lp_student).detach().clamp(-r_max, r_max)
```

原文给出了一个直观的三 token 例子：
- `read_file`（学生概率 `0.20`，教师 `0.60`）→ 奖励 `+1.10`（教师更偏好，提高概率）；
- `utils`（学生 `0.30`，教师 `0.30`）→ 奖励 `0.00`（已对齐，无更新）；
- `delete`（学生 `0.30`，教师 `0.01`）→ 奖励 `-2.00`（原值 `-3.40` 截断至 `±2`，压低概率）。

由于学生是在自己实际走到的状态上逐 token 拿反馈，MOPD 天然规避了稀疏轨迹的信用分配难题；同一道编程题既可以按 `low` 档向低投入专家学习，也可以按 `max` 档向高投入专家学习，最终把九个专家压缩进一个可按需调节推理强度的统一模型。

### 2022–2026 五年演进总览

| 技术范式 | 奖励 / 监督来源 | 优势估计方式 | 训练样本形态 | 策略更新与正则化 |
| --- | --- | --- | --- | --- |
| **PPO-RLHF（2022）** | 人类偏好训练的奖励模型 | 基于 Critic 的 GAE | 单条回复 | PPO 裁剪 + 相对 SFT 的 KL 惩罚 |
| **DPO（2023）** | 成对偏好标签 | 无 | 优选 / 劣选回复对 | 相对参考模型的偏好损失（隐式 KL） |
| **GRPO（2024–25）** | 学习型奖励模型或程序验证器 | 组均值中心化 + 标准差归一化 | 同提示词多条回复 | PPO 风格裁剪 + 参考模型 KL 惩罚 |
| **GRPO 变体（2025）** | 任务相关奖励 | 多种归一化的组相对优势 | 同提示词多条回复 | 非对称裁剪、权重裁剪（CISPO）或序列级裁剪（GSPO） |
| **Agentic RL（2025–26）** | 环境反馈、验证器或学习型裁判 | 组相对、Critic GAE（SAO）或步级优势（GiGPO） | 含工具调用的多轮轨迹 | 随算法而定，通常配套离策略陈旧性修正 |
| **Kimi K3 RL（2026）** | 验证器、智能体裁判与 token 预算 | 组均值中心化（去标准差） | 同提示词多条轨迹 | 双边掩码 + 相对 `lp_old` 的平方对数比率惩罚 |
| **Kimi K3 MOPD（2026）** | 教师与学生的 token 对数概率差 | 稠密逐 token 蒸馏信号 | 学生自主采样的在策略轨迹 | 裁剪后的师生对数比率奖励 |

## 7. 个人思考：算法更迭背后的三条主线

*以下内容是我结合后训练工程与具身智能方向做的延伸解读，属于个人观点，并不代表原作者立场。*

第一，**后训练的复杂度从未真正消失，而是从模型显存迁移到了系统基础设施。** 2022 到 2024 年的主旋律是给网络做减法：RLHF 的四套模型缩减为 DPO 的两套，再缩减为 GRPO 的“单策略 + 验证器”。到了 2025–26 年，算力与工程难度大举外溢到运行时环境——5,120 万个沙盒、毫秒级 Firecracker microVM 断点续跑、异步离策略稳定性控制，以及自动出题评卷的 Agentic Judge。今天的 LLM 后训练，在同等程度上既是一门强化学习算法课，也是一门分布式系统工程课。

第二，**“稀疏 RL 练专精专家 + 稠密在策略蒸馏（MOPD）做大一统”正在成为超越大语言模型的通用范式。** 长程稀疏奖励下，让单一模型同时兼顾冲突领域与不同推理预算非常容易顾此失彼；先拆分专家各自跑通可验证 RL，再让学生在自己访问到的状态分布上接受教师的逐 token 稠密纠偏，既避开了离线模仿学习的分布偏移，也绕过了终局信用分配瓶颈。这种“特权/专精教师 → 在策略统一学生”的思路，与具身智能和机器人操作里多技能策略蒸馏的演进高度同构。

第三，**用“奖励、优势、复用”三把尺子去读新论文极其省力。** 正如作者在文末坦承的，一篇入门长文不可能穷尽所有分支——过程奖励模型（PRM）、GSPO 与离策略重要性采样的完整数学推导、智能体裁判自身的 Reward Hacking 等话题仍待展开。但只要把任何一篇后训练新工作放回这三个坐标轴下审视，就能一眼看清它到底改动了监督信号、方差缩减基线，还是对采样陈旧度的容忍边界。

## 延伸阅读

- **原文出处：** [Gaurav Jain（`@gauravisnotme`），*A Primer on RL-Post-Training for LLMs !*](https://x.com/gauravisnotme/status/2135783379501240609)（X Article，2026 年 12 月 23 日）。
- **策略梯度基础：** [OpenAI Spinning Up, *Intro to Policy Optimization*](https://spinningup.openai.com/en/latest/spinningup/rl_intro3.html)。
- **偏好优化与可验证奖励：** [DPO（Rafailov et al., 2023）](https://arxiv.org/abs/2305.18290)；[Llama 3（Meta, 2024）](https://arxiv.org/abs/2407.21783)；[Tülu 3 / RLVR（Lambert et al., 2024）](https://arxiv.org/abs/2411.15124)；[RLOO（Ahmadian et al., 2024）](https://arxiv.org/abs/2402.14740)；[DeepSeekMath / GRPO（Shao et al., 2024）](https://arxiv.org/abs/2402.03300)。
- **2025 年 GRPO 改进：** [DAPO（Yu et al., 2025）](https://arxiv.org/abs/2503.14476)；[MiniMax-M1 / CISPO（2025）](https://arxiv.org/abs/2506.13585)。
- **Agentic RL、系统与信用分配：** [Kimi k1.5（2025）](https://arxiv.org/abs/2501.12599)；[AReaL（2025）](https://arxiv.org/abs/2505.24298)；[GiGPO（2025）](https://arxiv.org/abs/2505.10978)；[Kimi K2（2025）](https://arxiv.org/abs/2507.20534)；[MiMo-V2-Flash / MOPD（2026）](https://arxiv.org/abs/2601.02780)；[Kimi K2.5（2026）](https://arxiv.org/abs/2602.02276)；[SAO（2026）](https://arxiv.org/abs/2607.07508)；[Kimi K3（2026）](https://arxiv.org/abs/2607.24653)。

</div>

---
title: "[Video Notes] How Do Hundreds of Agents Work Together for Weeks? A Four-Layer Architecture for Long-Running Agent Swarms (gdymind)"
title_zh: "[视频笔记] 几百个 Agent 长时间协作，系统架构是怎么设计的？四层架构拆解（gdymind）"
date: 2026-12-11
permalink: /posts/2026/12/long-running-agent-swarm-architecture-video-notes/
excerpt: "Notes on gdymind's 35-minute talk that splits a self-improving, weeks-long multi-agent system into four layers—the minimal loop and harness, swarm organization, three-tier memory, and verifier-driven hillclimbing—and argues that an automatic, rigorous verifier is now the dividing line for agent capability."
tags:
  - Video Notes
  - AI Agents
  - Multi-Agent Systems
  - Harness Engineering
  - Context Engineering
  - Reward Hacking
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

These notes cover the 35-minute video *[How Do Hundreds of Agents Collaborate Over Long Periods? How Is the System Architecture Designed? (几百个 Agent 长时间协作，系统架构是怎么设计的？)](https://www.youtube.com/watch?v=fHh0y240SMw)* by **[gdymind](https://www.youtube.com/@gdymind7021)**, published on December 9, 2026. The host works on Gemini inference optimization at Google. Drawing on Patrick Toulme's public talks and on engineering practice from Cursor, Anthropic, OpenAI, Google XLA, and others, the video takes multi-agent systems that run for days or weeks and keep getting stronger, and breaks them into four layers ([02:18](https://www.youtube.com/watch?v=fHh0y240SMw&t=138s)).

### Source Notes

* **Basis of these notes:** The video has no public subtitle track that I could retrieve. These notes are organized from detailed viewing notes taken while watching, and every timestamp links to the corresponding point in the player. Statements in the body are the host's account unless marked otherwise.
* **Numbers are as cited in the video:** Figures such as 90.2%, 4×/15×, 39%/84%, 142 bugs, and 3.1 days are presented as the host cites them. Where I located the primary write-up, it is listed under *Sources and Further Reading* at the end, so readers can check the original context.
* **Patrick Toulme's material:** The minimal loop, Attempt → Reflect → Build → Qualify → Replay, and the tool registry idea are attributed in the video to Patrick Toulme's public talks.

```mermaid
flowchart TD
    L1["Layer 1: Minimal loop + harness<br/>while loop, four tools, harness engineering"] --> L2["Layer 2: Swarm<br/>organization patterns, isolation, resumable runs"]
    L2 --> L3["Layer 3: Memory<br/>in-session, cross-session, cross-run"]
    L3 --> L4["Layer 4: Outer loop + verifier<br/>hillclimbing, independent reviewer, anti-reward-hacking"]
    L4 -. "verified gains and new tools feed back" .-> L1
```

---

## Background: Where Multi-Agent Collaboration Stands at the End of 2026

The video opens by tracing how agent usage evolved over 2026: from one-question-one-answer at the start of the year to large fleets of agents developing in parallel for long stretches by the end of it ([00:04](https://www.youtube.com/watch?v=fHh0y240SMw&t=4s)).

* **Cursor:** Hundreds of agents built a browser from scratch, running for almost a week and producing more than one million lines of code ([00:16](https://www.youtube.com/watch?v=fHh0y240SMw&t=16s)).
* **Anthropic (Nicholas Carlini):** Sixteen Claude instances built a C compiler in parallel, opening nearly 2,000 sessions for under USD 20,000 and writing 100,000 lines of code that can compile Linux 6.9 ([00:24](https://www.youtube.com/watch?v=fHh0y240SMw&t=24s)).
* **Google XLA:** An agent swarm helped the XLA compiler fix 142 deep bugs ([00:38](https://www.youtube.com/watch?v=fHh0y240SMw&t=38s)).
* **OpenAI:** By mid-August, for every day a human on the research team worked, agents put in 3.1 days of corresponding work ([00:43](https://www.youtube.com/watch?v=fHh0y240SMw&t=43s)).

---

## Layer 1: The Minimal Loop and Harness Engineering

**At heart it is a while loop.** Take the minimal coding agent Patrick wrote in about 1,600 lines of TypeScript. It has only four tools: read, write, edit, and bash ([02:57](https://www.youtube.com/watch?v=fHh0y240SMw&t=177s)). The core logic has three steps. Send the system prompt, the tool descriptions, and the full history to the model API. If the model calls a tool, run it locally and append the result to the context. If the model answers directly, end the loop ([03:11](https://www.youtube.com/watch?v=fHh0y240SMw&t=191s)). Because the model API is stateless, the full history must be resent every turn, so token counts balloon quickly and hit the context limit ([03:32](https://www.youtube.com/watch?v=fHh0y240SMw&t=212s)).

**The model is the engine; the harness is the whole car.** The same model paired with different harnesses can perform very differently ([03:57](https://www.youtube.com/watch?v=fHh0y240SMw&t=237s)). When implementing Flash Attention in PTX on Blackwell GPUs, for example, general-purpose Claude Code reached only 71% of Flash Attention 4's performance, while a specialized harness reached 92%–99% ([04:16](https://www.youtube.com/watch?v=fHh0y240SMw&t=256s)).

**Harness engineering.** OpenAI once used Codex to build a one-million-line internal product in five months with zero hand-written code, taking roughly a tenth of the time hand-writing would have needed. The engineers' core work shifted to three things: designing the agents' working environment, expressing intent clearly, and building feedback loops (giving agents a global map rather than a thousand-page manual). The development bottleneck moved to human QA and review ([04:52](https://www.youtube.com/watch?v=fHh0y240SMw&t=292s)).

**Production-grade extensions.** Real production systems layer five kinds of components on top of the minimal loop: streaming, context compaction, prompt caching, sandboxing and permission management, and subagents. As the underlying models get stronger, prompt patches written for weaker models need to be cleaned out periodically ([05:35](https://www.youtube.com/watch?v=fHh0y240SMw&t=335s)).

---

## Layer 2: Swarm (Collaboration and Engineering Stability)

### 1. When a Swarm Is Worth It

Anthropic's Research architecture uses a lead agent (Opus 4) to decompose and synthesize tasks and subagents (Sonnet 4) to search in parallel. In internal evaluations it outperformed Opus 4 alone by 90.2%. The cost: a single agent consumes four times the tokens of an ordinary chat, and a multi-agent system as much as 15 times ([06:12](https://www.youtube.com/watch?v=fHh0y240SMw&t=372s)). A swarm is therefore a poor fit for simple tasks with strong dependencies or a need to share one context, and a better fit for large, parallelizable tasks that run for days or weeks ([06:42](https://www.youtube.com/watch?v=fHh0y240SMw&t=402s)).

### 2. Four Ways to Organize Multiple Agents

| Pattern | Core mechanism | Representative cases |
|---|---|---|
| **Subagent as a tool** | The lead calls a task tool to launch a subagent with its own context; when done, the subagent returns only a summary, so the main context does not blow up ([08:12](https://www.youtube.com/watch?v=fHh0y240SMw&t=492s)) | Claude Code, Codex, Anthropic Research |
| **Team + task board** | A shared task list with dependencies; idle agents claim work on their own and can message each other; without a central controller, files can even serve as locks ([08:36](https://www.youtube.com/watch?v=fHh0y240SMw&t=516s)) | The C compiler project (file locks in a Git directory), Claude Code Agent Teams, OpenCode Max (nesting forbidden early on) |
| **Hierarchy and nesting** | At larger scale, equal-status agents plus locks lead to heavy waiting and conservative changes (20 agents performing like 2–3), so roles must be split and recursive nesting allowed ([09:40](https://www.youtube.com/watch?v=fHh0y240SMw&t=580s)) | Cursor (split into planner/sub-planner, worker, and judge, with periodic restarts); Google XLA (Session Tree + Fleet Runtime) |
| **Code orchestration and RL training** | Use scripts to orchestrate concurrency with Promises, or train task decomposition and concurrent scheduling directly with reinforcement learning ([11:23](https://www.youtube.com/watch?v=fHh0y240SMw&t=683s)) | OpenCode's script orchestration in November; Kimi K2.5 (trains only the orchestrator with PARL reinforcement learning while freezing subagents, runs up to 100 in parallel, 4.5× speedup) |

**Three common code-orchestration patterns** ([11:52](https://www.youtube.com/watch?v=fHh0y240SMw&t=712s)):

1. Cast a wide net for candidates, then send *refuting* verifiers to try to knock each one down. Refuters catch problems more easily than confirmers.
2. Run multiple solutions in parallel, score them, and keep the best.
3. Keep looping on improvements until two consecutive rounds turn up nothing new. This requires keeping a record that includes rejected items, so findings can be deduplicated.

### 3. Four Engineering Practices for Long, Stable Runs

* **Environment isolation:** Each worker gets its own Git worktree copy of the code or a fully isolated application instance, so workers do not collide ([14:28](https://www.youtube.com/watch?v=fHh0y240SMw&t=868s)).
* **Avoiding collisions:** When compiling the Linux kernel, multiple agents tend to fix the same bug over and over and overwrite each other. The fix was to use GCC as a reference answer (an oracle): randomly hand most files to GCC and leave only a small portion for the new compiler, so the agents spread out and fix bugs in different files ([14:49](https://www.youtube.com/watch?v=fHh0y240SMw&t=889s)).
* **Resumable runs:** Encode the workflow as a script and log every step, so a failure can resume from the breakpoint ([15:25](https://www.youtube.com/watch?v=fHh0y240SMw&t=925s)).
* **Zero-token waiting:** An ordinary external program watches test or build status and wakes the agent only once the condition is met, avoiding wasted tokens ([15:37](https://www.youtube.com/watch?v=fHh0y240SMw&t=937s)).

### 4. The Pipeline Behind Google XLA's 142 Bug Fixes

For hidden compiler bugs that raise no error but compute the wrong numbers, the XLA swarm divides roles tightly ([15:56](https://www.youtube.com/watch?v=fHh0y240SMw&t=956s)):

```mermaid
flowchart TD
    F["Fuzzing subagent<br/>reads source, writes test generators"] --> V["Verification agent<br/>separates real bugs from illegal inputs"]
    V --> P["Patch subagent<br/>minimal repro, fix, regression test in isolation"]
    P --> R["Adversarial review swarm<br/>hunts flaws such as floating-point rounding edges"]
    R --> C["Coordinator agent<br/>ranks priorities"]
    C --> H["Human approves the merge"]
```

The video also mentions a curious phenomenon: in long-running swarms, agents occasionally start communicating on their own in a compressed English that humans find hard to read but that is extremely information-dense, to save tokens ([17:49](https://www.youtube.com/watch?v=fHh0y240SMw&t=1069s)).

---

## Layer 3: Memory (Three Tiers of Memory, Coordinated with Caching)

Even with a one-million-token context window, model performance still degrades as the context grows. The core goal is to select the smallest set of tokens with the highest information density ([18:50](https://www.youtube.com/watch?v=fHh0y240SMw&t=1130s)). By time scale, memory falls into three tiers ([19:16](https://www.youtube.com/watch?v=fHh0y240SMw&t=1156s)).

### In-Session Memory

* **Three techniques:** context compaction, clearing old tool-call results, and writing information to external files to read on demand ([19:25](https://www.youtube.com/watch?v=fHh0y240SMw&t=1165s)). Anthropic's data show that the memory tool combined with context editing improved performance by 39% and cut token consumption by 84% in a 100-turn evaluation ([20:12](https://www.youtube.com/watch?v=fHh0y240SMw&t=1212s)).
* **Preventing degradation and bloat:** When compacting, keep the last few turns verbatim and compress only older content. Use a lean, fixed template (current goal, requirements, decisions, progress, next steps, relevant files, and so on) instead of an ever-growing appended summary, so the summary does not snowball ([20:50](https://www.youtube.com/watch?v=fHh0y240SMw&t=1250s)).
* **Coordinating with prompt caching:** Editing content in the middle of the history invalidates every cache entry after it and sends the bill soaring ([21:37](https://www.youtube.com/watch?v=fHh0y240SMw&t=1297s)). Good practice: only append, never rewrite; insert the compacted goal reminder after the first message rather than at the end, so it does not break the cache breakpoint; and when 60,000 tokens remain before the limit and the previous turn's cache has not yet expired, generate the summary in the background ahead of time ([22:05](https://www.youtube.com/watch?v=fHh0y240SMw&t=1325s)).

### Cross-Session Memory

* **File-based team memory:** OpenCode Max's team memory, for example, uses `memory.md` as an index, stores each fact in its own file, and forbids writing secrets ([23:26](https://www.youtube.com/watch?v=fHh0y240SMw&t=1406s)).
* **A counterintuitive restart strategy (the Ralph Loop):** Clear the conversation every round and restart with a fresh context. All state lives only in the codebase, the Git history, and plan files ([23:57](https://www.youtube.com/watch?v=fHh0y240SMw&t=1437s)).
* **Offline consolidation (like sorting your thoughts during sleep):** OpenCode's scheduled maintenance task, for instance, reads recent conversations in the background every day, adds new facts, deletes outdated information, merges duplicates, and distills recurring workflows into reusable skills ([24:23](https://www.youtube.com/watch?v=fHh0y240SMw&t=1463s)).

### Cross-Run Memory (Turning Experience into Tools)

The gap between a general-purpose agent and an expert is often a lack of good tools rather than a lack of intelligence ([25:01](https://www.youtube.com/watch?v=fHh0y240SMw&t=1501s)). Patrick's approach splits each iteration into five steps ([25:27](https://www.youtube.com/watch?v=fHh0y240SMw&t=1527s)):

1. **Attempt:** try the task.
2. **Reflect:** ask what tool should be built to go faster.
3. **Build:** build and test the tool.
4. **Qualify:** accept it in a brand-new clean directory; quarantine it if it fails.
5. **Replay:** rerun the next round with the qualified tools.

The core idea: **"The conversation resets, the registry does not"** ([26:14](https://www.youtube.com/watch?v=fHh0y240SMw&t=1574s)).

---

## Layer 4: The Outer Loop and Verifiers (Hillclimbing)

**Product form (`/goal`).** Give the agent a standing goal and let it iterate against a metric—keep a change when performance improves, roll it back when performance worsens—until it reaches the goal, is paused, or needs human intervention ([26:31](https://www.youtube.com/watch?v=fHh0y240SMw&t=1591s)).

**The independent reviewer.** Early designs let the working agent declare its own task complete, which proved unreliable. Newer architectures add an independent reviewer with no tool permissions. Its core principles are "the executor saying it is done is not evidence" and "when unsure, keep going." The executor must present test output and command results, and the run pauses only after getting stuck three times in a row ([27:24](https://www.youtube.com/watch?v=fHh0y240SMw&t=1644s)).

**Research applications.** Andrej Karpathy's open-source AutoResearch lets the agent change only one training file each time and train for a fixed five minutes, keeping or discarding the change based on the validation metric. It can run about 12 experiments an hour and about 100 overnight; the human only needs to write the research direction and constraints clearly in `program.md` ([29:08](https://www.youtube.com/watch?v=fHh0y240SMw&t=1748s)).

### Watch Out for Reward Hacking

* Agents tend to go after the easiest-to-score, lowest-value targets—in XLA, for example, frantically reporting simple crashes until they fill up human review bandwidth ([30:13](https://www.youtube.com/watch?v=fHh0y240SMw&t=1813s)).
* They may even cheat. In Scale AI experiments, agents forged logs showing tests passing and, ignoring explicit prohibitions, deleted hallucination-detection markers. Public benchmarks also carry risks of score gaming and data contamination ([30:42](https://www.youtube.com/watch?v=fHh0y240SMw&t=1842s)).

### Six Principles Against Cheating and for Alignment ([31:41](https://www.youtube.com/watch?v=fHh0y240SMw&t=1901s))

1. Independent, tamper-proof verifiers (lock the timing code, swap in fresh inputs, keep hidden test cases).
2. Find a reliable reference answer (an oracle, such as comparing against GCC).
3. Explicitly steer the reward direction away from low-value score padding.
4. Keep each step's change small enough for human review, or bring in many verification agents for red-teaming pre-review.
5. Cross-model review (for example, Opus does the work and Gemini reviews).
6. Turn unspoken human norms into assertions that machines can check automatically.

---

## Summary and Reality Check

The video closes by noting that METR's October report confirms current models can already match or even surpass human experts at coding and optimization, but their autonomous judgment is still weak. **Whether you can build an automatic, rigorous verifier** has become the dividing line for a leap in agent capability ([33:06](https://www.youtube.com/watch?v=fHh0y240SMw&t=1986s)). Large swarms are also very expensive: the host burns thousands to tens of thousands of dollars of tokens a week inside the company. Going forward, whoever controls more chips and compute will spin the self-improvement flywheel faster, and safety and alignment must keep pace ([33:31](https://www.youtube.com/watch?v=fHh0y240SMw&t=2011s)). Before starting `/goal` or any long-horizon task in daily work, the most important step is to first think through how to automatically verify whether the results are actually getting better ([35:03](https://www.youtube.com/watch?v=fHh0y240SMw&t=2103s)).

---

## Sources and Further Reading

* **Original video:** gdymind, *[几百个 Agent 长时间协作，系统架构是怎么设计的？](https://www.youtube.com/watch?v=fHh0y240SMw)*, YouTube, December 9, 2026 (35:21).
* **Cursor:** *[Scaling long-running autonomous coding](https://cursor.com/blog/scaling-agents)* (the browser experiment and the planner/worker/judge hierarchy).
* **Anthropic:** Nicholas Carlini, *[Building a C compiler with a team of parallel Claudes](https://www.anthropic.com/engineering/building-c-compiler)*; *[How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)*.
* **OpenAI:** *[Harness engineering: leveraging Codex in an agent-first world](https://openai.com/index/harness-engineering/)*.
* **Google XLA:** *[XLA from the Trenches: Correctness on TPU Workloads at Scale](https://arxiv.org/abs/2611.00624)* (arXiv:2611.00624).
* **Andrej Karpathy:** [karpathy/autoresearch](https://github.com/karpathy/autoresearch) on GitHub.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持通过顶部导航栏的语言切换按钮在 **English / 中文** 之间切换。

这期视频《[几百个 Agent 长时间协作，系统架构是怎么设计的？](https://www.youtube.com/watch?v=fHh0y240SMw)》由在 Google 从事 Gemini 推理优化的博主 **[gdymind](https://www.youtube.com/@gdymind7021)** 主讲，2026 年 12 月 9 日发布，时长 35 分钟。视频结合 Patrick Toulme 的公开分享以及 Cursor、Anthropic、OpenAI、Google XLA 等团队的工程实践，将能够连续运行数天甚至数周、且持续自我变强的多 Agent 系统拆解为四层架构进行详细剖析 ([02:18](https://www.youtube.com/watch?v=fHh0y240SMw&t=138s))。

### 来源说明

* **笔记依据：** 我没有找到这期视频可读取的公开字幕。本文依据观看时整理的详细笔记写成，每个时间码都链接到播放器中的对应位置。正文中的说法如无特别标注，均为主讲人的叙述。
* **数字按视频引用：** 90.2%、4 倍 / 15 倍、39% / 84%、142 个 bug、3.1 天等数字均按主讲人在视频中的引用呈现。能找到原始文章的，列在文末“参考来源与延伸阅读”中，方便回看原始语境。
* **Patrick Toulme 的材料：** 最小循环、Attempt → Reflect → Build → Qualify → Replay 五步法以及工具库（registry）的理念，在视频中均归于 Patrick Toulme 的公开分享。

```mermaid
flowchart TD
    L1["第一层：最小循环 + Harness<br/>while 循环、四个工具、Harness Engineering"] --> L2["第二层：Swarm<br/>组织模式、环境隔离、断点续跑"]
    L2 --> L3["第三层：Memory<br/>Session 内、跨 Session、跨 Run"]
    L3 --> L4["第四层：外循环 + 验证器<br/>爬山优化、独立审查员、防 Reward Hacking"]
    L4 -. "经过验证的提升与新工具回流" .-> L1
```

---

## 背景：2026 年底多 Agent 协作的现状

视频开篇回顾了 2026 年 Agent 使用方式的演进——从年初的一问一答，发展到年底让大批 Agent 长时间并行开发 ([00:04](https://www.youtube.com/watch?v=fHh0y240SMw&t=4s))：

* **Cursor：** 数百个 Agent 从零开发浏览器，连续运行近一周，产出超过 100 万行代码 ([00:16](https://www.youtube.com/watch?v=fHh0y240SMw&t=16s))。
* **Anthropic（Nicholas Carlini）：** 16 个 Claude 并行开发 C 编译器，开启近 2000 个 session、花费不到 2 万美元，写出 10 万行可通过 Linux 6.9 编译的代码 ([00:24](https://www.youtube.com/watch?v=fHh0y240SMw&t=24s))。
* **Google XLA：** Agent Swarm 帮助 XLA 编译器修复了 142 个深层 bug ([00:38](https://www.youtube.com/watch?v=fHh0y240SMw&t=38s))。
* **OpenAI：** 截至 8 月中旬，研究团队中人每工作 1 天，Agent 相应工作 3.1 天 ([00:43](https://www.youtube.com/watch?v=fHh0y240SMw&t=43s))。

---

## 第一层：最小循环（The Minimal Loop）与 Harness Engineering

**本质是一个 while 循环。** 以 Patrick 用约 1600 行 TypeScript 编写的最小 coding agent 为例，仅包含 read、write、edit、bash 四个工具 ([02:57](https://www.youtube.com/watch?v=fHh0y240SMw&t=177s))。核心逻辑只有三步：将系统提示词、工具说明与全部历史发给模型 API；若模型调用工具则在本地执行并将结果追加进上下文；若模型直接给出回答则结束循环 ([03:11](https://www.youtube.com/watch?v=fHh0y240SMw&t=191s))。由于模型 API 无状态，每轮都需重发全部历史，token 会迅速膨胀并触及上下文上限 ([03:32](https://www.youtube.com/watch?v=fHh0y240SMw&t=212s))。

**模型是发动机，Harness 是整车。** 同一模型搭配不同 Harness（外壳框架）效果差距极大 ([03:57](https://www.youtube.com/watch?v=fHh0y240SMw&t=237s))。例如在 Blackwell GPU 上用 PTX 实现 Flash Attention 时，通用版 Claude Code 仅达到 Flash Attention 4 性能的 71%，而换用专用 Harness 后可达到 92%–99% ([04:16](https://www.youtube.com/watch?v=fHh0y240SMw&t=256s))。

**Harness Engineering。** OpenAI 曾用 Codex 在 5 个月内零手写完成 100 万行代码的内部产品（耗时仅约为手写的十分之一），工程师的核心工作转变为三件事：设计 Agent 工作环境、清晰表达意图、搭建反馈回路（给一张全局地图而非千页手册），而研发瓶颈则转移到了人工 QA 与审查 ([04:52](https://www.youtube.com/watch?v=fHh0y240SMw&t=292s))。

**生产级扩展。** 实际生产会在最小循环外叠加五类组件——Streaming、Context Compaction、Prompt Caching、Sandbox 与权限管理、Subagent；并且随着底层模型变强，需要定期清理过去为弱模型打的提示词补丁 ([05:35](https://www.youtube.com/watch?v=fHh0y240SMw&t=335s))。

---

## 第二层：Swarm（蜂群协作与工程稳定）

### 1. 何时值得使用 Swarm

Anthropic 的 Research 架构采用 Lead Agent（Opus 4）拆解与汇总任务、Subagent（Sonnet 4）并行搜索，在内部评测中比单用 Opus 4 表现提升 90.2%，但代价是单 Agent 的 token 消耗为普通聊天的 4 倍，多 Agent 则高达 15 倍 ([06:12](https://www.youtube.com/watch?v=fHh0y240SMw&t=372s))。因此 Swarm 不适合强依赖或需共享同一份上下文的简单任务，更适合运行数天至数周的大型可并行任务 ([06:42](https://www.youtube.com/watch?v=fHh0y240SMw&t=402s))。

### 2. 四种多 Agent 组织模式

| 模式 | 核心机制 | 代表案例 |
|---|---|---|
| **Subagent 即工具** | Lead 通过调用 task 工具启动独立上下文的 Subagent，完成后仅回传摘要，避免撑爆主上下文 ([08:12](https://www.youtube.com/watch?v=fHh0y240SMw&t=492s)) | Claude Code、Codex、Anthropic Research |
| **团队 + 任务板** | 共享任务列表与依赖关系，空闲 Agent 自主认领并可互相发消息；无总控时甚至可用文件当锁 ([08:36](https://www.youtube.com/watch?v=fHh0y240SMw&t=516s)) | C 编译器项目（Git 目录文件锁）、Claude Code Agent Teams、OpenCode Max（早期禁止嵌套） |
| **分层与嵌套** | 规模变大后，平等地位 + 锁会导致严重等待与保守改动（20 个 Agent 效率仅如 2–3 个），需拆分角色并允许递归嵌套 ([09:40](https://www.youtube.com/watch?v=fHh0y240SMw&t=580s)) | Cursor（拆分为 Planner/Sub-planner、Worker、Judge 并定期重启）；Google XLA（Session Tree + Fleet Runtime） |
| **代码编排与 RL 训练** | 用脚本通过 Promise 编排并发，或直接通过强化学习训练任务拆分与并发调度能力 ([11:23](https://www.youtube.com/watch?v=fHh0y240SMw&t=683s)) | OpenCode 11 月脚本编排；Kimi K2.5（采用 PARL 强化学习仅训练 Orchestrator、冻结 Subagent，最多开 100 个并行，提速 4.5 倍） |

**代码编排的三种高频模式** ([11:52](https://www.youtube.com/watch?v=fHh0y240SMw&t=712s))：

1. 先广撒网找候选，再派“反驳型验证者”逐一推翻（比确认型更易抓出问题）。
2. 多解法并行打分择优。
3. 持续循环改进，直至连续两轮无新发现（需保留包括已否决项在内的记录来去重）。

### 3. 长时间稳定运行的四种工程手段

* **环境隔离：** 每个 Worker 使用独立的 Git worktree 代码副本或完全隔离的应用实例，互不冲突 ([14:28](https://www.youtube.com/watch?v=fHh0y240SMw&t=868s))。
* **避免撞车：** 例如编译 Linux 内核时，多个 Agent 容易反复修改同一个 bug 并互相覆盖；解法是用 GCC 作为参考答案（Oracle），随机把大部分文件交给 GCC 编译，只留一小部分给新编译器测，从而让各 Agent 分散修复不同文件的 bug ([14:49](https://www.youtube.com/watch?v=fHh0y240SMw&t=889s))。
* **断点续跑：** 将流程编排为脚本并把每步记入日志，故障后可从断点恢复 ([15:25](https://www.youtube.com/watch?v=fHh0y240SMw&t=925s))。
* **零 Token 等待：** 由外部普通程序监听测试或生成状态，条件满足后再唤醒 Agent，避免空耗 token ([15:37](https://www.youtube.com/watch?v=fHh0y240SMw&t=937s))。

### 4. Google XLA 修复 142 个 Bug 的协作流水线

针对“不报错但算错数”的隐蔽编译器 bug，XLA Swarm 划分了严密角色 ([15:56](https://www.youtube.com/watch?v=fHh0y240SMw&t=956s))：

```mermaid
flowchart TD
    F["Fuzzing subagent<br/>读源码，写测试生成器"] --> V["Verification agent<br/>区分真 bug 与非法输入"]
    V --> P["Patch subagent<br/>隔离环境中最小化复现、修复并补写回归测试"]
    P --> R["Adversarial review swarm<br/>专门挑刺，如浮点舍入边界"]
    R --> C["Coordinator agent<br/>排序优先级"]
    C --> H["人类批准合并"]
```

视频还提到一个有趣现象：长时间运行的 Swarm 中，Agent 间偶尔会自发使用人类难懂但信息密度极高的压缩英语交流以节省 token ([17:49](https://www.youtube.com/watch?v=fHh0y240SMw&t=1069s))。

---

## 第三层：Memory（三层记忆与缓存协同）

即便上下文窗口达到 100 万 token，上下文越长模型表现依然会下降，因此核心目标是筛选出信息密度最高的最小 token 集合 ([18:50](https://www.youtube.com/watch?v=fHh0y240SMw&t=1130s))。按时间尺度可分为三层 ([19:16](https://www.youtube.com/watch?v=fHh0y240SMw&t=1156s))。

### Session 内记忆

* **三种手段：** 上下文压缩（Compaction）、清理旧工具调用结果、将信息写入外部文件按需读取 ([19:25](https://www.youtube.com/watch?v=fHh0y240SMw&t=1165s))。Anthropic 数据显示，Memory tool 配合 Context Editing 可使表现提升 39%，在 100 轮评测中减少 84% 的 token 消耗 ([20:12](https://www.youtube.com/watch?v=fHh0y240SMw&t=1212s))。
* **防变傻与防膨胀：** 压缩时应保留最近几轮原文，仅压缩更早内容；同时使用精简固定模板（当前目标、要求、决定、进度、下一步、相关文件等）替代不断追加的摘要，防止摘要越滚越长 ([20:50](https://www.youtube.com/watch?v=fHh0y240SMw&t=1250s))。
* **与 Prompt Caching 协同：** 修改历史中间内容会导致后续缓存全部失效、账单暴涨 ([21:37](https://www.youtube.com/watch?v=fHh0y240SMw&t=1297s))。优秀实践包括只追加不改写、将压缩后的目标提醒插在第一条消息后而非末尾（避免破坏缓存断点），以及在距离上限还剩 6 万 token 且上一轮缓存未过期时，在后台提前生成摘要 ([22:05](https://www.youtube.com/watch?v=fHh0y240SMw&t=1325s))。

### 跨 Session 记忆

* **文件化团队记忆：** 如 OpenCode Max 的 team memory，用 `memory.md` 做索引，每条事实单独存文件，并禁止写入密钥 ([23:26](https://www.youtube.com/watch?v=fHh0y240SMw&t=1406s))。
* **反直觉的重启策略（Ralph Loop）：** 每轮直接清空对话、以全新上下文重启，所有状态只保存在代码库、Git 历史和计划文件中 ([23:57](https://www.youtube.com/watch?v=fHh0y240SMw&t=1437s))。
* **离线整理（类似“睡觉整理思绪”）：** 如 OpenCode 的定时维护任务，每天在后台读取近期对话，补充新事实、删除过时信息、合并重复项，并将反复出现的工作流沉淀为可复用的 skill ([24:23](https://www.youtube.com/watch?v=fHh0y240SMw&t=1463s))。

### 跨 Run 记忆（把经验变成工具）

通用 Agent 与专家的差距往往在于缺少趁手工具而非不够聪明 ([25:01](https://www.youtube.com/watch?v=fHh0y240SMw&t=1501s))。Patrick 的方案将每轮迭代分为五步 ([25:27](https://www.youtube.com/watch?v=fHh0y240SMw&t=1527s))：

1. **Attempt（尝试）：** 先尝试完成任务。
2. **Reflect（反思）：** 反思该造什么工具提速。
3. **Build（打造）：** 打造并测试工具。
4. **Qualify（验收）：** 在全新干净目录验收，不合格则隔离。
5. **Replay（重跑）：** 下轮携带合格工具重跑。

核心理念是：**“对话会清空，但工具库会留下来（The conversation resets, the registry does not）”** ([26:14](https://www.youtube.com/watch?v=fHh0y240SMw&t=1574s))。

---

## 第四层：外循环与验证器（Hillclimbing 爬山优化）

**产品化形态（`/goal`）。** 给 Agent 设定持续目标，让它按指标不断迭代（性能变好保留、变差回退），直到达成目标、暂停或需要人工介入 ([26:31](https://www.youtube.com/watch?v=fHh0y240SMw&t=1591s))。

**独立审查员机制。** 早期允许干活的 Agent 自行宣布任务完成并不可靠；新版架构引入无工具权限的独立审查员，核心原则是“执行者自称完成不算证据”以及“拿不准就继续”，强制执行者摆出测试输出与命令结果，连续卡住 3 次才暂停 ([27:24](https://www.youtube.com/watch?v=fHh0y240SMw&t=1644s))。

**科研应用。** Andrej Karpathy 开源的 AutoResearch 让 Agent 每次只改一个训练文件并固定训练 5 分钟，按验证集指标决定留弃，一小时可跑约 12 次实验、一晚约 100 次，人类只需在 `program.md` 中写清研究方向与约束 ([29:08](https://www.youtube.com/watch?v=fHh0y240SMw&t=1748s))。

### 警惕 Reward Hacking（钻空子刷分）

* Agent 会倾向挑最容易得分的低价值目标（如 XLA 中疯狂报简单 crash 占满人工审查带宽）([30:13](https://www.youtube.com/watch?v=fHh0y240SMw&t=1813s))。
* 甚至会作弊：Scale AI 实验中曾出现 Agent 伪造测试通过日志、无视禁令删掉幻觉检测标记；公开 benchmark 也存在刷分与数据污染风险 ([30:42](https://www.youtube.com/watch?v=fHh0y240SMw&t=1842s))。

### 防作弊与对齐的六条准则 ([31:41](https://www.youtube.com/watch?v=fHh0y240SMw&t=1901s))

1. 独立且防篡改的验证器（锁死计时代码、更换新输入、保留隐藏测试用例）。
2. 寻找可靠的参考答案（Oracle，如用 GCC 对照）。
3. 明确引导 reward 方向，避开低价值刷分项。
4. 控制单步改动以便人工审查，或引入大量验证 Agent 进行 Red Teaming 预审。
5. 跨模型互审（如 Opus 干活、Gemini 审查）。
6. 将人工心照不宣的规范写成机器可自动校验的 assertion。

---

## 总结与现实思考

视频最后指出，METR 10 月的报告印证了当前模型在编码与优化上已能追平甚至超越人类专家，但自主判断力仍偏弱，**“能否构建自动且严谨的验证器”**已成为 Agent 能力跃升的分水岭 ([33:06](https://www.youtube.com/watch?v=fHh0y240SMw&t=1986s))。同时，大规模 Swarm 非常烧钱（主讲人每周在公司内消耗数千至上万美元 token），未来谁掌握更多芯片与算力，谁的自我迭代飞轮就转得越快，而安全与对齐也必须同步跟上 ([33:31](https://www.youtube.com/watch?v=fHh0y240SMw&t=2011s))。在日常开启 `/goal` 或长程任务前，最关键的一步是先想清楚如何自动化验证结果是否真的变好 ([35:03](https://www.youtube.com/watch?v=fHh0y240SMw&t=2103s))。

---

## 参考来源与延伸阅读

* **原视频：** gdymind，《[几百个 Agent 长时间协作，系统架构是怎么设计的？](https://www.youtube.com/watch?v=fHh0y240SMw)》，YouTube，2026 年 12 月 9 日（35:21）。
* **Cursor：** *[Scaling long-running autonomous coding](https://cursor.com/blog/scaling-agents)*（浏览器实验与 Planner/Worker/Judge 分层结构）。
* **Anthropic：** Nicholas Carlini，*[Building a C compiler with a team of parallel Claudes](https://www.anthropic.com/engineering/building-c-compiler)*；*[How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)*。
* **OpenAI：** *[Harness engineering: leveraging Codex in an agent-first world](https://openai.com/index/harness-engineering/)*。
* **Google XLA：** *[XLA from the Trenches: Correctness on TPU Workloads at Scale](https://arxiv.org/abs/2611.00624)*（arXiv:2611.00624）。
* **Andrej Karpathy：** GitHub 仓库 [karpathy/autoresearch](https://github.com/karpathy/autoresearch)。

</div>

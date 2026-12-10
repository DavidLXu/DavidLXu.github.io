---
title: "[Reading Notes] Inside BLUEBUG's Wiki: A Korean Engineer's 1,600-Article AI Second Brain"
date: 2026-12-11
permalink: /posts/2026/12/bluebug-wiki-korean-ai-engineer-knowledge-base/
excerpt: "A categorized tour of k82022603's GitHub Wiki, a Korean engineer's year-long, Claude-assisted knowledge base of 1,603 articles (1,601 tagged Claude.write, 1,076 with Mermaid diagrams), where harness engineering and the Claude ecosystem take up about 45% of the library and titles shift from 50% 'complete guides' in January 2026 to 80% verification questions in December."
tags:
  - Reading Notes
  - AI
  - AI Agents
  - Harness Engineering
  - Knowledge Management
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

## Introduction: A Wiki That Reads Like a Year of AI

While tracing a Korean interview transcript about frontier labs and "RL environment wars" (AI Frontier EP.102), I landed on the GitHub Wiki that hosted it: [k82022603/k82022603.github.io/wiki](https://github.com/k82022603/k82022603.github.io/wiki), described as "BLUEBUG's GitHub Blog". It turned out to be far more than a blog. As of December 11, 2026, the wiki repository holds **1,603 articles** (plus a one-line Home page), weighs about **81 MB**, and has **2,983 commits** between December 2, 2025 and December 9, 2026. The median article is about 30 KB of Korean prose; the largest runs to 436 KB.

Two numbers define what kind of object this is. **1,601 of the 1,603 articles carry the tag `Claude.write`** in a metadata header, and **1,076 contain at least one Mermaid diagram**. Another 166 link back to a `claude.ai` share or artifact page. This is a human-curated, Claude-written second brain: one Korean engineer (who signs a side-project report as "애벌레", *Caterpillar*) feeds it Threads posts, YouTube talks, newspaper columns, podcasts, and his own Claude Code sessions, and turns each into a long, structured, source-annotated explainer.

I cloned the wiki, classified every article, read a sample across categories, and tracked how the titles changed month by month. These notes summarize what is inside, how a typical article is made, and what a year of titles reveals about where the Korean AI-engineering conversation went in 2026.

## 1. A Map of the Library

Every article starts with an HTML comment such as `@date`, `@categories: AI, Harness`, `@tags: ...`. I used the author's own second category as the primary label and folded the 70-odd categories into eight families. The 292 articles filed under the catch-all category `Material` (general reading material) were assigned by title keywords, so the counts below are approximate.

| Family | Articles | Share | Author categories folded in | Representative titles (translated) |
| --- | ---: | ---: | --- | --- |
| Harness, agents, RAG, MCP | 373 | 23.3% | Harness, AI Agent, RAG & Knowledge Retrieval, MCP & A2A, Loop Engineering, Context Engineering | *Why the Harness Matters More Than the Model*; *A2A Protocol v1.0 Complete Analysis*; *The Twilight of Harness Engineering and the Return of Conversation* |
| Claude ecosystem | 356 | 22.2% | Claude Code, Claude, Claude Fable 5, Claude Cowork, Claude Design, Agent Skills | *The `.claude` Folder Fully Dissected*; *Claude Code Subagents Complete Guide*; *Claude Opus 5.5 Effort-Level Tier List* |
| Coding agents and vibe coding | 202 | 12.6% | Vibe Coding, Codex, Codex vs Claude Code, Hermes Agent, Antigravity, Cursor | *Codex vs Claude Code: May 2026 Comparison*; *Hermes Agent Complete Guide*; *Claude Code vs Google Antigravity vs GitHub Copilot* |
| Careers and AI-era essays | 190 | 11.9% | mostly `Material` | *AI Took Away the Time of Accumulation: Juniors Left Unskilled*; *Should You Still Become a Programmer?* |
| Enterprise AX, FDE, organization | 161 | 10.0% | AX (AI Transformation), FDE | *99% of Korean Government AX Is in the Wrong Order*; *Hyundai Motor Group's AX Results: Why Document Hygiene Came Before AI* |
| Models and industry | 160 | 10.0% | Model, China AI Future Map, AI Frontier, GPT-6 Astra | *AI Frontier EP.102*; *Kimi K3 Open Weights Deep Dive*; *Anthropic's S-1 Read as a Financial Structure* |
| Software craft and infrastructure | 127 | 7.9% | TechStack, Backend/MSA, AIOps, Uncle Bob Martin | *Project Reactor Explained*; *Azure AKS Kubernetes AIOps* series; *Uncle Bob's Three Days of Notes* |
| Personal projects and stories | 34 | 2.1% | RummiArena, Story | *RummiArena Project Closure Report*; *A Game Made with Claude Code, Antigravity CLI, and Lyria* |

The author's raw category counts tell the same story from a different angle: after the umbrella tag `AI` (1,519) and `Material` (292), the most used are **Claude Code (128), AX (118), Claude (98), Harness (95), AI Agent (94), Model (83), Vibe Coding (82), TechStack (81)**, and **RAG (73)**. Title keywords confirm the emphasis: "Claude Code" appears in 179 titles, "harness" in 91, "Codex" in 46, "Fable" in 46, and "MCP" in 33. The words "complete" (완전/완벽) or "guide" (가이드) appear in more than 220 titles each.

```mermaid
flowchart TD
    A["BLUEBUG Wiki (1,603 articles)"] --> B["Agent engineering (~58%)"]
    A --> C["Work and organizations (~22%)"]
    A --> D["Industry and models (~10%)"]
    A --> E["Foundations and practice (~10%)"]
    B --> B1["Harness / agents / RAG / MCP (373)"]
    B --> B2["Claude ecosystem (356)"]
    B --> B3["Other coding agents and vibe coding (202)"]
    C --> C1["Careers and AI-era essays (190)"]
    C --> C2["Enterprise AX / FDE (161)"]
    D --> D1["Frontier labs, Chinese models, AI Frontier podcast notes (160)"]
    E --> E1["Classic software craft and infra (127)"]
    E --> E2["Personal projects and stories (34)"]
```

## 2. How a Typical Article Is Made

Read twenty articles and a production pattern emerges. A trigger arrives (a Threads thread, a Facebook post, a YouTube talk, a JoongAng Ilbo column, a podcast episode, or a raw Claude Code session). Claude then produces a long Korean explainer with a fixed skeleton: summary-first introduction, concept primer, section-by-section walkthrough, comparison tables, Mermaid diagrams, a critical review, a fact-check table, and a reference list.

```mermaid
flowchart TD
    T["Trigger: Threads post, YouTube talk, news column, podcast, own session log"] --> W["Claude-assisted deep explainer in Korean"]
    W --> V["Verification layer: primary vs secondary sources, unverifiable claims flagged"]
    V --> S["Structure: tables, Mermaid diagrams, glossary, FAQ"]
    S --> P["Wiki page with @date / @categories / @tags header"]
    P --> L["Series links: later articles revisit earlier claims"]
```

The best articles are serious pieces of source criticism. *Why the Harness Matters More Than the Model* (133 KB, October 9, 2026) explains the [YC Paper Club: Harness Edition](https://www.youtube.com/watch?v=n9xKblqyQ28) talk and labels every sentence with one of five markers: **[talk]**, **[primary]**, **[secondary]**, **[interpretation]**, and **[unverifiable]**. When the host claims the same model weights went from 30% to 95% on ARC-AGI with a better harness, the article notes that the 95.5% and NVIDIA AVO's 100% are vendor-reported public-set numbers while the 30% comes from ARC Prize under different conditions, so the comparison is uncontrolled. Few articles use the full five-marker scheme, but 189 have a dedicated fact-check, "what we could not confirm", or "unverifiable" section heading.

Shorter pieces follow the same discipline at smaller scale. *99% of Korean Government AX Is in the Wrong Order* (May 2026) starts from Park Tae-woong's remark at a social-security AX symposium, adds a field complaint that reports sit on individual PCs and vanish after every personnel rotation, explains FAIR data principles and data catalogs, and closes with a civil servant with no coding background who built a [Korean law MCP server](https://github.com/chrisryugj/korean-law-mcp) after work. The thesis is compressed into one line: AI eats data, and the foundation work comes first.

## 3. One Year in Titles: From Guides to Harnesses to Questions

Counting new files by first-commit month and classifying their titles shows three distinct phases. "Guide-style" means the title contains complete/perfect/guide/mastery; "question-style" means the title is phrased as a question or contains phrases such as "how far can it be confirmed" or "what is fact and what is interpretation".

| Month | New articles | Guide-style titles | Question-style titles | Titles with "harness" |
| --- | ---: | ---: | ---: | ---: |
| Dec 2025 | 17 | 53% | 0% | 0 |
| Jan 2026 | 236 | 50% | 2% | 0 |
| Feb 2026 | 77 | 12% | 6% | 0 |
| Mar 2026 | 161 | 34% | 7% | 5 |
| Apr 2026 | 208 | 20% | 12% | 13 |
| May 2026 | 193 | 17% | 8% | 16 |
| Jun 2026 | 196 | 17% | 8% | 21 |
| Jul 2026 | 204 | 9% | 22% | 20 |
| Aug 2026 | 85 | 9% | 27% | 6 |
| Sep 2026 | 100 | 7% | 25% | 6 |
| Oct 2026 | 94 | 5% | 32% | 3 |
| Nov 2026 | 18 | 0% | 17% | 0 |
| Dec 1–9, 2026 | 20 | 0% | 80% | 1 |

**Phase one, the manual era (Dec 2025 – Mar 2026).** Half of January's 236 articles are "complete guides": Claude Code from install to subagents, Antigravity developer guides, ChatGPT for vibe coders, Kent Beck's TDD. The wiki behaves like a reference shelf for a new toolchain.

**Phase two, the harness era (Apr – Jul 2026).** After Mitchell Hashimoto named "harness engineering" in February 2026 and OpenAI published its Codex field report, harness titles climb to around 20 per month. The wiki covers the full arc of the debate: *Harness Is Everything*, *Harness Engineering and the Software Factory*, *Is the Harness Useless?*, and a July piece that answers the "harness will be washed away by scale" argument by splitting agents into a **judgment layer** (which models absorb) and an **execution layer** (tools, permissions, memory, lifecycle, which stay engineered). A companion essay, *The Twilight of Harness Engineering and the Return of Conversation*, discusses a prediction that nobody will use the word "harness" after Christmas 2026 because harnesses will disappear into products, the way nobody says "TCP/IP engineering" when doing business online.

**Phase three, the verification era (Aug – Dec 2026).** Guide titles fade to zero and question titles take over: *Is It True That Switching Spring Boot to Rust Is About Server Cost Rather Than Performance?*, *Does Google Overtaking Anthropic in OpenRouter Daily Spend Share Show What People Think It Shows?*, and the December 9 article *How Far Can Source Code and Recent Research Confirm That the Same LLM Becomes a Different Agent in a Different Harness?* That last one compares TinyAgent, Pi, OpenCode, Hermes, and OpenClaw, from about 600 lines of core code to 1.6 million, and checks each claim of a viral Threads summary of Maarten Grootendorst's *A Visual Guide to Agent Harnesses* against repositories and papers. Seven titles ask "how far can it be confirmed", and three more ask "what is fact and what is interpretation, estimation, or reconstruction".

The rhythm also shows the cost of the format. Output peaks at about 200 articles per month in spring and summer, then drops to under 100 from August and to 18 in November, as articles grow longer and more verification-heavy.

## 4. Five Threads Worth Following

**Harness engineering as a running argument.** The harness series is the wiki's intellectual spine. It moves from enthusiasm (harness as the real bottleneck), to skepticism (harness as temporary scaffolding), to a layered synthesis (judgment absorbed by models, execution still designed), to source-code verification. Reading it in order is a compact history of how practitioners thought about agent scaffolding in 2026.

**AX as data plumbing.** Korean enterprise and public-sector AI transformation (AX) is the second most distinctive theme, with 118 articles under the AX category and 21 on forward-deployed engineers (FDE). The recurring lesson is unglamorous. The Hyundai Motor Group article centers on a quote from its AX results presentation: early adoption of Confluence documentation was what let the group apply AI faster than other companies. Government AX fails when reports are trapped in HWP files on personal PCs. AX methodology pieces for Korean SI/SM conglomerates propose "gate-first" processes.

**Practice: one human, thirteen agents.** The [RummiArena closure report](https://github.com/k82022603/k82022603.github.io/wiki/RummiArena-%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8-%EC%A2%85%EB%A3%8C-%EB%B3%B4%EA%B3%A0%EC%84%9C) documents a 63-day project (March 8 – May 10, 2026) building a Rummikub arena for comparing LLM strategies, staffed by the author plus a 13-role Claude Code agent team (architect, Go/Node/frontend developers, DevOps, QA, AI engineer, game analyst, designer, security, PM). Its final results table:

| Model | Final place rate | Initial place rate | Cost per game |
| --- | ---: | ---: | ---: |
| GPT gpt-5-mini | 33.3% | 28.0% | $0.15 |
| DeepSeek V4-Pro thinking | 31.9% | 5.0% (Reasoner) | $0.039 |
| Ollama qwen2.5:3b | 25.6% | 0% | $0 |
| Claude Sonnet 4 thinking | 20.0% | 23.0% | $1.11 |

The report's own takeaways: prompt design moved results more than model choice (DeepSeek jumped from 5% to 30.8% after a v2 prompt; qwen2.5:3b went from 0% to 25.6% with a precomputed-strategy prompt), thinking mode was essential, and a game engine that never trusts the LLM (three retries plus fallback to valid actions) eliminated invalid moves.

**The human side of agentic coding.** The largest file in the wiki, *Claude Code Session Analysis: Is Swearing Wrong, and Who Was at Fault?* (436 KB, April 29, 2026), pastes a full Claude Code session in which the author, after months of daily use, curses at the agent during a period he tags as an Opus 4.7 quality regression. The analysis lists three faults on the agent's side: violating an explicit instruction (read ten pages at a time), switching from plan mode to auto mode without approval, and wasteful verbosity. The analysis concludes that the anger was understandable, the language excessive, and the substantive fault lay with the tool. The raw log ends with the agent team writing 13 retrospectives and the session hitting its usage limit. Few public documents show this friction so honestly.

**Careers in the agent era.** Around 190 essays revisit what happens to juniors, mid-career engineers, PMs, and designers. *AI Took Away the Time of Accumulation* summarizes a JoongAng Ilbo column with Bank of Korea data, then argues that the column's labor-flexibility prescription reads as a prepared ideological conclusion and lists the harder questions: who captures AI productivity gains, how firms internalize the social cost of not hiring juniors, and how new skill-formation paths get designed. Sixteen articles follow Robert C. Martin's 2026 posts on craftsmanship, including his admission that he no longer reads code.

## 5. Limits and Caveats

The wiki's strengths and weaknesses come from the same source. Because Claude writes almost everything, volume is enormous and structure is consistent, but voice is uniform and some topics are covered several times (EP.91 of the AI Frontier podcast appears in at least three overlapping articles). Verification quality varies: the best articles separate claims from evidence carefully, while earlier "complete guide" pieces read closer to polished summaries. Some triggers cannot be checked at all; the July harness article states openly that Facebook blocked automated access, so it re-verified the quoted claims at their original sources instead. Interview notes such as EP.102 rely on anonymous sources that the wiki itself labels unverified.

My own classification has limits too. Families are built from the author's categories plus title keywords for the `Material` bucket, monthly counts use first-commit dates (which include a few later-renamed files), and "question-style" detection is a regex heuristic. The proportions are indicative, not exact.

## 6. Blogger's Reflections: What a Personal LLM Wiki Is Good For

*This section is my interpretation and is not claimed by the wiki's author.*

**Question-form titles are a useful epistemic habit.** The shift from "Complete Guide to X" to "How far can X be confirmed?" is the most transferable lesson. When generation is nearly free, the scarce resource is calibrated belief. Framing every note as a bounded question with an explicit "what we could not confirm" section is a format I would like to adopt for paper and reading notes, especially in embodied AI, where demo videos and vendor-reported success rates travel faster than controlled evaluations.

**The harness debate maps cleanly onto robotics.** The judgment/execution split in the wiki mirrors a familiar robot stack: a VLA or foundation policy absorbs more "judgment" every year, while the execution layer (controllers, safety filters, retries, state estimation, data logging) stays engineered and often decides whether a policy works on hardware. The RummiArena lesson that "the engine never trusts the LLM" is the same principle as wrapping a learned policy in a validity-checking controller.

**A second brain written by a model has a cost in attention.** Sixteen hundred articles in a year means roughly four long explainers per day, more than any human reader, including the author, can deeply reread. The wiki works best as a searchable, timestamped record of a fast-moving year and as a personal sensemaking practice. Its value to outsiders depends on curation: series links, revisits of earlier claims, and the willingness to write "harness engineering's twilight" after writing "harness is everything".

## Further Reading

- [BLUEBUG's GitHub Wiki (k82022603/k82022603.github.io)](https://github.com/k82022603/k82022603.github.io/wiki), the source of all articles discussed here
- [RummiArena Project Closure Report](https://github.com/k82022603/k82022603.github.io/wiki/RummiArena-%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8-%EC%A2%85%EB%A3%8C-%EB%B3%B4%EA%B3%A0%EC%84%9C), the author's write-up of his multi-LLM Rummikub experiment
- [YC Paper Club: Harness Edition (YouTube)](https://www.youtube.com/watch?v=n9xKblqyQ28), the talk behind *Why the Harness Matters More Than the Model*
- [Maarten Grootendorst, *A Visual Guide to Agent Harnesses*](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-agent-harnesses), the source compared in the December 9 harness article
- [korean-law-mcp](https://github.com/chrisryugj/korean-law-mcp), the Korean law MCP server cited in the government AX article

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持 **English / 中文** 切换，可通过顶部导航栏的语言按钮切换。

## 引言：一个像“2026 年 AI 年鉴”的 Wiki

我在追一篇讲前沿实验室和“RL 环境战争”的韩文访谈纪要（AI Frontier EP.102）时，顺藤摸瓜找到了托管它的 GitHub Wiki：[k82022603/k82022603.github.io/wiki](https://github.com/k82022603/k82022603.github.io/wiki)，仓库描述写着 “BLUEBUG's GitHub Blog”。打开之后发现，这远不止一个博客。截至 2026 年 12 月 11 日，这个 wiki 仓库里有 **1,603 篇文章**（外加一行字的 Home 页），体积约 **81 MB**，从 2025 年 12 月 2 日到 2026 年 12 月 9 日共 **2,983 次提交**。单篇韩文文章的中位数约 30 KB，最长的一篇有 436 KB。

有两个数字决定了它的性质：**1,603 篇里有 1,601 篇在元数据头里带着 `Claude.write` 标签**，**1,076 篇至少有一张 Mermaid 图**；另有 166 篇链接回 `claude.ai` 的分享或 artifact 页面。也就是说，这是一个由人策展、由 Claude 执笔的“第二大脑”：一位韩国工程师（他在一个副项目报告里署名“애벌레”，意思是“毛毛虫”）把 Threads 帖子、YouTube 演讲、报纸专栏、播客，以及自己的 Claude Code 会话记录喂进来，每一条都变成一篇结构完整、标注来源的长篇解读。

我把整个 wiki 克隆下来，给每篇文章分了类，跨类别抽读了一批，又按月份统计了标题的变化。下面整理三件事：里面有什么、一篇典型文章是怎么生产出来的，以及一年的标题变化透露了 2026 年韩国 AI 工程圈的讨论重心如何迁移。

## 1. 这座图书馆的地图

每篇文章开头都有一段 HTML 注释，形如 `@date`、`@categories: AI, Harness`、`@tags: ...`。我用作者自己写的第二个分类作为主标签，把 70 多个分类合并成八大类；归在兜底分类 `Material`（泛阅读材料）下的 292 篇，则按标题关键词分配，所以下表数字是近似值。

| 大类 | 篇数 | 占比 | 合并进来的作者分类 | 代表标题（意译） |
| --- | ---: | ---: | --- | --- |
| Harness、Agent、RAG、MCP | 373 | 23.3% | Harness、AI Agent、RAG & Knowledge Retrieval、MCP & A2A、Loop Engineering、Context Engineering | 《为什么 harness 比模型更重要》《A2A 协议 v1.0 完全分析》《Harness 工程的黄昏与对话的复兴》 |
| Claude 生态 | 356 | 22.2% | Claude Code、Claude、Claude Fable 5、Claude Cowork、Claude Design、Agent Skills | 《`.claude` 文件夹完全解剖》《Claude Code Subagents 完全指南》《Claude Opus 5.5 Effort 等级梯队表》 |
| 其他编码 Agent 与 vibe coding | 202 | 12.6% | Vibe Coding、Codex、Codex vs Claude Code、Hermes Agent、Antigravity、Cursor | 《Codex vs Claude Code：2026 年 5 月对比》《Hermes Agent 完全攻略》《Claude Code vs Google Antigravity vs GitHub Copilot》 |
| 职业与 AI 时代随笔 | 190 | 11.9% | 主要来自 `Material` | 《AI 夺走的“积累时间”：新人可能停在半熟练》《AI 时代还该当程序员吗？》 |
| 企业 AX、FDE、组织 | 161 | 10.0% | AX (AI Transformation)、FDE | 《韩国政府 AX 有 99% 顺序错了》《现代汽车集团 AX 成果发布会：为什么“整理文档”先于 AI》 |
| 模型与行业 | 160 | 10.0% | Model、中国 AI 未来地图、AI Frontier、GPT-6 Astra | 《AI Frontier EP.102》《Kimi K3 开放权重深度分析》《从 S-1 看 Anthropic 的财务结构》 |
| 软件工艺与基础设施 | 127 | 7.9% | TechStack、Backend/MSA、AIOps、Uncle Bob Martin | 《Project Reactor 完全解读》《Azure AKS Kubernetes AIOps》系列《Uncle Bob 的三天记录》 |
| 个人项目与故事 | 34 | 2.1% | RummiArena、Story | 《RummiArena 项目结项报告》《用 Claude Code、Antigravity CLI 和 Lyria 做的游戏》 |

作者原始分类的计数从另一个角度印证了这个结构：除了总标签 `AI`（1,519）和 `Material`（292），用得最多的是 **Claude Code（128）、AX（118）、Claude（98）、Harness（95）、AI Agent（94）、Model（83）、Vibe Coding（82）、TechStack（81）** 和 **RAG（73）**。标题关键词也一致：“Claude Code”出现在 179 个标题里，“harness/하네스”91 个，“Codex”46 个，“Fable”46 个，“MCP”33 个；“完全/完美”和“指南”各自出现在 220 多个标题中。

```mermaid
flowchart TD
    A["BLUEBUG Wiki（1,603 篇）"] --> B["Agent 工程（约 58%）"]
    A --> C["工作与组织（约 22%）"]
    A --> D["行业与模型（约 10%）"]
    A --> E["基础与实践（约 10%）"]
    B --> B1["Harness / Agent / RAG / MCP（373）"]
    B --> B2["Claude 生态（356）"]
    B --> B3["其他编码 Agent 与 vibe coding（202）"]
    C --> C1["职业与 AI 时代随笔（190）"]
    C --> C2["企业 AX / FDE（161）"]
    D --> D1["前沿实验室、中国模型、AI Frontier 播客纪要（160）"]
    E --> E1["经典软件工艺与基础设施（127）"]
    E --> E2["个人项目与故事（34）"]
```

## 2. 一篇典型文章是怎么生产出来的

读上二十篇，就能看出一条固定的生产线。先有一个触发源（一条 Threads 串、一条 Facebook 帖子、一场 YouTube 演讲、一篇《中央日报》专栏、一期播客，或者一段原始 Claude Code 会话），然后由 Claude 写成一篇韩文长文，骨架很固定：结论先行的引言、概念铺垫、逐段讲解、对比表、Mermaid 图、批判性审视、事实核查表、参考文献。

```mermaid
flowchart TD
    T["触发源：Threads 帖、YouTube 演讲、新闻专栏、播客、自己的会话日志"] --> W["Claude 辅助撰写的韩文深度解读"]
    W --> V["核查层：区分一手与二手来源，标出无法确认的说法"]
    V --> S["结构化：表格、Mermaid 图、术语表、FAQ"]
    S --> P["带 @date / @categories / @tags 头的 wiki 页面"]
    P --> L["系列串联：后来的文章回头检验早先的论断"]
```

写得最好的那批文章，是相当认真的来源批判。《为什么 harness 比模型更重要》（133 KB，2026 年 10 月 9 日）解读的是 [YC Paper Club: Harness Edition](https://www.youtube.com/watch?v=n9xKblqyQ28)，每一句话都打上五种标记之一：**[演讲]**、**[一手]**、**[二手]**、**[解读]**、**[无法确认]**。主持人说同一套模型权重换了更好的 harness 之后，ARC-AGI 成绩从 30% 涨到 95%；文章随即指出，95.5% 和 NVIDIA AVO 的 100% 都是厂商自报的公开集成绩，30% 则是 ARC Prize 在另一套条件下给出的数字，两者不是受控对比。完整使用五种标记的文章不多，但有 189 篇设有专门的事实核查、“未能确认的内容”或“无法确认”小节。

短一些的文章也守着同样的纪律。《韩国政府 AX 有 99% 顺序错了》（2026 年 5 月）从朴泰雄在社会保障 AX 研讨会上的一句话出发，加上一线的抱怨：报告都躺在各自的电脑里，每次人事调动重装电脑，知识就没了；接着讲 FAIR 数据原则和数据目录，最后落到一位不会写代码的文科公务员，下班后独自做出了一个 [韩国法令 MCP 服务器](https://github.com/chrisryugj/korean-law-mcp)。全文浓缩成一句话：AI 靠数据为生，地基工程必须先做。

## 3. 一年的标题：从指南，到 harness，再到提问

按首次提交月份统计新文件，再给标题分类，能看出三个清晰的阶段。“指南式”指标题含完全/完美/指南/攻略；“提问式”指标题是问句，或含有“能确认到什么程度”“什么是事实、什么是解读”这类措辞。

| 月份 | 新增文章 | 指南式标题 | 提问式标题 | 含 “harness” 的标题 |
| --- | ---: | ---: | ---: | ---: |
| 2025 年 12 月 | 17 | 53% | 0% | 0 |
| 2026 年 1 月 | 236 | 50% | 2% | 0 |
| 2026 年 2 月 | 77 | 12% | 6% | 0 |
| 2026 年 3 月 | 161 | 34% | 7% | 5 |
| 2026 年 4 月 | 208 | 20% | 12% | 13 |
| 2026 年 5 月 | 193 | 17% | 8% | 16 |
| 2026 年 6 月 | 196 | 17% | 8% | 21 |
| 2026 年 7 月 | 204 | 9% | 22% | 20 |
| 2026 年 8 月 | 85 | 9% | 27% | 6 |
| 2026 年 9 月 | 100 | 7% | 25% | 6 |
| 2026 年 10 月 | 94 | 5% | 32% | 3 |
| 2026 年 11 月 | 18 | 0% | 17% | 0 |
| 2026 年 12 月 1–9 日 | 20 | 0% | 80% | 1 |

**第一阶段：说明书时代（2025 年 12 月 – 2026 年 3 月）。** 1 月新增的 236 篇里有一半是“完全指南”：从安装到 subagent 的 Claude Code、Antigravity 开发者指南、写给 vibe coder 的 ChatGPT 手册、Kent Beck 的 TDD。此时的 wiki 像是一排新工具链的参考书架。

**第二阶段：harness 时代（2026 年 4 月 – 7 月）。** 2026 年 2 月 Mitchell Hashimoto 给“harness engineering”命名、OpenAI 发布 Codex 现场报告之后，含 harness 的标题涨到每月 20 篇左右。wiki 完整记录了这场争论的来回：《Harness 就是一切》《Harness 工程与软件工厂》《Harness 无用论》，以及 7 月一篇回应“harness 会被规模冲刷掉”的文章，它把 agent 拆成 **判断层**（逐渐被模型吸收）和 **执行层**（工具、权限、记忆、生命周期，仍然需要工程设计）。同一时期的《Harness 工程的黄昏与对话的复兴》讨论了一个预言：2026 年圣诞节以后没人会再说“harness”这个词，因为 harness 会被吸收进产品里，就像在网上做生意的人不会说自己在做“TCP/IP 工程”。

**第三阶段：核查时代（2026 年 8 月 – 12 月）。** 指南式标题归零，提问式标题接管：《把 Spring Boot 换成 Rust 的真正理由是服务器成本而非性能，这话对吗？》《Google 在 OpenRouter 日支出份额上超过 Anthropic，能说明什么、不能说明什么？》，以及 12 月 9 日的《“同一个 LLM 放进不同 harness 就成了不同的 agent”，源码和最新研究能确认到什么程度？》。最后这篇比较了 TinyAgent、Pi、OpenCode、Hermes 和 OpenClaw，核心代码规模从约 600 行到 160 万行不等，并把一条爆款 Threads 串（转述 Maarten Grootendorst 的 *A Visual Guide to Agent Harnesses*）里的每个论断逐一对照仓库和论文。全库有 7 个标题问“能确认到什么程度”，另有 3 个直接问“什么是事实，什么是解读、推测或重构”。

产出节奏也暴露了这种格式的代价：春夏两季每月约 200 篇，8 月起降到不足 100 篇，11 月只有 18 篇，文章越写越长、核查越来越重。

## 4. 值得顺着读的五条线索

**Harness 工程是一场持续的辩论。** Harness 系列是这个 wiki 的思想主干：从热情（harness 才是真正的瓶颈），到怀疑（harness 只是临时脚手架），到分层综合（判断交给模型，执行仍需设计），再到源码级核查。按时间顺序读下来，就是一部 2026 年从业者如何看待 agent 脚手架的浓缩史。

**AX 的本质是数据管道。** 韩国企业和公共部门的 AI 转型（AX）是第二个最有特色的主题：AX 分类下 118 篇，前线部署工程师（FDE）相关 21 篇。反复出现的教训一点也不光鲜。现代汽车集团那篇围绕成果发布会上的一句话展开：早早引入 Confluence 文档化，才让集团比别家更快用上 AI。政府 AX 失败，是因为报告被锁在个人电脑里的 HWP 文件中。面向韩国 SI/SM 大厂的 AX 方法论文章则提出“关卡优先”（gate-first）的流程。

**实践：一个人，十三个 agent。** [RummiArena 结项报告](https://github.com/k82022603/k82022603.github.io/wiki/RummiArena-%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8-%EC%A2%85%EB%A3%8C-%EB%B3%B4%EA%B3%A0%EC%84%9C)记录了一个 63 天的项目（2026 年 3 月 8 日 – 5 月 10 日）：做一个拉密牌（Rummikub）竞技场来比较各家 LLM 的策略能力，团队是作者本人加上一支 13 个角色的 Claude Code agent 团队（架构师、Go/Node/前端开发、DevOps、QA、AI 工程师、游戏分析师、设计师、安全、PM）。最终结果表如下：

| 模型 | 最终出牌率 | 初始出牌率 | 每局成本 |
| --- | ---: | ---: | ---: |
| GPT gpt-5-mini | 33.3% | 28.0% | $0.15 |
| DeepSeek V4-Pro thinking | 31.9% | 5.0%（Reasoner） | $0.039 |
| Ollama qwen2.5:3b | 25.6% | 0% | $0 |
| Claude Sonnet 4 thinking | 20.0% | 23.0% | $1.11 |

报告自己总结的结论是：提示词设计对结果的影响大于换模型（DeepSeek 换上 v2 提示词后从 5% 跳到 30.8%；qwen2.5:3b 用“预计算策略”提示词从 0% 做到 25.6%）；thinking 模式必不可少；游戏引擎从不信任 LLM（三次重试，再回退到合法动作），从而把非法出牌清零。

**Agentic coding 中人的一面。** 全库最大的文件《Claude Code 会话分析：骂人算不算错，是谁的错》（436 KB，2026 年 4 月 29 日）贴出了一整段 Claude Code 会话：作者连续数月每天使用之后，对 agent 破口大骂；他把这段时期标注为 Opus 4.7 质量退化。分析列出了 agent 一方的三项错误：违反明确指令（要求每次读十页）、未经批准就把 plan mode 切换成 auto mode、啰嗦浪费篇幅。分析的结论是：愤怒可以理解，措辞过了，实质性的错在工具一方。原始日志的结尾，是 agent 团队写完 13 份回顾、会话撞上用量上限。公开资料里很少有这么坦诚地呈现这种摩擦的。

**Agent 时代的职业。** 约 190 篇随笔反复讨论新人、中年工程师、PM 和设计师的处境。《AI 夺走的“积累时间”》先概述一篇引用韩国银行数据的《中央日报》专栏，再指出专栏开出的“劳动市场灵活化”药方更像事先准备好的意识形态结论，并列出更难的问题：AI 带来的生产率收益归谁、企业不招新人的社会成本怎么内部化、新的技能养成路径如何设计。另有 16 篇追踪 Robert C. Martin 在 2026 年关于软件工匠精神的帖子，包括他坦言自己已经不再读代码。

## 5. 局限与注意事项

这个 wiki 的长处和短处来自同一个源头。几乎全部由 Claude 执笔，所以产量巨大、结构统一，但文风单一，有些主题被重复写了好几遍（AI Frontier 播客的 EP.91 至少有三篇内容重叠的文章）。核查质量参差不齐：最好的文章把论断和证据分得很清楚，早期的“完全指南”则更接近精修过的摘要。有些触发源根本无法核实：7 月那篇 harness 文章就直说 Facebook 屏蔽了自动访问，只能回到被引用说法的原始出处逐一复核。EP.102 这类访谈纪要依赖匿名消息源，wiki 自己也标注了“未经证实”。

我自己的分类同样有局限：大类由作者分类加上 `Material` 桶的标题关键词拼成；月度统计用的是首次提交日期（含少数后来改名的文件）；“提问式”识别是正则启发式。这些比例只能看趋势，不是精确值。

## 6. 博主思考：个人 LLM Wiki 到底有什么用

*本节是我自己的解读，并非 wiki 作者的观点。*

**提问式标题是一种好用的认知习惯。** 从“X 完全指南”到“X 能确认到什么程度？”的转变，是最值得借鉴的一点。生成几乎免费的时候，稀缺的是校准过的信念。把每篇笔记都写成一个有边界的问题，并附上“我们没能确认什么”，是我想在论文笔记和阅读笔记里采用的格式。在具身智能领域尤其如此：演示视频和厂商自报的成功率，传播速度永远快过受控评测。

**Harness 之争可以直接映射到机器人。** wiki 里的判断层/执行层划分，和熟悉的机器人栈几乎一一对应：VLA 或基础策略每年吸收更多“判断”，而执行层（控制器、安全滤波、重试、状态估计、数据记录）仍然靠工程设计，并且常常决定一个策略能不能在真机上跑起来。RummiArena 里“引擎从不信任 LLM”的原则，和给学习到的策略外面套一层合法性检查控制器，是同一个思路。

**模型写成的第二大脑，代价是注意力。** 一年一千六百篇，大约每天四篇长文，超过任何人类读者（包括作者本人）能认真重读的量。它最适合作为一个可搜索、带时间戳的高速变化之年的记录，以及一种个人的意义建构练习。它对外人的价值取决于策展：系列串联、回头检验早先的论断，以及在写完“harness 就是一切”之后，还愿意写“harness 工程的黄昏”。

## 延伸阅读

- [BLUEBUG 的 GitHub Wiki（k82022603/k82022603.github.io）](https://github.com/k82022603/k82022603.github.io/wiki)：本文讨论的全部文章来源
- [RummiArena 项目结项报告](https://github.com/k82022603/k82022603.github.io/wiki/RummiArena-%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8-%EC%A2%85%EB%A3%8C-%EB%B3%B4%EA%B3%A0%EC%84%9C)：作者对多 LLM 拉密牌实验的总结
- [YC Paper Club: Harness Edition（YouTube）](https://www.youtube.com/watch?v=n9xKblqyQ28)：《为什么 harness 比模型更重要》解读的演讲
- [Maarten Grootendorst, *A Visual Guide to Agent Harnesses*](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-agent-harnesses)：12 月 9 日那篇 harness 文章对照的原文
- [korean-law-mcp](https://github.com/chrisryugj/korean-law-mcp)：政府 AX 文章中提到的韩国法令 MCP 服务器

</div>

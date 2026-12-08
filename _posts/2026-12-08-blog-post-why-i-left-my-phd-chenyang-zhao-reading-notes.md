---
title: "[Reading Notes] Why I Left My PhD: Internal Evaluation, Academic Breakdown, and Engineering Rigor"
date: 2026-12-08
permalink: /posts/2026/12/why-i-left-my-phd-chenyang-zhao-reading-notes/
excerpt: "Notes on Chenyang Zhao's December 2026 essay on formally withdrawing from his UCLA CS PhD after 15 months, tracing his shift from external validation to an internal evaluation standard, diagnosing AI peer-review breakdown, and arguing why writing papers still matters as an engineering discipline."
tags:
  - Reading Notes
  - AI
  - PhD
  - Career
  - ML Systems
  - Open Source
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

## Introduction: Closing the Student Chapter Amid the 2027 AI PhD Debate

In November 2026, Tsinghua Northern California alumni invited **Chenyang Zhao** (赵晨阳, Tsinghua CS alumnus, core contributor to [SGLang](https://github.com/sgl-project/sglang), and founding engineer at [RadixArk](https://www.radixark.com/)) to advise current students on PhD life and career planning. The timing carried quiet irony: two days before receiving the invitation, he had formally submitted his withdrawal from UCLA's Computer Science PhD program. UCLA's standard leave-of-absence cap of three quarters was expiring on December 12, 2026, and his last-ditch December 3 petition asking for an extension on work grounds—dramatizing SGLang's needs in a way he candidly laughs at in hindsight—was turned down as expected.

His personal milestone landed right in the middle of a heated X/Twitter debate sparked by incoming Cornell Tech professor [Pratyush Maini](https://pratyushmaini.github.io/)'s essay, *"Should I do a CS PhD in AI in 2027?"* Maini's upfront verdict—for most people, "probably no"—argued that treating a PhD as a stepping stone to frontier labs leads to misery: chasing employable topics, doing catch-up research, worrying constantly about getting scooped, and hunting for the first exit. Zhao's friend Jinyan Su offered the mirror-image take: right now might actually be the best era to do a PhD, since those who stay genuinely love academic inquiry.

Drawing on over two hundred CS PhD peers he knows—and his own 2023–2026 arc from applying, enrolling at UCLA, building SGLang, joining a startup, and formally withdrawing—Zhao's year-end essay (*年末总结·二：我为什么不读 PhD 了？——写给那些纠结或是即将开启 PhD 生涯的朋友*, December 2026) examines a deeper transformation. Across three turbulent years, he moved from trying to prove his worth through an external credential to establishing an internal evaluation function—and arrived at an unexpected conclusion about why academic rigor still matters once you leave campus.

## 1. The Four-Year Arc: From "Proof Problem" to Burning the Boats

Zhao's essay reads as an unusually candid postmortem of how career decisions actually unfold—less a single epiphany than a slow shift in what feels real and worth optimizing.

| Period | Milestone & Context | Shift in Mindset |
| --- | --- | --- |
| **Jan – Dec 2023** | Decides to apply for US CS PhD programs from Tsinghua CS; sends 140+ cold emails to earn a CMU summer research stint in ML software systems; submits applications in Dec 2023. | Driven by anxiety and ambition; treats a top-tier US PhD as an external "proof problem" to validate himself. |
| **Early 2024** | Receives admissions results including UCLA (Prof. Quanquan Gu, UCLA AGI Lab); considers taking a gap year ("沉淀") to reapply, then gives up the idea. | Realizes his definition of "early fame" (年少成名) meant getting a top PhD at 22—and feels permanently defeated when that narrow template breaks. |
| **Sept 2024** | Starts PhD at UCLA working on embedding retrieval and LLM Agent Tree Search; discovers SGLang's Radix Tree for KV Cache, ships his first PR adding `Alibaba-NLP/gte-Qwen2-7B-instruct` embedding support, emails Ying Sheng and Lianmin Zheng, and joins a 7-person developer group (4 of whom are now his RadixArk colleagues). | Real system speedups and hands-on open-source work revive his drive; Prof. Gu's willingness to pivot into new domains shows that changing direction never wastes prior work. |
| **Jan – Jun 2025** | Writes *《得有念想》* ("Must Have an Obsession") after a visit from friend Zhang Zhen; visits the San Francisco Bay Area for the first time; builds SGLang's RL Infra Protocol (training-to-inference weight transfer) and co-authors [SwingArena](https://arxiv.org/abs/2505.23932); interns at Amazon in June and talks over hotpot in Mountain View with mentor "Qiu Shu" (月球大叔). | Shifts priority from paper novelty to real-world impact; sees a wider arena outside campus; accepts startup risk ("at your age, whatever you do might be wrong anyway, so it doesn't matter"). |
| **Late 2025** | Interns at RadixArk for over a month and converts full-time while on leave from UCLA; records his first podcast (*《AI 实话实说》*), introduced by his full name "Chenyang Zhao" without the "student" suffix. | Begins operating as an industry builder while still holding onto student status as a psychological safety net ("buying gold in turbulent times"). |
| **Dec 2026** | Submits a final leave-extension request on Dec 3; after rejection ahead of the Dec 12 cap, formally withdraws from UCLA after 15 months of PhD enrollment. | Closes the retreat path; keeps the core habit of rigorous verification while writing papers for Voxt and [SGLang-Omni](https://github.com/sgl-project/sglang-omni). |

## 2. Escaping the "Early Fame" Trap and Building an Internal Evaluation

Borrowing Fields Medalist Wang Hong's remark, Zhao describes Tsinghua's Computer Science department as genuinely discouraging for him. Arriving with what he calls a near-negative high-school CS background, surrounded by top peers inside a blurry evaluation system, he felt simultaneous insecurity and intense greed—wanting fame, money, and great achievements while having little intrinsic interest in academic scholarship itself.

Without an internal compass, he outsourced judgment to visible templates. He admired Zhilin Yang (Tsinghua CS → CMU PhD → Moonshot AI CEO) and tried to retrace the exact same footsteps as if copying a trajectory could reproduce the outcome. What made the trap unmistakable was a double standard he spotted in himself. He deeply admired Tsinghua legend Jiayi Weng (`n+e`, later a core member of OpenAI's RL infrastructure team) even after reading Weng's blog post about getting rejected nearly everywhere despite top recommendation letters, modest GPA, and weak TOEFL scores. Yet when Zhao faced his own rough English scores and underwhelming application results, he could extend none of that grace to himself.

The root cause turned out to be an alienated fixation on **early fame (年少成名)**. Inside his narrow circle, entering a dream PhD program at 22 felt like the one valid milestone—much like the saying that an IMO gold medal belongs to teenagers, whereas winning an IOI gold medal at 38 loses its mystique. Under that rule, applying after a master's at 24 or after industry work at 27 felt like mere face-saving. Once he failed his own 22-year-old cutoff, he felt his entire life had already been sentenced to mediocrity.

Two forces pulled him out of that collapse:

- **Defiant ambition and real engineering impact:** Contributing to SGLang gave him immediate, concrete feedback—from CUDA and Triton to NCCL and ZMQ—rekindling the hunger to polish one high-leverage system deeply over years (a work style he had already noted in a September 2023 chat with his undergraduate mentor Vijay). Reading Albert Camus's *The Myth of Sisyphus* crystallized his psychological anchor: acknowledging life's finitude and absurdity, he chose to answer nihilism with an audacious, openly self-aware desire (*"I want a billion people to remember my name for a hundred years after I die"*) and a new filter: *"As long as it is impactful, why should I care whether it is novel?"*
- **An internal evaluation function:** Seeing peers from his 2024 cohort who took a gap year land offers from MIT, Princeton, and CMU in January 2025 initially reopened old scars. Over time, working across the SGLang community showed him how hollow external badges can be—plenty of core builders on top projects had ordinary résumés, while plenty of credentialed hype-chasers lacked taste. He contrasts friend Jie Fu (付杰, who spent twenty years climbing from a second-tier university to an AI top-conference outstanding paper award through diligence and taste) with prolific Twitter self-promoters chasing paper counts. Borrowing an engineering aphorism he frequently uses when critiquing Recursive Self-Improvement (RSI) work—**"We cannot optimize what we cannot evaluate"**—he concludes that people without their own evaluation standard end up letting other people's scorecards optimize their lives. Accepting that someone will always beat you in someone else's race brought genuine relief.

## 3. Structural Push Factors: Constant-Rate Promotion and "Collapse of Rites and Music"

Once the prestige filter fell away, Zhao's critique moved beyond personal psychology to two structural failures inside contemporary AI academia.

First is **constant-rate promotion (常量晋升) colliding with exponential AI timelines**. A standard academic career locks every rung to fixed time horizons: 5–6 years for a PhD, a few years as a postdoc, and 6–7 years racing toward tenure. Zhao likens it to the predictable civil-service ladders of his parents' generation—steady, yet structurally slow. In an AI landscape shifting on monthly or weekly cycles, pinning one's peak energy to a flat, fixed-slope trajectory felt impossible to justify.

Second is what Zhao—adapting the famous opening of the *Shanghai Jiao Tong University Survival Manual* (*上海交通大学生存手册*)—calls the already-completed breakdown of CS academic evaluation, summarized in Confucius's phrase **礼崩乐坏 ("the collapse of rites and music")**:

- **AI-accelerated noise on both sides:** LLMs make drafting plausible papers fast and make drafting polished-sounding reviews even faster. Automated or AI-assisted reviews excel at catching peripheral flaws—formatting inconsistencies, a missing citation, an omitted ablation—while missing the fundamental question of whether a work matters at all.
- **Volume explosion and misaligned incentives:** Submission volumes have surged far beyond any realistic expansion in qualified reviewers (Zhao jokes hyperbolically that ICLR 2026 submissions exceeded everything from the Big Bang up to 2026). Many reviewers are PhD students in the exact same sub-niche evaluating direct competitors, turning peer review into a zero-sum game.
- **Stale feedback loops:** Attending NeurIPS in December, Zhao watched talks presenting work submitted in May—conclusions that by December were already obsolete or wrong.

To explain the downstream social consequence, Zhao draws a sharp analogy to imperial China's talent-selection history:

| Selection Mechanism | Historical Prototype | Academic Parallel | Core Strength & Failure Mode |
| --- | --- | --- | --- |
| **Objective public exam** | Imperial examination (*科举*, anonymous grading on a shared rubric) | Functioning blind peer review | Gives capable outsiders without pedigree a fair shot at being seen on merit. |
| **Subjective network endorsement** | Han *Juxiaolian* (举孝廉) & Wei–Jin Nine-Rank System (*九品中正*) | Informal reputation and advisor networks | Richer signal among people who know you—Zhao candidly admits he personally benefited from trust networks—yet easily captured by pedigree and connections (*"no humble families in the upper ranks, no aristocrats in the lower ranks"*). |

When peer review falters, academia quietly slides back toward the Nine-Rank System: whose advisor is famous, which lab you belong to, and who vouches for you begin to outweigh the paper itself—the worst possible trend for talented researchers without elite pedigree.

## 4. "Life Is Immense": Stepping Off the Ship Without Romanticizing Either World

A first trip from Los Angeles to the San Francisco Bay Area in late January 2025 supplied the pull factor matching academia's push. Yet Zhao refuses to turn his exit into a simplistic anti-academia manifesto.

Invoking Giuseppe Tornatore's film *The Legend of 1900* (*海上钢琴师*), he expresses genuine respect for academic "1900s"—researchers who see the commercial noise on shore clearly and deliberately stay aboard the ship to pursue pure, unique work insulated from capital. He cites his friend Zirui Cheng, who also stumbled in the 2024 application cycle, completed a two-year master's at UIUC, and happily started a Princeton PhD in September 2026. At the same time, Zhao strips away ivory-tower illusions: academia mirrors society at large, housing true idealists alongside careerists who would jump ship for a 50% raise (echoing Marx's famous *Das Kapital* passage on capital's appetite for profit) and people who linger on campus simply to stay "king of the kids" inside a safe hierarchy.

For Zhao himself, the Scottish immigrant's refrain in *The Legend of 1900*—**"Life is immense"**—captured what he wanted. Applying Pratyush Maini's blunt litmus test (*"If you could get the job you want tomorrow, would you still do a PhD?"*, or if your target is Anthropic, joining industry to build skills is faster than waiting out a PhD), the choice became clear once RadixArk put real impact directly in front of him.

Even so, he refuses to sugarcoat the fear. Raised in Sichuan by civil-servant parents who valued linear certainty—seeing age fifty clearly from age twenty-five—dropping a PhD for an early-stage startup felt like a massive gamble. For a full year he clung to his UCLA enrollment like **"buying gold in turbulent times" (乱世买黄金)**: a hedge in case the AI boom collapsed and he wanted to retreat to ordinary life. Only when UCLA rejected his extension did he confront a deeper reality: the wave unleashed since 2023 is irreversible (*"War is over, Rambo"* does not apply here), and burning the retreat path is an unavoidable rite of passage.

## 5. "It's Not Raining Outside": Paper Writing as Self-Imposed Engineering Rigor

The essay's sharpest intellectual turn arrives near the end. Having critiqued peer review and left campus thinking he was done with papers, Zhao found himself writing papers again a year later—helping teammates write up **Voxt** and **SGLang-Omni**'s full-duplex work—and discovered an unexpected truth.

Maini observed that a paper's credential value has dropped sharply. Zhao splits the concept cleanly: **as an output or badge**, a paper is worth far less than before; **as a discipline**, it has never been more valuable.

Engineering blogs grant dangerous freedom: teams choose which scenarios to test, which baselines to include, and which charts look flattering, easily mistaking *"looks good in a demo"* for *"proven."* Writing a paper forces uncomfortable interrogation: Is the comparison truly fair? Was the competitor's baseline tuned to its best, or unintentionally handicapped? Did a glossy "I think so" paper over an unexamined gap?

Zhao illustrates this with a concrete failure from **Voxt**:

- Before drafting the paper, everyday feel, polished demos, and high team morale convinced him their system was genuinely fast.
- Aligning evaluation standards for a fair benchmark immediately exposed real weaknesses—and several clever-sounding **prefill-only** strategies invented by intuition scored **literally 0** once tested systematically.
- A blog post could easily have showcased only the flattering numbers; writing a paper forced the team to confront and report the failures honestly.

His partner once told him: **"After leaving Tsinghua, you realize it isn't raining outside."** Leaving hyper-competitive campus pressure brings immense relief—yet outside school, **nobody forces you to be rigorous**. The market tells you whether a product is useful; it rarely tells you whether your method is genuinely superior to a well-tuned baseline. Writing papers after leaving academia became Zhao's way of recruiting strict reviewers for himself—preserving the real residue of PhD training: turning **"I feel it works" into "I proved it works" (把“我觉得”变成“我证明了”)**.

His closing advice to students weighing a PhD stays refreshingly unpreachy: pair Pratyush's job-offer test with a second question—**"What are you trying to prove with a PhD, and to whom?"** External passing lines keep rising forever, so building an internal standard early matters most. If you stay for a PhD, treasure the uncomfortable questions that force rigor; if you leave, make sure you take that rigor with you. Looking back at his 15 months at UCLA, he sees zero waste: he entered hoping a PhD would prove *himself*, and left knowing how to prove *a claim*.

## 6. Blogger's Reflections: Systems Impact, Evaluation Honesty, and Research Careers

*The observations below are my own interpretation connecting Chenyang Zhao's essay to ML systems, post-training, and embodied AI/robotics research, separate from claims made in the original article.*

1. **ML systems and robotics infrastructure sit right on the sharpest edge of the academia–industry split.** When the core contribution is a living system—an inference engine, an RL weight-transfer protocol, or a real-time robot simulation and control stack—real user load and production edge cases deliver far denser signal than a six-month conference cycle. Zhao's path via SGLang mirrors a broader pattern across AI infrastructure and embodied AI: open-source artifacts adopted by real teams often teach faster and confer deeper credibility than incremental benchmark papers.
2. **The "Voxt prefill-only" lesson applies directly to embodied AI and post-training demos.** In robotics and agentic RL, cherry-picked rollout videos, tuned-down baselines, and hand-picked evaluation tasks routinely blur the line between *"it worked in a demo"* and *"the idea actually generalizes."* Treating paper-grade rigor—fair competitor tuning, ablations that kill cherished heuristics, and explicit limitations—as an internal engineering habit turns academic training into a durable multiplier inside startups and labs.
3. **Separating identity validation from intellectual training clarifies the PhD decision.** Much of the anxiety around PhD applications comes from bundling two unrelated goals: buying social proof and learning how to define open-ended problems (the exact skill Zhao credits Prof. Quanquan Gu with modeling at UCLA). Unbundling them makes both paths healthier—whether one stays five years to pursue fundamental questions or steps into industry early while keeping a strict internal benchmark.

## Further Reading

- **Primary Source:** Chenyang Zhao (赵晨阳, `@GenAI_is_real`), *年末总结·二：我为什么不读 PhD 了？——写给那些纠结或是即将开启 PhD 生涯的朋友* (December 2026, user-supplied full text; author profile on [GitHub](https://github.com/zhaochenyang20) and [personal homepage](https://zhaochenyang20.github.io/Chayenne/)).
- **SGLang & SGLang-Omni:** [sgl-project/sglang](https://github.com/sgl-project/sglang) and [sgl-project/sglang-omni](https://github.com/sgl-project/sglang-omni)
- **RadixArk:** [radixark.com](https://www.radixark.com/) and [github.com/radixark](https://github.com/radixark)
- **SwingArena:** [*SwingArena: Competitive Programming Arena for Long-context GitHub Issue Solving*](https://arxiv.org/abs/2505.23932) (`arXiv:2505.23932`)
- **Pratyush Maini:** [Homepage](https://pratyushmaini.github.io/) (incoming Assistant Professor at Cornell Tech, author of *"Should I do a CS PhD in AI in 2027?"*)

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持 **English / 中文** 切换，可通过顶部导航栏的语言按钮切换。

## 引言：告别学生时代，以及 2027 年要不要读 AI PhD 的争论

2026 年 11 月，清华北加州校友会邀请**赵晨阳**（清华计算机系本科、[SGLang](https://github.com/sgl-project/sglang) 核心开发者、[RadixArk](https://www.radixark.com/) 创始工程师）为在读学弟学妹分享 PhD 学业与职业规划。收到邀请时，他只觉得微妙而苦涩：就在两天前，他刚正式向 UCLA 提交了退学申请。UCLA 常规三个学期的休学上限将于 2026 年 12 月 12 日到期；尽管他在 12 月 3 日仍抱着一线侥幸递交了延期申请——甚至在信里夸张地渲染没了自己 SGLang 就会陷入危机——但系里按惯例拒绝了以工作为由的超期休学。

几乎同一时间，即将入职康奈尔科技学院（Cornell Tech）的 [Pratyush Maini](https://pratyushmaini.github.io/) 教授在推特上发表长文 *"Should I do a CS PhD in AI in 2027?"*，引发了激烈讨论。Pratyush 给出的回答很直接：对大多数人而言，大概不应该读；如果读博只是为了进 frontier lab，整个过程会充满煎熬——一边挑好找工作的题目、做追逐式研究、天天担心被 scoop，一边随时准备找第一个机会离开。赵晨阳的好友 Jinyan Su 则给出了另一面看法：现在反而是读博最好的时代，因为留下来的都是真心热爱学术的人。

结合自己认识的两百多位 CS PhD 朋友，以及从 2023 年决定读博、2024 年申请入学、2025 年投身开源与创业，到 2026 年底正式退学的亲身经历，赵晨阳在年末总结长文《年末总结·二：我为什么不读 PhD 了？——写给那些纠结或是即将开启 PhD 生涯的朋友》中，完整复盘了一场持续三年的价值观重塑：他如何从一个急着向外界做“证明题”的学生，成长为心里有自己 evaluation 标准的人，又为何在离开学术圈后，重新发现了写论文作为工程纪律的珍贵价值。

## 1. 四年时间线：从“对外证明题”到亲手烧掉退路

这篇文章最打动人的地方在于坦诚——它呈现了真实决策背后的摇摆、挫败、侥幸与转折，而不是事后美化过的线性爽文。

| 时间节点 | 关键事件与背景 | 心态与认知转折 |
| --- | --- | --- |
| **2023 年 1 月 – 12 月** | 在清华计算机系决定申请美国 CS PhD；狂发 140 多封邮件争取到 CMU 机器学习软件系统方向暑研；12 月提交博士申请。 | 在惶恐与贪婪交织下，把顶尖名校 PhD 当成写给外界的“证明题”，借外部勋章确认自我价值。 |
| **2024 年初** | 收到 UCLA（顾全全教授 / UCLA AGI Lab）等校结果；一度痛苦纠结要不要 gap 一年“沉淀”重申，最终放弃。 | 看清自己潜意识里被异化的“年少成名”标准——只有 22 岁申上顶尖 PhD 才算成功，一旦落空便万念俱灰。 |
| **2024 年 9 月** | 正式在 UCLA 读博，研究 embedding 检索与 LLM Agent 树搜索；在《机器之心》看到 SGLang 的 Radix Tree for KV Cache，提交第一个 PR 支持 `Alibaba-NLP/gte-Qwen2-7B-instruct`，写信联系 Ying Sheng 与 Lianmin Zheng，加入 7 人核心开发群（其中 4 人如今是 RadixArk 同事）。 | 真实的系统加速和开源正反馈重新点燃斗志；导师顾老师跨领域转型的榜样让他明白，换方向并不意味着前功尽弃。 |
| **2025 年 1 月 – 6 月** | 好友张震从 UCSB 来访，写下《得有念想》；首次到访旧金山湾区；全年投入 SGLang RL Infra Protocol（训推权重回传）并赶在 ICML 截稿前完成 [SwingArena](https://arxiv.org/abs/2505.23932)；6 月在 Amazon 实习，在 Mountain View 与前辈“球叔”（月球大叔）吃火锅深聊后下定决心。 | 从追求论文 novelty 转向追求真实 impact；看见校园之外的广阔世界；接受创业风险（“你这年纪干什么都可能是错的，所以无所谓”）。 |
| **2025 年底** | 在 RadixArk 实习一个多月后转全职，保留 UCLA 休学状态；录制人生第一期播客《AI 实话实说》，主持人直接称呼全名“赵晨阳”而不再加“同学”。 | 实际上已转向工业界一线建设，但内心仍把学籍当成“乱世买黄金”式的心理后路。 |
| **2026 年 12 月** | 12 月 3 日递交延期休学申请被拒，在 12 月 12 日休学满三学期前正式办理退学，结束 15 个月的 UCLA 博士学籍。 | 彻底告别学生时代；在为 Voxt 与 [SGLang-Omni](https://github.com/sgl-project/sglang-omni) 写论文的过程中，把学术严谨内化为自我要求。 |

## 2. 拆解“年少成名”执念，建立内心的 Evaluation

借用菲尔兹奖得主王虹教授的评价，赵晨阳坦言清华大学计算机系对自己实质上是令人气馁的（discouraging）。带着近乎负数的中学计算机基础进入顶尖同龄人云集的环境，面对模糊的评价体系，他陷入了深深的惶恐，同时又极其贪婪——既要名、要利、要做出伟大工作、要赚大钱，却唯独对学术本身没什么兴趣。

心里没有自己的尺子时，人最容易把判断权交给人群。本科时他极度崇拜杨植麟（清华 CS → CMU PhD → 月之暗面 CEO），恨不得复刻完全相同的轨迹。更揭示问题本质的是一组鲜明的双标：他极其佩服清华计算机系传奇学长翁家翌（网名 `n+e`，后为 OpenAI RL infra 核心成员），即便读到对方自述拿着图灵奖大佬推荐信却因 GPA 与托福短板几乎“全聚德”，也毫不影响他由衷觉得对方厉害；可一旦换作自己英语考不好、申请受挫，这套宽容便彻底失灵。

反复内耗之后，他终于剖开了执念的内核——**年少成名**。在那个狭隘的坐标系里，22 岁申上顶尖名校 PhD 就是唯一算数的勋章，就像圈内常说的“IMO 金牌只属于 18 岁以下的天才，38 岁拿 IOI 金牌毫无意义”。按这套异化逻辑，24 岁读完硕士再申、27 岁工作后再申，似乎都只是强行挽回尊严。因此 22 岁那场申请落空的一刻，他几乎给自己整个人生判了死刑。

真正把他从低谷中拉出来的，是两股力量的汇合：

- **直面虚无后的强烈念想与真实工程产出：** 在 SGLang 的实战中，从 CUDA、Triton 到 NCCL、ZMQ，他体验到了久违的饥渴感。其实早在 2023 年 9 月和本科导师 Vijay 聊天时，他就意识到自己更偏好用两三年把一个好项目打磨透，而非每隔四五个月换一个新论文坑。读到加缪《西西弗斯神话》后，他接受了生命的有限与荒诞，选择用近乎狂妄的巨大欲望去反抗虚无（“希望在我死后，会有十亿人记住我的名字一百年”），并确立了新的筛选标准：“只要 impactful，我还在乎 novel 不 novel 吗？”
- **建立属于自己的 evaluation 体系：** 2025 年 1 月，同期选择“沉淀”一年的朋友陆续拿到 MIT、Princeton、CMU 的 offer，旧伤疤一度被重新掀开。但随着在 SGLang 社区见识了形形色色的人，他彻底祛魅：顶尖项目里许多核心贡献者原本并无耀眼光环，而推特上天天刷屏发 paper、拿奖拿到手软的圈内人里，也不乏毫无品味之辈。他举了好友付杰（杰哥）的例子——出身二本，用二十年凭勤勉、专注与极佳品味拿下 AI 顶会杰出论文奖。借用他常用来评价 RSI（递归自我改进）工作的一句话——**“We cannot optimize what we cannot evaluate”**——如果心里没有自己的评价标准，就只能任由外界的考卷来优化自己。承认世上永远有比自己更强的人，不再在别人的赛道里执着于赢过所有人，反而带来了真正的解脱。

## 3. 学术圈的结构性推力：常量晋升与“礼崩乐坏”

摘掉名校光环的滤镜后，赵晨阳离开学术圈的另一重底色，来自对当下 CS 学术体系两项结构性困境的清醒判断。

第一重困境是**常量晋升与 AI 时代加速度的剧烈错位**。传统学术路径的每一级台阶几乎写死了年限：读博五六年、博后若干年、再花六七年冲 tenure。这与父辈体制内单位熬年限升级的逻辑高度相似——走得稳，却很难走得快。在 AI 按月甚至按周演进的浪潮中，把一个人最有冲劲的几年锁死在斜率极低的直线上，代价显得过于沉重。

第二重困境，则是他化用《上海交通大学生存手册》开篇语所下的诊断——CS 学术圈的评估体系已经崩溃，用孔子的话来说正是**“礼崩乐坏”**：

- **AI 同时放大了论文供给与审稿噪声：** 大模型让作者可以快速生成论文，也让审稿人可以迅速拼出看似专业的审稿意见。AI 审稿极擅长挑边角毛病（格式不统一、少引文献、缺消融实验），却往往抓不住最核心的问题——这项工作究竟有没有实际意义。
- **投稿量失控与零和博弈：** 投稿量暴涨远远甩开了合格审稿人的扩容速度（作者在文中以“ICLR 2026 投稿超过宇宙大爆炸以来总和”的夸张口吻调侃这一失控态势）。大量审稿人本身就是同一细分方向的在读博士生，评审的恰好是直接竞争对手，天然构成零和博弈。
- **反馈周期严重滞后：** 12 月参加 NeurIPS 时，台上还在汇报 5 月提交的工作，而其中许多结论到年底早已过时甚至被推翻。

为了说明评价体系失灵的深层后果，他借用了中国古代选官制度的流变来做类比：

| 选拔机制 | 历史原型 | 学术圈对应形态 | 优势与退化风险 |
| --- | --- | --- | --- |
| **客观公开考核** | 科举制（同一套试卷、糊名誊录） | 健康运转的匿名同行评审 | 尺子统一，没有背景的寒门学者也能凭真本事被看见。 |
| **主观熟人背书** | 汉代举孝廉、魏晋九品中正制 | 导师名望与圈内推荐网络 | 熟人信息维度更丰满（作者坦承自己也受益于这种信任网络），但极易被出身与人情绑架，最终走向“上品无寒门，下品无士族”。 |

当同行评审这座“学术科举”摇摇欲坠时，学术圈就会悄悄退回九品中正——谁的导师更有名、在哪个组、认识谁，逐渐比论文本身更重要。对缺乏显赫出身的年轻研究者而言，这几乎是最坏的趋势。

## 4. “Life is immense”：走下那艘船，但不美化任何一边

如果说学术圈的困境是向外的推力，2025 年 1 月底第一次从洛杉矶来到旧金山湾区所感受到的热烈氛围，则给了他向外的拉力。难得的是，赵晨阳并没有因此滑向情绪化的“反学术论”。

他借用电影《海上钢琴师》里的 1900 来区分两类选择：学术界确实存在令人敬佩的纯粹理想主义者，他们看透了商业世界的喧嚣与算计，甘愿留在船上打磨不受资本裹挟的独特工作——比如和他同年申请受挫、在 UIUC 读完两年硕士后于 2026 年 9 月顺利进入 Princeton 读博的好友程子睿。与此同时，他也清醒地戳破了象牙塔滤镜：学术圈本就是社会的缩影，既有理想主义者，也有只要薪水高出 50% 就会转身离去的功利者（文中引用了《资本论》论利润率的名言），还有贪恋舒适区、只想一辈子在学生面前当“孩子王”的人。

对他自己而言，苏格兰移民反复对 1900 说的那句 **“Life is immense”（世界如此辽阔）** 才是内心的召唤。套用 Pratyush 的那道测试题——“如果明天就能拿到你想要的工作，你还会读博吗？”（如果目标是 Anthropic，进工业界攒经验往往比留在学术界读博更快）——当 RadixArk 带来的真实影响力和机会就摆在眼前时，答案已经不再模糊。

即便如此，他也没有粉饰临门一脚时的恐惧。出身四川公务员家庭、从小浸润在“25 岁一眼望见 50 岁”的线性确定性中，放弃博士学位加入一家早期创业公司无疑是一场豪赌。整整一年里，他把保留学籍比作**“乱世买黄金”**——万一哪天 AI 浪潮灰飞烟灭，至少还能退回校园过稀松平常的日子。直到 UCLA 正式拒绝延期申请，他才真正明白：2023 年以来这场 AI 巨变早已不可逆转（“战争已经结束了，兰博”在这里绝无可能成立），亲手烧掉退路，往往是每个人的必经之路。

## 5. “外面没有在下雨”：把写论文当成工业界的自我审视

全篇最具反转意味、也最值得反复咀嚼的洞察，出现在后半段。离开学校时，赵晨阳一度以为自己和论文缘分已尽；可过去一年里，在帮团队为 **Voxt** 和 **SGLang-Omni** 的全双工（full duplex）工作撰写论文时，他反而重新体会到了论文的真正价值。

Pratyush 说如今一篇论文的含金量已大不如前。赵晨阳为此做了一次关键切割：**把论文当成一种产出或头衔，它确实大幅贬值了；但把它当成一种纪律，它比过去任何时候都更值钱。**

写技术博客时，测什么场景、和谁对比、挑哪组数字展示，很大程度上全凭自己做主，极易把“demo 看起来不错”错当成“已经证明有效”。写论文则逼着你直面最难堪的追问：这个对比真的公平吗？对手的 baseline 有没有调到最优，还是被无意间压低了？有没有哪个薄弱环节只靠一句“我觉得”糊弄过去了？

他用 **Voxt** 的一次亲身经历给出了极具说服力的注脚：

- 动笔写论文之前，凭日常体感、漂亮的 demo 和高涨的团队士气，他一直笃定这套方案很快。
- 一旦为了写论文拉齐评测口径、做公平对比，团队立刻揪出不少真实短板；更刺痛的是，好几个当初拍脑袋觉得精妙的 **prefill-only** 策略，放到规范 benchmark 上跑下来，得分直接是 **0**。
- 如果只发技术博客，完全可以挑最亮眼的数字贴出来报喜；而写论文逼着整个团队老老实实面对这些失败，把模糊的“我感觉对了”锤炼成经得起推敲的结论。

他对象曾说过一句话：**“离开了清华，才发现外面根本没有在下雨。”** 走出高压内卷的校园环境确实如释重负，可校园之外也**没有人会逼你严谨**——市场会告诉你一个东西有没有人用，却不会告诉你它是不是真的比调优后的竞争方案更强。离开学校后主动写论文，成了他给自己请严格审稿人的方式，留住了博士训练最核心的肌肉记忆：把**“我觉得”变成“我证明了”**。

给纠结是否读博的朋友，他留下的建议克制而锋利：在 Pratyush 的“明天拿到理想工作还会不会读”之后，再追问自己一句——**“你想用读博证明什么，又想证明给谁看？”** 外界的及格线永远会上涨，越早建立自己的内心标准越好。如果选择读博，请珍惜那些令你难堪的严谨追问；如果选择不读，千万别把这份严谨一起留在学校里。回望在 UCLA 的十五个月，他觉得丝毫没有浪费：当初想靠一个 PhD 来证明**自己**，离开后真正学会的，却是如何严谨地证明**一件事**。

## 6. 博主思考：系统工程、评测诚实度与科研职业选择

*以下思考为博主结合 AI 基础设施、后训练与具身智能 / 机器人研究背景所作的个人延伸，不代表原文作者观点。*

1. **ML Systems 与机器人基础设施处于学术与工业张力的最前沿。** 当研究的核心产物是一个需要长期迭代的真实系统——无论是推理引擎、RL 训推协议，还是真机控制与仿真栈——真实生产负载和一线用户反馈往往比半年一次的会议审稿周期更具信息密度。赵晨阳经由 SGLang 走向工业界的路径，在当下 AI infra 与具身智能领域越来越具代表性：被广泛使用的开源系统本身就是极具说服力的学术与工程名片。
2. **“Voxt prefill-only 得分为 0”的教训，在具身智能与后训练领域同样普遍。** 无论是机器人真机演示视频，还是大模型后训练的内部榜单，只挑好看的 case、无意压低基线模型，都很容易制造“看起来已经解决了”的幻觉。哪怕不以顶会录用为目的，在创业公司和工程团队内部保留“论文级”的评测纪律——对齐基线、敢于做会推翻自家假设的消融实验、坦诚写下边界与失效场景——反而是一种稀缺的长期竞争力。
3. **把“身份证明”与“能力训练”解耦，能让读博决策清晰得多。** 围绕读博的许多焦虑，本质上源于把两件不同的事捆绑在了一起：获取社会背书，以及学习如何在没有标准答案的领域定义开放问题（这正是赵晨阳在顾全全教授组里学到的宝贵能力）。将两者拆开之后，无论是留校深耕五年基础科学，还是提前走向产业一线，都能在清晰的自我 evaluation 下走得更踏实。

## 延伸阅读

- **原文出处：** 赵晨阳（`@GenAI_is_real`），《年末总结·二：我为什么不读 PhD 了？——写给那些纠结或是即将开启 PhD 生涯的朋友》（2026 年 12 月，基于用户提供的完整原文；作者主页见 [GitHub](https://github.com/zhaochenyang20) 与[个人网站](https://zhaochenyang20.github.io/Chayenne/)）。
- **SGLang 与 SGLang-Omni：** [sgl-project/sglang](https://github.com/sgl-project/sglang) 及 [sgl-project/sglang-omni](https://github.com/sgl-project/sglang-omni)
- **RadixArk：** [radixark.com](https://www.radixark.com/) 及 [github.com/radixark](https://github.com/radixark)
- **SwingArena 论文：** [*SwingArena: Competitive Programming Arena for Long-context GitHub Issue Solving*](https://arxiv.org/abs/2505.23932)（`arXiv:2505.23932`）
- **Pratyush Maini 主页：** [pratyushmaini.github.io](https://pratyushmaini.github.io/)（康奈尔科技学院候任助理教授，*"Should I do a CS PhD in AI in 2027?"* 作者）

</div>

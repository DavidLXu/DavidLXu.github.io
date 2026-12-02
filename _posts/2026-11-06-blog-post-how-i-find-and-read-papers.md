---
title: "How I Find and Read Papers When Research Moves Fast"
title_zh: "在研究节奏变快时，我如何找论文与读论文"
date: 2026-11-06
permalink: /posts/2026/11/how-i-find-and-read-papers/
excerpt: "I save papers in Reminders, read them by asking questions as I write, and keep a bilingual blog I can search even after I forget a title."
tags:
  - Personal Thoughts
  - Research Workflow
  - Paper Reading
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

A link goes by on Twitter. A WeChat public account picks up the same paper, or someone brings it up in a group chat. Once a paper has drawn that much discussion, I usually want to know what people have seen in it. That's enough reason to give it a look. If I'm in the middle of something, I put the link in Reminders. I can decide what I think of the paper in a couple of days.

## Five or six papers, one at a time

It usually takes two or three days for five or six links to accumulate. Then I sit down with Codex and run my Bilingual Paper Skill on one paper at a time. Each gets its own post. Writing the post is when I do most of the reading. A draft gives me something specific to question.

Take my FlowCritic note. Suppose two states both have an expected return of 10. In one, the returns stay close to 10. In the other, they cluster around 0 and 20. A question worth asking the agent is “If the average is the same, what changes in the policy update?” The answer is that FlowCritic gives the second state less weight. Now I have a reason to look up the weighting rule in the paper. I also have an example I can remember after I've forgotten the name FlowCritic. [My FlowCritic reading note]({{ '/posts/2026/11/flowcritic-paper-notes/' | relative_url }})

I'm quite happy to skim prose that AI may have helped expand. If a model can spin a paragraph out of one idea, I feel little obligation to spend a paragraph's worth of attention recovering it. What I do want to know is which detail would change my understanding if I got it wrong. In the example above, it matters *which* state gets less weight. If an agent gets that backwards, a fluent summary in two languages just gives me the same mistake twice.

## The short version of my Bilingual Paper Skill

These are the instructions I'd keep if I were sharing the skill with someone who runs a different blog. You can copy them and supply a PDF or a paper link along with your question.

```text
Read the original paper. Record its title, authors and source link.
Start with my question, or pick the main claim if I haven't supplied one.
Explain the method in enough detail for me to follow one example.
Find the experiment that best tests the claim. Give the comparison,
the conditions and a pointer to the relevant figure, table or section.
When I ask a follow-up, check it against the paper and revise the note.
Say when the paper leaves a question open. Label our interpretations.
Write an English note and a natural Chinese version. Keep the evidence
and caveats in both. Follow the blog's existing post and language format.
```

## Finding a paper again

By the time I finish a batch, my reading notes are online. The blog has taken over the job Zotero used to do for me. Months later I might remember only “that paper where two states had the same average return.” I can tell an agent that much and ask it to find the post. The explanation I worked out while reading has become a way back to the source.

Sometimes I have a topic in mind and several papers would fit. I built RoboScope for that kind of search. It lets me filter my notes by research task, method, robot form, and sensing or data. I can select grasping, narrow it to papers involving touch, then explore nearby notes on a 2D or 3D map. [Explore RoboScope]({{ '/roboscope/' | relative_url }})

That's what makes a paper worth writing up for me. I can afford to forget the title. If I still remember the question that made me pause, I have enough to find my way back.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持通过网站顶部语言切换按钮在 **English / 中文** 间切换。

有时我在 Twitter 上刷到一篇 paper，过一阵子又看见微信公众号写它，或者群里有人聊起来。一篇文章能让好几拨人都愿意花时间讨论，我一般也想翻翻，看看大家究竟对哪一点感兴趣。手头有事的时候，我就把链接丢进提醒事项。先存下来，过两天再读，到时候我自然会有自己的判断。

## 攒到五六篇，一篇一篇读

通常两三天，提醒事项里就能攒下五六篇。这时候我会专门拿出一段时间，打开 Codex，逐篇调用我自己的 Bilingual Paper Skill，每篇写成一篇中英双语笔记。对我来说，阅读主要就发生在写的过程中。眼前有了一版草稿，我才知道该从哪一句追问下去。

拿我写过的 FlowCritic 举个例子。假设两个状态的平均回报都是 10。第一个状态每次的回报都在 10 附近，第二个却常常要么是 0，要么是 20。这时就可以问 agent 一句：“既然平均数一样，更新策略的时候，这两个状态到底有什么区别？”FlowCritic 会给第二个状态更小的权重。读到这里，我就有兴趣回原文看看权重怎么算。以后哪怕忘了 FlowCritic 这个名字，我大概也还记得那两个平均数一样的状态。[我的 FlowCritic 阅读笔记]({{ '/posts/2026/11/flowcritic-paper-notes/' | relative_url }})

对于那些可能由 AI 扩写出来的段落，我读起来没什么心理负担，一眼带过就好。一个意思，模型能铺陈一整段，我何必再花同样的工夫把它读回一句话？我愿意花时间的是那些一旦读反、整篇理解就跟着变了的细节。比如上面那个例子，究竟是哪个状态的权重更小？这个方向要是弄反了，中英文写得再顺，也只是把同一个错误记了两遍。

## 我的 Bilingual Paper Skill，分享一个精简版

如果你也有自己的博客，可以把下面这段复制给 agent，再附上论文 PDF 或链接，以及你读这篇论文最想弄清楚的问题。

```text
读论文原文，记下标题、作者和原文链接。
围绕我提的问题写。如果我没提问题，就从论文的核心主张写起。
用一个能跟得下来的例子讲清方法。
找出最能检验这个主张的实验，写明跟谁比、在什么条件下比，
并指出对应的图、表或章节。
我追问时，回原文核对，再修改笔记。
原文没回答的问题就留着。我们自己的理解要单独标明。
写成英文和自然的中文，两版保留相同的证据和限制条件。
沿用博客已有的文章格式和语言切换方式。
```

## 忘了名字，也能把论文找回来

一批写完，我的阅读笔记也就上线了。现在这个博客承担了我以前交给 Zotero 的工作。过几个月，我可能只记得“有一篇文章讲两个状态，平均回报明明一样……”。把这半句话告诉 agent，它就能帮我找回那篇笔记。当时为了读懂而写下的例子，后来竟然成了最好用的检索词。

还有一种情况，我想找的是某一类工作。我为此做了 RoboScope，可以按研究任务、方法、机器人形态、感知与数据这四个维度交叉筛选。比如先选抓取，再看看其中哪些工作用到了触觉，还可以切到二维或三维地图，顺着一个点去翻附近的几篇笔记。[逛逛 RoboScope]({{ '/roboscope/' | relative_url }})

这也是我愿意把 paper 写成博客的原因。论文的名字忘了就忘了。只要还记得当时让我停下来追问的那个问题，我就找得回来。

</div>

---
title: "[Reading Notes] Half a Pixel and the Fermi Paradox"
title_zh: "[阅读笔记] 半个像素与费米悖论"
date: 2026-12-15
permalink: /posts/2026/12/fermi-paradox-jason-freedman-reading-notes/
excerpt: "I revisit Jason Freedman’s conjecture that life needs a conscious observer through the discovery of Kepler-1649 c, a planet 300 light-years away that we nearly missed by half a pixel."
tags:
  - Reading Notes
  - AI
  - Fermi Paradox
  - Exoplanets
  - Quantum Mechanics
  - Philosophy of Science
---

<div data-lang="en" markdown="1">

This post supports **English / 中文** switching via the site language toggle in the top navigation.

## How did the cat get to be alive?

I usually meet Schrödinger’s cat just as someone is about to shut the box. In [*A New Approach to the Fermi Paradox*](https://x.com/jasonfreedman/status/2132155277709545611), published on December 13, 2026, Jason Freedman backs up a few billion years. How did a collection of atoms ever get to be a living cat?

Then he asks something much stranger. Suppose a planet has everything we think life needs. **Could it still have to wait for someone to notice it?**

I kept thinking about what happens to telescope data after it gets here. Sometimes we record a signal, file it away as noise, and recognize a planet in it years later. In Freedman’s universe, do those years count?

## How much time has a planet had?

The galaxy has so many planets, and some of their stars are so much older than the Sun. If even a few civilizations got a head start of a billion years and spread, where are the signs of their passage? What troubles Freedman is the possibility that the silence tells us our future. Perhaps every civilization comes to an early end. In the language of the Great Filter, the hardest step on the way to a lasting, visible civilization might still lie ahead of us.

Freedman moves the difficulty all the way back to the origin of life. In his thought experiment a star can shine, a planet can orbit it, and chemical reactions can proceed in a pond. He conjectures that for those reactions to give rise to something capable of sustaining itself and leaving descendants, certain physical properties must first become definite through conscious observation.

That gives a planet two ages. One measures how long it has been orbiting its star. The other measures how long life has had a chance to begin there. The first might run to billions of years while the second is still zero.

That is the optimistic twist. We point a telescope at a planet hoping to learn about its past. In the process we might give it a chance at a future with life. It could still remain barren forever.

## The detector is on for every electron

Freedman draws on the double-slit experiment. The word *observation* does a lot of work here, so I went back to [the single-electron experiment he cites](https://www.hitachi.com/rd/research/materials/quantum/doubleslit/index.html).

In the Hitachi setup, electrons travel past either side of a fine filament in an electron biprism. The detector records individual impacts. As the dots accumulate, bands emerge. **The detector has been on the whole time.**

A record of where an electron landed answers one question. A record of which way it went answers another. When the two paths leave fully distinguishable traces in the environment, the interference fringes disappear from the overall distribution of impacts. Nobody has to read those traces. The [Stanford Encyclopedia of Philosophy, sections 4.4–4.5](https://plato.stanford.edu/entries/qt-issues/), explains the role of decoherence here and the questions that remain about individual outcomes.

Freedman acknowledges the extra assumption in his notes. I get stuck a step further on. What physical property would have to become definite for the first organism to appear, and why could sunlight, water and the surrounding rock never do the job that an astronomer could?

## Half a pixel

Here is my own test case for the essay. Kepler-1649 is a red dwarf about 300 light-years away. When a planet passes in front of it, the star dims slightly. The same set of observations held two repeating signals. The first had a period of 8.69 days.

| What happened | What we knew |
| --- | --- |
| 2010–2013 | Kepler recorded the star’s brightness over 756 days of observations. |
| 2016 | The [final automated transit search](https://arxiv.org/abs/1604.06140) picked out a second signal that recurs every 19.54 days. |
| 2017 | Astronomers validated the inner planet, Kepler-1649 b, responsible for the 8.69-day signal. |
| 2018 catalog paper | The Robovetter classifier had flagged the 19.54-day signal as a false alarm. |
| 2020 | A team reviewing rejected signals published the validation of [Kepler-1649 c](https://science.nasa.gov/exoplanet-catalog/kepler-1649-c/), an Earth-sized planet in the star’s habitable zone. |

The detail I like is in [section 2.1 of the discovery paper](https://arxiv.org/pdf/2004.06725). To measure the star’s brightness, the software had to choose which pixels to add up. It used an old position for a moving star. The discrepancy was about **half a Kepler pixel**. For a star this faint, that was enough to put it near the edge of the selected region or outside it in some quarters.

The team tried 20 different selections of the stored pixels and kept the one that gave the most precise brightness measurements in each quarter. With the revised light curve, the signal passed the very test it had failed.

So when did we observe planet c? When the detector registered the light? When someone studied that star closely enough to identify planet b? When the software found the second period and got the verdict wrong? Or when a person finally understood what the dips meant?

Freedman compares the universe to a game that waits to draw a leaf until the player turns around. In a robotics simulator I can turn off the camera and still have a cup slide off a table. To make the cup hang in midair until the next frame, I would have to change how the simulator advances the physics. What is the corresponding rule for a planet?

## Who saw Earth first?

Freedman raises the hardest objection himself. Life on Earth long predates human observers. If a conscious mind had to precede the very first living thing, where did the first mind come from? He wonders whether our ordinary sense of time has led us to ask the wrong question.

There is a price to pay for loosening the order of events. Freedman needs a newly observed planet to have its biological future ahead of it. If observation can also settle a distant past, why couldn’t that past already include a long history of life? The argument that so little time has elapsed would lose its force.

That objection appears in the voice of John Wheeler in the debate at the end of the essay. **Grok wrote the imagined exchange** among Wheeler, Bohr, Einstein, Schrödinger and Feynman. Freedman estimates that Grok supplied about 91% of the words in those replies. I found the argument about time persuasive enough to write down without Wheeler’s name attached.

## If an AI found it first

Last month, [in a late-night conversation with Gemini](/posts/2026/11/two-am-with-an-ai-from-solar-rotation-to-reality/), I asked whether it hoped we lived in a simulation. Reading Freedman, I found myself wanting to give the AI a much smaller job.

Imagine sending it through the Kepler archive. It recovers planet c, computes the right period, produces a convincing light curve and writes a report. The report sits unopened for ten years.

If a physical record suffices, what made the telescope’s original record inadequate? If someone must understand the result, does the AI qualify? If it takes a human reader, could a busy astronomer give one planet a ten-year head start over another simply by changing the order of the reading list?

I’m still skeptical that life needs a conscious witness to begin. I do think Freedman is right to question how readily we read our own fate into an empty sky. [Wright, Kanodia and Lubar](https://arxiv.org/abs/1809.07252) estimated how much ground several radio searches had covered in an eight-dimensional space of possible signals. Even the meaning of “we looked” depends on which signals our instruments and searches could have picked up.

Kepler-1649 c adds a smaller, more personal worry. I can imagine doing the careful thing, opening a folder of promising candidates and checking every single one.

**This planet was in the other folder.**

## Further reading

- [Jason Freedman, *A New Approach to the Fermi Paradox*](https://x.com/jasonfreedman/status/2132155277709545611) (2026). The original essay, the imagined debate and the account of writing with Grok.
- [Vanderburg et al., *A Habitable-Zone Earth-Sized Planet Rescued from False Positive Status*](https://arxiv.org/abs/2004.06725) (2020). Figure 1 puts the two transit signals side by side.
- [Sandberg, Drexler and Ord, *Dissolving the Fermi Paradox*](https://arxiv.org/abs/1806.02404) (2018). An alternative account of the silence that explores how uncertain the odds of intelligent life are.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

本文支持 **English / 中文** 切换，可通过顶部导航栏的语言按钮切换。

## 箱子里的猫，最初是怎么有了生命的？

平时讲薛定谔的猫，故事往往从关上箱子的那一刻开始。Jason Freedman 在 2026 年 12 月 13 日发表的 [《A New Approach to the Fermi Paradox》](https://x.com/jasonfreedman/status/2132155277709545611) 里，把故事往前倒了几十亿年。一堆原子，最初是怎么变成一只活生生的猫的？

接下来，他问了一个更奇怪的问题。假如一颗行星已经具备了我们能想到的所有生命诞生的条件，**它还得等谁看它一眼吗？**

读到这里，我想到的是望远镜传回来的那些数据。有时我们早就记录到了信号，把它当成噪声搁在一旁，几年后才从中认出一颗行星。按 Freedman 的设想，这几年算不算数？

## 一颗行星到底有多少时间？

银河系里有那么多行星，有些恒星又比太阳古老得多。哪怕只有少数文明比我们早出发十亿年，一路向外探索，怎么至今连它们来过的痕迹都没找到？

费米悖论最让 Freedman 不安的地方，在于夜空的寂静里可能藏着人类自己的结局。会不会每个文明都走不了多远，就先把自己毁掉了？用「大过滤器」的说法，从无生命的物质一路走到一个能长期延续、能被远方发现的文明，最难过的那一关，可能还在我们前面。

Freedman 把这一关一直往前推到了生命起源。在他的思想实验里，恒星照常发光，行星照常公转，池塘里也一直有化学反应。他猜想，要让池塘里出现能够维持自身、繁衍后代的生命，某些物理量得先通过有意识的观测取得确定的值。

这么一来，一颗行星就有了两个年龄。一个从它开始绕恒星运行算起，另一个从它第一次有机会孕育生命算起。前者可能已经有几十亿年，后者还是零。

这大概是全文最浪漫的地方。我们把望远镜对准一颗遥远的行星，原本想知道那里过去有没有生命。这一眼看过去，或许它才刚刚有机会孕育生命。当然，机会有了，它也可能永远荒芜。

## 探测器自始至终都开着

Freedman 从双缝实验谈起。读到「观测」这个词，我回头看了他引用的[日立单电子干涉实验](https://www.hitachi.com/rd/research/materials/quantum/doubleslit/index.html)。

这套装置用的是电子双棱镜，中间有一根极细的丝。电子一个个通过装置，在探测器上留下一个个亮点。点越来越多，干涉条纹渐渐浮现。**从第一个亮点到整片条纹，探测器一直开着。**

电子最后落在哪儿，和它从细丝的哪一侧经过，是两个不同的问题。如果两条路径在环境中留下了完全可以区分的记录，屏幕上所有落点累积出的分布就不再呈现干涉条纹。记录有没有人去读，都一样。[《斯坦福哲学百科》第 4.4 和 4.5 节](https://plato.stanford.edu/entries/qt-issues/)讨论了退相干在这里起的作用，以及它还没有回答的问题，比如一次测量为什么会得到眼前这个具体结果。

Freedman 在文末注释里也承认，赋予意识特殊的物理作用，是他额外引入的猜想。我更想追问下一步。第一个生命出现之前，究竟是哪个物理量需要先确定下来？为什么池塘里的水、照进来的阳光、周围的岩石都做不到的事，一位天文学家却能做到？

## 只差半个像素

我想拿一个原文之外的例子试试这个猜想。Kepler-1649 是一颗距离地球约 300 光年的红矮星。行星从它前面经过，挡住一小部分星光，恒星看起来就会稍稍变暗。开普勒太空望远镜留下的同一批数据里，藏着两种不同的变暗周期。最早发现的那个周期约为 8.69 天。

| 时间或环节 | 我们当时知道了什么 |
| --- | --- |
| 2010 至 2013 年 | 开普勒累计用了 756 天记录这颗恒星的亮度。 |
| 2016 年 | [最后一轮自动凌星搜索](https://arxiv.org/abs/1604.06140)找到了第二个信号，周期约为 19.54 天。 |
| 2017 年 | 天文学家确认，每 8.69 天出现一次的信号来自内侧的行星 Kepler-1649 b。 |
| 2018 年发表的星表 | 分类程序 Robovetter 把周期为 19.54 天的信号归入了误报。 |
| 2020 年 | 复查误报的团队发表论文，确认了 [Kepler-1649 c](https://science.nasa.gov/exoplanet-catalog/kepler-1649-c/)。这颗行星大小与地球相近，位于恒星的宜居带内。 |

最吸引我的是[发现论文第 2.1 节](https://arxiv.org/pdf/2004.06725)里的一个细节。要算出恒星有多亮，程序先得决定把哪几个像素的亮度加起来。恒星在天球上的位置会变，程序用的却是旧坐标，偏了大约**半个像素**。这颗星很暗，程序圈出来的区域也就很小。有几个观测季度，半个像素的偏差足以让星像落在选区边缘，甚至落到外面去。

研究者翻出原始像素数据，试了 20 种圈选方法，每个季度分别挑出测光精度最高的一种。用重新算出的光变曲线再跑一遍，之前没通过的那项检验，这次通过了。

那么，我们到底是什么时候观测到行星 c 的？是星光落在探测器上的时候？是天文学家仔细研究这颗恒星、认出行星 b 的时候？是程序找对了第二个周期，却判错了结果的时候？还是终于有人看懂了那几次明暗变化的时候？

Freedman 用游戏打了个比方。等玩家转过身来，电脑才需要把身后的树叶画出来。可在机器人仿真里，哪怕我把相机关了，桌沿上的杯子照样能滑下去。想让杯子悬在半空，一直等到下一帧画面出现，我还得去改仿真器里推进物理过程的那段代码。放到一颗行星上，这条规则该怎么写？

## 谁先看见了地球？

最难回答的反驳，Freedman 自己就提了出来。地球上有生命，远早于有人类。如果最初的生命必须等到某个意识先出现，第一个意识又从哪里来？他怀疑，或许是我们太习惯日常生活里的时间顺序，连问题都问错了。

可一旦松动了这个先后顺序，原先对费米悖论的解释也会跟着松动。要用「时间还不够」解释宇宙的沉默，就得假定一颗刚被看见的行星，只能从此刻起才有机会孕育生命。如果一次观测也能让遥远的过去确定下来，那段过去为什么不能已经包含几十亿年的生命史？

文末有一段借约翰·惠勒之口提出的质疑，讲的就是这个时间方向问题。**惠勒、玻尔、爱因斯坦、薛定谔和费曼的这场隔空辩论，是 Grok 模拟的。** 据 Freedman 估算，按词数计，这组回应约有 91% 出自 Grok。把惠勒的名字遮住，我觉得这个反问依然值得记下来。

## 如果第一个看懂的是 AI 呢？

上个月，[凌晨两点和 Gemini 聊宇宙学](/posts/2026/11/two-am-with-an-ai-from-solar-rotation-to-reality/)时，我问过它，希不希望我们生活在一个模拟宇宙里。这次我倒想交给 AI 一件小得多的事。

假设让它去翻开普勒的旧档案。它找到了行星 c，算对了周期，画出了很有说服力的光变曲线，写好了一份报告。接下来十年，这份报告一直没人打开。

如果留下物理记录就够了，望远镜当年留下的记录还差什么？如果得有谁看懂，AI 算不算？如果一定要等人来读，一位忙不过来的天文学家，岂不是只要换一下阅读顺序，就能让一颗行星比另一颗多出十年来孕育生命？

读到最后，我还是很难相信，一颗行星得先被谁看见，才有机会孕育生命。不过，Freedman 对另一件事的怀疑很有道理。单凭夜空的寂静，我们能把人类自己的结局推断到哪一步？[Wright、Kanodia 和 Lubar](https://arxiv.org/abs/1809.07252) 曾经把可能的无线电信号放进一个八维的搜索空间，估算几项搜寻地外文明的观测计划到底覆盖了多少。连「我们找过了」这句话，都得先说清楚当时的仪器和搜索方法能找到什么。

Kepler-1649 c 让我多了一层更具体的担心。换成我，很可能会认认真真地打开「候选行星」文件夹，把里面的信号逐条检查一遍，一个也不漏。

**而这颗行星，在另一个文件夹里。**

## 延伸阅读

- [Jason Freedman，*A New Approach to the Fermi Paradox*](https://x.com/jasonfreedman/status/2132155277709545611)（2026）。原文、模拟辩论，以及作者和 Grok 共同写作的记录。
- [Vanderburg 等，*A Habitable-Zone Earth-Sized Planet Rescued from False Positive Status*](https://arxiv.org/abs/2004.06725)（2020）。图 1 把两颗行星的凌星信号并排放在了一起。
- [Sandberg、Drexler 和 Ord，*Dissolving the Fermi Paradox*](https://arxiv.org/abs/1806.02404)（2018）。从智慧生命出现概率的不确定性出发，给宇宙的沉默提供了另一种解释。

</div>

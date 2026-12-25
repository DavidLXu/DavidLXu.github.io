---
title: "[Paper Notes] STRING: A Schema-Thinking Robot Agent That Learns from Embodied Experience in a Multiphysics World"
title_zh: "[论文笔记] STRING 从打绳结学到的经验，洗牌时也用得上吗？"
date: 2026-12-19
permalink: /posts/2026/12/string-paper-notes/
excerpt: "STRING pairs a custom multiphysics simulator (STRING World) with a schema-thinking robot agent that learns from one human demonstration and repeated rehearsal, reaching 50.0% average success across 10 real-world bimanual dexterous tasks without teleoperation data or a policy network. This post covers the full v2 system architecture, multiphysics solvers, schema formalization, and 10-task results alongside an interactive log trace from rope release to card shuffling."
tags:
  - Paper Notes
  - Dexterous Manipulation
  - Bimanual Manipulation
  - Deformable Objects
  - Long-Horizon Manipulation
  - Physical Schemas
  - Multiphysics Simulation
  - Retargeting
  - Motion Planning
  - Sim-to-Real
  - Human Video
  - RGB-D
  - Proprioception
---

<div data-lang="en" markdown="1">

Two robot hands lower a rope onto a table. At the last saved instant of one simulated attempt, the table pushes up on the rope with **10.85 N**. In another attempt the reading rounds to **10.85 N** again. In one of them, the robot scraped its little finger against the table.

I found the difference in [the collision log](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_d589ce939e062bcf52ea19156cb05a0f7a1e70b7c148322fa9c90765cc0467ca.json). The first and last contacts between the left little finger and the table were just **18 milliseconds** apart. The simulator checked collisions every 0.25 ms and flagged 73 steps. Of the force samples saved every 25 ms, only one fell inside that interval.

[STRING](https://string-1-0.github.io/) starts with a single human demonstration. A coding agent rehearses in a custom multiphysics simulator (**STRING World**) and gives the robot a reference motion plus a set of checks it can make with cameras—with no teleoperation data and no learned policy network. Across ten real-world bimanual dexterous tasks, it reaches **50.0% average success** (versus 2.5% for the strongest general-purpose agent baseline). Below, I trace one physical schema from a rope to a deck of cards—**how do the hands know when it’s safe to pull away?**—and unpack the full v2 system architecture, multiphysics solvers, schema formalization, and 10-task evaluation.

## Who is holding up the rope?

The researchers tried [three ways of setting down the same rope](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/schemas/schema_environment_support_handoff.json) from the same starting state. In the shallow descent, the rope touched the table throughout, yet the left hand lost its grip. Lowering the hands farther kept the grip and introduced the scrape. Adjusting the idle little finger cleared the table.

Here are the [120 saved samples from that third descent](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_09ef767b75792227a0a97849d9b2e5dc3ed91dfbbf362cd35928e56d2101244f.json). Drag the slider back to the start, then follow the left hand through the last second.

{% include string-rope-forces.html lang="en" %}

At first, all three forces point up. As the table takes more of the load, the right hand’s contribution drops from 4.23 N to 1.13 N. The left hand keeps two contacts with the rope at every saved sample. By the end it is **pushing down with 1.65 N**. Add the three vertical components at that instant and you get $10.85+1.13-1.65=10.33$ N. The table is supporting some of the left hand’s push, too.

Suppose I tell the robot to let go as soon as the table force exceeds 10 N. I tried that rule on [the shallow descent](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_a16bd5f2691a946612b5cc81eb86aa461864a665f4b9b80f23a0f376f99d08e5.json). It first fires at 2.050 s, when the table force jumps to 11.15 N. **The left hand had already lost contact** at the previous sample, 25 ms earlier.

What if I wait for the right hand to lose contact? In [the withdrawal after the corrected descent](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/events/event_78c829f4d75e3d533ff45f5eff2960140cc0bfea60b08fcdf2c8df51f6e36c8c.json), the first zero comes 1.000 s into the motion. I counted 16 consecutive zeros. At 1.400 s the hand touches the rope again and pushes up with **5.40 N**.

The [record the agent saves](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/README.md#先完成支撑转移再撤去操作手) keeps the order of events. Check how the object lands, confirm that the surface has taken the load, make sure the idle fingers have room to leave, then withdraw in stages and inspect what stayed in place. The authors call this pattern **support redistribution**.

## The watch-once, rehearse, perform architecture

STRING splits dexterous manipulation into two tightly coupled halves: **STRING World** (a multiphysics engine built from scratch to expose solver internals as observables) and a **schema-based multi-agent harness** following a three-phase loop—*watch once, rehearse, perform*.

```mermaid
flowchart TD
    subgraph WATCH["1. Watch Once (One Human Demo)"]
        CAM3["3 Calibrated RGB-D Cameras"] --> RECON["4D Reconstruction: MANO Hands + Object\nLoad as FEM Mesh / Cable / MPM Particles"]
    end

    subgraph WORLD["2. Rehearse in STRING World (Multiphysics Engine)"]
        SOLV["Dedicated Solvers on One Clock\nFEM + Barrier-Free AL Contact | 1D Strings + Audio\nGPU Warp APIC/CD-MPM | Octree Air + Robin ADMM Coupling"]
        OBS["Per-Step Physical Observables\nForces lambda_i, f_c | Slip & Air Impulse J_f\nStrain, Curvature, Damage d_p | Solver State"]
        SOLV --> OBS
    end

    subgraph AGENT["Schema-Thinking Multi-Agent Harness"]
        L01["Level 0 Quantities -> Level 1 Events -> Level 2 Schemas\nsigma = <R, Phi, P, G, F, Theta> (JSON Archive)"]
        LOOP["Main Agent + Reviewer + Diagnostician + Verifier\nStructural Retrieval S(A, A') (Eq. 14) & Checkpoint Repair"]
        OBS --> L01
        L01 --> LOOP
        LOOP -->|"Fit Material & Repair Action"| SOLV
    end

    subgraph REAL["3. Perform on Real Robot (No Policy Network)"]
        COMP["Compile Predicates to Camera-Visible Subgoals\nReference Trajectory Templates + Checkpoints"]
        EXEC["Real-Time 3-Camera 1 cm Voxel Reconstruction\nRegister Plan -> Fit YAM Arms + Sharpa Hands -> 30 Hz Replay"]
        CHK["Visual Subgoal Check\nFail -> Undo Stage & Retry with Adjusted Target"]
        COMP --> EXEC
        EXEC --> CHK
        CHK -->|"Next Subgoal"| EXEC
    end

    RECON --> SOLV
    LOOP -->|"All Subgoals Passed"| COMP
```

## Inside STRING World: multiphysics solvers and coupled air

General-purpose robotics simulators focus on articulated rigid bodies and cover only subsets of deformable matter (Table 1 compares MuJoCo 4.0, Isaac Sim, Genesis, and Newton against STRING World: none of the four combines intersection-free contact, damage-modeled fracture, audio-producing strings, two-way shell–air coupling, and solver-state observables in one scene). In STRING World, the position-controlled robot (two YAM arms with five-finger Sharpa hands) enters every solver as a prescribed moving boundary—meshes in FEM, fitted spheres in MPM, solid faces in air—and every solver advances on one clock at its own substep rate.

**FEM and barrier-free augmented Lagrangian contact (Section 3.1).** Ropes are tetrahedral hyperelastic solids; cloth, cards, paper, and film are codimensional thin shells with membrane energy per triangle and hinge energy per interior edge whose rest angle yields plastically with hardening so paper retains creases. Implicit Euler minimizes the incremental potential:

$$
E(x) = \frac{1}{2}(x - \tilde{x})^\top M(x - \tilde{x}) + h^2\big(U(x) + U_f(x)\big),
$$

where $\tilde{x} = x^n + hv^n + h^2 M^{-1} f_{\text{ext}}$ is the ballistic target and $U_f$ is the lagged smoothed IPC Coulomb friction potential. To guarantee intersection-free point–triangle and edge–edge contact without IPC’s ill-conditioned log barriers, STRING World keeps distance constraints $c_i(\hat{x}) = d_i + \nabla d_i^\top(\hat{x} - x^{[k]}) - \delta_i \ge 0$ explicit and solves an augmented Lagrangian over the active contact set $\mathcal{I}_C$ with fixed step penalty $\mu$ (one tenth of the largest diagonal entry of $M + h^2 \nabla^2 U$), closed-form slack/multiplier updates $s_i \leftarrow \max(0, c_i - \lambda_i/\mu)$, $\lambda_i \leftarrow \lambda_i - \mu(c_i - s_i)$, and continuous collision detection (CCD) line search $x^{[k+1]} = (1 - \alpha^{[k+1]})x^{[k]} + \alpha^{[k+1]}\hat{x}^{[k+1]}$. When converged, $f_{c,i} = h^{-2}\lambda_i \nabla d_i(x)$ directly supplies exact per-pair contact normal forces.

**Explicit GPU MPM and 1D strings (Section 3.1).** Matter that fractures, compacts, or splashes runs an explicit APIC-MPM loop in Warp across four stages: advection with elastic-plastic return mapping $F_p^E \leftarrow \mathcal{Z}((I + hC_p)F_p^E)$, quadratic B-spline P2G transfer $m_i v_i = \sum_p w_{ip} m_p(v_p + C_p(x_i - x_p))$, grid force update with collider projection $v_i^+ = \Pi_i\!\big(v_i - \frac{h}{m_i}\sum_p V_p^0 P(F_p^E){F_p^E}^\top \nabla w_{ip} + hg\big)$, and G2P velocity/affine gather. Swapping $(P, \mathcal{Z})$ instantiates three distinct regimes:
- **Fracturing solids (bread):** CD-MPM with phase-field damage $d_p \in [0, 1]$ driven by tensile strain energy, degrading shear/tensile stress by $(1 - d_p)^2$ alongside damage-softened von Mises yield.
- **Granular media (snow):** singular-value clamping $[1 - \theta_c, 1 + \theta_s]$ with compaction hardening $e^{\xi(1 - J_p^P)}$ so packed snow coheres.
- **Liquids (water):** tension-free Tait equation of state $p = \frac{K}{\gamma}(J_p^{-\gamma} - 1)$ with FLIP blended into G2P.
- **Strings with audio (harp):** 1D node chains under prestressed axial force, Euler–Bernoulli bending, and frequency-dependent damping stepped symplectically $>1,000\times$ per FEM frame ($6.5\times 10^{-7}$ to $1.9\times 10^{-6}\text{ s}$), whose anchor forces drive a soundboard and cavity for offline acoustic synthesis.

**Energy-consistent two-way shell–air coupling (Section 3.2).** A paper sheet weighs roughly as much as the air it displaces, an added-mass regime where lagged fluid–structure schemes diverge. STRING World simulates incompressible inviscid air on an adaptive GPU octree (advected with particle flow maps) and solves the shell and air jointly in one convex step:

$$
\min_v\; e_s(v) + e_a(Nv), \qquad e_a(\nu) = \min_{u_O}\frac{1}{2}\sum_{f \in O}\rho V_f(u_f - u_f^*)^2 \quad \text{s.t.}\quad D_O u_O + C\nu + D_S u_S = 0,
$$

where $N$ maps shell vertex velocities $v$ to normal wall speeds $\nu$ and $C = D_W\operatorname{diag}(\tau)$ captures wall divergence. Splitting $\nu = Nv$ via consensus ADMM alternates three clean updates: a shell implicit Euler solve with quadratic wall penalty $\beta_f = \rho_s A_f |\tau_f|$, an octree pressure solve with a Robin boundary condition $(L + C\beta^{-1}C^\top) q^{k+1} = -\bar{r}^k$ (handled by the existing multigrid unchanged), and dual impulse update $J^{k+1} = C^\top q^{k+1} = -\nabla e_a$. Because $J$ is the exact gradient of $e_a$, energy exchange stays consistent across the sheet.

That physical fidelity is expensive. In [Table 2](https://arxiv.org/pdf/2611.39251v2#page=6) on one NVIDIA RTX 5090, explicit MPM is fast (**1.25–7.61 ms** per step for 161k–903k particles, 119–373M particle updates/s), while implicit solvers cost **38.5 ms** for harp strings ($h = 2\text{ ms}$), **102.7 ms** per coupled paper-plane step ($h = 0.128\text{ ms}$, ~13 min wall-clock per simulated second), and **355 ms** for the 52-card FEM riffle ($h = 2\text{ ms}$, almost **three minutes per simulated second**). None of the twelve simulated scenes runs in real time; the 52 seconds reported for a shuffle on the robot measure hardware execution alone.

## What does the agent write down?

I came to STRING with a question from [WISP]({{ '/posts/2026/12/wisp-paper-notes/' | relative_url }}). In that work, a vision-language model wrote the weights of a small network that controlled the fingers. What does STRING give the robot after practice?

Start with [the demonstration](https://string-1-0.github.io/#agent). Three calibrated cameras record a person performing the task once. STRING reconstructs the MANO hands and object over time and maps the motion to the robot. A [Codex agent](https://arxiv.org/pdf/2611.39251v2#page=7) writes programs to try variations in simulation, fitting the material parameters to the motion in the recording as it goes. It can rehearse until it reaches every subgoal.

Crucially, STRING World returns per-step **physical observables** (Section 3.3)—contact multipliers $\lambda_i$, forces $f_{c,i}$, friction/slip, air impulses $J_f$, FEM strain/curvature, MPM damage $d_p$ and $J_p^P$, and solver telemetry (active-set changes, CCD hits, $\alpha$, $\omega$, Newton/PCG iterations)—through an MCP-style declarative scene interface. The agent structures what it learns across **four levels** (Level 0 physical quantities $\to$ Level 1 threshold-detected events $\to$ Level 2 physical schemas $\to$ Level 3 task assemblies). Formally, each **physical schema** is a tuple:

$$
\sigma = \langle R,\, \Phi,\, P,\, G,\, F,\, \Theta \rangle,
$$

comprising abstract **roles** $R$ (such as releasing hand, support hand, environment support, placed object), **relations** $\Phi$ over those roles, **predicates** $P$ grounding relations in observables, a **phase graph** $G$ (e.g., $\text{approach} \to \text{contact} \to \text{load} \to \text{release}$), **failure signatures** $F$, and numeric **parameters** $\Theta$ (force bands and timing).

The [agent’s log](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/String_Agent/docs/EVENTS.md) separates a measurement from the lesson the agent draws from it. An *event* preserves a window of samples. Open [the support redistribution record](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/schemas/schema_environment_support_handoff.json) and look for `withdrawal`. The maximum right-hand contact count over samples 40–105 is **2**. Over samples 66–105 it is **0**. That change in the starting point tells you why the agent recommends checking again after the hand moves away.

Each JSON schema record cites the exact event, measured quantity, and sample range behind its guidance, and explicitly records unknowns where evidence runs out. On rope knotting alone ([Table 10](https://arxiv.org/pdf/2611.39251v2#page=19)), two review rounds distilled **five candidate schemas**—*Directional Support* (judge support by signed vertical force, separate from squeeze magnitude), *Contact Identity* (returning total contact count can grip a different rope region), *Support Redistribution*, *Hold Validation* (verify contact persistence and velocity decay during a hold), and *Feed Boundary* (test longer strokes explicitly before scaling short carries). Across seven archived tasks, [Table 11](https://arxiv.org/pdf/2611.39251v2#page=20) logs **105 events and 41 candidate schemas**.

A task assembles several schemas into $A$ with relation set $\Phi_A$. To retrieve a past task assembly $A'$ worth transferring from, STRING computes a structure-mapping score over role bijections $\pi$ ([Equation 14](https://arxiv.org/pdf/2611.39251v2#page=6)):

$$
S(A, A') = \max_{\pi}\frac{|\{\phi \in \Phi_A : \pi(\phi) \in \Phi_{A'}\}|}{|\Phi_A|}.
$$

Because $S$ counts matched relations while ignoring object attributes, a rope matches a shoelace or a deck of cards based on relational structure. If three of four current relations match, the score is 0.75. That’s a retrieval score; it says nothing yet about the probability of a successful shuffle.

In [Figure 3](https://arxiv.org/pdf/2611.39251v2#page=5), the deck takes the rope’s role as the object being set down. The table still takes over from the hands. That gives the agent something to check at the **end** of a shuffle. It still has to work out how to interleave the cards.

## The real robot can’t read the simulator’s forces

The main agent owns the plan and schema records, supported by three sub-agents: a **reviewer** (checks plans before simulation), a **diagnostician** (reads observables from failed rollouts to pinpoint the broken relation and contact pair), and a **verifier** (checks subgoals against rendered views and predicates). During rehearsal, the harness runs five steps: recognize task assembly $A_T$, retrieve the closest past assembly via $S(A, A')$, bind roles and initialize $\Theta$, simulate/diagnose/repair from checkpoints until all subgoals pass, and archive $A_T$.

Because contact multipliers, slip, and air impulses have no physical sensors on the robot, rehearsal compiles every predicate into a **camera-visible goal and consequence**—for example, selecting a cloth corner grasp vertex where both finger pads first exceed 0.5 N in STRING World, and translating “the fist holds both strands” into the fraction of rope voxels left on the table after lifting.

[Appendix G](https://arxiv.org/pdf/2611.39251v2#page=20) follows a simulated knot through 130 seconds and 64 motion segments. The agent keeps the paths between **four goal states** as templates: the crossed ends, the crossing under the fist, the hook point for the index finger, and the ends after tightening.

The first problem is finding the crossing. STRING combines color-masked depth readings from three RGB-D cameras into 1 cm voxels, keeping voxels agreed on by at least two cameras. A single strand stands about 3.5 cm high and two stacked strands about 6 cm, so the robot locates the tallest stack, shifts the plan onto it, fits its model hands to the measured camera views, and re-solves IK for the two YAM arms and Sharpa hands. Trajectories play back at 30 Hz (capped below $45^\circ/\text{s}$, halting if any joint deviates by $>10^\circ$). In [one run](https://arxiv.org/pdf/2611.39251v2#page=6), registration shifted the plan by 5.8 cm, and two rounds of hand fitting cut predicted landing error from 5.9 cm to 0.5 cm (and later aligned the tail hook point from a 6.5 cm shift down to 0.4 cm).

After the lift, **did the fist pick up both strands?** In [the authors’ example](https://arxiv.org/pdf/2611.39251v2#page=6), the cameras still saw **94%** of the crossing’s rope voxels on the table. The robot reset the crossing and closed its hand **1 cm lower**. The fraction fell to **0%**. The cameras could check the consequence of a good grip without measuring grip force.

The authors also [changed the starting positions of the arms and rope](https://arxiv.org/pdf/2611.39251v2#page=25) (Appendix J.2, Figure 10). With the same policy and no further rehearsal, both runs passed through the same subgoals and finished in **13 min 43 s** and **13 min 47 s**, confirming that schema role binding adapts the plan to new initial configurations.

## Full 10-task real-robot results, ablations, and how much comes from shuffling

In [Table 3](https://arxiv.org/pdf/2611.39251v2#page=7) and [Table 12](https://arxiv.org/pdf/2611.39251v2#page=20), each of ten real-world tasks gets **20 hardware trials** (12 tasks are simulated in STRING World; pouring water and playing the harp are simulation-only). Baselines GPT-6 Astra (Max reasoning), Claude Opus 5.5 (High), and Claude Fable 5.1 (High) receive the exact same single human demonstration, robot interface, and STRING World, without the schema harness:

| Real-Robot Task | STRING World Model | GPT-6 Astra | Opus 5.5 | Fable 5.1 | **STRING** | Hardest Subgoal (Rate) | Avg. Time |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: |
| Knot the rope | Articulated rope | 0% | 0% | 0% | **65%** | Thread the loop (65%) | 13.6 min |
| Tie the shoelace | Cable FEM | 0% | 0% | 0% | **25%** | Final pull (25%) | 15.8 min |
| Fold the T-shirt | Cloth FEM | 10% | 15% | 10% | **60%** | Corner grasp / final folds (60%) | 9.1 min |
| Shuffle the cards | Thin shells, AL contact | 0% | 0% | 0% | **80%** | Riffle & release (80%) | 52 s |
| Fold a paper plane | Plastic hinges | 0% | 0% | 0% | **30%** | 2nd & 3rd folds (30%) | 10.3 min |
| Fold a paper box | Plastic hinges | 0% | 0% | 0% | **40%** | Side flaps / closing (40%) | 3.7 min |
| Use the pipette | Liquid + air pressure | 5% | 0% | 0% | **40%** | Aspirate (40%) | 8.1 min |
| Cut and serve bread | Damage MPM | 0% | 0% | 0% | **65%** | Place halves (65%) | 4.0 min |
| Make a snowball | Granular MPM | 10% | 5% | 0% | **65%** | Set down ball (65%) | 3.2 min |
| Fly plane by hair dryer | Shell + coupled air | 0% | 0% | 0% | **30%** | Blow into flight (30%) | 5.9 min |
| **Mean (200 trials)** | — | **2.5%** | **2.0%** | **1.0%** | **50.0%** | — | **7.5 min** |

STRING succeeds in **100 of 200 trials (50.0%)** against **5 of 200 (2.5%)** for GPT-6 Astra. Failures concentrate where a small force on a thin or soft part decides the final stage—the shoelace pull (25%), the second/third paper-plane folds (30%), and blowing the paper plane into flight (30%).

In a [qualitative simulation ablation](https://arxiv.org/pdf/2611.39251v2#page=24) (Section 4.3, Figure 9, Appendix J.1), the authors compare **Bare agent** (no harness, no STRING World), **+ harness on MuJoCo**, and **Full STRING** across three tasks: on the T-shirt, the bare agent mis-specifies cloth parameters and stalls, the harness on MuJoCo folds sleeves into a crumpled garment, and STRING World’s FEM cloth yields a flat squared fold; on bread, all three serve two halves while only STRING World’s damage MPM tears crumb and sheds crumbs; on the hair dryer, only STRING World deforms the paper plane inside a coupled air jet. Appendix J.1 candidly notes that this ablation is qualitative—the nine runs were recorded separately, and the STRING World plane run used scripted hand opening and a pinned plane until release—so how much solver fidelity alone improves real-robot success remains unquantified.

[Table 4](https://string-1-0.github.io/#quantitative) compares the four hardest tasks against learned policies (**FACT**, **T-Rex**, and **$\pi_{0.5}$**), each fine-tuned per task on **10 teleoperated demonstrations and 90 human demonstrations** recorded with a tactile glove. STRING uses one human demonstration per task and trains no policy network.

{% include string-policy-results.html lang="en" %}

The four-task averages are **43.8%** for STRING and **27.5%** for FACT (with T-Rex at 5.0% and $\pi_{0.5}$ at 0%). Shuffling accounts for $50/(50+10+5+0)$, about **77% of the summed advantage**. Give the other three tasks equal weight on their own and the means are **31.7% and 26.7%**, five points apart. The shuffle deserves a closer look.

[Appendix I](https://arxiv.org/pdf/2611.39251v2#page=21) places all the shuffle failures in the riffle, when cards flew out. Once the packets interleaved and the hands released them, the deck settled and the hands withdrew every time (**100%** second-subgoal success). That last stage is precisely where the rope experience might help.

## Which card moved 7.42 mm?

What should the robot check as the hands leave a deck of cards? I looked at [an exploratory simulation]({{ site.data.string_card_motion.source }}) that tracked 54 cards for 40 ms. This is a separate recording from the 52-card benchmark in [Section 4.1](https://arxiv.org/pdf/2611.39251v2#page=7).

For each card the authors tracked a fixed point on the card and another on the thumb. I projected the relative displacement of each pair onto the initial tangent plane, then averaged the lengths of those projections over the 27 cards in each hand.

At 40 ms the means are **6.93 mm on the left and 7.42 mm on the right**, less than half a millimeter apart. Drag the slider from 20 to 40 ms and watch the gap open up *within* the right packet.

{% include string-card-motion.html lang="en" %}

On the left, all 27 values finish between 6.65 and 7.71 mm. On the right, **16 finish below 1.3 mm and the other 11 above 13 mm**. The average falls in a gap where there isn’t a single card.

The [card-specific schema](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/shuffle/experience/schemas/shuffle_layerwise_support.json) asks the agent to inspect individual layers before release. The recording ends at 40 ms. These point pairs tell us how differently the layers moved relative to the thumb. Establishing slip would also require knowing which surfaces were still touching.

## Did the rope experience help?

The [rope-to-cards replay](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/historical_rope_to_shuffle_demo/schema-application.json) shows how the old record could guide a new task. The authors describe the retrieval as an illustration. The replay shows the hands leaving the deck. It lacks the force measurements needed to tell when the table took the load. It also leaves open whether the agent used that record during the successful hardware trials.

**The robot shuffled successfully in 16 of 20 trials. How many would have succeeded without the rope record?**

I’d start just after the cards interleave, with the same bend in each packet and the same finger positions. Give one version the rope record and withhold it from the other. Then measure the **largest displacement of any one card** as the hands retreat, and count how often a finger catches an edge. One card can ruin a shuffle while the rest of the deck barely moves.

Stepping back to the full v2 system, STRING proves that a multiphysics rehearsal engine paired with relational physical schemas can solve remarkably diverse deformable bimanual tasks from a single human video without training a neural policy. At the same time, four practical boundaries remain open: offline rehearsal is slow (19 s to 13 min per simulated second), real-robot execution averages 7.5 min and runs up to 15.8 min due to per-stage registration and retries, camera-only subgoal checks struggle when thin parts hinge on tiny forces (25–30% on shoelace and paper plane), and cross-task schema transfer is demonstrated qualitatively on a single task pair without a controlled ablation measuring its gain on hardware.

**Paper** · [STRING, arXiv:2611.39251v2](https://arxiv.org/abs/2611.39251v2) · December 19, 2026 (v1: November 29, 2026) · [PDF](https://arxiv.org/pdf/2611.39251v2) · [Robot videos](https://string-1-0.github.io/#qualitative) · [Code and evidence](https://github.com/ExcitedButter/STRING)

Zhi Cao, Zesen Zhao, Zixuan Lu, Yining Hong, Peihao Li, Yin Yang, Zhuoqing Mao, Chenfanfu Jiang, Li Fei-Fei, Jiajun Wu and Huang Huang. The first four authors contributed equally. Jiajun Wu and Huang Huang advised the work jointly.

</div>

<div data-lang="zh" markdown="1" style="display: none;">

两只机器手把绳子往桌上放。一次仿真的最后一个采样点，桌面对绳子的支撑力是 **10.85 牛**。换个动作再试，读数保留两位小数，还是 **10.85 牛**。可其中有一次，机器人的小指蹭到了桌面。

我翻了[那次仿真的碰撞记录](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_d589ce939e062bcf52ea19156cb05a0f7a1e70b7c148322fa9c90765cc0467ca.json)。从第一次到最后一次检测到左手小指碰桌，前后只差 **18 毫秒**。仿真器每 0.25 毫秒检查一次碰撞，记下了 73 个发生接触的时间步。受力数据每 25 毫秒才保存一次，落在这段时间里的采样点只有一个。

[STRING](https://string-1-0.github.io/) 让人示范一次，再由编程智能体在自研多物理仿真引擎（**STRING World**）里反复排练。到了真机上，机器人无需遥操作数据或神经网络策略，只凭参考轨迹和一组用相机可检验的条件就完成操作——在十项双臂灵巧手真机任务上取得 **50.0%** 平均成功率（最强通用智能体基线仅 2.5%）。下文先顺着“放绳子 → 洗扑克牌”追查一条物理图式的来龙去脉——两只手都得判断，**什么时候才可以撤手？**——再结合 v2 论文补全整个系统的多物理求解器、图式形式化定义与十项真机完整结果。

## 绳子到底靠谁托着？

研究者从同一个起点出发，试了[三种放绳子的方法](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/schemas/schema_environment_support_handoff.json)。第一种下放得浅，绳子从头到尾都挨着桌面，左手却中途抓脱了。第二种再往下放一些，这回抓住了，小指又擦到了桌面。第三种调整了那根没参与抓握的小指，才避开桌面。

下图取自[第三次仿真保存的 120 个采样点](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_09ef767b75792227a0a97849d9b2e5dc3ed91dfbbf362cd35928e56d2101244f.json)。把滑块拖回起点，再慢慢往右推。最后一秒，留意左手那条线。

{% include string-rope-forces.html lang="zh" %}

一开始，三个力都向上。桌面逐渐接过重量，右手向上托的力从 4.23 牛降到 1.13 牛。左手在每个采样点上都和绳子有两处接触，到最后却在**向下压，压了 1.65 牛**。把这一刻的三个竖直分力加起来，得到 $10.85+1.13-1.65=10.33$ 牛。桌面还得托住左手往下压的那部分力。

假如我给机器人定条规矩，桌面支撑力一过 10 牛就松手，会怎么样？我拿[下放得浅的那次记录](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/events/event_a16bd5f2691a946612b5cc81eb86aa461864a665f4b9b80f23a0f376f99d08e5.json)试了一下。第 2.050 秒，读数第一次越过门槛，跳到了 11.15 牛。往前翻一个采样点，早在 25 毫秒前，**左手就已经抓脱了**。

那就等手和绳子分开，接触数归零了，总该算撤出来了吧？再看[调整小指后，右手往回撤的记录](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/events/event_78c829f4d75e3d533ff45f5eff2960140cc0bfea60b08fcdf2c8df51f6e36c8c.json)。从右手开始撤算起，第 1 秒接触数第一次归零。一连 16 个采样点都是零。到第 1.400 秒，右手又碰上了绳子，还往上托了 **5.40 牛**。

[智能体保存的这条经验](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/README.md#先完成支撑转移再撤去操作手)里，先后顺序很重要。先看物体怎么落到桌上，确认桌面接过了重量，再看闲着的手指有没有空间退出来。分步撤手，最后还要检查物体有没有留在原位。作者把这套关系叫作**支撑力的重新分配**。

## “看一遍、排练、真机执行”完整框架

STRING 由两个紧密耦合的部分构成：从零编写的多物理引擎 **STRING World**（把求解器内部物理量直接暴露给智能体作为观测量），以及遵循“看一遍示范、仿真排练、真机执行”闭环的**图式思考多智能体框架**。

```mermaid
flowchart TD
    subgraph WATCH["1. 看一遍示范（单次人类演示）"]
        CAM3["3 路标定 RGB-D 相机"] --> RECON["4D 重建：MANO 人手 + 物体\n按材质载入 FEM 网格 / 绳索 / MPM 粒子"]
    end

    subgraph WORLD["2. 在 STRING World 中排练（多物理仿真引擎）"]
        SOLV["同钟多求解器协同\nFEM + 无障碍增广拉格朗日接触 | 1D 琴弦 + 声学\nGPU Warp APIC/CD-MPM | 八叉树空气 + Robin ADMM 耦合"]
        OBS["逐帧物理观测量\n接触乘子 lambda_i 与法向力 f_c | 滑移与气动冲量 J_f\n应变、折痕曲率、损伤 d_p | 求解器内部状态"]
        SOLV --> OBS
    end

    subgraph AGENT["图式思考多智能体框架"]
        L01["第 0 层物理量 -> 第 1 层事件 -> 第 2 层物理图式\nsigma = <R, Phi, P, G, F, Theta>（JSON 经验库）"]
        LOOP["主智能体 + 审查 + 诊断 + 验收子智能体\n结构映射检索 S(A, A')（式 14）与检查点修复"]
        OBS --> L01
        L01 --> LOOP
        LOOP -->|"拟合材质参数与修正动作"| SOLV
    end

    subgraph REAL["3. 真机执行（无策略网络）"]
        COMP["将物理谓词编译为相机可见子目标\n保留参考轨迹模板与检查点"]
        EXEC["实时 3 相机 1 cm 体素重建\n配准计划 -> 拟合 YAM 臂 + Sharpa 手 -> 30 Hz 回放"]
        CHK["视觉子目标验收\n未通过 -> 回退本阶段并微调重试"]
        COMP --> EXEC
        EXEC --> CHK
        CHK -->|"进入下一子目标"| EXEC
    end

    RECON --> SOLV
    LOOP -->|"全部子目标通过"| COMP
```

## 拆开 STRING World：多物理求解器与气固双向耦合

通用机器人仿真器主要面向刚体铰链机构，对软体与多相物质的支持互有缺口（表 1 对比了 MuJoCo 4.0、Isaac Sim、Genesis、Newton 与 STRING World：前四者均未能在一个场景里同时覆盖无穿透接触、带损伤模型的断裂、带声学辐射的琴弦、薄壳与空气双向耦合以及求解器内部状态观测）。在 STRING World 中，位置控制的双臂机器人（双 YAM 机械臂 + 五指 Sharpa 灵巧手）以给定运动边界的形式接入所有求解器（FEM 中为网格、MPM 中为拟合球体、空气中为固体面），各求解器共用主时钟并按各自步长子步推进。

**有限元（FEM）与无障碍增广拉格朗日接触（第 3.1 节）。** 绳索建模为四面体超弹性体；衣物、扑克牌、纸张与薄膜建模为余维薄壳，包含三角形薄膜能与内边铰链弯曲能，其中静止二面角带塑性屈服与硬化，因而纸张折完能保持折痕。隐式欧拉法最小化增量势能：

$$
E(x) = \frac{1}{2}(x - \tilde{x})^\top M(x - \tilde{x}) + h^2\big(U(x) + U_f(x)\big),
$$

其中 $\tilde{x} = x^n + hv^n + h^2 M^{-1} f_{\text{ext}}$ 为惯性预测位置，$U_f$ 为滞后一步的平滑 IPC 库仑摩擦势。为保证点—面与边—边接触绝对不穿透、同时避开 IPC 对数障碍函数导致的病态条件数，STRING World 直接保留线性化距离约束 $c_i(\hat{x}) = d_i + \nabla d_i^\top(\hat{x} - x^{[k]}) - \delta_i \ge 0$，在激活接触集 $\mathcal{I}_C$ 上用固定惩罚系数 $\mu$（取 $M + h^2\nabla^2 U$ 最大对角元的 1/10）求解增广拉格朗日，以闭式更新松弛变量与乘子 $s_i \leftarrow \max(0, c_i - \lambda_i/\mu)$、$\lambda_i \leftarrow \lambda_i - \mu(c_i - s_i)$，再以连续碰撞检测（CCD）线搜索更新 $x^{[k+1]} = (1 - \alpha^{[k+1]})x^{[k]} + \alpha^{[k+1]}\hat{x}^{[k+1]}$。收敛后，$f_{c,i} = h^{-2}\lambda_i \nabla d_i(x)$ 直接给出每对接触的显式法向力。

**显式 GPU MPM 与 1D 琴弦（第 3.1 节）。** 发生撕裂、压实或飞溅的物质在 GPU 上用 Warp 运行四阶段显式 APIC-MPM：粒子平流与弹塑性回映 $F_p^E \leftarrow \mathcal{Z}((I + hC_p)F_p^E)$、二次 B 样条 P2G 动量传递 $m_i v_i = \sum_p w_{ip} m_p(v_p + C_p(x_i - x_p))$、网格受力更新与碰撞体投影 $v_i^+ = \Pi_i\!\big(v_i - \frac{h}{m_i}\sum_p V_p^0 P(F_p^E){F_p^E}^\top \nabla w_{ip} + hg\big)$，以及 G2P 速度与仿射矩阵回传。切换本构应力 $P$ 与回映 $\mathcal{Z}$ 即可覆盖三类材料：
- **断裂固体（面包）**：采用 CD-MPM，拉伸应变能驱动相场损伤 $d_p \in [0, 1]$，按 $(1 - d_p)^2$ 退化剪切与拉伸应力，并叠加损伤软化 von Mises 屈服。
- **颗粒介质（雪）**：将 $F_p^E$ 奇异值裁剪到 $[1 - \theta_c, 1 + \theta_s]$ 并按 $e^{\xi(1 - J_p^P)}$ 压实硬化，使雪被搓紧后成团。
- **液体（水）**：采用无拉力的 Tait 状态方程 $p = \frac{K}{\gamma}(J_p^{-\gamma} - 1)$ 并在 G2P 中混入 FLIP。
- **发声琴弦（竖琴）**：采用预应力轴向力 + Euler–Bernoulli 弯曲 + 频变阻尼的 1D 节点链，每个 FEM 步内用辛欧拉推进超 1,000 个微步（$6.5\times 10^{-7}$ 至 $1.9\times 10^{-6}\text{ s}$），锚点力驱动音板与共鸣腔离线合成音频。

**能量一致的气固双向耦合（第 3.2 节）。** 纸张质量与它排开的空气质量相近，属于分区滞后耦合容易发散的高附加质量区。STRING World 在自适应 GPU 八叉树上用粒子流图平流模拟不可压无粘空气，并将薄壳与空气写进同一个凸优化步联合求解：

$$
\min_v\; e_s(v) + e_a(Nv), \qquad e_a(\nu) = \min_{u_O}\frac{1}{2}\sum_{f \in O}\rho V_f(u_f - u_f^*)^2 \quad \text{s.t.}\quad D_O u_O + C\nu + D_S u_S = 0,
$$

其中 $N$ 将薄壳顶点速度 $v$ 映射到壁面法向速度 $\nu$，$C = D_W\operatorname{diag}(\tau)$ 为壁面散度项。引入副本 $\nu = Nv$ 做一致性 ADMM 迭代，交替执行三步：带二次壁面惩罚 $\beta_f = \rho_s A_f |\tau_f|$ 的薄壳隐式欧拉求解、带 Robin 边界条件的八叉树压力方程 $(L + C\beta^{-1}C^\top) q^{k+1} = -\bar{r}^k$（原有几何多重网格无需修改），以及对偶气动冲量更新 $J^{k+1} = C^\top q^{k+1} = -\nabla e_a$。由于 $J$ 精确等于 $e_a$ 的梯度，薄壳与空气间的能量交换保持严格一致。

算得这么细，代价也不小。按[表 2](https://arxiv.org/pdf/2611.39251v2#page=6) 在单张 NVIDIA RTX 5090 上的实测，显式 MPM 速度最快（16.1 万至 90.3 万粒子每步仅 **1.25–7.61 毫秒**，每秒 1.19–3.73 亿次粒子更新）；隐式与耦合求解则贵得多：竖琴弦每步 **38.5 毫秒**（$h = 2\text{ ms}$），纸飞机气固耦合每步 **102.7 毫秒**（$h = 0.128\text{ ms}$，仿真 1 秒需等约 **13 分钟**），52 张牌洗牌仿真往前走 2 毫秒实际要算 **355 毫秒**，仿真 1 秒在现实里要等**将近 3 分钟**。12 个仿真场景均无法实时运行；论文里说洗一次牌平均要 52 秒，只算了真机执行的时间。

## 智能体把什么写进了文件？

在 [WISP]({{ '/posts/2026/12/wisp-paper-notes/' | relative_url }}) 里，视觉语言模型直接写出一个小型神经网络的权重，交给这个网络控制手指。读 STRING 时，我也想知道，等智能体练完，机器人拿到的是什么？

先看[人示范的那一遍](https://string-1-0.github.io/#agent)。三台标定过的相机从不同角度拍摄。STRING 逐帧重建 MANO 人手和物体，把动作映射到机器人身上。[负责排练的 Codex 智能体](https://arxiv.org/pdf/2611.39251v2#page=7)写程序，让机器人在仿真里试不同的动作，同时对照录像中物体的运动估计材料参数。直到仿真里的机器人逐一完成所有子目标，这场排练才算结束。

关键在于，STRING World 通过类 MCP 声明式接口逐帧返回**物理观测量**（第 3.3 节）：接触乘子 $\lambda_i$、法向力 $f_{c,i}$、摩擦滑移、气动冲量 $J_f$、FEM 应变与折痕曲率、MPM 损伤 $d_p$ 与 $J_p^P$，以及求解器诊断记录（激活集变化、CCD 命中、$\alpha$、$\omega$、Newton/PCG 迭代次数）。智能体沿**四个层级**组织经验：第 0 层物理量 $\to$ 第 1 层阈值规则检出的事件 $\to$ 第 2 层物理图式 $\to$ 第 3 层任务图式组合。每条**物理图式**形式化为六元组：

$$
\sigma = \langle R,\, \Phi,\, P,\, G,\, F,\, \Theta \rangle,
$$

包含抽象**角色** $R$（如撤离手、辅助支撑手、环境支撑面、被放物体）、角色间的**关系** $\Phi$、将关系落地到观测量上的**谓词** $P$、**阶段图** $G$（如 $\text{approach} \to \text{contact} \to \text{load} \to \text{release}$）、**失败特征** $F$，以及力区间与时序等**参数** $\Theta$。

翻开[智能体的记录](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/String_Agent/docs/EVENTS.md)，可以分两层看。第一层是**事件**，保留一段连续的采样数据。打开[支撑力重新分配这份记录](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/rope/experience/schemas/schema_environment_support_handoff.json)，搜一下 `withdrawal`，就能找到刚才右手撤离的那一段。取第 40 到 105 号采样点，右手和绳子的接触数最多有 **2** 个。把起点往后挪到第 66 号，最大值就变成了 **0**。为什么手撤开了还得再检查一次？把这两段数据放在一起就明白了。

第二层是**物理图式**（physical schema）。智能体把从事件里归纳出的经验写进一份 JSON 文件，每条判断都能追溯到具体的事件、物理量和采样区间，同时专门留出一栏说明证据的边界与未知混杂因素。仅打绳结一项任务，两轮复盘就提炼出 **5 条候选图式**（[表 10](https://arxiv.org/pdf/2611.39251v2#page=19)）：*定向支撑（Directional Support）*、*接触区域身份（Contact Identity）*、*支撑重分配（Support Redistribution）*、*保持校验（Hold Validation）*与*送绳边界（Feed Boundary）*。[表 11](https://arxiv.org/pdf/2611.39251v2#page=20) 统计了七项归档任务，一共存下 **105 个事件和 41 条候选图式**。

一项任务可以同时用到好几条图式。把当前的图式组合记作 $A$，其中的关系集合记作 $\Phi_A$。要判断以前存下来的另一组图式 $A'$ 值不值得借鉴，STRING 用[公式 14](https://arxiv.org/pdf/2611.39251v2#page=6) 算一算，在所有角色双射 $\pi$ 中，当前关系有多少比例能在 $A'$ 里找到对应：

$$
S(A, A') = \max_{\pi}\frac{|\{\phi \in \Phi_A : \pi(\phi) \in \Phi_{A'}\}|}{|\Phi_A|}.
$$

由于该分数只比对关系结构、忽略物体表面属性，绳子更容易按结构匹配到鞋带或牌叠。假设当前有四条关系，最好的配法能对上三条，就得 0.75 分。这个分数用来挑出值得参考的旧经验；至于洗牌能有几成把握，还得另测。

看[图 3](https://arxiv.org/pdf/2611.39251v2#page=5)，牌叠接替了绳子，扮演“被放下的物体”。桌面的角色没变，还是从双手那里接过重量。这条经验能提醒机器人在洗牌的**最后一步**检查什么。前面怎样让两叠牌交错落下，还得另外想办法。

## 真机读不到仿真里的力，怎么办？

主智能体负责制定计划、管理图式，另外三个子智能体分别负责**审查计划（reviewer）**、**诊断失败（diagnostician）**与**验收子目标（verifier）**。排练回路共五步：从示范中识别任务图式组合 $A_T$；用结构分 $S(A, A')$ 检索最接近的历史组合；绑定角色并初始化参数 $\Theta$；循环仿真、定位失效关系与接触对并从检查点修复；全部子目标通过后归档 $A_T$。

真机上既没有接触乘子也没有气动冲量传感器，因此排练阶段会把每个物理谓词编译成**相机可见的目标与结果**——例如把抓衣角定义为仿真中双指垫首次施加超过 0.5 N 的网格顶点，把“拳头抓牢两股绳”转译为抬手后留在桌面的绳子体素占比。

[附录 G](https://arxiv.org/pdf/2611.39251v2#page=20) 里，打绳结的仿真轨迹长 130 秒，分成 64 段。智能体从中挑出 **4 个目标状态**，依次记下两端怎么交叉、交叉点在拳头下的哪个位置、食指要钩住绳尾的哪一点，以及结打好后两端在哪儿。目标之间的运动轨迹也保留下来，供真机调整。

真机首先得找到交叉点。STRING 把三台 RGB-D 相机测得的空间划成边长 1 厘米的体素，至少两台相机同意才保留。单股绳高约 3.5 厘米，两股叠起来约 6 厘米，找体素堆得最高的地方，就找到了交叉点。机器人把原计划平移到这里，对照相机画面校准手的位置，再为两条 YAM 机械臂和两只 Sharpa 灵巧手重新求解关节运动；轨迹以 30 Hz 执行（关节角速度上限 $45^\circ/\text{s}$，偏差超 $10^\circ$ 即停机）。[有一次](https://arxiv.org/pdf/2611.39251v2#page=6)，整套计划平移了 5.8 厘米，两轮手部配准将预计落点误差从 5.9 厘米缩到 0.5 厘米（后续钩取绳尾时也将 6.5 厘米偏移校准至 0.4 厘米）。

拳头合拢再抬起来，**两股绳子都抓起来了吗？** [论文里的这次尝试](https://arxiv.org/pdf/2611.39251v2#page=6)，第一次抓完，相机看见交叉处仍有 **94%** 的绳子体素留在桌面上。机器人重新摆好交叉处，把手再往下移 **1 厘米**才合拢，这个比例降到了 **0%**。相机测不到握力，却看得见抓牢之后绳子应该去哪儿。

作者还[换了绳子和机械臂的起始位置](https://arxiv.org/pdf/2611.39251v2#page=25)（附录 J.2，图 10），沿用同一套策略、不再重新排练，两次分别用了 **13 分 43 秒**和 **13 分 47 秒**，按相同子目标顺序都打成了结，说明角色绑定能随初始位形迁移计划。

## 十项真机完整结果、消融实验，以及洗牌贡献了多少优势？

[表 3](https://arxiv.org/pdf/2611.39251v2#page=7) 与[表 12](https://arxiv.org/pdf/2611.39251v2#page=20) 汇总了全部十项真机任务（每项 20 次试验；STRING World 共仿真 12 项任务，倒水与弹竖琴仅在仿真中展示）。基线 GPT-6 Astra（Max 推理）、Claude Opus 5.5（High）和 Claude Fable 5.1（High）拥有完全相同的单次示范、真机接口与 STRING World，只缺少图式框架：

| 真机任务 | STRING World 物理模型 | GPT-6 Astra | Opus 5.5 | Fable 5.1 | **STRING** | 瓶颈子目标（通过率） | 平均耗时 |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: |
| 打绳结（Knot the rope） | 铰接绳索 | 0% | 0% | 0% | **65%** | 穿环（65%） | 13.6 min |
| 系鞋带（Tie the shoelace） | 绳缆 FEM | 0% | 0% | 0% | **25%** | 最终拉紧（25%） | 15.8 min |
| 叠 T 恤（Fold the T-shirt） | 布料 FEM | 10% | 15% | 10% | **60%** | 抓衣角 / 最终折叠（60%） | 9.1 min |
| 洗扑克牌（Shuffle the cards） | 薄壳 + AL 接触 | 0% | 0% | 0% | **80%** | 交错拨牌与释放（80%） | 52 s |
| 折纸飞机（Fold a paper plane） | 塑性折痕铰链 | 0% | 0% | 0% | **30%** | 第二、三道折痕（30%） | 10.3 min |
| 折纸盒（Fold a paper box） | 塑性折痕铰链 | 0% | 0% | 0% | **40%** | 侧翼折入 / 压合（40%） | 3.7 min |
| 移液枪操作（Use the pipette） | 液体 + 气压 | 5% | 0% | 0% | **40%** | 吸液（40%） | 8.1 min |
| 切面包并装盘（Cut and serve bread） | 损伤 MPM | 0% | 0% | 0% | **65%** | 夹放两半面包（65%） | 4.0 min |
| 团雪球（Make a snowball） | 颗粒 MPM | 10% | 5% | 0% | **65%** | 放下雪球（65%） | 3.2 min |
| 吹风机放飞纸飞机（Fly plane） | 薄壳 + 耦合空气 | 0% | 0% | 0% | **30%** | 吹起离手（30%） | 5.9 min |
| **平均（共 200 次）** | — | **2.5%** | **2.0%** | **1.0%** | **50.0%** | — | **7.5 min** |

STRING 在 200 次真机试验中成功 **100 次（50.0%）**，GPT-6 Astra 仅成功 **5 次（2.5%）**。失败高度集中在“薄软部件对微小受力敏感”的最后阶段——系鞋带最后拉紧（25%）、纸飞机后两折（30%）以及吹飞纸飞机（30%）。

[图 9](https://arxiv.org/pdf/2611.39251v2#page=24) 与附录 J.1 还给出三项仿真消融（**裸智能体** vs. **加框架跑 MuJoCo** vs. **完整 STRING**）：叠 T 恤时裸智能体把布料参数设错直接卡住，MuJoCo 叠完仍皱成一团，只有 STRING World 的 FEM 布料叠出平整方块；切面包时三组都能端上两半，但只有损伤 MPM 能模拟面包撕裂和碎屑掉落；吹纸飞机时只有 STRING World 求解了气流与柔纸的双向变形。附录 J.1 也坦承该消融属于定性展示（九段运行分别录制，STRING World 纸飞机段使用了脚本化松手与放飞前固定），多物理保真度本身在真机上能贡献多少百分点仍待定量检验。

[表 4](https://string-1-0.github.io/#quantitative) 另选四项最难任务，和训练出来的策略（**FACT**、**T-Rex**、**$\pi_{0.5}$**）比较。三者每项任务都用 **10 条遥操作示范和 90 条戴着触觉手套录制的人类示范**做微调；STRING 每项只看一次人类示范，没有训练策略网络。

{% include string-policy-results.html lang="zh" %}

四项平均成功率，STRING 是 **43.8%**，FACT 是 **27.5%**（T-Rex 为 5.0%，$\pi_{0.5}$ 为 0%）。把末列的差值加起来，洗牌一项就占了 $50/(50+10+5+0)$，约 **77%**。单看其余三项，仍然每项等权，两边的平均成功率分别是 **31.7% 和 26.7%**，相差 5 个百分点。

那就回头细看洗牌。[附录 I](https://arxiv.org/pdf/2611.39251v2#page=21) 说，失败都发生在两叠牌交错落下的阶段，有牌飞了出去。一旦顺利交错、放开，后面让牌叠落稳、把手撤出来，每次都成功了（第二子目标 **100%**）。恰好是这最后一步，可能用得上放绳子的经验。

## 到底哪张牌挪了 7.42 毫米？

放绳子的经验提醒机器人，手撤开时要看东西留在了哪儿。可手里有一叠牌，**该看整叠，还是一张一张看？**

[论文第 4.1 节](https://arxiv.org/pdf/2611.39251v2#page=7) 测仿真速度时用的是 52 张牌。我翻到[另一段仿真记录]({{ site.data.string_card_motion.source }})，用的是 54 张牌，只录了 40 毫秒。作者在每张牌上选一个点，在对应的拇指上也选一个点，一直跟踪这对点。两点相对移动时，一部分运动让牌靠近或远离拇指，另一部分沿着起始时刻的切平面。图里量的是后一部分有多长。

我把左右手各自 27 张牌的读数取了平均。第 40 毫秒，**左边 6.93 毫米，右边 7.42 毫米**，只差了不到半毫米。试着把滑块从 20 毫秒拖到 40 毫秒，留意右边那叠牌里面发生了什么。

{% include string-card-motion.html lang="zh" %}

左边 27 张牌的读数都落在 6.65 到 7.71 毫米之间。右边呢？**16 张低于 1.3 毫米，剩下 11 张全都超过了 13 毫米。** 均值 7.42 毫米，正好落在一张牌也没有的空当里。

作者给洗牌单独记了一条[逐层检查支撑的图式](https://github.com/ExcitedButter/String/blob/857da459e7986f0a3aad13ad3a4d97b3875eb1ad/tasks/shuffle/experience/schemas/shuffle_layerwise_support.json)，提醒智能体松手前看看哪些牌最缺支撑。这 40 毫秒能看出各张牌相对拇指的运动差别。要断定哪张牌真的在指尖打了滑，还得知道当时哪些地方贴在一起。

## 放绳子的经验到底帮了多大忙？

作者在[回放说明](https://github.com/ExcitedButter/STRING/blob/f39e293a4775f7251f77d71a1070d1760801b5d3/tasks/rope/experience/historical_rope_to_shuffle_demo/schema-application.json)里说，画面里调出放绳子的图式，是为了演示旧经验可以怎样用。回放能看到机器手逐渐离开牌叠，却没有记录支撑力的大小和方向，单凭它看不出桌面什么时候接过了重量。真机那几次成功的洗牌，智能体当时有没有查这条记录，回放也回答不了。

**真机洗牌 20 次，成功了 16 次。拿掉放绳子的经验，还能成功几次？**

我会从两叠牌刚交错的那一刻开始做对照。把牌弯到同样的程度，手指也放在同样的位置。一组能查到放绳子的记录，另一组查不到。撤手时，量一量**挪得最远的那张牌**走了多远，再数数有几次手指勾住了牌边。整叠牌看起来纹丝不动，只要带走一张，这次洗牌就可能白费了。

放回完整 v2 系统的视角来看，STRING 证明了“高保真多物理排练 + 关系型物理图式”可以只凭一段人类视频、在不训练神经网络策略的前提下拿下十项极高难度的柔性双臂灵巧任务。但四道现实边界依然清晰：离线仿真很慢（仿真 1 秒需 19 秒至 13 分钟）；真机因逐阶段配准与重试平均耗时 7.5 分钟（最长 15.8 分钟）；仅靠相机验收难以捕捉薄软物体的细微受力（鞋带与纸飞机仅 25–30%）；跨任务图式迁移目前只在一对任务上作了示意性展示，在真机上的净收益仍缺少受控消融。

**论文** · [STRING，arXiv:2611.39251v2](https://arxiv.org/abs/2611.39251v2) · 2026 年 12 月 19 日（v1：2026 年 11 月 29 日） · [PDF](https://arxiv.org/pdf/2611.39251v2) · [真机演示](https://string-1-0.github.io/#qualitative) · [代码与实验记录](https://github.com/ExcitedButter/STRING)

作者为 Zhi Cao、Zesen Zhao、Zixuan Lu、Yining Hong、Peihao Li、Yin Yang、Zhuoqing Mao、Chenfanfu Jiang、Li Fei-Fei、Jiajun Wu 和 Huang Huang。前四位贡献相同，Jiajun Wu 和 Huang Huang 共同指导。

</div>

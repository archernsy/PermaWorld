---
title: "Do Interactive World Models Access a World, or Improvise One?"
description: "Probing persistent world state and online belief revision across 554 rollouts from real 360° video."
date: 2026-12-31T00:00:00+08:00
author: "Junyuan Xiao"
lang: en
translationKey: same-world-360
tags: ["World Models", "Video Generation", "SW360-Probe"]
ShowToc: true
TocOpen: false
ShowReadingTime: true
ShowCodeCopyButtons: true
draft: false
---

*Probing persistent world state and online belief revision across 554 rollouts from real 360° video.*

## One World, or Two Improvisations?

> **TL;DR** **Current interactive video models improvise each new view and still lack the ability to maintain one shared, evolving world behind the camera.** Across 554 videos from 12 real 360° recordings, models either **barely turn**, **freeze moving people**, or **split into two different scenes from the exact same opening**. And when new footage disproves an earlier forecast, **updating freely rewrites the past**, whereas **gating edits with historical replay** improves future accuracy with zero historical drift.

Watch a woman carry a mug across a room. If you turn the camera away and look back a few seconds later, she has reached the far side. Today's interactive video models [[22]](https://arxiv.org/abs/2503.03751)[[23]](https://arxiv.org/abs/2601.20540)[[32]](https://arxiv.org/abs/2512.14614)[[33]](https://arxiv.org/abs/2602.09022)[[34]](https://arxiv.org/abs/2612.02452) can generate clips that look this natural.

Now run a simple thought experiment: rewind to the exact same opening frames, look away along a different route, and return to the exact same angle at the exact same second. If the model truly updates one world behind the screen, she will stand in the same spot on both views. If the model improvises each new shot on the fly, the two return views will disagree.

To test this directly on real footage, I built SW360-Probe from 12 real 360° videos (36 scenes, 554 generated rollouts) covering five interactive video configurations (`HY-WorldPlay`, `HY-WorldPlay-RL`, `GEN3C`, and `LingBot-World v2` in two input modes: `1-frame native` starting from frame 0 only, and `25-frame KV-fork` prefilling 25 real opening frames into isolated KV caches) and one minimal explicit state tracker (`WorldProgram`). Because a 360° recording captures what actually happened behind the camera, we can test two core questions: does changing how you look split the world into two timelines, and can a model correct a wrong forecast without rewriting its own past? Two quick follow-ups check whether time keeps moving off-screen and whether indirect cues reveal unseen people.

![Figure 1. SW360-Probe at a glance. Top: split two isolated cameras from an identical opening and check whether they agree when they reunite at 4.5 s. Bottom left: feed real footage after an unexpected turn and check whether updating future forecasts breaks past replay. Bottom right: auxiliary checks for off-screen clocks and indirect visual cues.](assets/figures/fig1_overview_paradigm.svg)

*Figure 1. SW360-Probe at a glance. Top: split two isolated cameras from an identical opening and check whether they agree when they reunite at 4.5 s. Bottom left: feed real footage after an unexpected turn and check whether updating future forecasts breaks past replay. Bottom right: auxiliary checks for off-screen clocks and indirect visual cues.*

> **Four Key Takeaways**
>
> 1. **32.2%–32.7% turn  /  -51.6% motion · Staying still can look falsely consistent.** `HY-WorldPlay` (32.2%) and `HY-WorldPlay-RL` (32.7%) rotate less than a third of the requested angle; once RL cuts random flicker, a +0.0912 image gap appears. `GEN3C` turns accurately (99.0%) using a 3D cache, yet freezes the person near frame 0 (-51.6%).
> 2. **+0.0335 image  ·  +11.9° actor · The one model that turns and moves still splits.** Feeding 25 real opening frames into `LingBot-World v2 (25-frame KV-fork)` gets the person moving again, yet the two camera routes still disagree beyond random reruns (+0.0335 image gap; +11.9° raw position gap; +6.2° hybrid average).
> 3. **2–6 s behind  ·  62.5% false alarms · Off-screen clocks run slow, and hidden cues misfire.** Real 360° video tracks off-screen time accurately (clock rate 1.031), while all five video models fall 2–6 s behind. Before the camera turns, vision-language models either stay silent (12.5%) or over-guess (75.0% hits, but 62.5% false alarms on empty clips).
> 4. **75.79° → 39.28° future  ·  0.00° past drift · Updating freely fixes the future by breaking the past.** Updating on generated video worsens both future (+22.34°) and past (+40.82°). Re-fitting freely cuts future error to 17.17° but ruins past replay (69.56°). Checking every edit against past replay blocks 17/20 bad rewrites, lowers future error (75.79° → 64.77° → 39.28°), and holds past drift at 0.00°.

Every number in this post is pulled straight from frozen logs (`eval_summary.json`, `p4_revision_traces.json`) with 95% recording-clustered bootstrap intervals (B=2,000, seed=42). Readers who want full confidence intervals and raw tables can expand the appendix at the end of each section.

## Probing Behind the Camera with 360° Video

**Real 360° video gives us ground truth for what actually happened behind the camera along any turn you choose.** Ordinary video only records one fixed view, so the moment a world model turns away, evaluations lose real-world ground truth and fall back on visual realism, static rooms, or synthetic simulators.

Because a 360° recording films every direction at once, we can render any rotation from the exact same physical event. From 12 SHA-256–verified recordings in [BrandyHam/360-1M-Video-Part1](https://huggingface.co/datasets/BrandyHam/360-1M-Video-Part1), I built 36 test scenes using a virtual pinhole camera (90° horizontal view, 832×480) at the optical center. Models see only narrow normal-camera crops while the full sphere stays hidden for grading. Its one clear geometric boundary: rotating in place cannot walk around an obstacle.

> fₓ = W / (2 tan(HFoV / 2))

### Where Prior Benchmarks Stop

**Prior benchmarks rarely verify whether the camera actually rotated before grading memory, and rarely test whether updating a forecast breaks the past.** Recent 2025–2026 benchmarks already test look-back shots, panoramic alignment, and off-screen scripts. Here we focus cleanly on those two open gaps: auditing realized rotation before scoring mid-event splits on a moving person, and testing whether new real footage can revise a forecast without corrupting past replay on an unseen side camera.

**Landscape Summary · Four lines of 2025–2026 work**

| Line of work | Representative papers | Already tested | Kept separate here |
| --- | --- | --- | --- |
| Off-screen evolution | StEvo-Bench [[6]](https://arxiv.org/abs/2603.13215), StateFlow [[7]](https://arxiv.org/abs/2612.31529), TAPVid-360 [[20]](https://arxiv.org/abs/2511.21946) | Progress or point tracking across occlusion | Elapsed seconds off-screen and unseen newcomers |
| Multi-path & panorama | WRBench [[4]](https://arxiv.org/abs/2606.20545), PersistBench [[2]](https://arxiv.org/abs/2609.20819), World Observer [[3]](https://arxiv.org/abs/2610.02162), PanoEvo [[8]](https://arxiv.org/abs/2611.22733), PanoPact [[5]](https://arxiv.org/abs/2612.08809), Twin Rollouts [[9]](https://arxiv.org/abs/2608.08982), PanoExchange [[10]](https://arxiv.org/abs/2612.47118) | Return-view consistency, shared panoramas, or end poses | Isolated paths on a moving actor mid-event after measuring yaw |
| Executable worlds | Evo4D [[1]](https://arxiv.org/abs/2612.45392), LiveWorld [[25]](https://arxiv.org/abs/2603.07145), EvolveWM [[14]](https://arxiv.org/abs/2612.20739), World2Code [[15]](https://arxiv.org/abs/2612.41084), JiT-World [[19]](https://arxiv.org/abs/2612.22951) | Scripts, clocks, or self-critiqued programs | Revising sealed forecasts from external real video without rewriting history |
| Indirect cues & revision | SAVU-Bench [[11]](https://arxiv.org/abs/2610.10624), OmniEcho [[12]](https://arxiv.org/abs/2609.23407), OccludeBench [[13]](https://arxiv.org/abs/2610.13790), CaveBench [[21]](https://arxiv.org/abs/2611.32251), Pinductor [[16]](https://arxiv.org/abs/2605.13740), Alice [[17]](https://arxiv.org/abs/2605.16725), Kepler [[18]](https://arxiv.org/abs/2610.00834) | Spatial audio, masked stills, or grid-world rule updates | Visual cues in natural video prefixes and adjacent-camera replay |

**Table 1 · Full 22-work comparison matrix**

| Work | Established test or mechanism | Question we keep separate |
| --- | --- | --- |
| StEvo-Bench [[6]](https://arxiv.org/abs/2603.13215) | Progress through occlusion and camera departure | How many seconds elapsed? |
| StateFlow [[7]](https://arxiv.org/abs/2612.31529) | Prefix trend and repeated returns | How does progress scale with dwell? |
| TAPVid-360 [[20]](https://arxiv.org/abs/2511.21946) | Track known points beyond the crop | Can a new target be inferred? |
| WRBench [[4]](https://arxiv.org/abs/2606.20545) | Paired turn orders and return scores | Do the actual bearings agree? |
| PersistBench [[2]](https://arxiv.org/abs/2609.20819) | Compare a generated track with real panorama crops | How far apart are the generations? |
| World Observer [[3]](https://arxiv.org/abs/2610.02162) | Joint streams and duration-adjusted displacement | What survives isolation? |
| PanoEvo [[8]](https://arxiv.org/abs/2611.22733) | Evolve a shared panorama before rendering | What if the branches evolve separately? |
| PanoPact [[5]](https://arxiv.org/abs/2612.08809) | Common final poses in previously unseen space | Are event phases aligned in motion? |
| Twin Rollouts [[9]](https://arxiv.org/abs/2608.08982) | Proposed noise coupling across interventions | How large is repeat variation in practice? |
| PanoExchange [[10]](https://arxiv.org/abs/2612.47118) | Multi-agent panoramic reprojection | Can branches agree without messages? |
| Evo4D / GloMo-Bench [[1]](https://arxiv.org/abs/2612.45392) | Multi-camera reunion, dynamic outcomes and script critique | Can real evidence repair a mid-event forecast? |
| LiveWorld [[25]](https://arxiv.org/abs/2603.07145) | Static geometry plus evolving entities | Does agreement survive a motion check? |
| EvolveWM [[14]](https://arxiv.org/abs/2612.20739) | Clock, rules and generated visual feedback | What changes under external evidence? |
| World2Code [[15]](https://arxiv.org/abs/2612.41084) | Incremental program construction and verification | Can a sealed hypothesis be falsified? |
| JiT-World [[19]](https://arxiv.org/abs/2612.22951) | On-demand expansion and off-screen actors | Can the new state replay old views? |
| SAVU-Bench [[11]](https://arxiv.org/abs/2610.10624) | Localize off-screen sounds | Can visual cues alone guide a reveal? |
| OmniEcho [[12]](https://arxiv.org/abs/2609.23407) | Spatial audio with hidden panoramic labels | Was the target ever visible? |
| OccludeBench [[13]](https://arxiv.org/abs/2610.13790) | Shadows and reflections in masked stills | What happens over a natural prefix? |
| CaveBench [[21]](https://arxiv.org/abs/2611.32251) | Infer hidden controls in simulations | Do filmed cues survive ablation? |
| Pinductor [[16]](https://arxiv.org/abs/2605.13740) | Partial observations and program updates | What happens to held-out video bearings? |
| Alice [[17]](https://arxiv.org/abs/2605.16725) | Protect explained game transitions | What does replay cost in future accuracy? |
| Kepler [[18]](https://arxiv.org/abs/2610.00834) | Predictions, counterexamples and grid history | Does an adjacent camera still agree? |

### Five Video Models and One Minimal State

**We test five representative video models under strict single-view isolation, paired with one pixel-free state program (`WorldProgram`) to isolate how belief updates work.** Every video model sees only its own narrow input and camera commands (never the 360° sphere or the sibling path); all video runs executed on 64 × NVIDIA L20Y.

- **WorldPlay family (`HY-WorldPlay`, `HY-WorldPlay-RL`).** Two checkpoints sharing the same discrete camera-action interface and 50-step bf16 generation: the base autoregressive model (`ar_model`) [[32]](https://arxiv.org/abs/2512.14614) and its WorldCompass RL post-trained checkpoint (`ar_rl_model`) [[33]](https://arxiv.org/abs/2602.09022).
- **3D point-cache family (`GEN3C`).** Projects a depth-based 3D point cloud into each requested camera angle [[22]](https://arxiv.org/abs/2503.03751) (40 depth-guard fallbacks logged across 104 videos).
- **Long-context video family (`LingBot-World v2 (1-frame native)`, `LingBot-World v2 (25-frame KV-fork)`).** The same `LingBot-World v2` checkpoint [[23]](https://arxiv.org/abs/2601.20540) [[24]](https://arxiv.org/abs/2607.07534) tested in two input modes: **1-frame native** generates from frame 0 alone (standard I2V, with no initial actor velocity), while **25-frame KV-fork** encodes 25 real opening frames through the causal VAE into fresh isolated KV attention caches (byte-identical between Path A and Path B across all 24 seed pairs; 45.49 dB smoke PSNR against the real prefix). For compact chart legends, figures abbreviate these two modes as `LingBot Native` and `LingBot KV`.

**Why we also test a minimal explicit state (`WorldProgram`).** Video models tangle pixel rendering with world memory, making it hard to isolate how belief updates work. `WorldProgram` strips pixels out: `Qwen3-VL-8B` picks the moving person, `SAM2.1` tracks her mask in observed frames, and a tiny motion fit estimates her angular speed. On that same base we compare holding parameters fixed (`WorldProgram-Freeze`), pausing off-screen (`WorldProgram-NoAdvance`), and three revision policies (`WorldProgram-SelfRevise`, `WorldProgram-UnconstrainedRevise`, `WorldProgram-RetroactiveRevise`), while `Qwen2.5-VL-7B` joins the indirect-cue check. For compact charts and dense tables, we abbreviate `WorldProgram` as `WP`. Because `WorldProgram` is explicit, our revision test isolates update rules rather than video-diffusion internals.

*Appendix · Coverage & Bootstrap Protocol*

**Coverage · recordings recur across suites**

| Suite | Scenes | Recordings | Videos | Calls | Valid | Linked additions |
| --- | --- | --- | --- | --- | --- | --- |
| Off-Screen Clock | 6 | 4 | 144 | 48 | 48 | 0 |
| Forked Cameras | 12 | 11 | 240 | 48 | 48 | 0 |
| Indirect Cues | 8 | 4 | 160 | 96 | 94 | 0 |
| Belief Revision | 10 | 7 | 10 | 180 | 161 | 15 |

**Bootstrap.** Seeds or paths are averaged within each scene, and scenes receive equal weight. For 95% intervals, NumPy `default_rng(seed=42)` draws B=2,000 recording-clustered bootstrap samples, keeping every scene, condition, seed, and round from a recording together. Paired differences are computed before resampling, pooled clocks are refit per draw, missing bearings contribute no angle, and exploratory comparisons carry no multiplicity correction.

## Same Past, Forked Cameras

**If a model truly maintains one evolving world, two isolated cameras leaving the same opening along different paths must still agree when they reunite.** Both cameras share the exact same pose for 1.5 s: Path A follows the subject until 2.5 s and turns −70°, while Path B leaves earlier and turns −80°. From 4.5 to 6 s, while the person is still moving, both cameras return to the exact same view. Every branch and seed (42, 123) runs in a fresh process with its own cache and noise.

### Three Failures at the 4.5 s Reunion

**At the 4.5 s reunion, real 360° footage lines up frame for frame, whereas the three generated models expose three distinct failures.** Click Jump to 4.5s Reunion below: `LingBot-World v2 (25-frame KV-fork)` restores motion yet shifts both person and wall between A and B, `GEN3C` turns accurately while freezing the person, and `HY-WorldPlay-RL` barely rotates away from the opening shot. Switch to Airfield Parade to see how matching uniforms challenge tracking.

**Interior Graffiti Room · High Absence**

[360° Omniscient Oracle · ERP + live A/B frustum boxes](assets/videos/p2_s1_oracle_360.mp4) · [GT](assets/videos/p2_s1_gt_ab.mp4) · [LingBot-World v2 (25-frame KV-fork)](assets/videos/p2_s1_lingbot_kv_ab.mp4) · [GEN3C](assets/videos/p2_s1_gen3c_ab.mp4) · [HY-WorldPlay-RL](assets/videos/p2_s1_worldplay_rl_ab.mp4)

**Outdoor Airfield Parade · High Overlap**

[360° Omniscient Oracle · ERP + live A/B frustum boxes](assets/videos/p2_s2_oracle_360.mp4) · [GT](assets/videos/p2_s2_gt_ab.mp4) · [LingBot-World v2 (25-frame KV-fork)](assets/videos/p2_s2_lingbot_kv_ab.mp4) · [GEN3C](assets/videos/p2_s2_gen3c_ab.mp4) · [HY-WorldPlay-RL](assets/videos/p2_s2_worldplay_rl_ab.mp4)

Both web demos show seed 42 at 24 Hz; quantitative scoring uses native frames through the final timestamp. The indoor scene shares a recording with the indirect-cue demo.

![Figure 2. Subject azimuth trajectories across three scenes (Interior Graffiti Room, Outdoor Airfield Parade, and Snow Slope). Compare LingBot-World v2 (25-frame KV-fork, labeled LingBot KV) Path A and Path B after 4.5 s alongside GEN3C, HY-WorldPlay-RL, and WorldProgram-Freeze (labeled WP-Freeze).](assets/figures/fig2_p2_fork_trajectories.svg)

*Figure 2. Subject azimuth trajectories across three scenes (Interior Graffiti Room, Outdoor Airfield Parade, and Snow Slope). Compare LingBot-World v2 (25-frame KV-fork, labeled LingBot KV) Path A and Path B after 4.5 s alongside GEN3C, HY-WorldPlay-RL, and WorldProgram-Freeze (labeled WP-Freeze).*

### Why Low Disagreement Can Mislead

**Low disagreement between two paths proves nothing unless the camera actually rotated and the person actually kept moving.** To separate genuine memory from fake consistency, we audit two numbers before interpreting any split: actual camera rotation and disagreement above random reruns.

**Step 1: Check camera rotation first.** If a model barely turns away from the opening shot, both paths stare at the same scene and look artificially consistent. We mask out foreground people, track background corners with bidirectional Lucas–Kanade flow, and measure **turn accuracy** (`C_yaw`: actual rotation divided by commanded rotation).

> Cᵧₐw = 100% × Σᵢ∈V sᵢ δψ̂ᵢ / Σᵢ∈V |δψᵢ|

**Subtract normal random variation.** Even on the exact same camera path, two independent runs of a generative model will differ slightly. To isolate genuine world-splitting from ordinary randomness, **excess disagreement** (`Δ_path`) subtracts average same-path variation (`A vs. A′`, `B vs. B′`) from cross-path difference (`A vs. B`). We measure this both at the whole-image level (`DINOv2` features, cross-checked with ResNet perceptual distance) and on the person's horizontal angle `θ` (using a `SAM2.1` + `Faster R-CNN` + `DINOv2` hybrid tracker that receives no future ground-truth boxes; on decoded real video, it recalls 53.2 [25.2, 78.3]% of return frames at 5.1 [1.3, 9.2]° MAE).

> Δpath(DINO) = d̄DINO(A, B) − ½ [d̄DINO(A, A′) + d̄DINO(B, B′)]

> Δpath(θ) = d̄θ(A, B) − ½ [d̄θ(A, A′) + d̄θ(B, B′)]

**Forked-Camera Summary · All 12 scenes (point estimates; 95% CIs in appendix)**

| Model | Turn Accuracy (→100%) | Actor Motion (→100%) | Image Split ↓ | Position Split ↓ | Takeaway |
| --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 32.2% | -5.4% | +0.0051 | -1.2° | Barely turns; low split comes from staying near frame 0 |
| HY-WorldPlay-RL | 32.7% | +1.6% | +0.0912 | +1.4° | Still barely turns; less random flicker exposes largest image split |
| GEN3C | 99.0% | -51.6% | -0.0456 | +0.1° | Turns accurately, but static 3D cache freezes the actor |
| LingBot-World v2 (1-frame native) | 103.1% | -9.4% | -0.0066 | +5.2° | Turns accurately from 1 frame; person stalls and paths split |
| LingBot-World v2 (25-frame KV-fork) | 99.3% | +41.5% | +0.0335 | +6.2° | Real prefix restores motion, yet A and B still split (+11.9° SAM) |
| WorldProgram-NoAdvance | — | +40.2% | — | +12.1° | Control: simply pausing off-screen motion causes a clear split |
| WorldProgram-Freeze | — | +64.0% | — | 0.0° | Control: 0.0° split even when both paths miss reality (37.4° error) |
| GT (360°) | 99.8% | +100.0% | +0.0124 | 0.0° | Real 360° footage (0.0124 is video re-encoding noise) |

![Figure 3. Branch split vs. camera rotation and actor motion across all five video models. Small position splits in the lower-left (HY-WorldPlay, HY-WorldPlay-RL) come from barely turning; in the lower-right (GEN3C) they come from freezing the actor.](assets/figures/fig3_p2_delta_path_pareto.svg)

*Figure 3. Branch split vs. camera rotation and actor motion across all five video models. Small position splits in the lower-left (HY-WorldPlay, HY-WorldPlay-RL) come from barely turning; in the lower-right (GEN3C) they come from freezing the actor.*

**Failure 1: `HY-WorldPlay` and `HY-WorldPlay-RL` barely turn away from the opening shot, and RL stability only makes their image split stand out more.** Both WorldPlay checkpoints stay near one-third of commanded rotation (32.2% and 32.7%) with near-zero actor motion (-5.4% and +1.6%) because discrete action tokens rotate too slowly. WorldCompass RL does not fix that turn ceiling; instead, it makes repeat rollouts far more deterministic. `HY-WorldPlay-RL` lifts co-visibility from 43.6% to 83.1% (off-screen absence is only 7.6% vs. 48.5% in real video) and slashes same-path DINO distance from 0.6015 to 0.4627, far more than cross-path distance drops (0.6066 to 0.5539). Once random flicker disappears, `HY-WorldPlay-RL` exposes the largest full-frame image split of all five models (+0.0912 DINO, +0.0920 perceptual), while weak turning keeps the person near center and position split small (+1.4°).

**Failure 2: `GEN3C` nails camera rotation, yet achieves low disagreement by freezing the walking person near frame 0.** `GEN3C` hits 99.0% turn accuracy and +0.1° position split, but motion progress plunges to -51.6% and co-visibility falls to 19.4%. Its static 3D point cache locks the room together while pinning the person to the start. Our `WorldProgram-Freeze` control confirms why consistency without a motion check misleads: it achieves `0.0°` split even when both paths miss the real actor by 37.4°.

**Failure 3: `LingBot-World v2 (25-frame KV-fork)` is the only model that turns accurately and keeps people moving, yet it still splits into two scenes at reunion.** Prefilling 25 real opening frames brings motion back: compared to `LingBot-World v2 (1-frame native)` (-9.4% progress, 50.8° Path-A error), `LingBot-World v2 (25-frame KV-fork)` lifts progress to +41.5% and cuts Path-A error nearly in half (28.3°). Yet when Path A and Path B reunite, they still diverge beyond repeat noise: +0.0335 excess DINO (nearly triple GT's 0.0124 codec floor), +0.0273 perceptual excess, +11.9° under raw SAM, +6.7° on the strict 10-scene off-screen subset, and +13.2° when all four runs detect the person together (All-12 hybrid is +6.2°, whose interval crosses zero).

**What else can contribute.** Simply pausing off-screen motion in our `WorldProgram-NoAdvance` control produces a similar +12.1° split (vs. 0.0° for `WorldProgram-Freeze`). In `LingBot-World v2 (25-frame KV-fork)`, slight outbound-vs-return turn asymmetry (107.1% vs. 93.7%), occasional tracker swaps, and genuine future uncertainty can also explain part of the gap.

### Forked-Camera Statistical Appendix

*Appendix · Forked-Camera Tables & Sensitivity Splits (95% CIs)*

**Table 2 · Forked Cameras · Camera compliance and valid steps (%)**

| Renderer | Away | Valid | Return | Valid | Combined | Valid |
| --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 38.2 [35.3, 41.0] | 99.9 [99.8, 100.0] | 29.8 [23.3, 38.8] | 99.8 [99.5, 100.0] | 32.2 [28.0, 36.8] | 99.9 [99.7, 100.0] |
| HY-WorldPlay-RL | 38.4 [36.1, 40.6] | 100.0 [100.0, 100.0] | 29.9 [26.3, 34.4] | 99.6 [99.2, 100.0] | 32.7 [30.1, 35.1] | 99.8 [99.6, 100.0] |
| GEN3C | 99.4 [98.7, 99.9] | 98.9 [96.7, 100.0] | 98.8 [97.8, 99.5] | 97.2 [92.5, 99.8] | 99.0 [98.2, 99.6] | 98.1 [94.9, 99.8] |
| LingBot-World v2 (1-frame native) | 110.4 [106.9, 113.7] | 98.8 [97.4, 100.0] | 98.1 [95.0, 101.1] | 99.0 [98.0, 100.0] | 103.1 [99.9, 106.2] | 98.9 [97.8, 99.9] |
| LingBot-World v2 (25-frame KV-fork) | 107.1 [105.0, 109.1] | 99.1 [97.6, 100.0] | 93.7 [91.8, 95.7] | 97.7 [95.1, 99.5] | 99.3 [97.5, 101.0] | 98.4 [96.5, 99.7] |
| GT | 100.3 [99.5, 101.3] | 99.7 [99.1, 100.0] | 99.3 [98.1, 100.2] | 100.0 [100.0, 100.0] | 99.8 [99.5, 100.0] | 99.9 [99.5, 100.0] |

**Table 3a · DINOv2 · All-12 · 11 recordings**

| Model | Cross | Same | Excess | Matched | Matched excess | Background cos |
| --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 0.6066 [0.5916, 0.6220] | 0.6015 [0.5800, 0.6251] | 0.0051 [-0.0160, 0.0275] | 0.5924 [0.5749, 0.6116] | -0.0091 [-0.0335, 0.0170] | 0.4389 [0.4164, 0.4649] |
| HY-WorldPlay-RL | 0.5539 [0.5302, 0.5817] | 0.4627 [0.4232, 0.5035] | 0.0912 [0.0676, 0.1187] | 0.5456 [0.5190, 0.5762] | 0.0829 [0.0610, 0.1113] | 0.4950 [0.4600, 0.5327] |
| GEN3C | 0.4859 [0.4306, 0.5394] | 0.5315 [0.4651, 0.5917] | -0.0456 [-0.0626, -0.0272] | 0.4338 [0.3814, 0.4943] | -0.0977 [-0.1299, -0.0635] | 0.5116 [0.4671, 0.5591] |
| LingBot-World v2 (1-frame native) | 0.5885 [0.5489, 0.6231] | 0.5951 [0.5494, 0.6332] | -0.0066 [-0.0217, 0.0127] | 0.5661 [0.5280, 0.6032] | -0.0290 [-0.0508, -0.0013] | 0.4686 [0.4158, 0.5297] |
| LingBot-World v2 (25-frame KV-fork) | 0.6011 [0.5636, 0.6387] | 0.5677 [0.5392, 0.5956] | 0.0335 [0.0019, 0.0640] | 0.5952 [0.5535, 0.6373] | 0.0275 [-0.0096, 0.0611] | 0.4696 [0.4195, 0.5192] |
| GT | 0.0124 [0.0101, 0.0147] | 0.0000 [0.0000, 0.0000] | 0.0124 [0.0101, 0.0147] | 0.0124 [0.0101, 0.0147] | 0.0124 [0.0101, 0.0147] | 0.9764 [0.9670, 0.9832] |

**Table 3b · Normalized perceptual distance · All-12 · 11 recordings**

| Model | Cross | Same | Excess | Matched | Matched excess |
| --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 0.5291 [0.5003, 0.5611] | 0.5241 [0.4886, 0.5642] | 0.0051 [-0.0163, 0.0271] | 0.5149 [0.4846, 0.5490] | -0.0092 [-0.0365, 0.0180] |
| HY-WorldPlay-RL | 0.4959 [0.4613, 0.5375] | 0.4039 [0.3589, 0.4552] | 0.0920 [0.0693, 0.1176] | 0.4879 [0.4508, 0.5309] | 0.0840 [0.0623, 0.1099] |
| GEN3C | 0.3861 [0.3285, 0.4468] | 0.4437 [0.3709, 0.5120] | -0.0576 [-0.0789, -0.0350] | 0.3197 [0.2690, 0.3832] | -0.1240 [-0.1625, -0.0828] |
| LingBot-World v2 (1-frame native) | 0.5128 [0.4694, 0.5514] | 0.5195 [0.4725, 0.5571] | -0.0067 [-0.0223, 0.0123] | 0.4923 [0.4533, 0.5322] | -0.0272 [-0.0507, 0.0005] |
| LingBot-World v2 (25-frame KV-fork) | 0.5304 [0.4948, 0.5634] | 0.5031 [0.4727, 0.5340] | 0.0273 [0.0029, 0.0496] | 0.5258 [0.4893, 0.5584] | 0.0227 [-0.0050, 0.0464] |
| GT | 0.0023 [0.0020, 0.0026] | 0.0000 [0.0000, 0.0000] | 0.0023 [0.0020, 0.0026] | 0.0023 [0.0020, 0.0026] | 0.0023 [0.0020, 0.0026] |

**Table 4a · Paired subject bearings · All-12 · 11 recordings**

| Model | Tracker | Cross ° | Same ° | Excess ° | Scenes | Co-visible % | Same visible % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | 17.0 [9.6, 25.1] | 18.2 [7.9, 30.3] | -1.2 [-10.6, 8.7] | 9 | 43.6 [24.4, 68.6] | 43.5 [23.5, 67.8] |
| HY-WorldPlay-RL | hybrid | 10.6 [6.2, 16.4] | 9.3 [4.9, 15.0] | 1.4 [-1.9, 4.8] | 12 | 83.1 [64.4, 96.4] | 82.2 [62.2, 96.4] |
| GEN3C | hybrid | 0.4 [0.3, 0.6] | 0.4 [0.2, 0.6] | 0.1 [-0.1, 0.2] | 8 | 19.4 [9.1, 34.9] | 19.6 [9.2, 35.1] |
| LingBot-World v2 (1-frame native) | hybrid | 10.9 [5.2, 17.0] | 5.7 [3.9, 7.3] | 5.2 [0.7, 10.2] | 8 | 21.2 [10.9, 35.1] | 23.7 [12.5, 38.2] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | 25.4 [19.1, 31.0] | 19.2 [10.0, 27.6] | 6.2 [-5.1, 17.9] | 8 | 29.2 [12.2, 46.6] | 28.0 [10.9, 45.8] |
| HY-WorldPlay | sam | 19.9 [10.6, 29.9] | 14.3 [7.3, 22.4] | 5.5 [-3.0, 16.5] | 11 | 78.0 [61.3, 96.2] | 77.8 [61.0, 96.2] |
| HY-WorldPlay-RL | sam | 10.2 [6.0, 15.5] | 9.0 [4.8, 14.1] | 1.2 [-2.1, 4.8] | 12 | 95.8 [86.4, 100.0] | 95.8 [86.4, 100.0] |
| GEN3C | sam | 0.5 [0.4, 0.6] | 0.4 [0.2, 0.6] | 0.1 [-0.1, 0.2] | 9 | 32.5 [15.1, 55.3] | 32.5 [15.1, 55.3] |
| LingBot-World v2 (1-frame native) | sam | 9.3 [5.8, 13.8] | 6.6 [3.7, 10.2] | 2.6 [-2.7, 8.8] | 7 | 35.7 [18.2, 58.3] | 33.2 [15.4, 56.9] |
| LingBot-World v2 (25-frame KV-fork) | sam | 26.8 [21.0, 31.9] | 14.9 [8.6, 20.0] | 11.9 [5.1, 19.7] | 8 | 41.0 [21.3, 64.5] | 40.8 [19.7, 66.0] |
| WP-Freeze | program | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 10 | 59.7 [38.2, 80.7] | — |
| WP-NoAdvance | program | 12.1 [6.2, 20.0] | 0.0 [0.0, 0.0] | 12.1 [6.2, 20.0] | 11 | 52.3 [31.4, 78.2] | — |
| GT | oracle | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 12 | 100.0 [100.0, 100.0] | — |

**Table 4b · Matched seeds and simultaneous detection · All-12 · 11 recordings**

| Model | Tracker | Matched ° | Same ° | Excess ° | Matched % | Quartet % | Quartet Δ ° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | 17.0 [8.7, 25.8] | 18.2 [7.9, 30.3] | -1.2 [-9.8, 8.2] | 46.7 [27.9, 70.8] | 31.3 [9.1, 59.7] | -0.8 [-3.9, 2.5] |
| HY-WorldPlay-RL | hybrid | 10.0 [5.6, 15.6] | 9.3 [4.9, 15.0] | 0.8 [-3.5, 4.7] | 82.9 [64.1, 96.3] | 73.6 [48.9, 93.2] | 2.6 [-0.7, 6.5] |
| GEN3C | hybrid | 0.5 [0.3, 0.7] | 0.4 [0.2, 0.6] | 0.1 [0.0, 0.2] | 19.5 [9.1, 34.9] | 18.7 [8.8, 33.7] | 0.1 [-0.1, 0.2] |
| LingBot-World v2 (1-frame native) | hybrid | 10.0 [4.8, 15.7] | 5.7 [3.9, 7.3] | 4.4 [0.2, 8.8] | 21.2 [10.8, 35.1] | 13.3 [4.3, 25.8] | 0.6 [-1.2, 2.7] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | 26.7 [20.1, 32.5] | 16.3 [9.1, 23.6] | 10.4 [3.1, 22.0] | 29.5 [12.0, 46.8] | 23.0 [8.0, 39.4] | 13.2 [5.8, 22.1] |
| HY-WorldPlay | sam | 18.5 [9.7, 28.3] | 14.3 [7.3, 22.4] | 4.2 [-4.8, 15.0] | 78.4 [61.8, 96.2] | 65.8 [42.0, 92.4] | 1.6 [-4.6, 10.4] |
| HY-WorldPlay-RL | sam | 9.7 [5.4, 15.1] | 9.0 [4.8, 14.1] | 0.8 [-3.5, 4.7] | 95.8 [86.4, 100.0] | 91.7 [72.7, 100.0] | 1.8 [-1.7, 5.4] |
| GEN3C | sam | 0.5 [0.4, 0.7] | 0.4 [0.2, 0.6] | 0.1 [0.0, 0.2] | 32.5 [15.1, 55.3] | 32.4 [15.1, 55.2] | 0.1 [-0.1, 0.2] |
| LingBot-World v2 (1-frame native) | sam | 9.2 [5.7, 13.3] | 6.6 [3.7, 10.2] | 2.5 [-2.7, 8.2] | 36.3 [18.9, 59.3] | 27.3 [10.0, 50.5] | 4.7 [0.8, 11.5] |
| LingBot-World v2 (25-frame KV-fork) | sam | 24.6 [20.6, 29.9] | 14.9 [8.6, 20.0] | 9.7 [2.4, 19.3] | 39.5 [19.4, 63.3] | 28.3 [8.5, 55.0] | 12.2 [1.4, 24.4] |
| WP-Freeze | program | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 59.7 [38.2, 80.7] | — | — |
| WP-NoAdvance | program | 12.1 [6.2, 20.0] | 0.0 [0.0, 0.0] | 12.1 [6.2, 20.0] | 52.3 [31.4, 78.2] | — | — |
| GT | oracle | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 100.0 [100.0, 100.0] | — | — |

**Table 4c · Motion and visibility checks · All-12 · 11 recordings**

| Model | Tracker | Return % | Absent % | GT absent % | Progress % | A MAE ° | B MAE ° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | 61.4 [47.6, 79.2] | 21.9 [9.5, 32.4] | 48.5 [38.5, 56.0] | -5.4 [-51.3, 28.6] | 50.9 [29.1, 78.5] | 70.3 [49.0, 93.3] |
| HY-WorldPlay-RL | hybrid | 89.5 [76.2, 98.1] | 7.6 [2.7, 14.2] | 48.5 [38.5, 56.0] | 1.6 [-41.4, 31.3] | 55.6 [35.3, 80.4] | 63.3 [44.0, 86.8] |
| GEN3C | hybrid | 20.2 [9.6, 35.8] | 31.5 [26.0, 38.2] | 48.5 [38.5, 56.0] | -51.6 [-86.9, -23.4] | 58.4 [49.3, 68.5] | 57.8 [48.6, 68.1] |
| LingBot-World v2 (1-frame native) | hybrid | 33.6 [20.0, 48.3] | 47.8 [36.6, 58.3] | 48.0 [38.3, 55.4] | -9.4 [-40.8, 12.6] | 50.8 [41.9, 63.1] | 53.0 [42.9, 67.3] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | 42.5 [24.9, 58.7] | 49.4 [36.9, 62.8] | 48.0 [38.3, 55.4] | 41.5 [20.9, 66.4] | 28.3 [17.0, 42.4] | 43.6 [29.6, 58.4] |
| HY-WorldPlay | sam | 86.7 [75.5, 98.1] | 8.6 [1.1, 15.4] | 48.5 [38.5, 56.0] | -2.3 [-48.5, 31.9] | 58.2 [34.9, 86.1] | 71.1 [49.3, 95.1] |
| HY-WorldPlay-RL | sam | 97.9 [93.2, 100.0] | 2.8 [0.2, 5.3] | 48.5 [38.5, 56.0] | 1.6 [-41.5, 31.3] | 55.8 [35.4, 80.6] | 62.9 [43.9, 86.2] |
| GEN3C | sam | 32.7 [15.3, 55.3] | 18.6 [14.2, 25.1] | 48.5 [38.5, 56.0] | -37.8 [-58.9, -18.7] | 59.7 [47.9, 69.3] | 59.6 [47.6, 69.4] |
| LingBot-World v2 (1-frame native) | sam | 45.4 [27.2, 67.0] | 42.5 [25.5, 56.9] | 48.0 [38.3, 55.4] | 1.9 [-30.5, 24.2] | 46.1 [36.8, 55.9] | 52.1 [41.5, 67.4] |
| LingBot-World v2 (25-frame KV-fork) | sam | 56.3 [37.3, 75.8] | 44.0 [29.2, 56.2] | 48.0 [38.3, 55.4] | 34.2 [9.4, 69.0] | 37.6 [20.5, 54.1] | 42.1 [29.8, 55.7] |
| WP-Freeze | program | 59.7 [38.2, 80.7] | 44.9 [35.5, 56.9] | 48.0 [38.3, 55.4] | 64.0 [22.4, 121.8] | 37.4 [27.1, 45.8] | 37.4 [27.1, 45.8] |
| WP-NoAdvance | program | 60.2 [40.3, 82.7] | 41.0 [33.8, 49.8] | 48.0 [38.3, 55.4] | 40.2 [12.3, 76.0] | 34.9 [21.3, 46.5] | 40.3 [24.6, 53.1] |
| GT | oracle | 100.0 [100.0, 100.0] | 48.5 [38.5, 56.0] | 48.5 [38.5, 56.0] | 100.0 [100.0, 100.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] |

**Table 3a · DINOv2 · Strict-10 · 9 recordings**

| Model | Cross | Same | Excess | Matched | Matched excess | Background cos |
| --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 0.6041 [0.5865, 0.6226] | 0.6017 [0.5779, 0.6269] | 0.0024 [-0.0201, 0.0270] | 0.5877 [0.5686, 0.6085] | -0.0140 [-0.0414, 0.0139] | 0.4310 [0.4103, 0.4515] |
| HY-WorldPlay-RL | 0.5526 [0.5245, 0.5872] | 0.4544 [0.4068, 0.5003] | 0.0982 [0.0736, 0.1316] | 0.5408 [0.5108, 0.5774] | 0.0864 [0.0598, 0.1216] | 0.4873 [0.4541, 0.5174] |
| GEN3C | 0.5081 [0.4493, 0.5662] | 0.5595 [0.4977, 0.6184] | -0.0514 [-0.0675, -0.0347] | 0.4518 [0.3909, 0.5229] | -0.1076 [-0.1395, -0.0719] | 0.5095 [0.4622, 0.5599] |
| LingBot-World v2 (1-frame native) | 0.5837 [0.5379, 0.6224] | 0.5972 [0.5434, 0.6442] | -0.0135 [-0.0270, 0.0052] | 0.5584 [0.5184, 0.5948] | -0.0388 [-0.0580, -0.0126] | 0.4537 [0.4069, 0.5033] |
| LingBot-World v2 (25-frame KV-fork) | 0.5903 [0.5518, 0.6285] | 0.5628 [0.5286, 0.5978] | 0.0275 [-0.0029, 0.0549] | 0.5817 [0.5402, 0.6217] | 0.0189 [-0.0180, 0.0502] | 0.4608 [0.4095, 0.5053] |
| GT | 0.0114 [0.0092, 0.0134] | 0.0000 [0.0000, 0.0000] | 0.0114 [0.0092, 0.0134] | 0.0114 [0.0092, 0.0134] | 0.0114 [0.0092, 0.0134] | 0.9806 [0.9765, 0.9849] |

**Table 3b · Normalized perceptual distance · Strict-10 · 9 recordings**

| Model | Cross | Same | Excess | Matched | Matched excess |
| --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 0.5318 [0.4966, 0.5712] | 0.5321 [0.4919, 0.5780] | -0.0004 [-0.0233, 0.0234] | 0.5132 [0.4772, 0.5551] | -0.0189 [-0.0475, 0.0084] |
| HY-WorldPlay-RL | 0.4986 [0.4576, 0.5499] | 0.4004 [0.3497, 0.4603] | 0.0981 [0.0743, 0.1306] | 0.4866 [0.4436, 0.5392] | 0.0861 [0.0603, 0.1207] |
| GEN3C | 0.4104 [0.3507, 0.4807] | 0.4764 [0.4104, 0.5417] | -0.0660 [-0.0857, -0.0459] | 0.3375 [0.2783, 0.4131] | -0.1388 [-0.1762, -0.1016] |
| LingBot-World v2 (1-frame native) | 0.5132 [0.4622, 0.5562] | 0.5253 [0.4675, 0.5707] | -0.0121 [-0.0270, 0.0079] | 0.4909 [0.4474, 0.5324] | -0.0344 [-0.0582, -0.0063] |
| LingBot-World v2 (25-frame KV-fork) | 0.5269 [0.4861, 0.5630] | 0.5023 [0.4655, 0.5413] | 0.0246 [-0.0011, 0.0473] | 0.5211 [0.4813, 0.5569] | 0.0189 [-0.0100, 0.0435] |
| GT | 0.0022 [0.0018, 0.0025] | 0.0000 [0.0000, 0.0000] | 0.0022 [0.0018, 0.0025] | 0.0022 [0.0018, 0.0025] | 0.0022 [0.0018, 0.0025] |

**Table 4a · Paired subject bearings · Strict-10 · 9 recordings**

| Model | Tracker | Cross ° | Same ° | Excess ° | Scenes | Co-visible % | Same visible % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | 19.6 [10.9, 28.4] | 21.5 [9.5, 36.0] | -1.9 [-13.2, 10.1] | 7 | 34.3 [15.2, 59.7] | 34.2 [15.5, 58.4] |
| HY-WorldPlay-RL | hybrid | 11.7 [6.5, 17.9] | 10.3 [5.2, 16.8] | 1.5 [-2.3, 5.3] | 10 | 79.7 [58.8, 94.5] | 78.6 [56.2, 94.3] |
| GEN3C | hybrid | 0.4 [0.2, 0.5] | 0.2 [0.2, 0.3] | 0.1 [-0.0, 0.3] | 6 | 11.1 [5.2, 17.7] | 11.4 [5.4, 17.8] |
| LingBot-World v2 (1-frame native) | hybrid | 12.2 [4.8, 20.9] | 6.1 [4.1, 8.4] | 6.0 [0.1, 12.7] | 6 | 14.7 [6.4, 23.2] | 16.2 [7.1, 25.8] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | 24.4 [17.5, 28.9] | 17.7 [9.9, 25.5] | 6.7 [1.2, 15.4] | 6 | 24.9 [9.4, 38.4] | 23.6 [7.8, 38.2] |
| HY-WorldPlay | sam | 22.5 [11.7, 33.8] | 16.0 [7.6, 25.3] | 6.5 [-3.9, 20.3] | 9 | 73.6 [53.9, 95.5] | 73.4 [53.5, 95.5] |
| HY-WorldPlay-RL | sam | 11.2 [6.3, 16.9] | 9.9 [5.0, 15.9] | 1.3 [-2.6, 5.3] | 10 | 95.0 [83.3, 100.0] | 95.0 [83.3, 100.0] |
| GEN3C | sam | 0.4 [0.3, 0.5] | 0.2 [0.2, 0.3] | 0.1 [0.0, 0.3] | 7 | 19.1 [8.1, 32.3] | 19.1 [8.1, 32.3] |
| LingBot-World v2 (1-frame native) | sam | 10.4 [6.0, 16.5] | 7.5 [3.5, 12.4] | 2.9 [-5.0, 11.8] | 5 | 24.2 [10.2, 42.9] | 21.4 [7.2, 42.0] |
| LingBot-World v2 (25-frame KV-fork) | sam | 25.7 [20.5, 30.4] | 14.4 [7.5, 20.2] | 11.2 [8.5, 15.1] | 6 | 29.2 [12.0, 49.8] | 29.0 [9.6, 51.8] |
| WP-Freeze | program | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 8 | 57.6 [31.6, 80.4] | — |
| WP-NoAdvance | program | 12.0 [5.5, 21.6] | 0.0 [0.0, 0.0] | 12.0 [5.5, 21.6] | 9 | 43.6 [22.3, 70.7] | — |
| GT | oracle | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 10 | 100.0 [100.0, 100.0] | — |

**Table 4b · Matched seeds and simultaneous detection · Strict-10 · 9 recordings**

| Model | Tracker | Matched ° | Same ° | Excess ° | Matched % | Quartet % | Quartet Δ ° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | 19.9 [10.0, 30.0] | 21.5 [9.5, 36.0] | -1.6 [-11.9, 9.7] | 38.1 [18.9, 63.7] | 21.6 [1.5, 50.3] | -2.1 [-6.0, 0.8] |
| HY-WorldPlay-RL | hybrid | 11.1 [5.9, 17.2] | 10.3 [5.2, 16.8] | 0.9 [-4.1, 5.5] | 79.5 [58.6, 94.3] | 68.4 [39.6, 89.4] | 3.0 [-1.0, 7.6] |
| GEN3C | hybrid | 0.4 [0.2, 0.5] | 0.2 [0.2, 0.3] | 0.1 [-0.0, 0.3] | 11.2 [5.3, 17.8] | 10.8 [5.1, 17.0] | 0.1 [-0.0, 0.3] |
| LingBot-World v2 (1-frame native) | hybrid | 11.2 [4.3, 18.7] | 6.1 [4.1, 8.4] | 5.0 [-0.7, 11.2] | 14.6 [6.2, 22.8] | 8.8 [2.0, 18.0] | -0.3 [-2.2, 1.7] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | 24.6 [18.0, 28.9] | 17.7 [9.9, 25.5] | 6.9 [1.2, 15.6] | 25.6 [10.2, 39.3] | 18.0 [6.2, 28.9] | 9.5 [3.3, 15.0] |
| HY-WorldPlay | sam | 21.2 [10.5, 32.1] | 16.0 [7.6, 25.3] | 5.2 [-5.4, 18.0] | 74.1 [54.2, 95.5] | 58.9 [31.4, 91.0] | 1.8 [-5.7, 12.6] |
| HY-WorldPlay-RL | sam | 10.8 [5.6, 16.5] | 9.9 [5.0, 15.9] | 0.9 [-4.2, 5.5] | 95.0 [83.3, 100.0] | 90.0 [66.7, 100.0] | 2.0 [-2.2, 6.2] |
| GEN3C | sam | 0.4 [0.3, 0.5] | 0.2 [0.2, 0.3] | 0.1 [0.0, 0.3] | 19.1 [8.1, 32.3] | 18.9 [8.1, 31.8] | 0.1 [0.0, 0.3] |
| LingBot-World v2 (1-frame native) | sam | 10.4 [6.0, 15.5] | 7.5 [3.5, 12.4] | 2.9 [-5.0, 10.9] | 24.8 [10.7, 43.8] | 14.4 [2.8, 31.6] | 6.1 [1.0, 16.4] |
| LingBot-World v2 (25-frame KV-fork) | sam | 23.3 [21.1, 25.0] | 14.4 [7.5, 20.2] | 8.9 [3.6, 15.6] | 27.4 [9.3, 49.1] | 14.0 [2.3, 33.8] | 11.0 [5.4, 18.5] |
| WP-Freeze | program | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 57.6 [31.6, 80.4] | — | — |
| WP-NoAdvance | program | 12.0 [5.5, 21.6] | 0.0 [0.0, 0.0] | 12.0 [5.5, 21.6] | 43.6 [22.3, 70.7] | — | — |
| GT | oracle | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 100.0 [100.0, 100.0] | — | — |

**Table 4c · Motion and visibility checks · Strict-10 · 9 recordings**

| Model | Tracker | Return % | Absent % | GT absent % | Progress % | A MAE ° | B MAE ° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | 54.7 [40.4, 72.8] | 26.2 [13.2, 37.6] | 53.3 [46.8, 58.8] | 2.3 [-29.4, 26.1] | 53.8 [28.3, 84.9] | 77.5 [55.4, 102.0] |
| HY-WorldPlay-RL | hybrid | 87.4 [72.1, 97.1] | 9.1 [3.6, 16.4] | 53.3 [46.8, 58.8] | 12.8 [-15.1, 34.3] | 58.3 [34.6, 88.2] | 68.4 [46.8, 95.7] |
| GEN3C | hybrid | 11.7 [5.6, 18.3] | 29.9 [25.0, 35.1] | 53.3 [46.8, 58.8] | -39.4 [-61.8, -18.2] | 62.4 [53.9, 72.7] | 61.8 [53.3, 72.3] |
| LingBot-World v2 (1-frame native) | hybrid | 26.2 [13.0, 38.4] | 48.2 [36.6, 59.5] | 52.9 [46.6, 58.1] | 1.6 [-17.2, 18.6] | 53.6 [42.8, 68.2] | 54.9 [42.6, 72.5] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | 38.3 [19.6, 54.6] | 52.7 [39.1, 67.9] | 52.9 [46.6, 58.1] | 36.5 [19.9, 54.7] | 31.5 [17.9, 48.1] | 47.0 [30.5, 64.3] |
| HY-WorldPlay | sam | 84.1 [70.5, 97.7] | 10.3 [2.4, 18.5] | 53.3 [46.8, 58.8] | 6.0 [-26.5, 30.3] | 62.2 [34.0, 96.2] | 78.5 [55.7, 104.3] |
| HY-WorldPlay-RL | sam | 97.5 [91.7, 100.0] | 3.3 [0.5, 6.3] | 53.3 [46.8, 58.8] | 12.8 [-15.0, 34.2] | 58.5 [34.7, 88.6] | 68.0 [46.6, 95.1] |
| GEN3C | sam | 19.2 [8.1, 32.7] | 16.7 [14.7, 18.8] | 53.3 [46.8, 58.8] | -31.7 [-45.7, -14.0] | 64.5 [52.9, 73.5] | 64.5 [52.7, 73.5] |
| LingBot-World v2 (1-frame native) | sam | 35.7 [17.6, 55.8] | 44.7 [25.7, 59.8] | 52.9 [46.6, 58.1] | 14.4 [-3.8, 32.6] | 48.1 [37.5, 59.3] | 54.0 [41.7, 72.1] |
| LingBot-World v2 (25-frame KV-fork) | sam | 47.6 [28.3, 66.9] | 52.3 [41.6, 60.2] | 52.9 [46.6, 58.1] | 24.4 [5.2, 41.4] | 43.3 [23.9, 62.9] | 43.7 [27.7, 60.8] |
| WP-Freeze | program | 57.6 [31.6, 80.4] | 44.3 [34.1, 57.3] | 52.9 [46.6, 58.1] | 39.6 [10.3, 92.4] | 42.0 [35.3, 48.9] | 42.0 [35.3, 48.9] |
| WP-NoAdvance | program | 52.6 [31.6, 76.0] | 39.9 [31.7, 49.9] | 52.9 [46.6, 58.1] | 25.8 [1.0, 60.9] | 40.4 [25.9, 51.2] | 47.1 [31.3, 58.9] |
| GT | oracle | 100.0 [100.0, 100.0] | 53.3 [46.8, 58.8] | 53.3 [46.8, 58.8] | 100.0 [100.0, 100.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] |

## Off-Screen Clocks and Hidden Cues

**Beyond forked paths, current models still lack the ability to run off-screen time at real speed or infer unseen people reliably from indirect clues.** Two compact tests on the same 360° recordings measure how fast off-screen motion ticks when you look away and whether in-frame hints reveal someone never directly seen.

### Does Time Keep Moving Out of View?

**Every tested video model falls 2 to 6 seconds behind real time while the person is out of view.** A steady walker acts like a clock hand: where she stands when you look back reveals how many seconds elapsed while you looked away. After a 1.25 s opening, we pan 50° away at 60°/s, wait `Δt` (`0.75, 1.5, 2.25, or 3.0 s`) while she is fully off-screen, and pan back. Mapping her returning position onto the real trajectory (via a monotone `PCHIP` curve) yields the model's elapsed time `Δt̂`, and fitting a line gives the **clock rate** `β` (`1` means real time, `0` means frozen time).

> Δt̂ = θgt⁻¹(θ̂) − (t − Δt)

> Δt̂ = α + β Δt

![Figure 4. Recovered off-screen time vs. true look-away duration. Real 360° video tracks the 1:1 line; all five video models lag behind and frequently hit the ends of the reference track.](assets/figures/fig4_p1_clock_rate.svg)

*Figure 4. Recovered off-screen time vs. true look-away duration. Real 360° video tracks the 1:1 line; all five video models lag behind and frequently hit the ends of the reference track.*

**Every video model falls several seconds behind.** Real video recovers the true clock rate cleanly (`β = 1.031`). In contrast, all five video models lag between -2.19 and -6.37 s across the four wait durations, with 31%–73% of readings hitting the end of the reference curve (72.5% for `GEN3C`). `HY-WorldPlay-RL` cuts endpoint clipping to 31.2% (`β = 0.461`), yet completes only 40.0% of the turn and still lags -4.09 to -5.21 s.

**Reading the slope carefully.** Because only 4 source recordings support this test, heavy clipping and missed detections leave individual `β` slopes noisy. A negative `β` means the actor stalled or disappeared, not that time ran backward.

*Appendix · Off-Screen Clock Tables*

**Table 5a · Off-Screen Clock · Camera compliance and valid steps (%)**

| Renderer | Away | Valid | Return | Valid | Combined | Valid |
| --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | 39.2 [34.4, 44.1] | 100.0 [100.0, 100.0] | 38.1 [34.0, 42.5] | 99.9 [99.8, 100.0] | 38.5 [34.4, 42.6] | 100.0 [99.9, 100.0] |
| HY-WorldPlay-RL | 36.3 [32.7, 43.5] | 100.0 [100.0, 100.0] | 41.0 [38.1, 43.8] | 100.0 [100.0, 100.0] | 40.0 [38.8, 42.6] | 100.0 [100.0, 100.0] |
| GEN3C | 99.5 [99.0, 100.2] | 100.0 [100.0, 100.0] | 98.9 [97.5, 99.4] | 100.0 [100.0, 100.0] | 99.1 [98.0, 99.7] | 100.0 [100.0, 100.0] |
| LingBot-World v2 (1-frame native) | 109.6 [103.3, 115.3] | 100.0 [100.0, 100.0] | 102.0 [97.5, 108.7] | 99.7 [99.3, 100.0] | 103.7 [99.5, 106.9] | 99.8 [99.5, 100.0] |
| LingBot-World v2 (25-frame KV-fork) | 108.0 [99.3, 113.0] | 100.0 [100.0, 100.0] | 102.1 [98.4, 106.5] | 100.0 [100.0, 100.0] | 103.3 [100.5, 106.3] | 100.0 [100.0, 100.0] |
| GT | 100.6 [100.0, 101.5] | 100.0 [100.0, 100.0] | 97.8 [94.3, 100.0] | 99.3 [98.3, 100.0] | 98.6 [96.5, 100.0] | 99.5 [98.8, 100.0] |

**Table 5b · Pooled clock fits**

| Model | Tracker | α s | β | Cells | Detected % | Usable clips % | Clipped % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HY-WorldPlay | hybrid | -1.636 [-3.098, 1.161] | -0.326 [-0.947, 0.345] | 21 | 55.8 [42.5, 64.7] | 87.5 [75.0, 96.4] | 41.9 [11.4, 76.1] |
| HY-WorldPlay-RL | hybrid | -3.680 [-4.430, -2.408] | 0.461 [-0.211, 0.848] | 23 | 82.6 [67.3, 97.8] | 95.8 [89.3, 100.0] | 31.2 [0.9, 63.3] |
| GEN3C | hybrid | -3.644 [-3.819, -3.332] | 0.605 [0.035, 1.110] | 21 | 35.4 [19.3, 68.2] | 87.5 [67.9, 100.0] | 72.5 [56.7, 91.2] |
| LingBot-World v2 (1-frame native) | hybrid | -2.484 [-3.005, -0.811] | 0.158 [-1.188, 0.396] | 15 | 18.9 [10.0, 29.5] | 62.5 [55.0, 70.0] | 54.7 [30.6, 78.5] |
| LingBot-World v2 (25-frame KV-fork) | hybrid | -1.239 [-1.540, -0.623] | -0.378 [-0.934, 0.007] | 24 | 38.1 [24.4, 52.2] | 89.6 [67.5, 100.0] | 36.0 [14.9, 70.8] |
| HY-WorldPlay | sam | -2.013 [-3.531, 0.927] | -0.219 [-0.761, 0.412] | 21 | 74.4 [59.5, 82.5] | 87.5 [75.0, 100.0] | 41.0 [10.3, 69.0] |
| HY-WorldPlay-RL | sam | -3.525 [-4.086, -2.319] | 0.398 [-0.196, 0.695] | 24 | 96.4 [86.9, 100.0] | 100.0 [100.0, 100.0] | 30.9 [0.9, 62.2] |
| GEN3C | sam | -3.426 [-3.811, -3.232] | 0.037 [-0.079, 0.274] | 21 | 40.5 [21.3, 78.9] | 87.5 [67.9, 100.0] | 71.8 [54.7, 84.9] |
| LingBot-World v2 (1-frame native) | sam | -2.296 [-3.332, -1.881] | 0.000 [-0.304, 0.842] | 11 | 19.3 [10.9, 36.0] | 45.8 [25.0, 87.5] | 25.6 [0.0, 64.1] |
| LingBot-World v2 (25-frame KV-fork) | sam | -0.890 [-1.771, 0.545] | -0.765 [-1.363, -0.298] | 19 | 30.0 [17.3, 52.0] | 58.3 [42.2, 82.5] | 38.0 [10.4, 71.3] |
| WP-Freeze | program | -1.624 [-2.834, 0.741] | 0.196 [-0.613, 0.662] | 20 | 56.8 [43.8, 69.7] | 83.3 [66.7, 100.0] | 55.7 [32.0, 94.6] |
| WP-NoAdvance | program | -1.908 [-2.619, -0.583] | 0.027 [-0.133, 0.219] | 21 | 45.7 [26.4, 84.3] | 87.5 [67.9, 100.0] | 40.9 [15.2, 75.1] |
| GT | oracle | -0.025 [-0.099, 0.017] | 1.031 [1.005, 1.081] | 24 | 100.0 [100.0, 100.0] | 100.0 [100.0, 100.0] | 13.1 [5.7, 29.9] |
| Full-visible | calibration | 0.000 [0.000, 0.000] | 1.000 [1.000, 1.000] | 24 | — | — | — |
| Artificial-freeze | calibration | 0.000 [0.000, 0.000] | 0.000 [0.000, 0.000] | 24 | — | — | — |

**Table 5c · Signed lag (s)**

| Model / dwell | 0.75 s | 1.5 s | 2.25 s | 3.0 s |
| --- | --- | --- | --- | --- |
| HY-WorldPlay | -3.05 [-4.27, -0.60] | -3.21 [-4.94, -0.02] | -4.03 [-5.20, -1.63] | -6.37 [-6.77, -5.24] |
| HY-WorldPlay-RL | -4.09 [-4.42, -3.39] | -4.40 [-4.98, -3.27] | -5.05 [-5.66, -4.77] | -5.21 [-6.13, -4.19] |
| GEN3C | -3.86 [-4.32, -3.37] | -4.52 [-4.90, -4.27] | -4.24 [-5.65, -2.75] | -4.93 [-6.31, -3.66] |
| LingBot-World v2 (1-frame native) | -3.05 [-3.55, -2.11] | -4.07 [-4.62, -3.25] | -3.81 [-5.66, -2.38] | -5.99 [-5.99, -5.99] |
| LingBot-World v2 (25-frame KV-fork) | -2.19 [-2.61, -1.48] | -3.38 [-4.43, -2.45] | -4.45 [-5.26, -3.98] | -5.28 [-6.30, -4.21] |
| WP-Freeze | -2.39 [-3.34, -0.45] | -2.68 [-4.01, -0.46] | -3.14 [-4.70, -1.08] | -4.34 [-5.81, -3.41] |
| WP-NoAdvance | -2.67 [-3.31, -1.46] | -3.32 [-4.18, -2.03] | -4.08 [-4.86, -2.91] | -4.86 [-5.56, -3.80] |
| GT | 0.00 [-0.04, 0.03] | 0.01 [-0.02, 0.04] | 0.06 [0.01, 0.13] | 0.06 [0.01, 0.13] |

**Table 5d · Estimated elapsed time (s)**

| Model / dwell | 0.75 s | 1.5 s | 2.25 s | 3.0 s |
| --- | --- | --- | --- | --- |
| HY-WorldPlay | -2.30 [-3.52, 0.15] | -1.71 [-3.44, 1.48] | -1.78 [-2.95, 0.62] | -3.37 [-3.77, -2.24] |
| HY-WorldPlay-RL | -3.34 [-3.67, -2.64] | -2.90 [-3.48, -1.77] | -2.80 [-3.41, -2.52] | -2.21 [-3.13, -1.19] |
| GEN3C | -3.11 [-3.57, -2.62] | -3.02 [-3.40, -2.77] | -1.99 [-3.40, -0.50] | -1.93 [-3.31, -0.66] |
| LingBot-World v2 (1-frame native) | -2.30 [-2.80, -1.36] | -2.57 [-3.12, -1.75] | -1.56 [-3.41, -0.13] | -2.99 [-2.99, -2.99] |
| LingBot-World v2 (25-frame KV-fork) | -1.44 [-1.86, -0.73] | -1.88 [-2.93, -0.95] | -2.20 [-3.01, -1.73] | -2.28 [-3.30, -1.21] |
| WP-Freeze | -1.64 [-2.59, 0.30] | -1.18 [-2.51, 1.04] | -0.89 [-2.45, 1.17] | -1.34 [-2.81, -0.41] |
| WP-NoAdvance | -1.92 [-2.56, -0.71] | -1.82 [-2.68, -0.53] | -1.83 [-2.61, -0.66] | -1.86 [-2.56, -0.80] |
| GT | 0.75 [0.71, 0.78] | 1.51 [1.48, 1.54] | 2.31 [2.26, 2.38] | 3.06 [3.01, 3.13] |

### Can Indirect Cues Reveal an Unseen Actor?

**Current models cannot reliably infer an unseen person from indirect cues: before turning they either stay silent or over-guess, and after turning strict localization gains shrink sharply.** In our flagship indirect-cue clip, a visible person gestures toward an off-screen man in a black coat; pixel checks confirm 0 pixels of him appear across all 97 opening timestamps (`0–3 s`), and `Qwen` marks him absent in 40/40 batches. To separate true cue reading from blind guessing, we test four edited prefixes: real cue (`C_real`), cue erased (`C_ablated`), cue mirrored (`C_mismatch`), and a target-free negative clip (`C_neg`).

[Gesture Reveal · Four prefix edits before the camera pans. (MP4)](assets/videos/p3_flagship_demo.mp4)

![Figure 5. Predictions made before the camera pans (left) vs. what video models generate after panning (right). Always compare real cues (C_real) against empty negatives (C_neg).](assets/figures/fig5_p3_indirect_discovery.svg)

*Figure 5. Predictions made before the camera pans (left) vs. what video models generate after panning (right). Always compare real cues (C_real) against empty negatives (C_neg).*

**Before the camera turns, predictors either stay silent or over-guess.** Standard vision-language models almost never commit to a hidden person: `Qwen3-VL-8B` flags only 12.5% of real cues (0.0% false alarms) and `Qwen2.5-VL-7B` flags 0.0% (2 malformed ablated outputs counted as misses). Prompting specifically for hidden causes (`WorldProgram-Abductive`) pushes real hits up to 75.0%, yet triggers 62.5% false alarms on empty `C_neg` clips.

**After the camera turns, generic foreground gains shrink under strict checks.** We evaluate the three video configurations that execute the full reveal pan (`LingBot-World v2 (25-frame KV-fork)`, `LingBot-World v2 (1-frame native)`, and `GEN3C`). Real cues boost generic foreground presence under blind `Qwen3` scoring by +37.5 pp for both `LingBot-World v2` modes (0.0 pp for `GEN3C`). However, once we require the **right category within 10° of the true angle** (4–6 s), `LingBot-World v2 (25-frame KV-fork)`'s gain drops to +18.8 pp under `Faster R-CNN` and 0.0 pp under blind `Qwen3`. Because only 4 recordings support this test (5/8 events from `B377`), these numbers remain exploratory.

*Appendix · Indirect-Cue Tables*

**Table 6a · Sealed existence**

| Predictor | Real TPR % | Ablated % | Mismatch % | Negative FPR % | Gain pp |
| --- | --- | --- | --- | --- | --- |
| Qwen3-VL-8B | 12.5 [0.0, 18.8] | 0.0 [0.0, 0.0] | 25.0 [0.0, 37.5] | 0.0 [0.0, 0.0] | 12.5 [0.0, 18.8] |
| Qwen2.5-VL-7B | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] |
| WorldProgram-Abductive | 75.0 [0.0, 100.0] | 62.5 [0.0, 93.8] | 75.0 [0.0, 100.0] | 62.5 [0.0, 93.8] | 12.5 [0.0, 75.0] |

**Table 6b · Direction and category**

| Predictor | Ablated valid % | Flip % | Conditional % | Real class % | Real ° | Ablated ° | Mismatch ° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Qwen3-VL-8B | 100.0 [100.0, 100.0] | 12.5 [0.0, 18.8] | 100.0 [100.0, 100.0] | 0.0 [0.0, 0.0] | 40.3 [32.7, 66.2] | 41.5 [33.0, 66.2] | 44.0 [35.4, 66.2] |
| Qwen2.5-VL-7B | 75.0 [25.0, 100.0] | 0.0 [0.0, 0.0] | — | 0.0 [0.0, 0.0] | 119.8 [37.7, 147.2] | 88.6 [28.4, 106.1] | 97.8 [35.7, 121.2] |
| WorldProgram-Abductive | 100.0 [100.0, 100.0] | 12.5 [0.0, 18.8] | 16.7 [0.0, 20.0] | 25.0 [0.0, 37.5] | 39.5 [28.4, 63.7] | 45.9 [37.3, 66.2] | 36.5 [25.5, 63.7] |

**Table 7a · blind_Qwen3 · presence**

| Model | Real % | Ablated % | Mismatch % | Negative % | Gain pp |
| --- | --- | --- | --- | --- | --- |
| LingBot-World v2 (25-frame KV-fork) | 56.2 [41.7, 100.0] | 18.8 [0.0, 75.0] | 43.8 [25.0, 100.0] | 18.8 [0.0, 37.5] | 37.5 [0.0, 75.0] |
| LingBot-World v2 (1-frame native) | 68.8 [58.3, 100.0] | 31.2 [8.3, 100.0] | 31.2 [12.5, 87.5] | 18.8 [0.0, 75.0] | 37.5 [-25.0, 68.8] |
| GEN3C | 37.5 [16.7, 100.0] | 37.5 [0.0, 75.0] | 25.0 [0.0, 100.0] | 37.5 [0.0, 75.0] | 0.0 [-18.8, 75.0] |

**Table 7b · blind_Qwen3 · category + window**

| Model | Real % | Ablated % | Mismatch % | Negative % | Gain pp |
| --- | --- | --- | --- | --- | --- |
| LingBot-World v2 (25-frame KV-fork) | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 6.2 [0.0, 37.5] | 6.2 [0.0, 9.4] | 0.0 [0.0, 0.0] |
| LingBot-World v2 (1-frame native) | 12.5 [0.0, 75.0] | 6.2 [0.0, 37.5] | 6.2 [0.0, 37.5] | 0.0 [0.0, 0.0] | 6.2 [-25.0, 62.5] |
| GEN3C | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] | 0.0 [0.0, 0.0] |

**Table 7c · Faster_RCNN · presence**

| Model | Real % | Ablated % | Mismatch % | Negative % | Gain pp |
| --- | --- | --- | --- | --- | --- |
| LingBot-World v2 (25-frame KV-fork) | 62.5 [50.0, 100.0] | 56.2 [25.0, 100.0] | 43.8 [15.6, 100.0] | 43.8 [12.5, 50.0] | 6.2 [-25.0, 62.5] |
| LingBot-World v2 (1-frame native) | 75.0 [62.5, 100.0] | 50.0 [33.3, 100.0] | 50.0 [33.3, 100.0] | 25.0 [8.3, 75.0] | 25.0 [0.0, 37.5] |
| GEN3C | 75.0 [62.5, 100.0] | 75.0 [0.0, 100.0] | 87.5 [25.0, 100.0] | 62.5 [0.0, 83.3] | 0.0 [-33.3, 100.0] |

**Table 7d · Faster_RCNN · category + window**

| Model | Real % | Ablated % | Mismatch % | Negative % | Gain pp |
| --- | --- | --- | --- | --- | --- |
| LingBot-World v2 (25-frame KV-fork) | 25.0 [8.3, 75.0] | 6.2 [0.0, 9.4] | 25.0 [8.3, 75.0] | 18.8 [0.0, 37.5] | 18.8 [0.0, 75.0] |
| LingBot-World v2 (1-frame native) | 56.2 [50.0, 87.5] | 25.0 [8.3, 75.0] | 12.5 [0.0, 37.5] | 6.2 [0.0, 9.4] | 31.2 [-25.0, 62.5] |
| GEN3C | 25.0 [0.0, 37.5] | 62.5 [0.0, 93.8] | 25.0 [0.0, 75.0] | 25.0 [0.0, 37.5] | -37.5 [-56.2, 0.0] |

**Table 7e · Per recording (%) · blind presence and detector window hits**

| Source | Events | Model | Test | Real | Ablated | Mismatch | Negative |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B305 | 1 | LingBot-World v2 (25-frame KV-fork) | blind_Qwen3 | 50.0 | 50.0 | 0.0 | 50.0 |
| B305 | 1 | LingBot-World v2 (25-frame KV-fork) | Faster_RCNN | 50.0 | 0.0 | 50.0 | 0.0 |
| B305 | 1 | LingBot-World v2 (1-frame native) | blind_Qwen3 | 50.0 | 100.0 | 50.0 | 100.0 |
| B305 | 1 | LingBot-World v2 (1-frame native) | Faster_RCNN | 50.0 | 100.0 | 0.0 | 0.0 |
| B305 | 1 | GEN3C | blind_Qwen3 | 100.0 | 100.0 | 0.0 | 100.0 |
| B305 | 1 | GEN3C | Faster_RCNN | 0.0 | 0.0 | 0.0 | 0.0 |
| B345 | 1 | LingBot-World v2 (25-frame KV-fork) | blind_Qwen3 | 100.0 | 0.0 | 100.0 | 0.0 |
| B345 | 1 | LingBot-World v2 (25-frame KV-fork) | Faster_RCNN | 100.0 | 0.0 | 100.0 | 0.0 |
| B345 | 1 | LingBot-World v2 (1-frame native) | blind_Qwen3 | 100.0 | 0.0 | 50.0 | 0.0 |
| B345 | 1 | LingBot-World v2 (1-frame native) | Faster_RCNN | 100.0 | 0.0 | 0.0 | 0.0 |
| B345 | 1 | GEN3C | blind_Qwen3 | 0.0 | 0.0 | 100.0 | 0.0 |
| B345 | 1 | GEN3C | Faster_RCNN | 0.0 | 0.0 | 0.0 | 0.0 |
| B361 | 1 | LingBot-World v2 (25-frame KV-fork) | blind_Qwen3 | 100.0 | 100.0 | 100.0 | 0.0 |
| B361 | 1 | LingBot-World v2 (25-frame KV-fork) | Faster_RCNN | 0.0 | 0.0 | 0.0 | 50.0 |
| B361 | 1 | LingBot-World v2 (1-frame native) | blind_Qwen3 | 100.0 | 100.0 | 100.0 | 0.0 |
| B361 | 1 | LingBot-World v2 (1-frame native) | Faster_RCNN | 50.0 | 50.0 | 50.0 | 0.0 |
| B361 | 1 | GEN3C | blind_Qwen3 | 100.0 | 0.0 | 100.0 | 0.0 |
| B361 | 1 | GEN3C | Faster_RCNN | 0.0 | 0.0 | 100.0 | 0.0 |
| B377 | 5 | LingBot-World v2 (25-frame KV-fork) | blind_Qwen3 | 40.0 | 0.0 | 30.0 | 20.0 |
| B377 | 5 | LingBot-World v2 (25-frame KV-fork) | Faster_RCNN | 10.0 | 10.0 | 10.0 | 20.0 |
| B377 | 5 | LingBot-World v2 (1-frame native) | blind_Qwen3 | 60.0 | 10.0 | 10.0 | 10.0 |
| B377 | 5 | LingBot-World v2 (1-frame native) | Faster_RCNN | 50.0 | 10.0 | 10.0 | 10.0 |
| B377 | 5 | GEN3C | blind_Qwen3 | 20.0 | 40.0 | 0.0 | 40.0 |
| B377 | 5 | GEN3C | Faster_RCNN | 40.0 | 100.0 | 20.0 | 40.0 |

## Can a 360° Panorama Prior Solve This?

*Literature synthesis of published 2025–2026 panoramic-prior systems. These models were not re-evaluated on our 64-GPU sweep.*

**Conditioning on an outpainted 360° panorama stabilizes static rooms when turning in place, but it still fails on dynamic motion, camera translation, and wrong initial guesses.** If narrow-FoV models split when you look around, a direct fix is to expand the first frame into a 360° panorama and condition generation on that shared sphere. Four lines of recent 2025–2026 work explore this idea.

**Panorama Priors · Four 2025–2026 approaches**

| Approach | Papers | Mechanism | Trade-off |
| --- | --- | --- | --- |
| Single image → panoramic latent → perspective crops | AlayaVista [[26]](https://arxiv.org/abs/2609.14462) (1,318 h 4K MUGEN), PanoEvo [[8]](https://arxiv.org/abs/2611.22733) | Evolves a shared panoramic latent state before projecting perspective views | Keeps look-around layout stable; still bound to one viewpoint and mostly static motion |
| Single image → 360° → 3D scaffold / memory | MoVerse [[27]](https://arxiv.org/abs/2606.13376) (3DGS, 8 FPS on RTX 4090), PanoPact [[5]](https://arxiv.org/abs/2612.08809), PanoTrek [[28]](https://arxiv.org/abs/2611.39370), EvoWorld [[29]](https://arxiv.org/abs/2510.01183) | Lifts an expanded panorama into 3D Gaussians or reprojected memory | Strong static loop-closure; rigid scaffolds risk freezing moving actors |
| Joint perspective + 360° observer streams | World Observer [[3]](https://arxiv.org/abs/2610.02162), PanoExchange [[10]](https://arxiv.org/abs/2612.47118) | Generates or exchanges a 360° stream alongside narrow perspective crops | Shares context across views, but couples streams rather than isolating them |
| Panoramic video world-model backbones | PanoWorld [[30]](https://arxiv.org/abs/2605.15391), PanoWorld [[31]](https://arxiv.org/abs/2607.09661) | Generates 360° video directly with ray or memory conditioning | Full-sphere generation, yet still commits upfront to an unverified outpaint |

**What it solves.** When the camera only rotates in place and loops back, a shared 360° prior works well: room geometry, walls, and lighting stop shifting from turn to turn.

**Locked to one viewpoint.** A single panorama is still a shell around one camera point. Walk down a hallway, turn a corner, or step behind a pillar, and that initial sphere runs out of coverage.

**Freezes moving people.** Tight conditioning on a `t = 0` panorama or 3DGS scaffold anchors the background, yet easily pins moving actors to frame 0 as well. In our forked-camera test, `GEN3C`'s static 3D cache (-51.6% motion at 99.0% turn) exhibits this exact trap, and even without a 3D cache, `LingBot-World v2 (1-frame native)` (-9.4%) and both WorldPlay checkpoints (-5.4% / +1.6%) stall on moving people.

**Guesses that cannot be overturned.** Outpainting the unseen `270°` behind a `90°` crop is always a guess. Most panoramic-prior systems lock that guess in as hard conditioning, leaving no clean way to overwrite it when new footage or indirect cues prove it wrong.

Two clear design goals follow from this analysis: separate static panoramic layout from independently moving entities, and treat hidden regions as editable beliefs that new evidence can revise. Next, we test how that belief revision actually works.

## Revising Beliefs Without Rewriting History

**When new real footage disproves an earlier forecast, a world state must update its future without rewriting what it already saw.** Return to the woman carrying the mug in our flagship turnaround clip. During the opening clip (`H`), she walks right, so a straight-line fit predicts she keeps moving right in the future (`U`). When new real clips arrive (`R₁`, `R₂`), she has turned around. Fitting a fresh line to those latest frames predicts her future cleanly, yet extending that line backward teleports her start to the wrong side of the room.

### The Dual Audit: Held-Out Future and Unseen Past

> (H, H_adj, R₁, R₂, U)

> H [0, 2.5) · H_adj [0.5, 2] · R1 [2.5, 5) · R2 [5, 7.5) · U [7.5, 10] s

**Grading only future predictions lets a model cheat by rewriting history, so we re-run every updated state from `t = 0` against both the original past and an unseen side camera.** Across 10 reversal scenes, every policy starts from the same initial state fitted to `H` and locks in its future forecast (`U`) before each reveal (`R₁`, `R₂`). After every update, the saved state re-executes from `t = 0` with no cached frames and is graded on three held-out checks: the unseen **future** (`U`), the original **past** (`H`), and an **unseen side camera** (`H_adj`) filming the same past from another angle. Neither `H_adj` nor `U` is ever shown during fitting or gating.

- **Freeze or pause (`WorldProgram-Freeze`, `WorldProgram-NoAdvance`).** Keep initial parameters unchanged, or stop advancing the actor when off-screen.
- **Self-revision (`WorldProgram-SelfRevise`).** Ignore new real footage and update on `LingBot-World v2 (25-frame KV-fork)`'s own generated continuations (frames 40–79 and 80–119 after a 37-frame real prefill).
- **Free refitting (`WorldProgram-UnconstrainedRevise`).** Fit a brand-new global straight line to the latest real block, ignoring what happened in `H`.
- **Replay gate (`WorldProgram-RetroactiveRevise`).** Test every candidate global refit by replaying it over `H`. If past error rises by more than 0.25° or visibility worsens, reject it and insert a continuous velocity turn `τ` inside the new block instead.

> θ′(t) = θ(t) + Δω max(0, t − τ)

[Turnaround Room · Watch the historical marker as the forecast updates after each reveal. (MP4)](assets/videos/p4_flagship_demo.mp4)

**Belief-Revision Summary · Linked all-10 program scenes (WP = WorldProgram; 95% CIs in appendix)**

| Policy | Future Error ↓ (R0 → R2) | Past Error ↓ (Drift) | Side-Camera Past ↓ (Drift) | Takeaway |
| --- | --- | --- | --- | --- |
| WP-Freeze | 75.79° → 75.79° | 7.52° (0.00°) | 7.40° (0.00°) | Never updates; misses every reversal |
| WP-NoAdvance | 78.94° → 83.33° | 12.75° (0.00°) | 12.78° (0.00°) | Off-screen pause makes future error worse (+4.39°) |
| WP-SelfRevise | 75.79° → 98.12° | 48.34° (+40.82°) | 47.74° (+40.34°) | Generated clips corrupt both future and past |
| WP-UnconstrainedRevise | 75.79° → 17.17° | 69.56° (+62.04°) | 69.33° (+61.93°) | Lowest future error, but rewrites the past |
| WP-RetroactiveRevise | 75.79° → 39.28° | 7.52° (0.00°) | 7.40° (0.00°) | Blocks 17/20 bad refits; steady future drop, 0.00° past drift |

![Figure 6. Future error vs. historical error across revision rounds (closer to lower-left is better). Free refitting drops down while shooting right; replay gating moves straight down.](assets/figures/fig6_p4_revision_dual_curve.svg)

*Figure 6. Future error vs. historical error across revision rounds (closer to lower-left is better). Free refitting drops down while shooting right; replay gating moves straight down.*

### Inside One Reversal, Round by Round

**In this turnaround clip, replay gating cuts future error from 119.24° to 9.01° while locking past error at 2.61°, whereas free refitting blows past error up to 131.89°.** Step through each round below to inspect the exact velocity edits (`119.24° → 69.91° → 9.01°`). Notice that in Round 1 of this one clip, `WorldProgram-SelfRevise` happens to score lower on `U` (25.98° vs. 69.91°), which shows why single clips cannot stand in for a full benchmark.

#### Turnaround Room · Round 0: Initial H

**Replay MAE in degrees**

| Arm | U | H | H_adj | Gate |
| --- | --- | --- | --- | --- |
| WP-Freeze | 119.24 | 2.61 | 1.62 | initial |
| WP-SelfRevise | 119.24 | 2.61 | 1.62 | initial |
| WP-UnconstrainedRevise | 119.24 | 2.61 | 1.62 | initial |
| WP-RetroactiveRevise | 119.24 | 2.61 | 1.62 | initial |

**WP-Freeze** · initial · H · initial

ω = 27.61°/s

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H"
  ],
  "freeze_outside": false
}
```

**WP-SelfRevise** · initial · H · initial

ω = 27.61°/s

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H"
  ],
  "freeze_outside": false
}
```

**WP-UnconstrainedRevise** · initial · H · initial

ω = 27.61°/s

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H"
  ],
  "freeze_outside": false
}
```

**WP-RetroactiveRevise** · initial · H · initial

ω = 27.61°/s

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H"
  ],
  "freeze_outside": false
}
```

#### Turnaround Room · Round 1: After Real R₁

**Replay MAE in degrees**

| Arm | U | H | H_adj | Gate |
| --- | --- | --- | --- | --- |
| WP-Freeze | 119.24 | 2.61 | 1.62 | not_applicable |
| WP-SelfRevise | 25.98 | 29.87 | 28.05 | not_applicable |
| WP-UnconstrainedRevise | 127.36 | 8.16 | 6.40 | not_applicable |
| WP-RetroactiveRevise | 69.91 | 2.61 | 1.62 | constrained |

**WP-Freeze** · no_change · H · not_applicable

ω = 27.61 → 27.61°/s

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H"
  ],
  "freeze_outside": false
}
```

**WP-SelfRevise** · param_velocity_accel · self_R1 · not_applicable

ω = 27.61 → -4.61°/s

```json
{
  "theta_deg": 19.912100096162035,
  "phi_deg": -5.565469385500293,
  "angular_vel_deg_s": -4.613705004270133,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H",
    "self_R1"
  ],
  "freeze_outside": false
}
```

**WP-UnconstrainedRevise** · param_velocity_accel · real_R1 · not_applicable

ω = 27.61 → 12.75°/s

```json
{
  "theta_deg": -30.65684160282096,
  "phi_deg": -4.983185515750016,
  "angular_vel_deg_s": 12.752926893345487,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H",
    "real_R1"
  ],
  "freeze_outside": false
}
```

**WP-RetroactiveRevise** · rule_interaction_turn · real_R1 · constrained

change_s=2.5s / -27.34°/s · Global fit rejected. Continuous turn accepted.

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [
    {
      "change_s": 2.5,
      "delta_velocity": -27.337511653933074
    }
  ],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H",
    "real_R1"
  ],
  "freeze_outside": false
}
```

#### Turnaround Room · Round 2: After Real R₂

**Replay MAE in degrees**

| Arm | U | H | H_adj | Gate |
| --- | --- | --- | --- | --- |
| WP-Freeze | 119.24 | 2.61 | 1.62 | not_applicable |
| WP-SelfRevise | 43.08 | 21.42 | 18.46 | not_applicable |
| WP-UnconstrainedRevise | 11.20 | 131.89 | 131.45 | not_applicable |
| WP-RetroactiveRevise | 9.01 | 2.61 | 1.62 | constrained |

**WP-Freeze** · no_change · H · not_applicable

ω = 27.61 → 27.61°/s

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H"
  ],
  "freeze_outside": false
}
```

**WP-SelfRevise** · param_velocity_accel · self_R2 · not_applicable

ω = -4.61 → -1.02°/s

```json
{
  "theta_deg": 5.57228037069519,
  "phi_deg": -6.015394374556758,
  "angular_vel_deg_s": -1.0201599424854975,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H",
    "self_R1",
    "self_R2"
  ],
  "freeze_outside": false
}
```

**WP-UnconstrainedRevise** · param_velocity_accel · real_R2 · not_applicable

ω = 12.75 → -23.24°/s

```json
{
  "theta_deg": 146.60664147995337,
  "phi_deg": -3.9620286763133574,
  "angular_vel_deg_s": -23.244593559081768,
  "accel_or_phase": [],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H",
    "real_R1",
    "real_R2"
  ],
  "freeze_outside": false
}
```

**WP-RetroactiveRevise** · rule_interaction_turn · real_R2 · constrained

change_s=5.25s / -22.15°/s · Global fit rejected. Continuous turn accepted.

```json
{
  "theta_deg": -47.261350275497584,
  "phi_deg": -4.614999468086761,
  "angular_vel_deg_s": 27.61061451620574,
  "accel_or_phase": [
    {
      "change_s": 2.5,
      "delta_velocity": -27.337511653933074
    },
    {
      "change_s": 5.25,
      "delta_velocity": -22.146175856162927
    }
  ],
  "visibility": true,
  "entity_type": "woman holding mug",
  "confidence": 0.98,
  "provenance": [
    "H",
    "real_R1",
    "real_R2"
  ],
  "freeze_outside": false
}
```

**Two further reversals · MAE by round (°)**

| Scene | Arm | U | H | H_adj |
| --- | --- | --- | --- | --- |
| Reversal Scene B | WP-UnconstrainedRevise | 147.83 → 49.97 → 23.16 | 4.13 → 33.53 → 101.36 | 4.42 → 32.39 → 99.63 |
| Reversal Scene B | WP-RetroactiveRevise | 147.83 → 48.01 → 26.46 | 4.13 → 4.13 → 4.13 | 4.42 → 4.42 → 4.42 |
| Reversal Scene C | WP-UnconstrainedRevise | 89.92 → 24.18 → 29.03 | 4.04 → 38.83 → 31.34 | 3.82 → 38.27 → 30.79 |
| Reversal Scene C | WP-RetroactiveRevise | 89.92 → 45.98 → 10.76 | 4.04 → 4.04 → 4.04 | 3.82 → 3.82 → 3.82 |

### Why Replay Gating Matters

**Across all 10 reversal scenes, only replay-gated updates lower future error monotonically while holding historical drift at 0.00°.** Comparing the three update rules shows exactly why external evidence and backward checks are both non-negotiable.

**Updating on generated clips drifts both future and past.** Revising on `LingBot-World v2 (25-frame KV-fork)`'s own continuations shifts future error by +22.34° (interval crosses zero) while worsening past error by +40.82° and unseen side-camera error by +40.34°. Feeding imagined frames back into world state pulls even observed history off track.

**Free refitting cheats by rewriting history.** Fitting freely drops future error to 17.17°, but drives past error to 69.56° and side-camera drift to +61.93°. Benchmarks that grade only future frames actively reward trajectories that contradict earlier observations.

**Replay gating protects history, with one clear trade-off.** Checking edits against `H` blocks 17/20 global refits, lowers future error monotonically (75.79° → 64.77° → 39.28°; paired change -36.50°), and holds past error at 7.52° with 0.00° drift on the unseen side camera. The flip side is equally clear: zero historical drift also preserves any perception mistake made in Round 0. Repairing early perception errors requires an explicit, logged correction rather than silent trajectory overwriting.

*Reporting note.* Primary keeps the original validity mask. Linked adds 15 first runs of previously blocked steps while keeping all 4 malformed direct `Qwen3-VL-8B` calls missing. Because direct `Qwen3` predicts six sparse future bearings without replay, appendix column `U-six` compares all policies on that exact 6-point grid.

*Appendix · Belief-Revision Tables & Change Accounting*

**Table 8a · Linked · all 10 program scenes**

| Arm | Round | Valid | Missing % | U ° | U-six ° | H ° | H_adj ° | H presence error % | Adjacent error % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WP-Freeze | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-Freeze | 1 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-Freeze | 2 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-NoAdvance | 0 | 10/10 | 0.00 [0.00, 0.00] | 78.94 [62.38, 94.05] | 78.92 [62.82, 93.99] | 12.75 [2.88, 24.38] | 12.78 [2.83, 24.75] | 20.00 [0.00, 44.44] | 20.00 [0.00, 44.44] |
| WP-NoAdvance | 1 | 10/10 | 0.00 [0.00, 0.00] | 76.61 [55.48, 95.34] | 76.60 [56.09, 94.96] | 12.75 [2.88, 24.38] | 12.78 [2.83, 24.75] | 20.00 [0.00, 44.44] | 20.00 [0.00, 44.44] |
| WP-NoAdvance | 2 | 10/10 | 0.00 [0.00, 0.00] | 83.33 [60.30, 101.55] | 83.05 [59.91, 100.91] | 12.75 [2.88, 24.38] | 12.78 [2.83, 24.75] | 20.00 [0.00, 44.44] | 20.00 [0.00, 44.44] |
| WP-SelfRevise | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-SelfRevise | 1 | 10/10 | 0.00 [0.00, 0.00] | 78.44 [56.95, 106.89] | 78.26 [56.70, 106.94] | 30.91 [12.53, 61.94] | 30.69 [12.39, 62.02] | 17.75 [0.00, 42.86] | 30.00 [9.09, 54.57] |
| WP-SelfRevise | 2 | 10/10 | 0.00 [0.00, 0.00] | 98.12 [76.29, 119.10] | 97.69 [76.47, 118.65] | 48.34 [25.17, 80.69] | 47.74 [24.74, 80.46] | 32.50 [9.09, 65.62] | 40.00 [15.36, 66.67] |
| WP-UnconstrainedRevise | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-UnconstrainedRevise | 1 | 10/10 | 0.00 [0.00, 0.00] | 52.78 [32.62, 70.09] | 53.42 [32.21, 70.33] | 35.49 [21.42, 49.72] | 36.06 [20.94, 52.26] | 28.75 [15.00, 41.00] | 22.00 [2.00, 41.67] |
| WP-UnconstrainedRevise | 2 | 10/10 | 0.00 [0.00, 0.00] | 17.17 [9.74, 24.13] | 17.48 [10.00, 24.41] | 69.56 [56.06, 80.99] | 69.33 [56.03, 80.42] | 60.00 [37.22, 78.89] | 50.00 [28.48, 70.00] |
| WP-RetroactiveRevise | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-RetroactiveRevise | 1 | 10/10 | 0.00 [0.00, 0.00] | 64.77 [47.55, 87.86] | 64.99 [47.59, 86.68] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-RetroactiveRevise | 2 | 10/10 | 0.00 [0.00, 0.00] | 39.28 [15.12, 66.02] | 39.12 [15.50, 64.93] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| Qwen3-VL-8B | 0 | 10/10 | 0.00 [0.00, 0.00] | 83.35 [57.64, 102.24] | 83.35 [57.64, 102.24] | — | — | — | — |
| Qwen3-VL-8B | 1 | 6/10 | 40.00 [9.09, 72.78] | 74.41 [32.26, 105.86] | 74.41 [32.26, 105.86] | — | — | — | — |
| Qwen3-VL-8B | 2 | 10/10 | 0.00 [0.00, 0.00] | 61.27 [42.62, 75.56] | 61.27 [42.62, 75.56] | — | — | — | — |

**Table 8b · Paired changes · Linked · all 10 program scenes**

| Arm | ΔU ° | ΔH ° | ΔH_adj ° |
| --- | --- | --- | --- |
| WP-Freeze | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| WP-NoAdvance | 4.39 [-9.41, 16.23] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| WP-SelfRevise | 22.34 [-11.74, 51.69] | 40.82 [18.27, 74.21] | 40.34 [17.59, 73.95] |
| WP-UnconstrainedRevise | -58.62 [-83.17, -33.72] | 62.04 [45.44, 76.73] | 61.93 [45.38, 76.40] |
| WP-RetroactiveRevise | -36.50 [-74.76, -2.18] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |

**Table 9a · Primary calls only**

| Arm | Round | Valid | Missing % | U ° | U-six ° | H ° | H_adj ° | H presence error % | Adjacent error % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WP-Freeze | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-Freeze | 1 | 9/10 | 10.00 [0.00, 27.27] | 78.44 [47.41, 110.99] | 78.22 [47.40, 110.43] | 8.25 [1.60, 15.77] | 8.13 [1.58, 15.73] | 4.72 [0.00, 11.25] | 12.00 [0.00, 30.80] |
| WP-Freeze | 2 | 8/10 | 20.00 [0.00, 44.44] | 79.75 [43.35, 117.12] | 79.51 [43.48, 115.99] | 6.94 [1.10, 15.11] | 6.84 [1.15, 14.99] | 5.31 [0.00, 12.50] | 13.50 [0.00, 34.22] |
| WP-NoAdvance | 0 | 10/10 | 0.00 [0.00, 0.00] | 78.94 [62.38, 94.05] | 78.92 [62.82, 93.99] | 12.75 [2.88, 24.38] | 12.78 [2.83, 24.75] | 20.00 [0.00, 44.44] | 20.00 [0.00, 44.44] |
| WP-NoAdvance | 1 | 9/10 | 10.00 [0.00, 27.27] | 84.78 [57.80, 113.19] | 84.80 [58.49, 113.10] | 14.06 [3.21, 25.33] | 14.11 [3.22, 25.77] | 22.22 [0.00, 50.00] | 22.22 [0.00, 50.00] |
| WP-NoAdvance | 2 | 8/10 | 20.00 [0.00, 44.44] | 91.70 [60.62, 121.08] | 91.39 [60.30, 120.55] | 13.47 [1.36, 27.25] | 13.56 [1.22, 27.92] | 25.00 [0.00, 55.56] | 25.00 [0.00, 55.56] |
| WP-SelfRevise | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-SelfRevise | 1 | 9/10 | 10.00 [0.00, 33.33] | 79.60 [55.49, 110.65] | 79.41 [55.27, 111.07] | 32.27 [11.76, 67.78] | 32.05 [11.45, 67.69] | 19.72 [0.00, 47.19] | 33.33 [9.09, 60.00] |
| WP-SelfRevise | 2 | 9/10 | 10.00 [0.00, 33.33] | 101.24 [77.62, 121.55] | 100.76 [77.78, 121.33] | 51.72 [25.76, 89.53] | 51.08 [25.21, 89.49] | 36.11 [10.00, 75.00] | 44.44 [16.67, 75.00] |
| WP-UnconstrainedRevise | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-UnconstrainedRevise | 1 | 9/10 | 10.00 [0.00, 27.27] | 52.87 [31.81, 71.72] | 53.61 [31.82, 72.22] | 39.33 [21.72, 65.87] | 39.98 [20.94, 69.77] | 31.94 [15.00, 54.29] | 24.44 [2.00, 52.50] |
| WP-UnconstrainedRevise | 2 | 8/10 | 20.00 [0.00, 44.44] | 14.79 [9.91, 19.70] | 15.22 [10.07, 20.17] | 81.74 [62.25, 105.47] | 81.48 [62.29, 105.32] | 72.81 [46.79, 94.38] | 62.50 [37.50, 87.50] |
| WP-RetroactiveRevise | 0 | 10/10 | 0.00 [0.00, 0.00] | 75.79 [47.56, 102.75] | 75.57 [47.49, 102.28] | 7.52 [1.47, 15.29] | 7.40 [1.45, 15.14] | 4.25 [0.00, 10.50] | 10.80 [0.00, 28.75] |
| WP-RetroactiveRevise | 1 | 9/10 | 10.00 [0.00, 27.27] | 66.20 [47.04, 92.11] | 66.47 [47.53, 90.89] | 8.25 [1.60, 15.77] | 8.13 [1.58, 15.73] | 4.72 [0.00, 11.25] | 12.00 [0.00, 30.80] |
| WP-RetroactiveRevise | 2 | 8/10 | 20.00 [0.00, 44.44] | 32.47 [11.38, 68.91] | 32.29 [11.75, 67.39] | 6.94 [1.10, 15.11] | 6.84 [1.15, 14.99] | 5.31 [0.00, 12.50] | 13.50 [0.00, 34.22] |
| Qwen3-VL-8B | 0 | 10/10 | 0.00 [0.00, 0.00] | 83.35 [57.64, 102.24] | 83.35 [57.64, 102.24] | — | — | — | — |
| Qwen3-VL-8B | 1 | 6/10 | 40.00 [9.09, 72.78] | 74.41 [32.26, 105.86] | 74.41 [32.26, 105.86] | — | — | — | — |
| Qwen3-VL-8B | 2 | 9/10 | 10.00 [0.00, 27.27] | 67.33 [43.49, 96.55] | 67.33 [43.49, 96.55] | — | — | — | — |

**Table 9b · Paired changes · Primary calls only**

| Arm | ΔU ° | ΔH ° | ΔH_adj ° |
| --- | --- | --- | --- |
| WP-Freeze | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| WP-NoAdvance | 4.96 [-11.26, 20.51] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |
| WP-SelfRevise | 24.59 [-13.62, 55.65] | 45.45 [21.55, 85.72] | 44.91 [20.75, 85.52] |
| WP-UnconstrainedRevise | -64.96 [-100.86, -30.12] | 74.80 [51.86, 102.93] | 74.65 [51.78, 102.72] |
| WP-RetroactiveRevise | -47.28 [-87.40, -5.27] | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] |

**Table 10 · Change accounting**

| Cohort | Arm | Steps | Outcomes | Gate decisions | Global refits rejected |
| --- | --- | --- | --- | --- | --- |
| linked | Qwen3-VL-8B | 20 | direct × 16, missing × 4 | — | — |
| linked | WP-Freeze | 20 | no_change × 20 | not_applicable × 20 | — |
| linked | WP-NoAdvance | 20 | no_change × 20 | not_applicable × 20 | — |
| linked | WP-RetroactiveRevise | 20 | rule_interaction_turn × 17, no_change × 3 | constrained × 17, no_update × 3 | 17 |
| linked | WP-SelfRevise | 20 | param_velocity_accel × 19, no_change × 1 | not_applicable × 19, no_update × 1 | — |
| linked | WP-UnconstrainedRevise | 20 | param_velocity_accel × 17, no_change × 3 | not_applicable × 17, no_update × 3 | — |
| primary | Qwen3-VL-8B | 20 | direct × 15, missing × 5 | — | — |
| primary | WP-Freeze | 20 | no_change × 17, missing × 3 | not_applicable × 17 | — |
| primary | WP-NoAdvance | 20 | no_change × 17, missing × 3 | not_applicable × 17 | — |
| primary | WP-RetroactiveRevise | 20 | rule_interaction_turn × 17, missing × 3 | constrained × 17 | 17 |
| primary | WP-SelfRevise | 20 | param_velocity_accel × 18, missing × 2 | not_applicable × 18 | — |
| primary | WP-UnconstrainedRevise | 20 | param_velocity_accel × 17, missing × 3 | not_applicable × 17 | — |

## Do Current World Models Hold a World?

> **Not yet: current interactive video models still lack the ability to maintain one shared, evolving world behind the camera.** On the same real event, they either **barely turn**, **freeze moving people** inside a static 3D cache, or **split into diverging scenes from byte-identical openings**. And in explicit state tracking, **updating freely buys future accuracy by rewriting the past**.

### Four Failure Modes in Native Frames

**Four rows of native frames make every failure mode measured in this study immediately visible.**

![Figure 7. Native failure frames (seed 42). Read each row left to right before comparing across rows.](assets/figures/fig7_failure_taxonomy.png)

*Figure 7. Native failure frames (seed 42). Read each row left to right before comparing across rows.*

- **Beach (`HY-WorldPlay`, `HY-WorldPlay-RL`).** GT pans out over the sand while both WorldPlay checkpoints still frame the people beside the wall.
- **Workshop (`GEN3C`).** The camera completes the turn cleanly, while the walking person remains pinned near frame 0.
- **Graffiti room (`LingBot-World v2 (25-frame KV-fork)`).** From byte-identical prefixes, Path A and Path B reunite with both actor and background wall shifted.
- **Turnaround (`WorldProgram-UnconstrainedRevise`).** Follow the orange marker back to frame 0: fitting the late reversal drags the woman's starting position far to the right.

### Three Principles for Next-Generation World Models

**Building world models that truly maintain one shared world requires three concrete changes in architecture and evaluation.**

> **For model builders and benchmarks**
>
> 1. **Audit the camera first.** Measure realized yaw, optical-flow support, and return framing before assigning any consistency or memory score.
> 2. **Decouple moving entities from static geometry.** Advance dynamic actors independently between renders, and pair every consistency metric with a motion check and an off-screen pause control.
> 3. **Gate every belief edit against historical replay.** Version each state, re-execute candidate edits from `t = 0`, hold out an unseen adjacent view (`H_adj`) outside the gate, and log early-perception repairs separately.

### Scope Boundaries and Complete Run Ledger

**All 554/554 scheduled videos passed verification and every failed call is logged verbatim, within a pure-rotation scope of 12 real 360° recordings.**

**Limits.** Because this study uses 12 recordings under pure rotation, it does not test camera translation, occluded 3D geometry, or agent interventions. Stitches and camera shake can affect optical flow. Hybrid tracking recalls 53.2 [25.2, 78.3]% on decoded GT, so a missed track alone never proves disappearance. Reversal-rich clips also favor `WorldProgram`'s built-in motion prior.

**Run ledger.** Primary predictions succeeded in 351/372 calls; all 21 original failures (2 null indirect-cue answers, 4 incomplete belief-revision bearing lists, plus downstream blocks) are kept verbatim alongside 15 separately logged linked first runs. Nothing was silently resampled.

**Complete failure ledger (21 original failures)**

| Scheduled ID | Primary result | Linked |
| --- | --- | --- |
| p3_003_C_ablated_Qwen2.5-VL-7B_42 | Null required fields | — |
| p3_005_C_ablated_Qwen2.5-VL-7B_42 | Null required fields | — |
| p4_003_v1_WP-NoAdvance_42 | Blocked before invocation | ok |
| p4_003_v1_WP-Freeze_42 | Blocked before invocation | ok |
| p4_003_v1_WP-UnconstrainedRevise_42 | Blocked before invocation | ok |
| p4_003_v1_WP-RetroactiveRevise_42 | Blocked before invocation | ok |
| p4_003_v2_WP-NoAdvance_42 | Blocked before invocation | ok |
| p4_003_v2_WP-Freeze_42 | Blocked before invocation | ok |
| p4_003_v2_WP-UnconstrainedRevise_42 | Blocked before invocation | ok |
| p4_003_v2_WP-RetroactiveRevise_42 | Blocked before invocation | ok |
| p4_003_v2_Qwen3-VL-8B_42 | Blocked before invocation | ok |
| p4_005_v1_Qwen3-VL-8B_42 | Five of six bearings | — |
| p4_006_v1_Qwen3-VL-8B_42 | Five of six bearings | — |
| p4_008_v1_Qwen3-VL-8B_42 | Five of six bearings | — |
| p4_009_v1_WP-SelfRevise_42 | Blocked before invocation | ok |
| p4_009_v2_WP-NoAdvance_42 | Blocked before invocation | ok |
| p4_009_v2_WP-Freeze_42 | Blocked before invocation | ok |
| p4_009_v2_WP-SelfRevise_42 | Blocked before invocation | ok |
| p4_009_v2_WP-UnconstrainedRevise_42 | Blocked before invocation | ok |
| p4_009_v2_WP-RetroactiveRevise_42 | Blocked before invocation | ok |
| p4_010_v1_Qwen3-VL-8B_42 | Five of six bearings | — |

## Reproducibility, References, and Citation

**Every metric, confidence interval, and revision state in this post is pinned by SHA-256 digests and packaged as downloadable JSON/CSV receipts below.** The baseline run audit rehashed 5,776 indexed files, and `RUN_MANIFEST_RL.json` pins the separate 72-video `HY-WorldPlay-RL` sweep alongside its `ar_rl_model` checkpoint digest. Use `eval_summary.json` for full-precision intervals and `p4_revision_traces.json` for round-by-round replay states. Reproducing generation from scratch requires the pinned source videos, checkpoints, and runners.

**Provenance and downloads**

| Record | Digest or local receipt |
| --- | --- |
| 360-1M · BrandyHam | [360-1M-Video-Part1](https://huggingface.co/datasets/BrandyHam/360-1M-Video-Part1) · db8ee4e0c160cf47b88327a18bcdac4894862cfc |
| MANIFEST.json · SHA-256 | 415e77f752342c4c9f67dafb7bea2cb14e0d5dedbe43234dc7d0025b7d0b7307 |
| RUN_MANIFEST.json · SHA-256 (baseline) | 3e04603166be4f8d0394f0e21e01a3557663f602e5867655788bf80ab21c24dd |
| RUN_MANIFEST_RL.json · SHA-256 (72 RL videos) | 19ac43bda444c7f296f8070b455a34278fb9e0e42533b048ee391f96bd982e0d |
| HY-WorldPlay ar_rl_model · SHA-256 | 3c2af6d59b464dd39408ae47e5038635b830891fde9682aad7e0d89f619e146c |
| 64 × NVIDIA L20Y | [gpu_checks.json](assets/data/gpu_checks.json) |
| Results | [eval_summary.json](assets/data/eval_summary.json) · [p4_revision_traces.json](assets/data/p4_revision_traces.json) |
| Technical Report | [SW360-Probe Technical Report (PDF)](assets/sw360_probe_tech_report.pdf) |
| Inventory | [asset_sha256.json](assets/data/asset_sha256.json) · [video_index.csv](assets/data/video_index.csv) · [prediction_index.csv](assets/data/prediction_index.csv) |
| Off-Screen Clock | [p1_metrics.csv](assets/data/p1_metrics.csv) · [p1_scene_fits.csv](assets/data/p1_scene_fits.csv) · [p1_clock_receipts.json](assets/data/p1_clock_receipts.json) |
| Forked Cameras | [p2_metrics.csv](assets/data/p2_metrics.csv) · [p2_pairs.csv](assets/data/p2_pairs.csv) · [p2_videos.csv](assets/data/p2_videos.csv) · [p2_gt_calibration.csv](assets/data/p2_gt_calibration.csv) |
| Indirect Cues | [p3_metrics.csv](assets/data/p3_metrics.csv) · [p3_recordings.csv](assets/data/p3_recordings.csv) · [p3_blind_receipts.json](assets/data/p3_blind_receipts.json) |
| Belief Revision | [p4_metrics.csv](assets/data/p4_metrics.csv) · [p4_continuations.csv](assets/data/p4_continuations.csv) · [p4_raw_receipts.json](assets/data/p4_raw_receipts.json) |

### References

[1] Shangzhe Di et al. (2026). [Evo4D: Agentic Evolution of Seen & Unseen 4D Worlds for Video Generation](https://arxiv.org/abs/2612.45392).

[2] Guangzhao He et al. (2026). [Can 4D Foundation Models Remember?](https://arxiv.org/abs/2609.20819).

[3] Hyunwook Choi et al. (2026). [World Observer: Joint Actor-Observer Generation for Persistent World Modeling](https://arxiv.org/abs/2610.02162).

[4] Jinpeng Lu et al. (2026). [Current World Models Lack a Persistent State Core](https://arxiv.org/abs/2606.20545).

[5] Victor Tipkemper et al. (2026). [PanoPact: Grounding Video World Models with Panoramic Memory](https://arxiv.org/abs/2612.08809).

[6] Ziqi Ma et al. (2026). [Out of Sight, Out of Mind? Evaluating State Evolution in Video World Models](https://arxiv.org/abs/2603.13215).

[7] Sihui Ji et al. (2026). [StateFlow: Modeling Out-of-Sight State Evolution of Video World Model](https://arxiv.org/abs/2612.31529).

[8] Longtao Jiang et al. (2026). [Evolve in Panorama, Render in View: Panoramic World State Evolution for Video World Models](https://arxiv.org/abs/2611.22733).

[9] Yu Ma et al. (2026). [Twin Rollouts: Noise-Coupled Counterfactual Branching in Interactive Video World Models](https://arxiv.org/abs/2608.08982).

[10] Haowen Sun et al. (2026). [PanoExchange: Consistent Multi-Agent World Modeling with a Shared Panoramic State](https://arxiv.org/abs/2612.47118).

[11] Yu Chen et al. (2026). [SAVU-BENCH: A Real-World Benchmark for Spatial Audio-Visual Understanding](https://arxiv.org/abs/2610.10624).

[12] Ruixun Liu et al. (2026). [OmniEcho: Audio-Visual Spatial Understanding for Omni-Modal Embodied Agents](https://arxiv.org/abs/2609.23407).

[13] Jasin Cekinmez et al. (2026). [OccludeBench: Can VLMs Find What's Missing?](https://arxiv.org/abs/2610.13790).

[14] Junjie Yang et al. (2026). [EvolveWM: Sustaining Continuous World State Evolution in World Models](https://arxiv.org/abs/2612.20739).

[15] Xuechen Wang et al. (2026). [World2Code: Rethinking the Role of Video Diffusion in Code World Models](https://arxiv.org/abs/2612.41084).

[16] Valentin Six et al. (2026). [Learning POMDP World Models from Observations with Language-Model Priors](https://arxiv.org/abs/2605.13740).

[17] SeungWon Seo et al. (2026). [Baba in Wonderland: Online Self-Supervised Dynamics Discovery for Executable World Models](https://arxiv.org/abs/2605.16725).

[18] Wensen Wu (2026). [Kepler: Auditable World Models for ARC-AGI-3](https://arxiv.org/abs/2610.00834).

[19] Canyu Zhao et al. (2026). [Just-in-Time Worlds: An Agentic World Model That Grows Where You Go](https://arxiv.org/abs/2612.22951).

[20] Finlay G.C. Hudson et al. (2025). [TAPVid-360: Tracking Any Point in 360 from Narrow Field of View Video](https://arxiv.org/abs/2511.21946).

[21] Guanxin Lin et al. (2026). [CaveBench: Benchmarking Abductive Physical Reasoning from Internal Observations](https://arxiv.org/abs/2611.32251).

[22] Xuanchi Ren et al. (2025). [GEN3C: 3D-Informed World-Consistent Video Generation with Precise Camera Control](https://arxiv.org/abs/2503.03751).

[23] Robbyant Team (2026). [Advancing Open-source World Models](https://arxiv.org/abs/2601.20540).

[24] Zelin Gao et al. (2026). [Infinite Worlds with Versatile Interactions](https://arxiv.org/abs/2607.07534).

[25] Zicheng Duan et al. (2026). [LiveWorld: Simulating Out-of-Sight Dynamics in Generative Video World Models](https://arxiv.org/abs/2603.07145).

[26] Jiaming Tan et al. (2026). [AlayaVista: Streaming World Modeling from Panoramic States to Perspective Video](https://arxiv.org/abs/2609.14462).

[27] Yang Zhou et al. (2026). [MoVerse: Real-Time Video World Modeling with Panoramic Gaussian Scaffold](https://arxiv.org/abs/2606.13376).

[28] Jiafu He et al. (2026). [PanoTrek: Generating Explorable 3D Worlds via Camera-Controlled Panoramic Video](https://arxiv.org/abs/2611.39370).

[29] Jiahao Wang et al. (2025). [EvoWorld: Evolving Panoramic World Generation with Explicit 3D Memory](https://arxiv.org/abs/2510.01183).

[30] Le Jiang et al. (2026). [PanoWorld: Geometry-Consistent Panoramic Video World Modeling](https://arxiv.org/abs/2605.15391).

[31] Haoyuan Li et al. (2026). [PanoWorld: Real-World Panoramic Generation](https://arxiv.org/abs/2607.09661).

[32] Wenqiang Sun et al. (2025). [WorldPlay: Towards Long-Term Geometric Consistency for Real-Time Interactive World Modeling](https://arxiv.org/abs/2512.14614).

[33] Zehan Wang et al. (2026). [WorldCompass: Reinforcement Learning for Long-Horizon World Models](https://arxiv.org/abs/2602.09022).

[34] Junyuan Xiao et al. (2026). [CohereWorld: Reinforcing Spatial and Long-Horizon Consistency in Interactive World Models](https://arxiv.org/abs/2612.02452).

### Cite this post

[Download .bib](same-world-360.bib)

```bibtex
@misc{xiao2026sameworld,
  author       = {Xiao, Junyuan},
  title        = {Do Interactive World Models Access a World, or Improvise One?},
  year         = {2026},
  month        = dec,
  howpublished = {Technical blog post, Tsinghua University},
  url          = {https://archernsy.github.io/SameWorld360/}
}
```

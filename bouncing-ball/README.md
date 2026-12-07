# Bouncing Ball

A separate browser program that builds the HW3 comparison up from the simplest
classical case, a perfectly elastic ball bouncing on a floor under gravity:

V(x) = mgx for x > 0, with an infinitely hard floor at x = 0 (p → −p at impact).

Open `index.html` in a browser. There's nothing to install. Mass m = 1.

The stages go from discrete to continuous: one ball (1), a few balls (2), a cloud of
thousands (3), the path integral with only two paths (4), then every path, summed and
time-sliced (5), and last the continuous wavefunction from the Schrödinger equation (6). The
classical-wave page (`wave.html`) is kept but its tab is hidden.

## Stage 1: one classical ball (`index.html`)

The ball is advanced exactly, event-driven: exact free flight, with the step split at the
impact time, so energy and bounce times are exact to round-off. (Until 2026-12-07 a checkbox
added the same drop stepped by velocity Verlet and by Euler, to show how each goes wrong;
it was removed as a detour from the physics. `Bounce.Ball` still supports both.) The time
step is fixed at 0.05; the **speed** slider sets how many steps run per frame, so it changes
only how fast the animation plays. The same holds on stages 2, 3 and 6, whose balls and
packet are also exact at any time.

Panels: the balls with the exact position as a ring, and beside them the
time-averaged position density compared with ρ(x) = 1/(2√(H(H − x))). It is drawn
sideways, like the other density plots, so its height axis lines up with the
balls. Below, folded: phase space (x, p) and height vs. time x(t) over the last
three bounces, with the analytic orbit dashed.

Checks (headless test, 20 bounces): the event-driven ball keeps E to about
10⁻¹¹ % and its bounce times match t₁ + (n − 1)T to 6 decimals. Its histogram
matches ρ(x) to within 0.003/H below 0.8H.

## Stage 2: a few balls (`fewballs.html`)

Between one ball and a cloud: 2 to 20 balls, all dropped from rest at the same moment
from heights spread over h₀ ± Δh/2 (evenly spaced, or random), each bounced exactly
(`Bounce.Ensemble.fromStarts`, the same event-driven stepping as stage 1).

- **Each ball keeps its own beat.** The period is T(h) = 2√(2h/g), so higher drops
  fall behind and the balls drift out of step.
- **How in step they are.** Each ball's phase θ = 2π·(time since its last apex)/T is
  worked out from its state; R = |⟨e^{iθ}⟩| is 1 when they are all at the same point
  of their bounce and about 1/√N when they are scattered.
- **They can come back.** Two balls beat: exactly in step again every
  T₁T₂/|T₁ − T₂|. With evenly spaced heights the frequencies are nearly evenly spaced,
  so they come nearly back into step near t ≈ 1/Δf, a classical revival. It is
  imperfect because f ∝ 1/√h is curved, and it fades as N grows over the same spread.
  Random heights have no common spacing and don't come back. Stage 3's cloud (a
  continuous spread) never does; stage 6's discrete energy levels do.

Panels: the balls in lanes with their own apexes, phase space with each ball's own
parabola, then (folded) x(t) over the last three bounces, a bounce clock with one hand
per ball and their average (length R), R(t) over the whole run with the predicted
returns, and the time-averaged density vs. the average of the balls' ρ(x)
(rotatable).

Checks (headless, h₀ = 8, g = 1, heights 7 to 9, from rest), the best return of R
after the balls first fall out of step (R < 0.5):

| N | Predicted return | Measured |
|---|---|---|
| 2 | 63.4 (beat) | fully back in step, R = 1, every beat |
| 3 | 126.7 | R > 0.8 from t ≈ 112 |
| 5 (default) | 253.5 | R = 0.88 at t = 253.1 (the page itself) |
| 10 | 570.4 | R = 0.61 at t = 571 |
| 20 | 1204 | no return above 0.5 by t = 3000 |

Halving the spread (N = 10, heights 7.5 to 8.5) brings it back to R = 0.89 at
t = 1149 (predicted 1149).

## Stage 3: many balls (`ensemble.html`)

A cloud of N balls (100–20,000) with Gaussian starts in height (σₓ) and
velocity (σₚ), each advanced with the exact event-driven bounce. With
"lock σₚ = ħ/2σₓ" on, the cloud has the minimum spread a ħ = 1 quantum packet
can have, so it is the classical twin of the stage-6 packet.

What it shows: the period T(E) = 2√(2E)/g grows with energy, so the cloud
shears into a filament in phase space and ⟨x⟩ stops bouncing (dephasing,
over about ⟨T⟩/(2πΔT) bounces). The density plot shows the histogram now and
its running time average (Σ h(t)Δt / t since the last reset). Both settle onto
the average of each ball's own 1/√(H − x) density, which `longTimeDensity`
predicts. That prediction is no longer drawn; it only caps the axis. The time average
gets there much sooner: each ball's own time average is its 1/√(H − x) curve. With 4000
balls (h₀ = 8, σₓ = 0.5) its L1 distance to the prediction is 0.028 after one period,
0.002 after 20 and below 0.001 after 60. The histogram now is still 0.60 away after 5
periods and 0.15 after 60, which is its sampling noise. Long-time limits use orbit averages
⟨x⟩ = 2H/3, ⟨x²⟩ = 8H²/15, ⟨p²⟩ = 2gH/3.

Checks (40,000 balls, three parameter sets): energy per ball conserved to
about 10⁻¹³ relative; after 60 periods ⟨x⟩, Δx and Δp match the long-time
predictions to about 3 decimals, and the histogram matches the long-time
density (L1 distance 0.02–0.03, the sampling noise).

## Stage 4: only the two simplest paths (`twopaths.html`)

The first step from balls to a wave: the path integral with only the two simplest
classical paths, each shown as one ball carrying its phase. Stage 5 adds every path,
and stage 6 is the exact answer they are checked against:

- **direct arc**: no bounce;
- **one bounce**: for short T, thrown down, bounces once, reaches x_b rising. As T
  grows it turns smoothly into "thrown up first" (x_a ≥ x_b) or "arrives falling"
  (x_a < x_b).

### Method

Stage 5's sum collapses, by stationary phase, to one arrow per classical path
(the Van Vleck–Gutzwiller form):

K(x_b, T; x_a) ≈ Σ (−1)^n e^{iS_cl/ħ − iπ/4 − iνπ/2} / √(2πħ|J|),  J = ∂x_b/∂p_a

- **Actions in closed form.** Free flight from x with speed v for a time τ has
  S = (v²/2 − gx)τ − gvτ² + g²τ³/3. The bounce path is two flights joined at the
  floor (`Bounce.flightAction`, `Bounce.twoPaths`).
- **Weights.** J = T exactly for the direct arc. For the bounce path J is taken on
  the unfolded path (start at the mirror point −x_a), and the mirror sign gives the
  (−1)^n = π per bounce. ν counts caustics passed. It stays 0 on these two paths
  while they are the only ones.
- **When two paths are the whole story.** Each one-bounce branch takes a time
  f(u) that depends on the floor speed u. The simple bounce branch is monotone, so
  bisection finds it. A third classical path is born when T reaches the smallest
  minimum of any other branch (other one-bounce branches, and two-bounce ones).
  `Bounce.extraPathTime` finds that minimum numerically. From the drop height h₀
  back to h₀ this first happens at t = 2√(2h₀/g), one full bounce period.

The page shows:

1. the two balls with a phase colour and clock hand, and the two paths in time,
   coloured by phase (see "Phase in time" below);
2. the two arrows added head to tail (lengths = weights), and |K|² vs. every
   end height x_b. That plot shows bright and dark fringes, and shades the heights
   where more than two classical paths exist;
3. the stage-6 packet rebuilt from two paths only,
   ψ₂(x, t) = ∫ [K_direct + K_bounce](x, t; x′) ψ(x′, 0) dx′ (`Bounce.twoPathPacket`).
   It is plotted vs. stage 6's exact answer, with each path's contribution
   alone, and the largest gap is tracked over time.

The fringes near the floor in stage 6 are exactly two-path interference. Each path
alone gives a smooth curve, and the fringes appear only when the arrows are added.

### Checks

- **Paths.** Both paths end at x_b to 10⁻¹³. Their J matches a finite difference of
  the exact bounce stepper to 10⁻⁷, and the closed-form action matches quadrature.
  In 1497 random (x_a, x_b, T, g) cases, "only two classical paths exist" (from a
  brute-force search with `classicalPaths`) agrees with T < `extraPathTime` every
  time, and the simple bounce path is always one that the search finds.
- **Packet vs stage 4.** For h₀ = 8, ħ = 1, σ = 0.5 the two-path |ψ|² is within
  0.04–0.4 % of the exact peak up to half a bounce period, and within 0.9 % at
  0.65 of it. The gap then grows near the apex (3 % at 0.8, 26 % at 0.95) and
  collapses once new paths exist (85 % at 1.1). ħ = 0.3–0.5 does as well or better.
  A low, wide packet at large ħ (h₀ = 3, g = 4, σ = 0.8) gives 0.4–3.6 %, because
  semiclassics is weakest there. About 70–100 ms per frame with 260 heights.

### Phase in time

(This was a separate stage 4 page; it is now part of stage 4.5.)

- **The two paths in time, coloured by phase.** Each short piece of a path is coloured
  by the phase its ball has there, so reading along the path shows the phase turning.
  Dots mark the balls now.
- **φ(τ).** Both phases as numbers, in units of π and not wrapped. The slope is
  dφ/dτ = L/ħ, with L = ½v² − gx. So the phase runs fastest where the ball is low and
  fast, and slowly or even backwards where it is high and slow (L < 0). The bounce adds a
  jump of π, drawn dotted. At τ = T the gap between the curves is the phase difference
  that sets how the two arrows add.
- **The phase reference.** The ramp S_direct·τ/T is subtracted from both paths, so the
  direct arc starts and ends at 0. Any other reference (the raw S(τ)/ħ, or an energy
  zero shifted by E_ref, which adds the same e^{iE_ref·τ/ħ} to every path) changes which
  way the hands turn but not the angle between them, the arrow sum or the packet. A
  switch for the raw phase and an E_ref slider used to show this; they were removed on
  2026-12-07 as a global-phase detour, and the theory card says it in words. At the
  defaults L runs from −4.36 to 5.93, so both hands would turn anticlockwise for
  E_ref > 4.36 and clockwise for E_ref < −5.93.

**Which way the hands turn.** Measured from the direct arc, each hand turns at
(L − L̄)/ħ with L̄ = S_direct/T: anticlockwise where L > L̄, clockwise where L < L̄.
In free flight dL/dτ = −2gv, so L falls while a ball rises and grows while it falls.

- The direct arc must reverse: its phase starts and ends at 0. At the defaults
  (x_a = 4, x_b = 3, T = 2.5) it is thrown up at 0.85, turns clockwise while slow and
  high near its apex, and anticlockwise once L passes L̄ at about τ = 1.7 on the way down.
- The bounce path (thrown down at 1.97, floor speed 3.45) is fast and low, so L > L̄ the
  whole way and its hand only turns anticlockwise. Typical, not a rule: a high x_b or a
  long T can make it arrive slow and turn back at the end.
- With the raw phase the directions change (the direct arc's raw L is negative
  throughout, so it turns clockwise all the way), but the angle between the hands, which
  changes at (L_bounce − L_direct)/ħ, does not.

  L − L̄ at τ = 0, 0.25, …, 2.5 (defaults):

  | Path | L − L̄ |
  |---|---|
  | direct | +0.04, −0.32, −0.56, −0.67, −0.66, −0.52, −0.26, +0.13, +0.64, +1.28, +2.04 |
  | bounce | +1.6, +2.7, +3.8, +5.1, +6.6, +8.1, +9.5, +7.8, +6.3, +4.9, +3.6 |

## Stage 5: the path integral (`paths.html`)

Kept separate from stage 6 on purpose: stage 6 is the Schrödinger picture,
this page is the path-integral picture of the same bouncer.

### The floor: mirror images

The bouncer's states are exactly the odd states of the symmetric potential
V = mg|x|, so K_floor(b, a) = K_|x|(b, a) − K_|x|(b, −a). Paths run over the
whole line; folding one back above the floor (|x|) turns each crossing into a
bounce, and the sign (−1)^crossings means every bounce adds π to the phase.
That is the same π flip as stage 4.

### Part 1: every path is a ball

Choose a start height x_a, an end height x_b and a travel time T, with the sliders or by
dragging the ringed end points on "The paths in time" (the start moves up and down, the
end moves anywhere: up and down for x_b, sideways for T; a drag anywhere else still zooms).
The page:

1. **Finds every classical path** between them with up to 3 bounces: the
   direct arc, plus bounce paths that leave going up or down and arrive rising
   or falling (`Bounce.classicalPaths` solves for the floor speed u by
   bisection). The search reaches u ≈ (x_a + x_b)/T, which the bounce path needs when
   T is short. An earlier version stopped at u = umin + gT + 1 and missed it.
2. **Samples paths around each one.** Each sample is the classical path plus
   random sine wiggles with fixed ends, like the main app's sum-over-histories
   panel.
3. **Animates them as balls.** Each path is a ball whose height is |x(τ)| and
   whose colour is the phase it has collected so far,
   S(0..τ)/ħ + π·(bounces so far), with the discretised action
   S = Σ[(Δx)²/2ε − εg(|x_j| + |x_{j+1}|)/2] and m = 1.
4. **Adds the arrows** e^{iφ} head to tail, grouped by classical path.

Near a classical path the arrows line up; far from it they spin and cancel.
Each family's resultant phase, relative to the direct arc, sits at the
stationary-phase value (S_cl − S_direct)/ħ + nπ.

### Part 2: time slicing (the quantitative check)

The stage-6 packet is propagated slice by slice,
ψ(x, t+ε) = e^{−iVε/2ħ} Σ_{x′}[K_ε(x − x′) − K_ε(x + x′)] e^{−iVε/2ħ} ψ(x′):
a direct sum over every intermediate height, with the mirror term as the
floor. K_ε is the free short-time kernel √(m/2πiħε)e^{im(x−x′)²/2ħε},
built band-limited on the grid as the inverse DFT of e^{−iħk²ε/2m} over one
image period. That makes every slice exactly unitary. The main HW3 app showed
that a windowed chirp kernel amplifies some wavelengths, and in a confined
system that grows without bound. The result is compared live with stage 6's
exact Airy-state answer.

### Checks

Headless tests:

- **Classical paths.** Each one ends at x_b to 10⁻⁶ with the right number of
  bounces. For a = 4, b = 1, T = 3, g = 9.8 there are six (one direct, three
  with one bounce, two with two). The direct arc's discretised action
  converges to the closed form (−4.333297 at 96 steps, −4.333331 at 400,
  exact −4.333333) and is stationary (ΔS ∝ δ²). Bounce paths are stationary
  only up to the time step, because of the kink at the floor.
- **Family phases.** With small wiggles (0.05–0.15), every family's measured
  phase relative to the direct arc matches (S_cl − S_direct)/ħ + nπ to
  0.01–0.04 rad, in 14 families over 4 parameter sets. The π per bounce here
  comes from the image sign built into the sum, so this confirms
  stationary-phase dominance, not the π itself. The π is tested by Part 2,
  where the mirror term alone reproduces stage 4.
- **Time slicing vs stage 4.** Norm stays 1 to 10⁻⁸. The |ψ|² gap to the
  exact answer is 0.05–1.1 % of the peak out to t = 40, and it shrinks as
  ε does: at t = 40 (h₀ = 8, ħ = 1) it is 0.28 %, 0.18 % and 0.07 % for
  ε = 0.1, 0.05 and 0.025. ⟨x⟩ agrees to about 10⁻³. About 0.5 ms per slice
  with about 480 grid points.

## Stage 6: the Schrödinger bouncer (`quantum.html`)

The ball is now a complex wavefunction ψ(x, t) = |ψ|e^{iφ} with a hard floor,
ψ(0) = 0, and V = mgx. Stages 4 and 5 build it up from paths; this page uses only
the Schrödinger picture, the continuous wavefunction they lead to.

### Method

With m = 1, the natural length is ℓ = (ħ²/2g)^{1/3} and the energy unit is gℓ.
The energy states are exact Airy functions:

φₙ(x) = Ai(x/ℓ + aₙ) / (√ℓ |Ai′(aₙ)|),   Eₙ = (ħ²mg²/2)^{1/3}|aₙ|,

with aₙ the zeros of Ai. The normalisation uses ∫_{aₙ}^∞ Ai² = Ai′(aₙ)². The
packet is expanded once, cₙ = ∫φₙψ(x, 0)dx, and then
ψ(x, t) = Σ cₙφₙ(x)e^{−iEₙt/ħ} exactly at any t, so the "Jump to T_rev"
buttons cost nothing. No library is used for Ai: `Bounce.Airy` integrates
Ai″ = z·Ai with RK4 (step 10⁻³) downward from z = 12, where the asymptotic
series is accurate. Going down, Ai grows and the unwanted Bi shrinks, so the
integration is stable. The zeros are found from sign changes and refined
with Newton's method.

### How the phase is handled

- **Starting phase = velocity.** ψ(x, 0) ∝ e^{−(x−h₀)²/4σ²}e^{imv₀x/ħ}. The
  phase slope is the momentum, p = ħ∂φ/∂x, so the stripes of the phase
  colouring are spaced by h/p. For short wavelengths φ ≈ S/ħ.
- **Floor and apex.** The hard floor reflects with a phase of π (ψ → −ψ);
  the turning point adds −π/2 through the Airy tail.
- **Quantisation.** A round trip must close in phase:
  2∫p dx/ħ − π − π/2 = 2π(n − 1), giving the WKB levels
  Eₙ ≈ (ħ²mg²/2)^{1/3}[3π(n − ¼)/2]^{2/3}, shown beside the exact ones.
- **Collapse and revival.** Each level turns at Eₙ/ħ. The bounce period comes
  from the level spacing, T_cl = 2πħ/(dE/dn). Because Eₙ ∝ n^{2/3}, the phases
  drift apart and the packet spreads. Because the levels are discrete, they
  come back into step at T_rev = 4πħ/|d²E/dn²|. The "phase clocks" show each
  level's phase with the overall rotation and the evenly spaced part removed,
  so the fan-out and return are visible directly. Only phase differences are
  observable; the overall phase can be removed from the colouring.

### Compared with the classical stages

A matched classical cloud (stage 3's `Ensemble` with σₚ = ħ/2σ) runs
alongside: |ψ|² is drawn vs. its histogram, and ⟨x⟩(t) vs. its mean.
At early times ⟨x⟩, Δx, ⟨p⟩ and Δp agree closely (Ehrenfest). The cloud
collapses and stays collapsed; the quantum packet revives. |ψ|² also has the
Airy tail above the apex, like the classical wave's, and its mean energy is the
ball's plus the zero-point term ħ²/8σ².

### Phase space: the Wigner function

A folded panel draws the packet on the (x, p) plane of the stage-3 phase-space
plot, as W(x, p) = (1/πħ) ∫ ψ*(x + y) ψ(x − y) e^{2ipy/ħ} dy (`Bounce.wigner`:
a direct sum over y on the bouncer's grid, 220 heights × 170 momenta, a few ms per
frame, skipped while the panel is folded). Blue is W > 0, orange W < 0, and the
matched stage-3 cloud and the ball's orbit are drawn on top.

W adds up to the right position and momentum distributions but can be negative.
Its equation of motion (Moyal) is Liouville's equation plus terms in V‴ and
higher derivatives. For V = mgx those all vanish, so away from the floor W moves
exactly like the classical cloud; the floor (the kink of V = mg|x| in the mirror
picture) is the only source of quantum behaviour. After a bounce the falling and
rising parts share the same heights, and their interference shows up as stripes of
alternating sign halfway between the two branches, around p = 0. Summed over p,
those stripes are the fringes in |ψ|². Checks (headless, h₀ = 8,
σ = 0.5):

- ∫W dx dp = 0.98–1.00 and ∫W dp matches |ψ(x)|² to four digits.
- Before the packet reaches the floor, W matches the starting Gaussian's W carried
  along the classical flow to 0.8 % (ħ = 0.3) and 1.8 % (ħ = 1) of its peak.
- The negative part (share of ∫|W|) at ħ = 0.3 is 0 up to t = 2, 3.5 % at t = 3,
  28 % at the bounce (t = 4), 0.5 % at t = 6–8 once the packet has climbed away,
  then 7 % at t = 16 and about 30 % once the packet has spread round the orbit.
  At ħ = 1 more of the packet stays near the floor (12–20 % at t = 6–8).
- The revivals at these settings are partial, and the negative part stays at
  20–37 % near T_rev/2 and T_rev, about as large as when the packet is spread out.

### Checks

Headless tests:

- **Airy function.** The first five zeros match reference values to 10⁻¹²;
  Ai(0), Ai′(0), Ai(−5) and Ai(2) match to 10⁻¹⁰. Zero #212 agrees with the
  asymptotic formula to 10⁻⁵, which is that formula's own accuracy.
- **Energy states and expansion.** States are orthonormal to 10⁻¹¹, and the
  packet is captured to 100.0000 %. ⟨E⟩ equals g·h₀ + v₀²/2 + ħ²/8σ²
  (8.5000 for the defaults).
- **Independent check.** A separate split-operator Schrödinger solver (hard
  floor by odd extension) agrees with the Airy expansion to 0.06–0.6 % of the
  peak of |ψ|² at t = 3 and 10, for four parameter sets including ħ = 0.3,
  ħ = 0.5 with a launch, and g = 9.8.
- **Revival.** Defaults (ħ = 1, σ = 0.5): T_cl = 8.35 (the ball's period is
  8.00; the difference is the zero-point energy), T_rev = 387.5. The overlap
  with the starting packet falls to about 0.73 and returns to 0.84 near T_rev
  (and 0.90 near T_rev/2, a fractional revival). Only about 4 levels carry
  this packet, so the collapse is partial; lowering ħ brings in more levels.


### The bounce clock, quantum version

Stage 2's bounce clock applied to the packet. One level's phase is unobservable, but the
phase of c_n c*_{n+1} is not, and it turns at (E_{n+1} − E_n)/ħ ≈ 2π f_classical. Each
neighbouring pair with weight √(|c_n|²|c_{n+1}|²) > 10⁻³ of the largest is one hand; one
shared offset puts the average hand on the stage-1 ball's bounce phase at t = 0. Next to
it, R(t) for the pairs and for the matched cloud (each ball's own bounce phase, as on stage
2). Because the spacings step by E″, the hands realign after 1/Δf = 2πħ/|E″| = T_rev/2,
the half revival; the full revival needs the level phases themselves (the level clocks),
which have no classical counterpart.

At the defaults (T_rev = 387.5, 11 pairs):

| t | quantum R | cloud R |
|---|---|---|
| 0 | 0.90 | 0.77 |
| 40 | 0.49 | 0.41 |
| 100 | 0.12 | 0.02 |
| peak near T_rev/2 | 0.85 at t = 162 | ≤ 0.011 |
| peak near T_rev | 0.80 at t = 359 | ≤ 0.012 |
| peak near 3T_rev/2 | 0.71 at t = 601 | ≤ 0.011 |

The peaks come a little early (162 vs 194, 359 vs 388) because E_n is not exactly
quadratic in n over the 11 pairs.

## Stage 7: compare (`compare.html`, `compare.js`)

One starting packet three ways at once, with no new physics code: the matched classical
cloud (`Ensemble`, N balls, 20 000 by default and set by a slider, Δx = σ, Δp = ħ/2σ), the Schrödinger bouncer (`Bouncer`)
and the time-sliced path integral (`SlicedBouncer`, on the Schrödinger grid's range).
The path integral sets the clock (slices of ε per frame), and the other two, exact for
any time, are moved to the same t.

- **Distance over time.** For each pair, D = ½∫|ρ_a − ρ_b| dx on 90 bins (0 = identical,
  1 = no overlap). Quantum densities are binned from their cumulative integral, so the grid
  doesn't alias against the bins. The grey line is the cloud's sampling-noise floor,
  ½Σ√(2m_j(1 − m_j)/πN).
- **The pairs** (top right, one switch): cloud vs. Schrödinger, Schrödinger vs. path
  integral, cloud vs. path integral, each as two densities against height.
- Folded: all three densities on one plot, and ⟨x⟩(t) for each with the stage-1 ball.

Checks at the defaults (h₀ = 8, v₀ = 0, g = 1, σ = 0.5, ħ = 1, ε = 0.05; T_rev = 387.5):

| What | Result |
|---|---|
| cloud vs. Schrödinger at t = 0, 2 | D = 0.014, 0.026, at the noise floor (0.011, 0.023) |
| at the first bounce (t = 4) | D = 0.30 (interference fringes) |
| cloud's ⟨x⟩ bounce | gone by t ≈ 120 (range 5.64–5.70 after that) |
| quantum ⟨x⟩ bounce | fades by t ≈ 100, back in full near T_rev/2 (2.76–7.80 for t = 140–160) and T_rev |
| largest D, cloud vs. Schrödinger | 0.59 |
| Schrödinger vs. path integral | D ≤ 0.014 over t = 0–420, largest at bounces |
| path-integral error vs. ε (t = 4) | 0.017 (ε = 0.2), 0.014 (0.1), 0.014 (0.05), 0.014 (0.02): set by its height grid |
| cloud vs. path integral | within about 0.015 of cloud vs. Schrödinger throughout |
| ħ = 0.5 | T_rev = 662 |

## Presentation (`presentation.html`, `presentation.js`)

The story as slides, kept as simple as possible, with **Prev** / **Next** buttons, the
arrow keys (or Space / Page Up / Page Down) and a dot per slide to jump to. The slide
number is kept in the address (`presentation.html#2`), so a slide can be linked or
reloaded. The ball runs continuously (exact orbit, h₀ = 8, g = 1, 3 time units per
second) while you move between slides.

The first twelve slides go through the same four views three times, for one ball, a few balls and many
balls: the balls alone, the balls with height vs. time, the balls with phase space (height up
the side, momentum across), and the balls with where they are. Every panel shares the
vertical scale. Each group has its own clock, which restarts when you move into it.

| Slides | System | Notes |
|---|---|---|
| 1–4 | one ball dropped from 8 | a dotted guide links the ball to its point on each graph; the density is a time average that starts empty when slide 4 opens, with a dot riding on ρ(x) |
| 5–8 | 5 balls from rest at 7, 7.5, 8, 8.5, 9 (stage 2's defaults) | one lane and one loop per ball; the density is the time average of all five against the average of their ρ curves; back in step (R = 0.88) at t = 253 |
| 9–12 | 3000 balls, x ~ N(8, 0.5²), p ~ N(0, 1) (stage 3's defaults, fixed seed) | dots coloured by energy; height vs. time shows 24 sample balls and the mean ⟨x⟩, whose swing falls from 5.1 to 0.4 by t ≈ 80 and stays at noise level; phase space shows the shear against the single ball's loop; the density is where the balls are now, ending within D = 0.04 of the average of their ρ curves |
| 13–15 | two paths (stage 4's defaults: leave height 4, arrive at 3 after time 2.5) | 13: the two classical ways there (straight, via the floor) as balls and height vs. time; 14: a clock hand per path, turning faster when the ball is fast and low and half a turn extra at the bounce (the energy zero is set so both only turn forwards); 15: the final hands head to tail and the chance of arriving at each end height, banded for both paths, smooth for either alone. The end height starts at 3 (78° apart, \|K\|² = 0.195, as on stage 4), then sweeps slowly up and down (0.6 per second); drag on the graph to pick one, and the sweep resumes 4 s later. The arrows redraw at a fixed scale for that height, and one bright and one dark band carry their own small arrow pair (lined up / opposite). With these settings no two-bounce path reaches any end height in time 2.5, so the whole range is the two-path answer |
| 16–17 | many paths between the same points (stage 5's `PathSum`: 400 random wiggles around the two classical paths, one fixed set scaled by a wiggle size) | 16: every path as a ball and on height vs. time; 17: all final arrows head to tail while the wiggles grow from 0.05 to 1.5 over 10 s (fixed scale, with a magnified inset once the chain has curled up). Per-family \|Σ\|/count: 1.00 at 0.05, 0.37 at 0.6, about 0.06 at 1.5; with tiny wiggles the total is 0.778, the two-arrow result of slide 15 |
| 18–19 | the quantum packet from the slides 9–12 start (h = 8, Δx = 0.5, Δp = 1): stage 5's `SlicedBouncer` (ε = 0.05) and stage 6's `Bouncer` | 18: the classical cloud next to its histogram and the path-integral \|ψ\|² at the same t (fringes at the floor); 19: that wave drawn as a ball, and path integral vs. Schrödinger (largest gap 0.03–0.5 % of the peak to t = 12) |
| 20–23 | inside Schrödinger's answer: the same packet's energy levels (`Bouncer`), each level's energy shown as the height it reaches | 20: the first six standing waves, zero at the floor and fading above their heights (1.86, 3.24, 4.38, 5.39, 6.31, 7.16); 21: one level at a time, 1 → 30, ψ and \|ψ\|² against the classical ρ; 22: the packet's level weights (five levels hold 95 %; levels 7 and 8 have 33 % and 42 %) and a clock per level in a frame turning with the average level; 23: the clocks with the steady bounce removed (fanning out; at T_rev/2 levels 7–9 line up with 7 and 9 flipped, at T_rev they line up; level 6 lags) next to ⟨x⟩ over a long run, swept at 30 time units per second; the best return is 87 % (t ≈ 351) |

Slides are entries in `SLIDES` in `presentation.js` (system, title, text, and the panels to show); systems are in `SYS`;
a new kind of panel is a `<div class="deck-panel" data-panel="…">` plus a draw function in
`DRAW`. The page has no `.content` section, so the folding and swapping in `plot.js` leave
it alone.

## The ball as a classical wave (`wave.html`, tab hidden)

This page is kept, but its tab is hidden from the stage menu: the stages now go
from discrete paths to the continuous wavefunction. Open `wave.html` directly to use it.

### How the ball is represented

The ball is no longer a point. It is a **wave packet**: a short burst of
ripples travelling up and down a string (a field u(x, t)) that runs along the
height axis. The packet's ripple intensity plays the role of "where the ball
is". Each part of the bouncing ball has a wave counterpart:

| Ball (stages 1–3) | Classical wave |
|---|---|
| A point at height x | Ripples of wavelength λ inside a smooth envelope; the intensity-weighted centre ⟨x⟩ is the "ball" |
| Elastic floor, p → −p | String clamped at x = 0 (u = 0): the packet reflects with its ripples flipped (u → −u), the wave form of a perfect bounce |
| Gravity slows the ball; apex at H | The medium gets stiffer with height, u_tt = c²u_xx − Ω²(x)u with Ω²(x) = ω²x/H; the packet slows and turns back at a turning point |
| Speed v = √(2g(H − x)) | The packet's group velocity v_g = c√(1 − x/H) |

### Why the packet follows the ball

A ripple of frequency ω in this medium has local wavenumber
k(x) = (ω/c)√(1 − x/H), so it travels at the group velocity
v_g = ∂ω/∂k = c√(1 − x/H) and turns back where k → 0, at x = H. Two choices
make the wave imitate a particular ball:

- the turning point is set to the ball's apex, H = h₀ + v₀²/2g (that is,
  ω²/(κg) = H for the stiffness κgx);
- the wave speed is set to the ball's impact speed, c = √(2gH).

Then v_g = √(2gH)·√(1 − x/H) = √(2g(H − x)), the ball's speed at every
height. The round trip takes 4H/c = 2√(2H/g), the ball's period T. In the
short-wavelength (ray) limit the packet retraces the ball's path exactly.
This is the optics–mechanics analogy behind Hamilton's and Fermat's
principles. It is a deliberate modelling choice: the main HW3 app's classical
wave moves at a fixed speed c and does not follow particle motion at all.

### Where it stops being a ball

- **Spreading.** A packet contains a range of frequencies, each turning back
  at a slightly different height, so it smears around the orbit like the
  stage-3 cloud.
- **Interference.** Where falling and rising ripples overlap (near the floor
  and the apex) they make fringes, which no cloud of balls can do.
- **No hard stop at the apex.** Above H the field decays smoothly, like the
  Airy function Ai, over ℓ = (c²H/ω²)^{1/3}. This is the same function as the
  Schrödinger bouncer's eigenstates in stage 4.
- **A finite size at the bounce.** At the floor the packet's centre stays
  roughly one packet-width above x = 0: a wave can't be squeezed into a point.
- **Effective ħ.** Mapping ray to particle, p = (c²/ω)k behaves like an
  effective ħ = c²/ω = cλ₀/2π. Shrinking the wavelength λ₀ is the classical
  limit.
- **It is stage 6's equation in disguise.** Write u = Re[A e^{−iωt}] and drop
  A_tt: with ħ_eff = c²/ω and c² = 2gH the envelope obeys
  iħ_eff A_t = −(ħ_eff²/2) A_xx + gx A − gH A, the stage-6 Schrödinger equation
  up to a constant phase. Exactly, the string's normal modes are the bouncer's
  Airy states, with ω_n = √(2ωE_n/ħ_eff) ≈ ω + (E_n − gH)/ħ_eff − …. So the
  string also has discrete modes and **also revives** (the wave effect behind the
  optical Talbot effect). The extra square root doubles the curvature of the
  spacing (exactly, in WKB), so the string's revival time is about half of
  stage 6's.
- **What is left that is genuinely quantum.** ħ is a fixed constant, not a
  ripple length you choose; E = ħω ties each level's energy to its frequency,
  whereas a string mode can hold any energy; |ψ|² is the probability of finding
  one ball, while the string's intensity is energy actually spread out; and
  Schrödinger's equation is first order in time, so each level turns at exactly
  E_n/ħ.

### What the page shows

The string itself (u drawn sideways along the height axis, with the stage-1
ball as a ring), the ripple intensity I = u² + (u_t/ω)² and its time average
vs. the ball's ρ(x), a height–time picture of I with the ball's path
overlaid, and ⟨x⟩(t) ± Δx vs. the ball. For a wave of one frequency,
I is smooth (cos² + sin² = 1) and equals the cycle-averaged energy density
divided by ω²/2.

Two more panels (folded) compare the string with stage 6 directly. The
Schrödinger bouncer (`Bounce.Bouncer`, with the optional `init` argument) is
started from the string's own envelope u + i·u_t/ω at ħ = ħ_eff, so both start
from the same state:

- **String vs Schrödinger**: the intensity and |ψ|² overlaid, with their
  total-variation distance ½∫|I − |ψ|²| dx and both revival times.
- **Distance from the start**: each density's distance from its own starting
  shape, and from each other, vs. time, with dotted lines at multiples of
  each half revival time.

A card, "What the wave already gets right, and what it can't do", lists the two
sides.

### Numerics

Finite differences on 0 ≤ x ≤ H + 8ℓ (at least 30 points per floor
wavelength, 300–4000 points), u = 0 at both ends, leapfrog time stepping with
sub-steps h < 1.6/ω_max (stable, energy error bounded). The packet starts as
a WKB travelling wave, u = A cos φ and u_t = ±ωA sin φ with φ = ∫k dx, and an
envelope whose intensity has width σ.

Checks (headless test, h₀ = 8, v₀ = 0, g = 1, λ₀ = 0.3, σ = 0.5): the low
points of ⟨x⟩ fall at t ≈ 3.8, 11.75, 19.85 and 27.9, vs. the ball's
bounces at 4, 12, 20 and 28; at the apex ⟨x⟩ = 7.95 vs. 8; energy is kept
to 0.4 % over four periods. At λ₀ = 1.5 the packet smears out within two
bounces. A launched ball (h₀ = 5, v₀ = 2) and g = 9.8 behave the same way.

String vs stage 6, same starting state (headless, defaults, ħ_eff = 0.191):
they differ by 0.8 % at t = 0.5, 2 % at t = 1, 4–8 % through the floor bounce
and 12 % after one period; at λ₀ = 1 (ħ_eff = 0.64) about 2–5 % on the scale of a
wavelength through the first bounce. Predicted revival times from the exact
spectra: 901 for the string, 1783 for stage 6 (ratio 1.98). Measured best
returns (distance to the starting shape, about 0.5–0.6 when dephased): the
string at t ≈ 427, 864 and 1341 (0.25–0.28), stage 6 at t ≈ 852 and 1762
(0.22–0.23). Both returns are partial because many levels (about 70) carry this
packet.

## Density-axis control (stages 3 and 6, and the classical wave)

The density plots (stage 3 "Density ρ(x, t)", the classical wave's "Where the wave is", stage 6
"Where it is") have a control in the card header for the range of the horizontal axis:

- **steady** (default): the axis grows to the largest value seen since the last reset
  and never shrinks, so the scale stops jumping after the first bounce or so.
- **auto**: rescales to every frame (the original behaviour).
- **fixed**: the slider sets the maximum (log scale, 1/32× to 4× the first frame's
  peak); taller peaks are clipped. Choosing *fixed* freezes the axis where it is, and
  the slider then zooms in or out from there.

Changing a physics slider resets the steady maximum. In fixed mode the zoom is kept
relative to the new starting peak.

**Zooming in.** Drag a box on any of these three plots to zoom into it, and drag again
to zoom further. A thin drag (under 6 px across one way) zooms only the other axis, so
a tall, narrow drag zooms just the height range. Double-click or press **Reset zoom** to
zoom back out. The zoom is held in data units, so it stays put while the simulation
runs. While zoomed it sets both axes and overrides the steady/auto/fixed setting. A
physics reset zooms back out. The code is `Plot.zoomable` in `plot.js`.

**Zooming any plot.** Every other plot on every page zooms the same way: drag a box,
drag again to zoom further, double-click or press the **Reset zoom** button (it appears
in the card header only while zoomed) to zoom back out. The only canvas without it is
stage 6's grid of phase clocks, which has no axes. Physics resets keep these zooms;
rotating a plot clears its zoom. In code, `prep()` gives every canvas without its own
zoom an automatic one, and `frameOf` applies it to the first frame drawn on that
canvas, so draw code doesn't need to know. While zoomed, `axes()` clips everything drawn
after it to the plot area (the phase wheel in the margin is exempt). Two plots do a
little more: the classical wave's height–time picture draws its image at its data position, and
stage 6's Wigner function is recomputed on the zoomed ranges, so zooming in shows real
detail.

## Turning traces on and off

Click any entry in a graph's legend (or focus it and press Enter) to hide that line and
click again to bring it back; a hidden entry is faded and struck through. It works on every
graph with a legend, independently per card. `Plot` keys each entry by its swatch colour
(`sw ens` → the cloud colour, `ref` → the foreground, `ref2` → grey), and `curve`, `hline`,
`rect` and `poly` skip anything drawn in a colour that is off for the card being drawn. Lines
drawn by hand check `Plot.off(key)` instead (the compare page's two-colour pair lines use
`data-trace` keys). Legends of the moving pictures, which mark balls rather than lines, are
plain keys (`data-static`).

## Rotating the density plots

On stages 1–3 the top-right panel has a **Phase space | Density** switch in its header:
the phase-space plot and the density plot share that slot, and the page remembers which
one you last chose. (They used to be one on top and one folded below.)

On stages 1–3 the ball plot and the density plot share one height axis: both canvases
sit at the bottom of their cards (`.scene-grid.aligned` in `style.css`, so nothing may
follow the canvas in those cards) with the same height, padding and range `[0, sim.yTop]`,
so a given height is at the same screen line in both. That holds with the density's height axis up the side (the default), not when
it is rotated, and not while either plot is drag-zoomed.

Every plot of probability (or intensity) vs. height has a **Rotate axes** button in
its header: stage 1's, stage 2's and stage 3's density, the classical wave's "where the wave is", stage 6's
"where it is", the "moving the end point" and "two paths vs stage 6" plots of stage 4,
and stage 5's time-sliced packet. It swaps which axis is height: up the side
(lined up with the balls) or along the bottom (the usual graph of ρ(x)). Rotating resets
any drag-zoom. In code, `frameOf(…, { rot })` swaps the axes, and draw code that goes
through `F.P(x, y)`, `curve`, `rect`, `band` and `poly` works in both orientations.

## Folded graphs

On every page the top two panels are always open, and the page's explanation (theory)
card comes straight after them. Every other graph is behind one **Show the other graphs**
button below the theory card, closed by default; it opens or closes all of them at once.
The theory cards are not folded. `Plot` sets this up when it loads; a folded
canvas is drawn into a throwaway off-screen canvas, so no draw code needs to check.

## Phase colour key (stages 4, 5 and 6)

Every phase-coloured plot has a colour wheel in its right margin (`Plot.phaseWheel`)
instead of a linear colour bar. A phase is an angle, so the wheel reads like every
other phase picture in the app (the ball clock hands, the arrow sums and the stage-6
phase clocks): 0 points right and the phase grows anticlockwise, with π/2, π and 3π/2
marked. Where only a few balls carry the phase, the wheel also gets hands showing their
phase now. In stage 5 these are the ringed classical balls; in stage 4 they
are the two balls (orange = direct, green = bounce). Without hands, a small anticlockwise
arrow shows the direction of increase.

## Equations (LaTeX)

The display equations in the theory cards are typeset with [KaTeX](https://katex.org)
(0.16.9, loaded by `tex.js` from the jsDelivr CDN). Each one is written twice:

```html
<p class="eq" data-tex="T(h) = 2\sqrt{2h/g}, \quad f = 1/T">T(h) = 2√(2h/g), &nbsp; f = 1/T</p>
```

The plain text is what shows if KaTeX can't load (offline, or the CDN is blocked), so the
pages still work without a network. Once KaTeX is in, the LaTeX replaces it and the plain
text moves to the tooltip. An equation too wide for its column is stacked into lines at its
top-level `, \quad` separators (and before `\Rightarrow`), then shrunk down to 75 % if
needed. To add an equation, give the new `.eq` element a `data-tex` attribute; pages
without `tex.js` (the presentation) are unaffected.

## Files

| File | Purpose |
|---|---|
| `index.html`, `app.js` | Stage 1 page and its controls/plots |
| `fewballs.html`, `fewballs.js` | Stage 2 page and its controls/plots |
| `ensemble.html`, `ensemble.js` | Stage 3 page and its controls/plots |
| `twopaths.html`, `twopaths.js` | Stage 4 page and its controls/plots |
| `paths.html`, `paths.js` | Stage 5 page and its controls/plots |
| `quantum.html`, `quantum.js` | Stage 6 page and its controls/plots |
| `compare.html`, `compare.js` | Stage 7 page: cloud, Schrödinger and path integral compared pairwise |
| `presentation.html`, `presentation.js` | Presentation tab: the story as Prev/Next slides |
| `wave.html`, `wave.js` | Classical-wave page (tab hidden) and its controls/plots |
| `physics.js` | `Bounce`: exact orbit, classical density, the three steppers, `Ball`, `Ensemble`, `Wave`, `Airy`, `Bouncer`, `classicalPaths`, `PathSum`, `SlicedBouncer`, and the stage-4 two-path functions `flightAction`, `twoPaths`, `extraPathTime`, `twoPathAt`, `pathTerm`, `twoPathPacket` (no DOM) |
| `plot.js` | `Plot`: canvas helpers, colour tokens, slider binding and the density-axis control shared by all stages |
| `style.css` | Copy of the main app's styles plus integrator colours, stage navigation and the energy ramp |
| `tex.js` | Typesets the theory-card equations with KaTeX (see below) |

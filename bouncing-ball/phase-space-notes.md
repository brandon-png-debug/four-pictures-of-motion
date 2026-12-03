# Stage 3 phase-space plot: notes

These notes cover the **Phase space (x, p)** plot on the stage 3 page (`ensemble.html`). They answer three questions:

1. Is any of what the plot shows numerical error?
2. Why do the balls bunch into bands?
3. What causes the gaps between the bands?

Units throughout: m = 1, so p = v. At the defaults g = 1, h₀ = 8, v₀ = 0, σₓ = 0.5 and σₚ = 1, so the apex is H = 8 and one bounce takes T = 8.

---

## 1. Is there numerical error in the plot?

No error large enough to see. Each stage 3 ball is moved with the exact bounce formula, not a time step like Euler or Verlet, so the only error is rounding in the last few digits.

`Ensemble.step` (`physics.js`) works out where each ball lands using the exact free-fall formula x + vτ − ½gτ². If that would take the ball below the floor, it finds the exact moment the ball hits, flips its velocity there and finishes the step. Δt only sets how often the picture updates; it doesn't affect accuracy. Stage 1's Euler and Verlet balls build up truncation error step by step. Stage 3's balls have none.

**Measured** with 2,000 balls in headless Chrome:

| Settings | Run length | Worst energy drift ΔE/E | Most bounces | Balls below the floor |
|---|---|---|---|---|
| defaults (h₀ = 8, Δt = 0.05) | t = 1000 | 5.6 × 10⁻¹³ | 141 | 0 |
| Δt = 0.2 | t = 4000 | 8.1 × 10⁻¹³ | 561 | 0 |
| low and wide (h₀ = 0.5, σₓ = σₚ = 3) | t = 1000 | 8.2 × 10⁻¹³ | 1428 | 0 |

So every dot stays on its own exact parabola p = ±√(2(E − gx)). The cloud spreading into a spiral is a real effect, not drift.

**Things about the plot that can mislead.** None of these is a calculation error.

- **The highest-energy balls can go off the top.** The height axis stops at 1.08 × the 99.5th-percentile apex. About 0.5 % of balls are clipped while they're near the top of their flight.
- **The dashed parabola is only the centre ball's orbit.** Every other ball has its own energy, so it rides a parabola inside or outside the dashed one.
- **Late in a run the spiral breaks up into scattered dots.** There are only N balls, too few to show a band that thin. Increase N to fill it in.
- **Dots pile on top of each other.** With 20,000 dots, overlap hides how crowded each region is. The density plot is the better guide to where the balls are.
- **Starts below the floor are mirrored.** With a low h₀ and a large σₓ, some starting heights come out negative. These are reflected (x → −x, v → −v), so the starting cloud is a folded Gaussian. This is how the cloud is set up, not an error.
- **The bounce loop has a limit that never matters in practice.** It stops after 1,000 bounces in one step. A ball would only reach that with an apex below about 10⁻⁸, and the lowest apex seen within the slider ranges was 0.06.

---

## 2. Why do the balls bunch into bands?

The bands are one strip of balls wrapped around the orbit several times. You see them where that strip crosses the turnaround on the right.

### Each ball stays on its own track
A ball's energy E never changes, so it stays on its own parabola p = ±√(2(E − gx)), which peaks at x = E/g. A higher energy means a wider parabola that reaches further right. Low-energy balls (dark blue) are on the inner tracks and high-energy balls (light blue) on the outer ones.

### Higher-energy balls take longer per bounce
The bounce period is T(E) = 2√(2E)/g. Measure how far each ball is through its bounce as an angle, the phase

  θ = 2πt / T(E).

Low-energy balls go round more often, so they get further and further ahead. The starting blob is sheared into a strip that winds around the orbit like a spiral: the "thinning filament" in the caption.

### The bands are where the spiral crosses the turnaround
Along p = 0 (the apex), the spiral crosses itself once for every extra full turn. Two neighbouring bands are balls exactly one bounce apart, Δ(t/T) = 1. That makes the spacing between bands

  ΔE ≈ T² / (t · dT/dE) = 2E·T / t,  so at the apex  Δx ≈ 2H·T / t.

At the defaults (H = 8, T = 8) this is Δx ≈ 128/t, so about 0.6 at t ≈ 200. The spacing shrinks as 1/t, and roughly one new band appears every bounce period.

### Why the bands show up near the right-hand turn
- **Near the apex the balls are slow.** They spend most of their time there (ρ ∝ 1/speed, as in stage 1), so the dots pile up.
- **At the apex, energy maps straight onto x.** Each band's apex sits at x = E/g, so a gap in energy is the same size as a gap in x.
- **Near the floor the bands squeeze together.** The bands are only ΔE/p apart there, and p ≈ 4, so they run together. The balls are also fast there, so they are spread thinly.

### The scattered outer dots
These are the high-energy tail of the starting Gaussian. There are few balls out there, so the spiral is only sparsely traced.

---

## 3. What causes the gaps between the bands?

No balls are missing from the gaps. Those balls are at a different point in their bounce, mostly low down and moving fast near the floor.

### Each energy is at one point in its bounce
Every ball started in the same small blob, so balls with the same energy are all at about the same point in their bounce at any moment:

  θ(E, t) ≈ θ₀ + 2πt / T(E).

At a fixed time, θ changes smoothly with energy, and across the cloud's range of energies it wraps around the orbit many times. The later the time, the more wraps.

- **A band** is a range of energies whose θ is currently near the apex (p ≈ 0, large x).
- **A gap** is a range of energies whose θ is somewhere else: on the way down, near the floor or on the way up. Follow the strip and you will find each gap's balls running down one arm, around the floor and back up.

Moving outward across the apex region, you pass through energies whose balls are alternately at the apex and elsewhere. That is the band, gap, band pattern.

### What sets band width vs. gap width
At a fixed energy, the starting blob already covered a range of phases Δθ₀, not a single point. Each band is a copy of that range, and each gap is the rest of the orbit:

  band width / (band + gap) ≈ Δθ₀ / 2π.

At the defaults the balls start at rest at the apex with a velocity spread σₚ = 1. That covers roughly ±1 time unit around the apex, about a quarter of the 8-unit bounce. So the bands take up about a quarter of the space and the gaps about three quarters.

### Over time
Liouville's theorem says the area the cloud covers in phase space never changes, so this ratio stays fixed. The bands and the gaps both shrink as 1/t: the spiral winds tighter but keeps the same pattern.

**Things to try:** make σₚ smaller, or start the cloud mid-flight where the balls are fast. The blob then covers a smaller part of the orbit, giving thin bands and wide gaps. A wider starting blob gives fat bands and narrow gaps.

---

## What it means

- The bands never actually merge. The strip just becomes too thin for the dots to show. Blur the picture slightly (coarse-graining) and it looks like an even smear around the orbit: the "dephased" state. That is why the density plot settles to a steady curve even though, looked at in fine detail, the stripes are still there.
- A quantum packet (stage 6) can't do this forever. It can't form stripes much thinner than about ħ, and its energies are discrete, so the phases eventually line up again and the packet re-forms (the revival). A classical cloud never does that.

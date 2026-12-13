# Four Pictures of Motion

An interactive browser program that evolves the same quantum wave packet four
ways and compares them side by side:

| Method | Equation solved | Numerical method |
|---|---|---|
| Classical wave | u_tt = c² u_xx − κ V(x) u | Symplectic Euler, finite differences |
| Classical ensemble | ẋ = p/m, ṗ = −V′(x) | Velocity-Verlet for thousands of particles |
| Schrödinger equation | iħ ψ_t = −(ħ²/2m) ψ_xx + V ψ | Split-operator FFT |
| Feynman path integral | ψ(x,t+ε) = ∫dx′ K_ε(x,x′) ψ(x′,t) | Explicit sum over intermediate points (no FFT) |

It also includes a **sum-over-histories** panel (paths weighted by e^{iS/ħ})
and an **imaginary-time path-integral Monte Carlo** panel (thermal and
ground-state densities).

Written for HW3 (course 406). The theory follows Landau, Páez & Bordeianu,
*A Survey of Computational Physics*, Ch. 15, Unit III.

## Quick start

1. Download or clone this folder.
2. Open `index.html` in a web browser (Chrome, Edge, Firefox or Safari).

There's nothing to install, no server and no internet connection needed.
The simulation starts running right away.

## Files

| File | Purpose |
|---|---|
| `index.html` | The page: layout, controls, theory notes |
| `style.css` | Styling; follows your system's light/dark theme unless the Day/Night button overrides it |
| `theme.js` | The Day/Night button at the top right (the choice is remembered in the browser) |
| `physics.js` | All numerical engines (independent of the page) |
| `app.js` | Controls, animation loop and plots |
| `figures/` | Screenshots used in the reports |
| `HW3_Accomplishments.qmd` | Report: methods, verification, results, comparison with the textbook |
| `HW3_Improvements.qmd` | Known limitations and suggested next steps |

## Using the program

### Sidebar controls

| Control | Effect |
|---|---|
| **Potential** | Free particle, harmonic oscillator, Gaussian barrier, double well, or particle in a box. Choosing one loads sensible starting values. |
| Strength (ω or V₀) | Strength of the selected potential (for the box, its width L) |
| **x₀, p₀, σ** | Starting position, momentum and width of the wave packet |
| **ħ** | Planck's constant (m = 1). Smaller ħ moves toward the classical limit. |
| Wave speed c, coupling κ | Classical wave only. κ = 0 gives a plain string that never spreads. |
| Particles | Size of the classical ensemble (500–20,000) |
| Time slice ε | Path-integral slice length. Raised automatically if too small for the grid; the sidebar says when. |
| Pause / Play, Step, Reset | Playback. Changing any physics slider also resets. |
| Steps / frame | Simulation speed |
| Checkboxes | Show or hide each method's curve |

### Panels

- **Density in space.** All four densities on one plot with the scaled
  potential (grey) and the mean energy (dashed). The shaded strips at the
  edges absorb outgoing waves. The header shows the time for the main
  simulation and for the path integral, which advances in whole slices.
- **Phase space.** Ensemble particles as dots, energy contours as lines, and
  the quantum state's ⟨x⟩, ⟨p⟩ ± Δx, Δp as an ellipse.
- **History.** Choose ⟨x⟩, Δx, ⟨p⟩, or norm/energy kept vs time.
- **Observables.** Live table of norm, ⟨x⟩, Δx, ⟨p⟩, Δp and ⟨E⟩ for each
  method. The wave has no momentum or particle energy, so those cells show "—".
- **Sum over histories.** Set endpoints x_a, x_b, time T, number of paths and
  wiggle size. Each path is coloured by its phase. The right plot adds one
  arrow per path; arrows near the classical path line up, distant ones cancel.
  Click **Resample** for new random paths.
- **Imaginary-time Monte Carlo.** Choose a potential, β (inverse temperature),
  beads P and sweeps per frame, then click **Run**. The pink histogram should
  approach the solid blue exact quantum curve. The right plot shows the
  current ring-polymer path. The text below gives the Monte Carlo energy next
  to the exact quantum, ground-state and classical values.

## Things to try

1. **Ehrenfest and the harmonic oscillator.** Harmonic oscillator, default
   settings. The ensemble histogram and both quantum curves stay on top of
   each other: for quadratic potentials, classical statistics reproduces
   quantum mechanics exactly.
2. **Tunneling.** Gaussian barrier, p₀ = 2, V₀ = 2.5. Part of the quantum
   packet gets through and the reflected part shows fringes; the ensemble
   can't do either.
3. **The classical limit.** At the barrier, lower ħ from 1 toward 0.2. The
   quantum and ensemble curves approach each other.
4. **Path integral = Schrödinger.** Watch the dashed pink curve stay on the
   solid blue one. The Observables card reports the largest gap between them.
5. **Stationary phase.** In the sum-over-histories panel, increase the wiggle
   amplitude or lower ħ and watch the arrow chain curl up.
6. **Particle in a box and quantum revivals.** Choose the box (L = 8, p₀ = 3)
   and set steps/frame to 20. Within a few bounces |ψ|² breaks into
   interference fringes while the ensemble spreads flat across the box. At
   the revival time T = 4mL²/(πħ) ≈ 81 the quantum packet re-forms at its
   starting point and momentum; the classical ensemble never does.
7. **Quantum vs classical temperature.** In the Monte Carlo panel, pick the
   double well and run at β = 6, then at β = 0.5. At high β the quantum particle
   spreads under the barrier; at low β the PIMC histogram approaches the
   classical Boltzmann curve.

## Numerical details

- Grid: 1024 points on x ∈ [−20, 20] (Δx ≈ 0.039), time step Δt = 0.01, mass m = 1.
- Absorbing layers: 8 % of the box at each end.
- Path-integral kernel: windowed to |x − x′| ≤ πħε/(mΔx), with at least 64 grid
  points each side.
- Particle in a box: walls are exactly infinite and sit on grid points, so the
  width is rounded to the nearest 2Δx (L = 8 gives 7.97). Schrödinger uses an
  exact sine-series step. The path integral sums over every point inside the
  box with the method-of-images kernel. The ensemble bounces elastically, and
  the classical string is clamped at the walls.
- Monte Carlo: Metropolis single-bead moves plus whole-path shifts, 300
  burn-in sweeps, virial energy estimator. The reference curves use the six
  lowest eigenstates.

## Verification (summary)

| Check | Result |
|---|---|
| Free-particle spreading Δx(t = 2) | 1.4142 (analytic 1.4142) |
| Path integral vs Schrödinger, ħ = 1 | max density gap 0.3–0.6 % of the peak |
| Harmonic eigenvalues | 0.5, 1.5, …, 5.5 to 4 decimals |
| PIMC, harmonic, β = 8 | E = 0.508 (exact 0.500) |
| Classical action, harmonic | 2.5678 (exact 2.5684) |
| Particle in a box, L = 4–28, ħ = 0.2–2, t ≤ 100 | Schrödinger and path integral match the exact eigen-expansion to < 0.01 % of the peak; norm 1.0000 |

Full tables are in `HW3_Accomplishments.qmd`.

## Reports

The two `.qmd` files are [Quarto](https://quarto.org) documents. To render them
to HTML:

```
quarto render HW3_Accomplishments.qmd
quarto render HW3_Improvements.qmd
```

Both use `embed-resources: true`, so each rendered HTML file is a single
self-contained page with its figures included.

## Known limitations

- The classical-wave model (string with stiffness κV) is one of several
  possible classical analogues and isn't tied to the particle's energy.
- At small ħ the path-integral slice ε is raised automatically, and its clock
  can lag the others by up to one slice.
- The Monte Carlo panel reports no error bars, and in the double well it can
  over-sample one well.

See `HW3_Improvements.qmd` for these and other suggestions.

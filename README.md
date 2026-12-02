# CIRCUIT BREAKER — Hardware Forensics Simulator

A browser-based electronics investigation game. You diagnose fictional, harmless
devices with simulated bench instruments: multimeter, oscilloscope, logic
analyser, X-ray, thermal camera, digital microscope, a datasheet handbook (QRH)
and a programming workstation. Hazard states are abstract puzzle mechanics; no
real initiation, trigger or disarming technique is modelled.

**Play online:** https://aviatorroyal.github.io/Circuit-Breaker/ (redeployed from `main` by `.github/workflows/pages.yml`).

## Install and run

```
npm install
npm run dev          # http://localhost:5178
npm test             # solver, protocol, interpreter and mission-generation tests
npm run build        # type-check + production bundle in dist/
```

Everything runs offline after the first load. The only network access is
external datasheet links in the QRH, plus Google Fonts (with a system-font
fallback).

## Architecture

```
src/
  core/        types.ts (interfaces), rng.ts (seeded PRNG), units.ts (SI, colour code)
  sim/         engine.ts   nodal-analysis solver: Newton-Raphson for diodes/BJT/LDO/op-amp,
                           backward-Euler capacitors, switch-level CMOS logic blocks
               compile.ts  Board -> Circuit, applying faults (open joints, bridges, reversed parts)
               measure.ts  DMM (6000-count, autorange, 0.45 V low-power ohms, diode test),
                           transient record cache, thermal model
               protocols.ts UART / I2C / SPI decoders
  pcb/         footprints, router (MST + Manhattan, vias, GND pour), PCB view, schematic view
  missions/    parts library, L1–L6 generators, L7 composite, waveform builders,
               registry + solvability validator
  program/     BenchScript lexer/parser, generator-based interpreter (virtual time), IDE
  instruments/ Multimeter, Oscilloscope, LogicAnalyzer, XRay, Thermal, Microscope, Notebook
  qrh/         handbook content + datasheet references, searchable browser
  game/        scoring + report, localStorage persistence
  state/       zustand store (run state, instrument settings, probes, windows)
  ui/          screens, workspace, laptop, hooks
```

**Single source of truth.** Each mission builds `Board` objects (components, pads,
nets, faults). The PCB, schematic, every instrument reading, the X-ray image,
the thermal image and the microscope view are all derived from that model.
For example, an open solder joint is a 200 MΩ resistor between the pad and its
net in the netlist; the microscope draws that same pad as a grainy, cracked
fillet. Objective answers are computed by running the simulator, not
hard-coded.

## Campaign (7 levels)

| Lvl | Mission | Teaches | Introduces |
|---|---|---|---|
| 1 | First Light | colour code, diode polarity, continuity, DC volts (guided tutorial) | DMM |
| 2 | Drifting Beat | RC time constants, Schmitt RC oscillator, RC ripple, BJT saturation | Oscilloscope |
| 3 | Ground-Off Gate | truth tables, NAND/NOR pin-outs, flip-flops, async-clear counters, UART | Logic analyser |
| 4 | Under the Ball | 4-layer PCB, vias, BGA bridges and voids, cold joints, thermal | X-ray, thermal, microscope |
| 5 | Write the Beacon | GPIO, PWM, ADC transfer function, bit-banged UART | Programming workstation |
| 6 | Three Suspects | competing hypotheses, ADS1115 register decoding, op-amp gain | Datasheet-driven diagnosis |
| 7 | Triage | three boards, redacted documentation, no pause, one hint each | — |

Each level has a standard seed plus unlimited seeded random variants.
Generators reject unsolvable or ambiguous variants (for example a frequency
shift too small to detect, a saturated ADC, or an undecodable UART token)
and retry with the next seed.

## Implemented

- Main menu, campaign, briefing, equipment selection (limited slots), workspace, laptop, QRH, programming workstation, results, statistics, settings and controls.
- Countdown timer, pause/reset (pausing is disabled on L6–L7), three-strike containment state, failure overlay, scoring and a detailed post-mission report (answers, ground-truth faults, useful measurements, concepts to revise, QRH links).
- Instruments:
  - **Multimeter:** V⎓, V~ (true RMS), Ω, continuity with beeper, diode test, autorange or manual range, HOLD, O.L.
  - **Oscilloscope:** four channels, V/div, offset, AC/DC coupling, time/div, horizontal position, auto/normal/single trigger, autoset, time and voltage cursors, measurements (frequency, period, Vpp, min, max, mean, duty), STOP freeze.
  - **Logic analyser:** 16 channels, sample-rate selection, edge trigger, zoom and pan, A/B cursors, UART, I²C and SPI decoders, hex/bin/ASCII decode table.
  - **X-ray:** tube kV contrast, focus layer, invert, zoom and pan, BGA void measurement.
  - **Thermal:** time-dependent heating from simulated power, palettes, spot meter.
  - **Microscope:** magnification, ring or side lighting, pin stepping.
- QRH: 50+ searchable entries covering components, buses, PCB topics and instruments, plus part cards with pin-outs and specifications. The 27 datasheet links all returned HTTP 200 (PDF) on 2026-12-02; links that could not be verified (NXP, Analog Devices, Murata) are marked unavailable.
- BenchScript: a sandboxed language with syntax highlighting, Run, single-step debugger with variable view, waveform compare, automatic verification, and flashing to the board MCU (the scope and logic analyser then show the firmware's output).
- Keyboard shortcuts: M O L X T I H S P N K E V Tab Space Esc (listed in Settings).
- Progress, best scores, history and settings persist in localStorage.

## Pending / not implemented

- Mission editor (Phase 5).
- Simulation runs on the main thread, with no Web Worker. Uncached circuits take about 0.05–0.3 s to simulate on first use.
- Equipment, but not the boards, is shared across the three boards in L7. They are independent circuits rather than electrically interconnected ones.
- The laptop's datasheet browser opens PDFs in a new tab. Manufacturer sites block embedding in a frame.
- No touch or controller support; the layout targets desktop widths of 1280 px and up.

## Known limitations

- Device models are behavioural and representative, not SPICE-accurate: 74HC thresholds are fixed fractions of VCC, the op-amp uses a 2×10⁴ gain with hard output clamps, and the LDO uses a smooth current limit. Thermal values are first-order (P·θ with an exponential approach).
- PCB routing is automatic (A* grid router, 0.25 mm grid, real clearance checks). Copper of different nets never touches, so every trace you see matches the netlist; a test enforces this for every level. Traces may run under component bodies, as on real boards.
- The fictional CBX-36 BGA has no datasheet by design.
- The scope and logic analyser display a static record captured from power-on, which is replayed with trigger alignment rather than acquired live.

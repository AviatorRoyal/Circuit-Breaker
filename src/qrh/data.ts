/**
 * QRH — Quick Reference Handbook. Technical summaries plus part references.
 * Datasheet links were checked to return HTTP 200 (application/pdf) on
 * 2026-12-02. Links that could not be verified from the build environment are
 * recorded as unavailable instead of guessed.
 */

export interface PartRef {
  manufacturer: string;
  partNumber: string;
  package: string;
  datasheet: string | null;
  linkNote: string;
  pinout: [string, string][];
  specs: [string, string][];
  notes: string[];
}

export interface QrhEntry {
  id: string;
  title: string;
  category: 'Component references' | 'Technical references' | 'Instruments' | 'Part datasheets';
  tags: string[];
  body: string;
  part?: PartRef;
}

const OK = 'Verified link (HTTP 200, PDF) — checked 2026-12-02';
const NA = 'Unavailable — this link could not be verified from the build environment; search the manufacturer site for the part number.';

const TI = (p: string) => `https://www.ti.com/lit/ds/symlink/${p}.pdf`;

export const QRH: QrhEntry[] = [
  // ------------------------------------------------------------- components
  {
    id: 'resistors', title: 'Resistors', category: 'Component references', tags: ['colour code', 'smd code', 'ohm', 'tolerance', 'e12'],
    body: `## Function
A resistor fixes the ratio V = I·R. Power dissipated: P = I²R = V²/R. Check the package power rating (0805 thick film ≈ 0.125 W, 1/4 W axial = 0.25 W).

## Colour code (4-band)
- Bands 1 and 2: significant digits. Band 3: multiplier (number of zeros). Band 4: tolerance (gold ±5 %, silver ±10 %, brown ±1 %).
- Colours: black 0, brown 1, red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9. Gold multiplier = ×0.1.
- Example: yellow-violet-red-gold = 47 × 10² = 4.7 kΩ ±5 %.

## SMD 3-digit code
Two digits plus a multiplier: 472 = 47 × 10² = 4.7 kΩ; 103 = 10 kΩ; 4R7 = 4.7 Ω (R marks the decimal point). Precision parts use 4-digit or EIA-96 codes.

## Preferred values
E12: 1.0 1.2 1.5 1.8 2.2 2.7 3.3 3.9 4.7 5.6 6.8 8.2 (× decades).

## In-circuit measurement
Always measure with power OFF. Parallel paths through other parts lower the reading; this bench meter uses a 0.45 V open-circuit (low-power) ohms source so that silicon junctions in parallel do not conduct.`,
  },
  {
    id: 'capacitors', title: 'Capacitors', category: 'Component references', tags: ['mlcc', 'electrolytic', 'polarity', 'x7r', 'esr'],
    body: `## Function
Q = C·V, i = C·dV/dt. A capacitor blocks DC and passes AC; reactance X = 1/(2πfC).

## Types
- MLCC (ceramic, e.g. X7R): small, unpolarised, no marking on the body — value must be measured or taken from the BOM. X7R loses capacitance with DC bias and age.
- Aluminium electrolytic: polarised. The stripe marks the NEGATIVE lead; the longer lead is positive. Reverse voltage damages the oxide; failed parts may vent (bulging top).

## Failure signatures
- Lost capacitance → RC timing runs faster, filters ripple more.
- Shorted capacitor → rail collapse, heat at the part.
- Dried electrolytic → high ESR, ripple on supplies.

## Measuring
A DMM in ohms mode only shows a capacitor charging. Infer C from timing: for a known R, the period or rise time scales directly with C.`,
  },
  {
    id: 'inductors', title: 'Inductors', category: 'Component references', tags: ['inductance', 'choke', 'saturation'],
    body: `## Function
V = L·di/dt. Inductors resist changes in current; reactance X = 2πfL.

## Key datasheet parameters
- Inductance and tolerance at a test frequency.
- Saturation current (Isat): inductance drops sharply above it.
- Rated (thermal) current (Irms) and DC resistance (DCR).

## Use
Switching regulators, EMI filters (ferrite beads), LC filters. A shorted turn lowers inductance and heats the part.`,
  },
  {
    id: 'diodes', title: 'Diodes and LEDs', category: 'Component references', tags: ['polarity', 'cathode', 'band', 'forward voltage', 'led', 'diode test'],
    body: `## Polarity
Current flows anode → cathode. The BAND marks the cathode (K). On LEDs the flat side of the rim and the shorter lead mark the cathode.

## Forward voltage (typical at a few mA)
- Silicon small-signal / rectifier: 0.55–0.75 V
- Red LED ≈ 1.8–2.0 V; green (yellow-green) ≈ 2.0–2.3 V; blue/white ≈ 2.8–3.3 V

## Diode test mode
The meter drives ≈2 mA from a ≤3 V source and displays the forward voltage. Reversed or open junction → O.L. Measure with power OFF.

## Typical faults
Reversed orientation (assembly), open junction, shorted junction (reads ≈0 V both ways).`,
  },
  {
    id: 'mosfet', title: 'MOSFETs', category: 'Component references', tags: ['nmos', 'pmos', 'rds(on)', 'vgs(th)', 'gate'],
    body: `## Function
A voltage-controlled switch. N-channel conducts drain→source when V_GS exceeds the threshold V_GS(th).

## Key parameters
- V_DS(max), I_D(max)
- R_DS(on) — specified at a given V_GS (logic-level parts specify it at 4.5 V or lower)
- V_GS(th) — the voltage at which the device just begins to conduct (NOT fully on)
- Gate charge Q_g — determines switching speed

## Notes
Gates are capacitive; a floating gate can turn the device partially on. Use a gate pull-down.`,
  },
  {
    id: 'bjt', title: 'Bipolar junction transistors (BJT)', category: 'Component references', tags: ['npn', 'pnp', 'saturation', 'hfe', 'vce(sat)'],
    body: `## Regions
- Cut-off: V_BE < ~0.5 V, no collector current.
- Active: I_C ≈ h_FE · I_B.
- Saturation: the base is over-driven (I_B > I_C/h_FE); V_CE falls to V_CE(sat), typically 0.05–0.2 V.

## Designing a switch
Choose I_B ≈ I_C / 10 (forced β of 10) to guarantee saturation over h_FE spread and temperature.

## Measuring
- Diode test B→E and B→C shows two junctions (≈0.6–0.7 V each) for a healthy NPN.
- Low V_CE while on confirms saturation; V_CE of several volts with the load on means insufficient base drive.`,
  },
  {
    id: 'opamp', title: 'Operational amplifiers', category: 'Component references', tags: ['gain', 'non-inverting', 'rail', 'lm358'],
    body: `## Golden rules (negative feedback)
1. The inputs draw negligible current.
2. The output drives the inputs to equal voltage.

## Non-inverting amplifier
Gain G = 1 + R_f / R_g (R_f from output to −IN, R_g from −IN to ground).

## Inverting amplifier
G = −R_f / R_in.

## Limits
Output swing is limited by the rails (e.g. LM358 output reaches near ground but only ≈1.5 V below VCC), plus input common-mode range, slew rate and bandwidth.

## Verifying gain on the bench
Measure V(+IN) and V(OUT) with a DMM; G = V(OUT)/V(+IN). Compare with the resistor values actually fitted (read the SMD codes).`,
  },
  {
    id: 'logic', title: 'Logic ICs (74HC series)', category: 'Component references', tags: ['and', 'or', 'nand', 'nor', 'xor', 'truth table', '74hc00', '74hc02', 'pinout'],
    body: `## Truth tables (inputs A B → Y)
| A B | AND | OR | NAND | NOR | XOR |
| 0 0 |  0  | 0  |  1   |  1  |  0  |
| 0 1 |  0  | 1  |  1   |  0  |  1  |
| 1 0 |  0  | 1  |  1   |  0  |  1  |
| 1 1 |  1  | 1  |  0   |  0  |  0  |

## Quad 2-input families
- SN74HC00 NAND, SN74HC08 AND, SN74HC32 OR, SN74HC86 XOR — gate 1 uses pins 1A=1, 1B=2, 1Y=3.
- SN74HC02 NOR — DIFFERENT pin-out: 1Y=1, 1A=2, 1B=3.
- All: GND = pin 7, VCC = pin 14.

## HC logic levels
2–6 V supply. Inputs are high-impedance CMOS: never leave unused inputs floating — tie them to GND or VCC.

## Identifying an unmarked gate
Capture both inputs and the output with a logic analyser and fill in the truth table for all four input combinations.`,
  },
  {
    id: 'mcu', title: 'Microcontrollers', category: 'Component references', tags: ['gpio', 'adc', 'avr', 'stm32', 'architecture'],
    body: `## Architecture
CPU core + flash (program) + SRAM (data) + peripherals (GPIO, timers/PWM, ADC, UART/SPI/I²C) on one die, clocked by an internal oscillator or external crystal.

## GPIO
Each pin is configured as input (high-impedance, optional pull-up) or output (push-pull). Some pins are open-drain for I²C.

## Debugging approach
1. Verify supply and decoupling (VCC, AVCC, GND pins).
2. Verify the clock (crystal frequency).
3. Verify reset is released (pull-up on /RESET).
4. Observe pin activity with a scope or logic analyser.`,
  },
  {
    id: 'regulators', title: 'Voltage regulators', category: 'Component references', tags: ['ldo', 'dropout', 'current limit', 'thermal'],
    body: `## Linear regulators / LDOs
Output is held at V_OUT while V_IN > V_OUT + V_dropout. Power dissipated in the pass element: P = (V_IN − V_OUT) · I_OUT.

## Protection
Current limit and thermal shutdown. A shorted output drives the regulator into current limit: V_OUT collapses and the regulator becomes the hottest part on the board.

## Checks
- V_IN, V_OUT with power on.
- Output-to-GND resistance with power OFF: near 0 Ω means a hard short downstream.`,
  },
  {
    id: 'adc', title: 'ADCs and DACs', category: 'Component references', tags: ['resolution', 'lsb', 'transfer function', 'pga', 'reference'],
    body: `## Transfer function
Code = V_IN / V_REF × 2^N (unipolar). One LSB = V_REF / 2^N.

## AVR 10-bit ADC (ATmega328P)
ADC = V_IN · 1024 / V_REF (datasheet). With V_REF = 5.00 V, 1 LSB ≈ 4.88 mV. A conversion takes 13 ADC clock cycles (25 for the first).

## Delta-sigma ADC with PGA (ADS1115)
Signed 16-bit result: V = code × FSR / 32768, where FSR is set by the PGA bits of the configuration register.

## DACs
V_OUT = code / 2^N × V_REF. Key specs: INL, DNL, settling time.

## Common mistakes
Wrong reference value, wrong full-scale range, and treating a signed result as unsigned.`,
  },
  {
    id: 'transceivers', title: 'Communication transceivers', category: 'Component references', tags: ['can', 'rs-485', 'phy', 'differential'],
    body: `## Purpose
A transceiver converts logic-level TX/RX into a robust physical-layer signal (e.g. CAN differential CANH/CANL, RS-485 A/B).

## CAN (ISO 11898-2)
Dominant bit: CANH ≈ 3.5 V, CANL ≈ 1.5 V (2 V differential). Recessive: both ≈ 2.5 V. The bus needs 120 Ω termination at each end (≈60 Ω measured across CANH-CANL with power off).

## Checks
Termination resistance, common-mode voltage, and the TXD→bus propagation path with a scope.`,
  },
  {
    id: 'bga', title: 'BGA packages', category: 'Component references', tags: ['ball', 'void', 'bridge', 'head-in-pillow', 'ipc-7095', 'dog-bone'],
    body: `## Construction
A ball grid array places solder balls in a grid under the package. Balls are named by row letter (A, B, C… skipping I, O, Q, S…) and column number. Joints cannot be inspected optically — use X-ray (AXI).

## Fan-out
Each ball pad connects through a short "dog-bone" trace to a via that reaches inner layers.

## Defects seen in X-ray
- Bridge: two balls merged by a continuous solder mass (short between nets).
- Void: gas pocket inside a ball, visible as a lighter spot. Commonly applied acceptance criterion (IPC-7095): void area ≤ 25 % of the ball image.
- Head-in-pillow / open: ball not coalesced with the paste; looks round but slightly mis-sized.
- Missing ball.

## Correlate
A bridge between power and ground shows up as a near-0 Ω rail-to-ground resistance and as heat in the regulator that feeds it.`,
  },
  // -------------------------------------------------------------- technical
  {
    id: 'i2c', title: 'I²C bus', category: 'Technical references', tags: ['sda', 'scl', 'ack', 'address', 'open-drain', 'start', 'stop'],
    body: `## Electrical
Two open-drain lines (SCL clock, SDA data) with pull-up resistors. Devices only pull low; rise time is set by R_pullup × C_bus.

## Framing
- START: SDA falls while SCL is high. STOP: SDA rises while SCL is high.
- Data changes only while SCL is low; sampled on SCL rising edge.
- First byte: 7-bit address + R/W bit (0 = write). 0x48 write → 0x90; read → 0x91.
- Each byte is followed by ACK (receiver pulls SDA low) or NACK.

## Register access pattern
Write [addr+W][register pointer][data MSB][data LSB]. To read: write the pointer, then repeated START or STOP/START with [addr+R] and read bytes; master NACKs the last byte.

## Reference
NXP UM10204 (I²C-bus specification): link unavailable — could not be verified from the build environment. TI application note SLVA704 "Understanding the I2C Bus" is linked in the part data below.`,
    part: { manufacturer: 'Texas Instruments', partNumber: 'SLVA704 (application note)', package: '—', datasheet: 'https://www.ti.com/lit/an/slva704/slva704.pdf', linkNote: OK, pinout: [], specs: [['Standard mode', '100 kHz'], ['Fast mode', '400 kHz']], notes: ['Pull-up sizing, bus capacitance and timing diagrams.'] },
  },
  {
    id: 'spi', title: 'SPI bus', category: 'Technical references', tags: ['sck', 'mosi', 'miso', 'cs', 'cpol', 'cpha'],
    body: `## Signals
SCK (clock), MOSI (controller out), MISO (controller in), /CS (chip select, active low). Push-pull, full duplex.

## Modes
Mode = (CPOL, CPHA). Mode 0: clock idles low, data sampled on the rising edge. Mode 3: idles high, sampled on the rising edge. Modes 1/2 sample on the falling edge.

## Decoding
Sample MOSI/MISO on the sampling edge while /CS is low; bytes are usually MSB first. A shift register such as the 74HC595 is a simple SPI-like receiver.`,
    part: { manufacturer: 'Texas Instruments', partNumber: 'SN74HC595', package: 'SOIC-16 / PDIP-16', datasheet: TI('sn74hc595'), linkNote: OK, pinout: [['14', 'SER (data in)'], ['11', 'SRCLK (shift clock)'], ['12', 'RCLK (latch)'], ['13', '/OE'], ['10', '/SRCLR'], ['15,1-7', 'QA..QH'], ['9', "QH' (serial out)"]], specs: [['Function', '8-bit shift register with output latches'], ['VCC', '2 V to 6 V']], notes: [] },
  },
  {
    id: 'uart', title: 'UART (asynchronous serial)', category: 'Technical references', tags: ['baud', '8n1', 'start bit', 'stop bit', 'framing'],
    body: `## Frame (8N1)
Idle HIGH → start bit (LOW) → 8 data bits, LSB FIRST → stop bit (HIGH). 10 bit-times per byte.

## Baud rate
Bit time = 1/baud: 9600 → 104.17 µs; 2400 → 416.67 µs. Receivers sample in the middle of each bit, so a few percent of timing error is tolerated (< ~4 % accumulated over the frame).

## Decoding by hand
Find the falling edge of the start bit, step 1.5 bit-times to the middle of bit 0, then one bit-time per bit. Reverse the order to read the byte (LSB first).

## Faults
Wrong baud → framing errors. Inverted polarity (RS-232 levels) → garbage.`,
  },
  {
    id: 'can', title: 'CAN bus', category: 'Technical references', tags: ['canh', 'canl', 'arbitration', 'termination'],
    body: `## Overview
Multi-master differential bus. Dominant (0) overrides recessive (1), giving non-destructive bitwise arbitration on the identifier.

## Frame (classic CAN)
SOF, 11-bit ID, RTR, IDE, r0, DLC (0–8), data, 15-bit CRC, ACK slot, EOF. Bit stuffing inserts a complementary bit after five identical bits.

## Physical checks
Two 120 Ω terminators → 60 Ω across CANH/CANL (power off). Recessive ≈ 2.5 V on both lines.`,
    part: { manufacturer: 'Texas Instruments', partNumber: 'SN65HVD230', package: 'SOIC-8', datasheet: TI('sn65hvd230'), linkNote: OK, pinout: [['1', 'D (TXD)'], ['2', 'GND'], ['3', 'VCC'], ['4', 'R (RXD)'], ['5', 'Vref'], ['6', 'CANL'], ['7', 'CANH'], ['8', 'Rs (slope control)']], specs: [['Supply', '3.3 V'], ['Signalling rate', 'up to 1 Mbps'], ['Standard', 'ISO 11898-2']], notes: [] },
  },
  {
    id: 'pullups', title: 'Pull-up and pull-down resistors', category: 'Technical references', tags: ['floating', 'open-drain', 'reset'],
    body: `## Why
CMOS inputs are high-impedance; a floating input picks up noise and can oscillate or draw shoot-through current. A pull resistor defines the idle level.

## Sizing
- Logic inputs: 4.7 kΩ – 100 kΩ.
- I²C: R_min = (V_CC − 0.4 V)/3 mA; R_max set by rise time ≈ 0.85·R·C_bus ≤ 1 µs (standard mode).
- /RESET on AVR: ≈10 kΩ to VCC.

## Diagnosing
A line that sits at an intermediate voltage (e.g. 1–3 V on a 5 V system) is usually floating or fought over by two drivers.`,
  },
  {
    id: 'signal-integrity', title: 'Signal integrity', category: 'Technical references', tags: ['ringing', 'rise time', 'termination', 'crosstalk', 'ground bounce'],
    body: `## Rise time and bandwidth
BW ≈ 0.35 / t_rise. A scope needs ~3–5× the signal bandwidth to show edges faithfully.

## Effects
- RC-limited edges on open-drain buses (I²C): slow exponential rise.
- Ringing/overshoot from trace inductance and unterminated lines.
- Crosstalk between parallel traces; ground bounce when many outputs switch.

## Mitigation
Series termination, solid ground planes, short return paths, decoupling capacitors next to every IC supply pin.`,
  },
  {
    id: 'pcb-layers', title: 'PCB layer structures and vias', category: 'Technical references', tags: ['stack-up', 'inner layer', 'via', 'plane', '4-layer'],
    body: `## Typical 4-layer stack-up
Top (signals + components) / In1 (signal or GND plane) / In2 (power or signal) / Bottom (GND pour + signals).

## Vias
- Through-hole via: drilled through all layers, plated.
- Blind via: outer layer to an inner layer. Buried via: between inner layers only.
- Via-in-pad / dog-bone fan-out for BGAs.

## Inspection
Inner-layer traces are invisible optically; X-ray or layer-by-layer viewing reveals them. A connection that exists only on an inner layer can join nets that the top layer suggests are separate.

## Bench supply
Boards in this lab are powered through J1 from the bench supply; its current readout is a valuable first clue.`,
  },
  {
    id: 'smd-packages', title: 'SMD package identification', category: 'Technical references', tags: ['0805', 'sot-23', 'soic', 'tssop', 'tqfp', 'bga', 'sot-223'],
    body: `## Passives
Imperial size codes: 0402 (1.0×0.5 mm), 0603 (1.6×0.8), 0805 (2.0×1.25), 1206 (3.2×1.6).

## Discrete
SOT-23 (3 leads, small transistors/diodes), SOT-223 (regulators, large tab = heat sink, usually V_OUT or collector).

## ICs
- SOIC: 1.27 mm pitch, gull-wing leads on two sides.
- TSSOP/VSSOP/MSOP: 0.5–0.65 mm pitch.
- TQFP/LQFP: leads on four sides, 0.5–0.8 mm pitch; pin 1 marked by a dot, numbering counter-clockwise.
- QFN: no leads, exposed pad underneath. BGA: ball grid underneath.`,
  },
  {
    id: 'datasheet-terms', title: 'Datasheet terminology', category: 'Technical references', tags: ['absolute maximum', 'recommended', 'typical', 'min max'],
    body: `## Sections
- Absolute Maximum Ratings: stress limits; exceeding them may destroy the part. NOT operating conditions.
- Recommended Operating Conditions: where the electrical specs are guaranteed.
- Electrical Characteristics: min / typ / max under stated test conditions.
- Switching characteristics, timing diagrams, application information, package drawings.

## Reading a spec
Always read the test conditions (V_CC, temperature, load). A "typ" value is not guaranteed; design to min/max.`,
  },
  {
    id: 'electrical-characteristics', title: 'Electrical characteristics', category: 'Technical references', tags: ['vih', 'vil', 'voh', 'vol', 'thresholds', 'noise margin'],
    body: `## Logic levels
- V_IH(min): lowest input voltage guaranteed to read as HIGH.
- V_IL(max): highest input voltage guaranteed to read as LOW.
- V_OH(min)/V_OL(max): output levels at a stated load current.
- Noise margin = V_OH(min) − V_IH(min) (high side), V_IL(max) − V_OL(max) (low side).

## Schmitt-trigger inputs
Two thresholds V_T+ (rising) and V_T− (falling); hysteresis ΔV_T = V_T+ − V_T−. The datasheet gives min/max per supply voltage. This simulator models V_T+ ≈ 0.55·V_CC and V_T− ≈ 0.33·V_CC for the 74HC14 (representative values inside the datasheet range).`,
  },
  {
    id: 'timing', title: 'Timing diagrams', category: 'Technical references', tags: ['setup', 'hold', 'propagation', 'glitch', 'asynchronous'],
    body: `## Vocabulary
- Propagation delay t_pd: input edge → output edge.
- Setup time t_su / hold time t_h: data must be stable before / after the clock edge.
- Pulse width, clock period, duty cycle.

## Asynchronous vs synchronous clear
An ASYNCHRONOUS clear (74HC161) resets the counter immediately, so decoding count N with a gate to clear it produces a modulus-N counter with a brief glitch at state N. A SYNCHRONOUS clear (74HC163) waits for the next clock edge, so decoding N−1 gives modulus N.

## Reading a logic capture
Mark clock edges, then read the other channels at each sampling edge. Use cursors to measure Δt.`,
  },
  {
    id: 'rc', title: 'RC circuits and time constants', category: 'Technical references', tags: ['tau', 'charging', 'oscillator', 'low-pass', 'ripple'],
    body: `## Charging
V(t) = V_final · (1 − e^(−t/τ)), τ = R·C. After 1τ: 63 %; 3τ: 95 %; 5τ: 99.3 %.

## Schmitt-trigger RC oscillator (74HC14)
The capacitor charges/discharges through R between the thresholds V_T− and V_T+:
T = R·C·ln[(V_T+/V_T−) · (V_CC − V_T−)/(V_CC − V_T+)].
The period is proportional to R·C, so f_actual / f_design = (R·C)_design / (R·C)_actual.

## RC low-pass on a square wave
If τ ≫ T, the output sits at the average (duty × V_high) with a triangular ripple of roughly V_pp ≈ V_high · T / (4τ) for 50 % duty.`,
  },
  {
    id: 'divider', title: 'Voltage dividers and series/parallel', category: 'Technical references', tags: ['series', 'parallel', 'thevenin', 'loading'],
    body: `## Divider
V_out = V_in · R2 / (R1 + R2) (R2 to ground). Loading with R_L in parallel with R2 lowers V_out.

## Series / parallel
Series: R = R1 + R2. Parallel: R = R1·R2 / (R1 + R2).

## Thevenin
A divider looks like V_th = V_in·R2/(R1+R2) behind R_th = R1 ∥ R2.`,
  },
  {
    id: 'solder', title: 'Solder joint defects', category: 'Technical references', tags: ['cold joint', 'bridge', 'tombstone', 'wetting', 'crack'],
    body: `## Good joint
Smooth, shiny, concave fillet that wets both the lead and the pad.

## Defects
- Cold / disturbed joint: dull, grainy, convex; often cracked. Intermittent or open.
- Non-wetting / unwetted: solder balls up on the pad without bonding to the lead.
- Bridge: solder joins adjacent pins or pads (short).
- Tombstone: a chip component stands up on one end (open).
- Insufficient solder, excess solder, solder balls, lifted pad.

## Confirming electrically
Probe the component LEAD and the TRACE just beyond the pad. Continuity there must read ≈0 Ω; an open or high reading confirms a bad joint.`,
  },
  {
    id: 'gpio', title: 'GPIO, PWM and firmware timing', category: 'Technical references', tags: ['pwm', 'duty', 'bit-bang', 'output'],
    body: `## PWM
Period T = 1/f; duty = t_high / T. Hardware timers produce jitter-free PWM; bit-banged loops add instruction overhead to every edge.

## Bit-banging
Each statement costs CPU time. To hit exact timing, subtract loop overhead from the delays, or use the hardware PWM peripheral.

## Verifying
Measure frequency and duty with a scope (FREQ/DUTY measurements) or a logic analyser (cursor Δt).`,
  },
  {
    id: 'benchscript', title: 'BenchScript language reference', category: 'Technical references', tags: ['programming', 'ide', 'syntax', 'adc_read', 'pwm', 'delay'],
    body: `## Syntax
\`let x = 0\` · \`const N = 8\` · \`x += 1\`
\`if x > 3 { ... } else { ... }\` · \`while cond { ... }\` · \`for i in 0..8 { ... }\` (0 to 7) · \`loop { ... }\`
\`fn name(a, b) { return a + b }\` (declare at top level). Comments start with #.
Operators: + - * / % & | ^ << >> == != < <= > >= && || ! ~ (integer division for integers).

## Hardware API (virtual ATmega328P @ 16 MHz)
- pin_mode(PIN, OUTPUT|INPUT), write(PIN, HIGH|LOW), toggle(PIN), read(PIN)
- pwm(PIN, freq_hz, duty_pct) — hardware PWM on PB1, PB2, PD5, PD6 (0.5 µs timer resolution)
- adc_read(ch) → 0..1023, takes 104 µs (13 ADC clocks at 125 kHz)
- delay_us(n), delay_ms(n), micros(), millis()
- print(...), bit(x, n), abs, min, max, floor, round

## Timing model
Each executed statement costs 0.5 µs. Programs run in virtual time for the challenge window (e.g. 40 ms) and are sandboxed: they can only touch the virtual pins.`,
  },
  // ------------------------------------------------------------ instruments
  {
    id: 'dmm', title: 'Digital multimeter', category: 'Instruments', tags: ['volt', 'ohm', 'continuity', 'diode', 'range', 'probe'],
    body: `## Modes
- V⎓ DC volts (mean value), V~ AC volts (true RMS of the AC component).
- Ω resistance: 0.45 V low-power source — measure with power OFF.
- Continuity: beeps below 30 Ω.
- →|  diode test: ≈2 mA, 3 V open-circuit; O.L above 2.9 V.

## Display
6000-count, auto-ranging (or manual). O.L = over-range. Basic accuracy of this bench meter ≈ 0.1 %.

## Probing in this lab
LEFT-click a pad/test point = RED probe. RIGHT-click = BLACK probe. Or choose the active probe in the probe selector and click.`,
  },
  {
    id: 'scope', title: 'Oscilloscope', category: 'Instruments', tags: ['time/div', 'volts/div', 'trigger', 'cursor', 'measurement'],
    body: `## Setup sequence
1. Select the channel probe, click a test point (scope ground clip is on board GND).
2. Set V/div so the signal fills ~6 divisions; set time/div to show 2–5 cycles.
3. Trigger on the channel at mid-level, rising edge. AUTO free-runs, NORMAL waits for a trigger, SINGLE captures once (use it with power-on events).

## Measurements
FREQ, PERIOD, Vpp, MIN, MAX, MEAN and DUTY are computed from the captured record. Cursors give Δt, 1/Δt and ΔV.

## Coupling
DC shows the full signal; AC removes the mean so small ripple can be magnified.`,
  },
  {
    id: 'la', title: 'Logic analyser', category: 'Instruments', tags: ['channels', 'sample rate', 'decoder', 'uart', 'i2c', 'spi'],
    body: `## Use
Assign channels by selecting LA probe slots and clicking pads, or with the channel drop-downs. Threshold 1.5 V.

## Sample rate
Must be several times faster than the fastest edge you care about (≥ 4× baud for UART; ≥ 4× SCL for I²C).

## Decoders
UART (channel, baud), I²C (SCL, SDA), SPI (SCK, MOSI, optional CS, mode). Results appear above the traces and in the table (hex/bin/ASCII).`,
  },
  {
    id: 'xray', title: 'X-ray inspection (AXI)', category: 'Instruments', tags: ['bga', 'void', 'layer', 'tomography'],
    body: `## Image
Metal (solder, copper) absorbs X-rays and appears DARK; laminate is nearly transparent. Solder balls are the darkest features.

## Controls
- Tube voltage (kV): higher = more penetration, less contrast.
- Focus layer: emphasises top, inner or bottom copper (laminography).
- Zoom/pan, invert.
Click a BGA ball for its measured void fraction.`,
  },
  {
    id: 'thermal', title: 'Thermal imaging', category: 'Instruments', tags: ['hotspot', 'temperature', 'power', 'emissivity'],
    body: `## Principle
Each part's temperature rise ≈ P × θ_JA, approached exponentially with a thermal time constant. Wait for the image to settle.

## Reading
Use the spot meter and the component list. The hottest part is where the most power is dissipated — not necessarily where the fault is (a short downstream heats the regulator feeding it).`,
  },
  {
    id: 'microscope', title: 'Digital microscope', category: 'Instruments', tags: ['magnification', 'joint', 'marking'],
    body: `## Use
Select a component and step through its pins. Change magnification and lighting angle: low-angle (side) lighting highlights cracks and graininess; ring lighting shows wetting and markings.`,
  },
  // ------------------------------------------------------------ parts
  {
    id: 'p-1n4001', title: '1N4001 rectifier diode', category: 'Part datasheets', tags: ['diode', 'onsemi', 'do-41'],
    body: 'General-purpose 1 A silicon rectifier in DO-41. Used here for reverse-polarity protection; the silver band marks the cathode.',
    part: { manufacturer: 'onsemi', partNumber: '1N4001', package: 'DO-41 (axial)', datasheet: 'https://www.onsemi.com/pdf/datasheet/1n4001-d.pdf', linkNote: OK, pinout: [['Band', 'Cathode (K)'], ['Other lead', 'Anode (A)']], specs: [['V_RRM', '50 V'], ['I_F(AV)', '1.0 A'], ['V_F (max)', '1.1 V at 1 A']], notes: ['Family 1N4001–1N4007 differs in reverse voltage rating.'] },
  },
  {
    id: 'p-1n4148', title: '1N4148 switching diode', category: 'Part datasheets', tags: ['diode', 'onsemi', 'do-35'],
    body: 'Small-signal high-speed switching diode (glass DO-35). The black band marks the cathode.',
    part: { manufacturer: 'onsemi', partNumber: '1N4148', package: 'DO-35', datasheet: 'https://www.onsemi.com/pdf/datasheet/1n914-d.pdf', linkNote: OK, pinout: [['Band', 'Cathode'], ['Other', 'Anode']], specs: [['V_RRM', '100 V'], ['V_F (max)', '1.0 V at 10 mA'], ['t_rr', '4 ns']], notes: ['Shared datasheet with 1N914.'] },
  },
  {
    id: 'p-led', title: 'Kingbright WP7113 5 mm LEDs', category: 'Part datasheets', tags: ['led', 'kingbright'],
    body: 'Through-hole 5 mm diffused indicator LEDs (WP7113ID red, WP7113GD green). Cathode = flat side / shorter lead. Use a series resistor: R = (V_supply − V_F)/I_F.',
    part: { manufacturer: 'Kingbright', partNumber: 'WP7113ID', package: 'T-1 3/4 (5 mm)', datasheet: 'https://www.kingbrightusa.com/images/catalog/SPEC/WP7113ID.pdf', linkNote: OK, pinout: [['Short lead / flat', 'Cathode'], ['Long lead', 'Anode']], specs: [['V_F (typ)', '2.0 V at 20 mA (red)']], notes: ['The 0805 LEDs used on SMD boards are modelled with the same junction behaviour.'] },
  },
  {
    id: 'p-2n3904', title: '2N3904 NPN transistor', category: 'Part datasheets', tags: ['bjt', 'npn', 'onsemi', 'to-92'],
    body: 'General-purpose NPN switching/amplifier transistor in TO-92.',
    part: { manufacturer: 'onsemi', partNumber: '2N3904', package: 'TO-92', datasheet: 'https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf', linkNote: OK, pinout: [['1', 'Emitter'], ['2', 'Base'], ['3', 'Collector']], specs: [['V_CEO', '40 V'], ['I_C', '200 mA'], ['h_FE', '100–300 at I_C = 10 mA, V_CE = 1 V'], ['V_CE(sat) max', '0.2 V at I_C = 10 mA, I_B = 1 mA']], notes: ['Shared datasheet 2N3903/2N3904.'] },
  },
  {
    id: 'p-sn74hc14', title: 'SN74HC14 hex Schmitt-trigger inverter', category: 'Part datasheets', tags: ['74hc14', 'schmitt', 'ti', 'oscillator'],
    body: 'Six inverters with Schmitt-trigger inputs (hysteresis). Commonly used for RC oscillators and cleaning slow edges.',
    part: { manufacturer: 'Texas Instruments', partNumber: 'SN74HC14D', package: 'SOIC-14', datasheet: TI('sn74hc14'), linkNote: OK, pinout: [['1,3,5,9,11,13', '1A..6A inputs'], ['2,4,6,8,10,12', '1Y..6Y outputs'], ['7', 'GND'], ['14', 'VCC']], specs: [['V_CC', '2 V to 6 V'], ['Output drive', '±4 mA at V_CC = 4.5 V'], ['Thresholds', 'V_T+, V_T− and hysteresis tabulated per V_CC (see datasheet)']], notes: ['Simulator model: V_T+ ≈ 0.55·V_CC, V_T− ≈ 0.33·V_CC.'] },
  },
  ...(['00', '02', '08', '32', '86'] as const).map((n): QrhEntry => {
    const fn = { '00': 'NAND', '02': 'NOR', '08': 'AND', '32': 'OR', '86': 'XOR' }[n];
    const nor = n === '02';
    return {
      id: `p-sn74hc${n}`, title: `SN74HC${n} quad 2-input ${fn}`, category: 'Part datasheets', tags: [`74hc${n}`, fn.toLowerCase(), 'ti', 'gate'],
      body: `Four independent 2-input ${fn} gates.${nor ? ' NOTE: the 74HC02 pin-out differs from the 00/08/32/86 family — each output comes BEFORE its inputs.' : ''}`,
      part: {
        manufacturer: 'Texas Instruments', partNumber: `SN74HC${n}D`, package: 'SOIC-14', datasheet: TI(`sn74hc${n}`), linkNote: OK,
        pinout: nor ? [['1', '1Y'], ['2', '1A'], ['3', '1B'], ['4', '2Y'], ['5', '2A'], ['6', '2B'], ['7', 'GND'], ['8', '3A'], ['9', '3B'], ['10', '3Y'], ['11', '4A'], ['12', '4B'], ['13', '4Y'], ['14', 'VCC']]
          : [['1', '1A'], ['2', '1B'], ['3', '1Y'], ['4', '2A'], ['5', '2B'], ['6', '2Y'], ['7', 'GND'], ['8', '3Y'], ['9', '3A'], ['10', '3B'], ['11', '4Y'], ['12', '4A'], ['13', '4B'], ['14', 'VCC']],
        specs: [['V_CC', '2 V to 6 V'], ['Function', `Y = ${{ '00': '¬(A·B)', '02': '¬(A+B)', '08': 'A·B', '32': 'A+B', '86': 'A⊕B' }[n]}`], ['Output drive', '±4 mA at V_CC = 4.5 V']], notes: [],
      },
    };
  }),
  {
    id: 'p-sn74hc74', title: 'SN74HC74 dual D flip-flop', category: 'Part datasheets', tags: ['74hc74', 'flip-flop', 'ti'],
    body: 'Two positive-edge-triggered D flip-flops with active-low asynchronous preset and clear. Q takes the value of D at each rising CLK edge.',
    part: { manufacturer: 'Texas Instruments', partNumber: 'SN74HC74D', package: 'SOIC-14', datasheet: TI('sn74hc74'), linkNote: OK, pinout: [['1', '1CLR̅'], ['2', '1D'], ['3', '1CLK'], ['4', '1PRE̅'], ['5', '1Q'], ['6', '1Q̅'], ['7', 'GND'], ['8', '2Q̅'], ['9', '2Q'], ['10', '2PRE̅'], ['11', '2CLK'], ['12', '2D'], ['13', '2CLR̅'], ['14', 'VCC']], specs: [['V_CC', '2 V to 6 V'], ['Trigger', 'Positive edge']], notes: [] },
  },
  {
    id: 'p-sn74hc161', title: 'SN74HC161 4-bit binary counter', category: 'Part datasheets', tags: ['74hc161', 'counter', 'asynchronous clear', 'ti'],
    body: 'Synchronous 4-bit binary counter with DIRECT (asynchronous) clear, synchronous load, count enables ENP/ENT and ripple-carry output RCO. Compare SN74HC163, whose clear is synchronous.',
    part: { manufacturer: 'Texas Instruments', partNumber: 'SN74HC161D', package: 'SOIC-16', datasheet: TI('sn74hc161'), linkNote: OK, pinout: [['1', 'CLR̅'], ['2', 'CLK'], ['3-6', 'A, B, C, D (load inputs)'], ['7', 'ENP'], ['8', 'GND'], ['9', 'LOAD̅'], ['10', 'ENT'], ['11', 'QD'], ['12', 'QC'], ['13', 'QB'], ['14', 'QA'], ['15', 'RCO'], ['16', 'VCC']], specs: [['V_CC', '2 V to 6 V'], ['Clear', 'Asynchronous, active low']], notes: ['QA is the least-significant bit.'] },
  },
  {
    id: 'p-lm358', title: 'LM358 dual op-amp', category: 'Part datasheets', tags: ['lm358', 'op-amp', 'ti'],
    body: 'Dual general-purpose op-amp that operates from a single supply; input common-mode range includes ground. Output high level is limited to roughly 1.5 V below V_CC.',
    part: { manufacturer: 'Texas Instruments', partNumber: 'LM358DR', package: 'SOIC-8', datasheet: TI('lm358'), linkNote: OK, pinout: [['1', 'OUT1'], ['2', 'IN1−'], ['3', 'IN1+'], ['4', 'GND / V−'], ['5', 'IN2+'], ['6', 'IN2−'], ['7', 'OUT2'], ['8', 'VCC']], specs: [['Supply', '3 V to 32 V single (±1.5 V to ±16 V)'], ['Input CM range', 'Includes ground']], notes: ['Simulator model: open-loop gain 2×10⁴, output 5 mV … V_CC − 1.5 V.'] },
  },
  {
    id: 'p-ads1115', title: 'ADS1115 16-bit ADC with PGA', category: 'Part datasheets', tags: ['ads1115', 'adc', 'i2c', 'pga', 'config register', 'ti'],
    body: `16-bit delta-sigma ADC, I²C interface, programmable gain amplifier, up to 860 SPS.

## I²C address (ADDR pin)
GND → 0x48, VDD → 0x49, SDA → 0x4A, SCL → 0x4B.

## Register pointer
00 = conversion, 01 = config, 10 = Lo_thresh, 11 = Hi_thresh.

## Config register (16 bits, sent MSB first)
- [15] OS — write 1 to start a single conversion
- [14:12] MUX — 100 = AIN0 vs GND
- [11:9] PGA — 000 ±6.144 V · 001 ±4.096 V · 010 ±2.048 V (default) · 011 ±1.024 V · 100 ±0.512 V · 101/110/111 ±0.256 V
- [8] MODE — 1 = single-shot (default)
- [7:5] DR — 100 = 128 SPS (default)
- [4] COMP_MODE, [3] COMP_POL, [2] COMP_LAT, [1:0] COMP_QUE (11 = comparator disabled)
Default value 0x8583.

## Result
Two's complement. V = code × FSR / 32768. The analogue input must never exceed VDD + 0.3 V regardless of the FSR setting.`,
    part: { manufacturer: 'Texas Instruments', partNumber: 'ADS1115IDGSR', package: 'VSSOP-10', datasheet: TI('ads1115'), linkNote: OK, pinout: [['1', 'ADDR'], ['2', 'ALERT/RDY'], ['3', 'GND'], ['4', 'AIN0'], ['5', 'AIN1'], ['6', 'AIN2'], ['7', 'AIN3'], ['8', 'VDD'], ['9', 'SDA'], ['10', 'SCL']], specs: [['Resolution', '16 bit'], ['Data rate', '8 to 860 SPS'], ['VDD', '2.0 V to 5.5 V']], notes: [] },
  },
  {
    id: 'p-ld1117', title: 'LD1117 800 mA LDO regulator', category: 'Part datasheets', tags: ['ld1117', 'ldo', 'regulator', 'st', 'sot-223'],
    body: 'Low-dropout positive regulator, 800 mA, fixed (e.g. 3.3 V) or adjustable versions, with internal current limiting and thermal protection.',
    part: { manufacturer: 'STMicroelectronics', partNumber: 'LD1117S33TR', package: 'SOT-223', datasheet: 'https://www.st.com/resource/en/datasheet/ld1117.pdf', linkNote: OK, pinout: [['1', 'GND (ADJ on adjustable)'], ['2', 'V_OUT'], ['3', 'V_IN'], ['Tab', 'V_OUT']], specs: [['Output current', '800 mA'], ['V_IN (max)', '15 V'], ['Dropout', '≈1 V typical (see dropout table)']], notes: ['Simulator model: current limit 1.0 A; thermal display clamps at the protection temperature.'] },
  },
  {
    id: 'p-24lc256', title: '24LC256 I²C EEPROM', category: 'Part datasheets', tags: ['24lc256', 'eeprom', 'i2c', 'microchip'],
    body: '256 Kbit (32 K × 8) serial EEPROM with I²C interface, 64-byte page write. Control byte 1010 A2 A1 A0 R/W (0x50–0x57).',
    part: { manufacturer: 'Microchip', partNumber: '24LC256-I/SN', package: 'SOIC-8', datasheet: 'https://ww1.microchip.com/downloads/en/DeviceDoc/21203M.pdf', linkNote: OK + ' (revision M of document DS21203)', pinout: [['1', 'A0'], ['2', 'A1'], ['3', 'A2'], ['4', 'VSS'], ['5', 'SDA'], ['6', 'SCL'], ['7', 'WP'], ['8', 'VCC']], specs: [['Organisation', '32 K × 8'], ['Bus speed', '400 kHz (V_CC ≥ 2.5 V)'], ['Page size', '64 bytes']], notes: [] },
  },
  {
    id: 'p-attiny85', title: 'ATtiny85 microcontroller', category: 'Part datasheets', tags: ['attiny85', 'avr', 'usi', 'microchip'],
    body: '8-bit AVR with 8 KB flash, 512 B SRAM, 512 B EEPROM, a USI block for I²C/SPI and a 10-bit ADC. In this lab its firmware is fixed (pre-programmed).',
    part: { manufacturer: 'Microchip (Atmel)', partNumber: 'ATTINY85-20SU', package: 'SOIC-8', datasheet: 'https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-2586-AVR-8-bit-Microcontroller-ATtiny25-ATtiny45-ATtiny85_Datasheet.pdf', linkNote: OK, pinout: [['1', 'PB5 / RESET'], ['2', 'PB3'], ['3', 'PB4'], ['4', 'GND'], ['5', 'PB0 (MOSI / SDA)'], ['6', 'PB1 (MISO)'], ['7', 'PB2 (SCK / SCL)'], ['8', 'VCC']], specs: [['Flash', '8 KB'], ['V_CC', '2.7–5.5 V (-20 grade)'], ['Max clock', '20 MHz']], notes: [] },
  },
  {
    id: 'p-atmega328p', title: 'ATmega328P microcontroller', category: 'Part datasheets', tags: ['atmega328p', 'avr', 'adc', 'microchip'],
    body: `8-bit AVR, 32 KB flash, 2 KB SRAM, 1 KB EEPROM, 10-bit ADC (8 channels on TQFP-32).

## ADC
Single-ended conversion result: ADC = V_IN · 1024 / V_REF. A normal conversion takes 13 ADC clock cycles; the ADC clock should be 50–200 kHz for full 10-bit resolution.`,
    part: { manufacturer: 'Microchip', partNumber: 'ATMEGA328P-AU', package: 'TQFP-32', datasheet: 'https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf', linkNote: OK, pinout: [['1', 'PD3'], ['3, 5, 21', 'GND'], ['4, 6', 'VCC'], ['7, 8', 'PB6/XTAL1, PB7/XTAL2'], ['12-17', 'PB0-PB5'], ['18', 'AVCC'], ['20', 'AREF'], ['23-28', 'PC0-PC5 (ADC0-ADC5)'], ['29', 'PC6 / RESET'], ['30-32', 'PD0-PD2']], specs: [['Flash', '32 KB'], ['ADC', '10-bit'], ['V_CC', '1.8–5.5 V']], notes: [] },
  },
  {
    id: 'p-ntc', title: 'NTC thermistor (sensor element)', category: 'Part datasheets', tags: ['ntc', 'thermistor', 'murata', 'sensor'],
    body: 'Negative-temperature-coefficient resistor. R(T) = R25 · exp[B (1/T − 1/298.15 K)]. At the 25 °C reference condition used on the bench, the nominal value is 10 kΩ.',
    part: { manufacturer: 'Murata', partNumber: 'NCP18XH103F03RB', package: '0603', datasheet: null, linkNote: NA, pinout: [['1, 2', 'Non-polarised']], specs: [['R25', '10 kΩ ±1 %'], ['B25/50', '3380 K']], notes: ['Murata publishes NTC data in its product catalogue; no stable PDF URL was verified.'] },
  },
  {
    id: 'p-cbx36', title: 'CBX-36 controller (fictional)', category: 'Part datasheets', tags: ['bga', 'fictional', 'ball map'],
    body: `FICTIONAL 36-ball, 0.8 mm-pitch BGA controller used for X-ray training. There is no real datasheet.

## Power ball pattern (rows A–F, columns 1–6)
A: GND 3V3 IO IO 3V3 GND
B: 3V3 GND IO IO GND 3V3
C: IO IO GND 3V3 IO IO
D: IO IO 3V3 GND IO IO
E: 3V3 GND IO IO GND 3V3
F: GND 3V3 IO IO 3V3 GND`,
    part: { manufacturer: 'fictional', partNumber: 'CBX-36', package: 'BGA-36, 0.8 mm', datasheet: null, linkNote: 'No datasheet — fictional training part.', pinout: [], specs: [], notes: [] },
  },
  {
    id: 'p-battery', title: '9 V battery (PP3)', category: 'Part datasheets', tags: ['battery'],
    body: 'Nominal 9 V primary battery. Internal resistance rises as it discharges; loaded voltage sags. Modelled as 9.0 V behind 1.5 Ω.',
  },
  {
    id: 'p-bss138', title: 'BSS138 N-channel MOSFET', category: 'Part datasheets', tags: ['mosfet', 'onsemi', 'sot-23', 'level shift'],
    body: 'Small logic-level N-channel MOSFET, frequently used for bidirectional I²C level shifting.',
    part: { manufacturer: 'onsemi', partNumber: 'BSS138', package: 'SOT-23', datasheet: 'https://www.onsemi.com/pdf/datasheet/bss138-d.pdf', linkNote: OK, pinout: [['1', 'Gate'], ['2', 'Source'], ['3', 'Drain']], specs: [['V_DSS', '50 V']], notes: [] },
  },
  {
    id: 'p-irlz44n', title: 'IRLZ44N logic-level power MOSFET', category: 'Part datasheets', tags: ['mosfet', 'infineon', 'to-220'],
    body: 'Logic-level N-channel power MOSFET in TO-220.',
    part: { manufacturer: 'Infineon', partNumber: 'IRLZ44NPbF', package: 'TO-220AB', datasheet: 'https://www.infineon.com/dgdl/irlz44npbf.pdf?fileId=5546d462533600a40153567217c32725', linkNote: OK, pinout: [['1', 'Gate'], ['2', 'Drain (tab)'], ['3', 'Source']], specs: [['V_DSS', '55 V'], ['R_DS(on)', '22 mΩ (V_GS = 10 V)'], ['I_D', '47 A']], notes: [] },
  },
  {
    id: 'p-lm317', title: 'LM317 adjustable regulator', category: 'Part datasheets', tags: ['regulator', 'ti', 'adjustable'],
    body: 'Adjustable 3-terminal positive regulator. V_OUT = 1.25 V × (1 + R2/R1) + I_ADJ·R2.',
    part: { manufacturer: 'Texas Instruments', partNumber: 'LM317', package: 'TO-220 / SOT-223', datasheet: TI('lm317'), linkNote: OK, pinout: [['1', 'ADJ'], ['2', 'OUTPUT'], ['3', 'INPUT']], specs: [['Output current', '1.5 A'], ['V_REF', '1.25 V']], notes: [] },
  },
  {
    id: 'p-l78', title: 'L7805 fixed regulator', category: 'Part datasheets', tags: ['regulator', 'st', '7805'],
    body: 'Classic 1.5 A fixed positive regulator (L78 series). Needs ≈2 V headroom (V_IN ≥ V_OUT + dropout).',
    part: { manufacturer: 'STMicroelectronics', partNumber: 'L7805CV', package: 'TO-220', datasheet: 'https://www.st.com/resource/en/datasheet/l78.pdf', linkNote: OK, pinout: [['1', 'INPUT'], ['2', 'GND'], ['3', 'OUTPUT']], specs: [['Output', '5 V'], ['Output current', '1.5 A']], notes: [] },
  },
  {
    id: 'p-stm32f103', title: 'STM32F103C8 microcontroller', category: 'Part datasheets', tags: ['stm32', 'arm', 'cortex-m3', 'st'],
    body: 'Arm Cortex-M3 MCU, 72 MHz, 64 KB flash, 20 KB SRAM, LQFP-48.',
    part: { manufacturer: 'STMicroelectronics', partNumber: 'STM32F103C8T6', package: 'LQFP-48', datasheet: 'https://www.st.com/resource/en/datasheet/stm32f103c8.pdf', linkNote: OK, pinout: [], specs: [['Core', 'Cortex-M3, 72 MHz'], ['Flash / SRAM', '64 KB / 20 KB']], notes: [] },
  },
  {
    id: 'p-rp2040', title: 'RP2040 microcontroller', category: 'Part datasheets', tags: ['rp2040', 'raspberry pi', 'cortex-m0+'],
    body: 'Dual Arm Cortex-M0+ MCU with 264 KB SRAM, external QSPI flash and programmable I/O (PIO), QFN-56.',
    part: { manufacturer: 'Raspberry Pi Ltd', partNumber: 'RP2040', package: 'QFN-56', datasheet: 'https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf', linkNote: OK, pinout: [], specs: [['Core', '2 × Cortex-M0+, up to 133 MHz'], ['SRAM', '264 KB']], notes: [] },
  },
  {
    id: 'p-pca9685', title: 'PCA9685 16-channel PWM controller', category: 'Part datasheets', tags: ['nxp', 'pwm', 'i2c'],
    body: '16-channel, 12-bit PWM controller with I²C interface.',
    part: { manufacturer: 'NXP', partNumber: 'PCA9685', package: 'TSSOP-28', datasheet: null, linkNote: NA, pinout: [], specs: [['Channels', '16'], ['Resolution', '12-bit']], notes: [] },
  },
  {
    id: 'p-adxl345', title: 'ADXL345 3-axis accelerometer', category: 'Part datasheets', tags: ['analog devices', 'sensor', 'i2c', 'spi'],
    body: '3-axis digital accelerometer, up to ±16 g, 13-bit resolution, I²C or SPI.',
    part: { manufacturer: 'Analog Devices', partNumber: 'ADXL345', package: 'LGA-14', datasheet: null, linkNote: NA, pinout: [], specs: [['Range', '±2/4/8/16 g']], notes: [] },
  },
];

export function qrhById(id: string) {
  return QRH.find((e) => e.id === id);
}

export function searchQrh(q: string): QrhEntry[] {
  const s = q.trim().toLowerCase();
  if (!s) return QRH;
  const words = s.split(/\s+/);
  return QRH.map((e) => {
    const hay = `${e.title} ${e.tags.join(' ')} ${e.body} ${e.part?.partNumber ?? ''} ${e.part?.manufacturer ?? ''}`.toLowerCase();
    const score = words.reduce((acc, w) => acc + (e.title.toLowerCase().includes(w) ? 5 : 0) + (e.tags.some((t) => t.includes(w)) ? 3 : 0) + (hay.includes(w) ? 1 : 0), 0);
    return { e, score, all: words.every((w) => hay.includes(w)) };
  }).filter((x) => x.all).sort((a, b) => b.score - a.score).map((x) => x.e);
}

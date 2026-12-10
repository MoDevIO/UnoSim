# Runtime reference corpus

Reference cases for the browser emulation (plan section 7.4; the decision is in
[ADR 0009](../../../docs/adr/0009-browser-emulation-runtime.md)).
Rules, classes and gates: [TESTING_STANDARDS.md](../../../docs/TESTING_STANDARDS.md).

```text
probes/<case>/            <case>.ino, case.json, expected.<board>.txt (+ expected.<board>.serial<N>.txt for Serial1–3)
examples-v3.0.0/<id>/     copy of an example of UnoSim-Examples (tag v3.0.0), case.json, expected.uno.txt
examples-v3.0.0-nano/<id>/ extract of the same examples for the Nano: unchanged copies, case.json, expected.nano.txt
examples-v3.0.0-mega/<id>/ extract of the same examples for the Mega 2560: unchanged copies, case.json, expected.mega2560.txt
hex/<board>/<case>.hex    precompiled for the unit gate
```

Toolchain of all fixtures: `arduino-cli` 1.5.1, `arduino:avr@1.8.8`,
`arduino:avr:uno` (Nano: `arduino:avr:nano:cpu=atmega328`, Mega: `arduino:avr:mega:cpu=atmega2560`), as UnoSim compiles
(with LTO); ATtiny85: ATTinyCore 1.5.2 (`scripts/install-attinycore.sh`),
`ATTinyCore:avr:attinyx5:chip=85,clock=8internal`. `npm run fixtures:runtime` rebuilds `hex/`; `npm run
fixtures:runtime -- --check` compares a rebuild with the checked-in files.

## `case.json`

| Field | Meaning |
|---|---|
| `board` | `uno`, `nano`, … (a board id of the package) |
| `simMs` | simulated duration; serial output must have left the UART by then |
| `provenance` | `hardware`, `derived` or `regression` |
| `basis` | how the expectation was obtained (the independent source for `derived`) |
| `recordedOn` | board and revision, required for `hardware` |
| `toolchain` | toolchain the expectation holds for |
| `description` | what the case checks |
| `events` | stimuli: `[ms, "serial", text]`, `[ms, "pin", pin, level]`, `[ms, "adcVolts", channel, volts]` |
| `expectState` | state checks: `[ms, "pin", pin, mode, level]`, `[ms, "pwm", pin, duty]`, `[ms, "adcRaw", channel, value]` |
| `tolerances` | `{ pattern, plusMinus, reason }` for time values only; the capture groups of `pattern` hold the numbers that may deviate |

## Probes

| Case | Class | Checks | Basis |
|---|---|---|---|
| `data_types` | derived | sizes and limits of the AVR types | avr-gcc ABI, avr-libc |
| `int_overflow` | derived | wrap-around, division, remainder, shifts | two's complement arithmetic of the 16/32-bit operands |
| `float_math` | derived | float arithmetic and `Serial.print(float)` | `Print::printFloat` modelled in float32 |
| `parse_int` | derived | `Stream::parseInt` with skipped characters and leftovers | core source |
| `random_numbers` | derived | `randomSeed`/`random` sequences | Park-Miller generator of avr-libc |
| `millis_delay` | derived | `delay`, `delayMicroseconds`, `millis`, `micros` | timer 0 core (`wiring.c`) |
| `pwm_duty` | derived | `analogWrite` on all six PWM pins, 0 and 255 as digital, PWM → digital | `wiring_analog.c`, 8-bit PWM modes |
| `adc_read` | derived | `analogRead` against fixed voltages, DEFAULT and INTERNAL reference | datasheet formula `floor(Vin · 1024 / Vref)` |
| `pullup_input` | derived | `INPUT_PULLUP`, driven `INPUT`, outside level on an `OUTPUT` | datasheet 14.2.3 |
| `memory_layout` | derived | RAMEND, E2END, FLASHEND, placement of stack, heap and `.bss`, EEPROM access | datasheet, avr-libc |
| `memory_values` | regression | SP in `setup()`, end of `.bss`, free RAM of this build | emulator output, reviewed; to be replaced by a hardware recording |
| `serial_read_while_printing` | derived | serial input arriving while the sketch prints loses no character | datasheet 19.7.3 (RXC is cleared only by reading UDR); found an avr8js defect |
| `mega_memory_layout` | derived | Mega 2560: RAMEND, E2END, FLASHEND, stack/heap placement, 4 KiB EEPROM | datasheet, avr-libc iomxx0_1.h |
| `mega_pwm_duty` | derived | `analogWrite` on the 15 PWM pins of the Mega (timers 0 to 5), PWM → digital | `wiring_analog.c`, `digital_pin_to_timer_PGM` of the mega variant |
| `mega_adc_read` | derived | `analogRead` on A0, A7, A8 (MUX5), A15 with DEFAULT, 1.1 V and 2.56 V reference | datasheet formula `floor(Vin · 1024 / Vref)` |
| `mega_serial_ports` | derived | `Serial` to `Serial3`: greeting per port, input per port (`events` with a port), echo | `HardwareSerial` of the core; ports 1 to 3 have `expected.mega2560.serial<N>.txt` |
| `mega_interrupts` | derived | INT0–INT5 and one pin-change interrupt per group | datasheet 15, `attachInterrupt` of the core |
| `mega_pins` | derived | pins on ports A, H, J, K, L (extended I/O), PWM on timers 4/5, ADC above channel 7 | `digital_pin_to_port_PGM` of the mega variant, datasheet |
| `attiny_basics` | derived | ATtiny85: types, overflow, `Serial.print` through the software UART, RAMEND/E2END/FLASHEND, `delay()` | avr-gcc ABI, avr/iotnx5.h, timer 0 of ATTinyCore at 8 MHz |
| `attiny_adc_read` | derived | ATtiny85: `analogRead` on A1–A3 and by channel, VCC, 1.1 V and 2.56 V reference | datasheet formula `floor(Vin · 1024 / Vref)`, table 17-3 |
| `attiny_pwm_duty` | derived | ATtiny85: `analogWrite` on 0 (timer 0), 1 and 4 (timer 1), 0/255 as digital, PWM → digital | `wiring_analog.c` and `digital_pin_to_timer_PGM` of ATTinyCore tinyX5 |
| `attiny_serial_echo` | derived | ATtiny85: input over the analog comparator after `Serial.begin()`, earlier input lost, `parseInt` | `TinySoftwareSerial.cpp`, `Stream::parseInt` |
| `attiny_interrupts` | derived | ATtiny85: INT0 (rising) and pin change on PB3, sharing GIMSK/GIFR | datasheet 9.2, 9.3 |
| `mega_flash_far` | derived | PROGMEM above 64 KB (`pgm_read_byte_far`), code above 128 KB (22-bit PC, indirect call) | tables of 34000 bytes generated by the assembler, sums computed in Python |

Cases of the class `hardware` are recorded once on a real board by a person
and are not part of this change; until then no case claims agreement with the
board.

## Examples

`examples-v3.0.0/` holds the 51 examples of [UnoSim-Examples](https://github.com/ttbombadil/UnoSim-Examples)
at tag `v3.0.0` (commit `bdd4c0a`), the sketch under the name `<id>.ino` and
headers next to it (`messung.h`, `mat_func.h`). The sketches are unchanged
copies; `case.json` and `expected.uno.txt` are new. On a new version of
UnoSim-Examples the directory is replaced together with its cases.

`examples-v3.0.0-nano/` holds 6 of these examples as the extract for the Nano
(plan M2): a variable, serial input, a digital input, `analogRead` on A0,
`analogWrite` and the matrix product. The Nano has the ATmega328P of the Uno, so
the expectation is the Uno recording (class `derived`, the basis says why it holds
for the Nano; `recordedOn` names the Uno). `analogRead(A6/A7)` is covered by the
probe `nano_adc_read`. `board-examples.test.ts` checks that the sketches are
unchanged copies of the Uno originals.

`examples-v3.0.0-mega/` holds 14 of these examples as the extract for the
Mega 2560 (plan M2: "Korpus-Auszug je Board"): serial output, types and overflow,
`millis()`, a digital input with `INPUT_PULLUP`, `analogRead` on A0, `analogWrite`
on pin 11 (timer 1 on the Mega), serial input, random numbers, arrays, a header
file and the matrix product. The sketches and headers are unchanged copies
(`board-examples.test.ts` compares them with the originals); the expectation is the Mega's own and always class `derived`: no
recording on a Mega exists, and the basis names the Uno result it follows from
and every difference (`it08-05` prints the pin numbers of A0 to A2, 54 to 56 on
the Mega instead of 14 to 16).

Every example has a stimulus script for what the example expects from the
simulator: slider values on A0 to A2 (`adcVolts`, chosen so that `analogRead`
returns a given value), levels on input pins, serial input, and `expectState`
checks for LED and PWM pins sampled in the middle of each phase.

| Class | Examples | Expectation |
|---|---|---|
| `derived` | 50 of 51 | worked out by hand from the sketch source, the 'Beobachtung' comment of the example and C++/avr-gcc semantics (16-bit `int`, truncating division); matrix results and the dice sequence of `it06-02` computed in Python; `Serial.print(float)` through the float32 model of `Print::printFloat` |
| `regression` | `it05-05-intervall-ohne-delay` | the pass count of `loop()` in 500 ms depends on the instruction timing of the build; emulator output, reviewed |

Time values carry tolerances where the example reads `millis()`
(`it03-07`, `it07-05`, `it08-01`, `it08-03`, `it08-05`), each with its reason in
`case.json`. Durations are kept short: examples with `delay(1000)` are run for
one or two passes only.


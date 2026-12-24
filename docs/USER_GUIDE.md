# Using UnoSim

This guide is for learners and teachers who use UnoSim in the browser.
Installation and operation are described in the
[documentation overview](README.md). The interface is in English; menu names are
therefore given here in their original spelling. The only exception is the
Tutor, whose language you can switch in its settings (German or English); the
Tutor labels quoted below are the English ones.

## Overview

UnoSim simulates an Arduino Uno in the browser. You write a sketch, compile it
on the UnoSim server and see the output in the Serial Monitor and on the board.
You need no hardware and no installation.

## Writing and Running a Sketch

1. Write the code in the editor. **File → New Sketch** (also in the **⋮** menu
   above the editor, or `Ctrl+Alt+N`, on the Mac `⌥⌘N`) starts over the way the
   Arduino IDE does: one file named after the day, such as `sketch_dec17a.ino`,
   with an empty `setup()` and `loop()`. It replaces all open files and the
   selected libraries and starts a new dialog in the Tutor. UnoSim asks first
   unless only the unchanged start sketch is open and no library is selected. The board stays selected.
   You create further files with **File → New File**;
   each file appears as its own tab. **File → Format Code** (or
   `Ctrl+Shift+F`, on the Mac `⇧⌘F`) indents the sketch according to its
   structure: the statement after an `if`, `else`, `for` or `while` without curly
   braces is indented one level deeper, and every `else` lines up with the `if`
   it belongs to. Format Code does not add braces; **Edit → Undo** restores the
   text from before.
2. Use **Start** in the header to compile and start the simulation.
   Compile errors appear in the Output Panel below the editor.
3. Output from `Serial.print` appears in the **Serial Monitor**. You send input
   to the sketch through the **Send to Arduino...** field.
4. The **Board** shows the state of the pins. You toggle a pin used as `INPUT`
   with a click; you set analog inputs with a slider.
5. **Pause** stops the simulation so that you can inspect or change pins at your
   leisure; **Resume** lets it continue. **Stop** ends the run.

In the interface, red is used only for errors, and every error also says in
words what went wrong. Deleting and clearing (such as **Delete File** or the
trash can in the Serial Monitor) look like other actions; deleting still asks for
confirmation. A pin at HIGH lights up yellow on the board, and the TX mark of a
serial transmit pin in the I/O Registry is purple – neither is an error.

A run ends automatically after its run time, which you choose under
**Tools → Timeout** between 5 seconds and 5 minutes. A paused simulation ends
after 10 minutes of total pause time at the latest.

## Activity Diagram of Your Code

The **Activity diagram** button in the tab bar of the editor, left of the
options menu, shows the code of your project as a UML activity diagram. It is
drawn exactly like the Tutor's diagrams, by the server and without any AI. It
needs a reachable server and is disabled otherwise.

- The first view shows `setup()` once and `loop()` again and again, with the
  way back marked `[immer]` (`[always]` in English).
- **Show** lists the functions of your project; choose one to see its flow with
  its own end. A `return` in a branch ends that path.
- **Redraw** draws the current content of the editor again, **Save SVG** stores
  the picture, **Close** or Escape closes the dialog.
- The labels in the diagram (`[sonst]`/`[else]`, the title) follow the Tutor
  language in the Tutor settings.
- Constants such as `#define LED 13` and library includes such as
  `#include <Servo.h>` are drawn as written. Macros with parameters,
  `#if`/`#ifdef` and `#include "..."` of a file that is not part of the project
  are not.

When the code cannot be drawn, the dialog names the line and the construct, for
example `line 12: switch cannot be shown in an activity diagram yet.` Not yet
supported are `switch`, `do ... while`, `break`, `continue`, a `return` inside a
loop or inside a branch of `setup()` or `loop()`, and macros with parameters.

## I/O Registry: Usage and Pin Properties

You open the **I/O Registry** in the Output Panel below the editor. Double-clicking
this tab enlarges the panel. Below it are three views:

- **Programmed Pins (n)** shows, as before, the pins detected in the sketch and
  during the run and their operations. The number counts pins in use.
- **All Pins** shows the same usage table for all signal pins of the selected
  board. Unused pins have empty operation fields.
- **Pin Infos** shows the capabilities of the selected board independently of the
  sketch: Digital In/Out, Analog In, PWM Out, Bus Connections, Ext. IRQ,
  Pin Change and Timer. I²C, SPI/USI and Serial appear with their signal role in
  a common column. The search finds, for example, `SDA`, `SPI`,
  `PCINT` or `A0`. When you scroll, the header row and the pin column stay visible.

The eye button switches the source locations on in the two usage tables.
File name, line, full path in the tooltip and the jump to the right file are
preserved. Old entries with a line but no file path still show, for example,
`L23`; dynamic findings without a static location are called `runtime`.
The state of the eye button is kept when you switch between the three views.
**Pin Infos** has no source locations because it describes hardware.

PWM uses **8 bits**, that is 256 steps from 0 to 255. Analog inputs deliver
**10 bits**, that is 1024 steps from 0 to 1023. Nano A6/A7 are analog inputs
only. An asterisk explains restrictions in the tooltip: in particular ATtiny PB5
as the reserved RESET pin and individual Mega pins with pin-change capability
through registers that the Arduino core does not offer through its helpers. On
the ATtiny, the code notation is shown below the pin, for example
**PB4 — Code: 4 / A2**.
Supply, ground and control contacts are listed at the end as pure reference;
they are not additional programmable pins and do not increase the count.

The table describes hardware capabilities, not the simultaneous usability of
all multiply assigned functions. On the ATtiny, the USI/SPI roles shown apply
to the master mode of the selected core; ISP labels may differ. **I²C, SPI and
USI are currently not simulated.**
The serial peripherals are reproduced in browser mode; this does not imply
support for arbitrary connected devices. Merely displaying a bus function
therefore does not promise a simulation of a sensor.

## Saving Your Work

The server does not store sketches. Save your files with
**File → Save All Files** and load them again later with **File → Load Files**.

**Save All Files** opens one dialog and stores the project the way the Arduino
IDE does: a folder named like the sketch, with the sketch file and the headers
inside (`Blink/Blink.ino`, `Blink/pins.h`).

- In Chrome, Edge and Opera you choose a folder; UnoSim creates the sketch
  folder in it and writes all files. If the chosen folder already has the
  sketch's name, the files go straight into it. If the sketch folder already
  contains files of the same names, UnoSim asks once before replacing them;
  other files in the folder are kept. Saving again into the same folder does not
  ask again.
- In Firefox and Safari, and when UnoSim is embedded in another page, the
  browser downloads one `Blink.zip` that contains the sketch folder. Unzip it
  to open it in the Arduino IDE.
- Closing the dialog saves nothing.

The folder and file name come from the main tab. To save under another name,
rename the main tab first (**File → Rename**). Names the Arduino IDE would
reject (spaces, umlauts, a leading underscore) are corrected, for example
`Mein Sketch.ino` becomes `Mein_Sketch.ino`, and the main tab is renamed to
match.

**Load Files** accepts `.ino` and `.h` files, or one `.zip` file on its own, such
as one saved by Save All Files. In a ZIP, only `.ino` and `.h` files are loaded.

## Loading Examples

**Examples** in the header (or `Cmd/Ctrl+E`) opens the example collection.
An example replaces the current sketch and starts a new dialog in the Tutor.
If you edit the sketch while an example is still loading, your change is kept
and the example is not applied. Merely viewing the collection changes nothing
about the sketch and the Tutor dialog.

The general built-in examples form a tour of UnoSim, from **01 Blink** to the
game **15 Meteor dodge**. The menu shows each example by the title in its first
comment line. Each one introduces one feature of the simulator and says at the
top what to try: 01 to 03 the board, 04 to 06 the Serial Monitor,
the plotter and terminal codes, 07 to 12 how closely the emulation follows the
real Uno (data types, timing, interrupts, timers, EEPROM, stack), 13 the
Activity diagram and the I/O Registry, 14 and 15 everything together.
**16 Mega four ports** closes the tour on the Mega 2560 with its four serial
ports, which the Serial Monitor switches between. The
minimal examples of the provided libraries follow the tour in the folder
**Libraries** under **Built-in**.

The general built-in examples (except 16, written for the Mega 2560) and those
of the external collection are written for the **Uno**. If another board is
selected, UnoSim asks before loading and offers to switch to the example's board.
They also run on Nano and Mega 2560; on the ATtiny85 their pins are missing, and
their 115200 baud produce no readable output there. The measured numbers of
**08 Speed test** and **12 Stack overflow** describe the Uno and differ on other
boards. Examples from the library
dialog name their verified boards there themselves.

**Built-in** contains the built-in examples. This list is loaded independently
of **External** and remains usable when the external source is slow or
unreachable. A status message explains the failure; **Retry** reloads only the
affected list. Fetching again changes your sketch only when you select an
example. Both lists require the connection to the UnoSim server.

Teachers can choose their own example collection for their browser:

1. Open **File → Settings**, section **External Examples**.
2. Under **Repository**, enter a public GitHub repository
   (`owner/repository` or the GitHub URL), and under **Ref** a branch or
   tag (default `main`).
3. **Validate** checks the collection, **Apply** adopts it.
   **Reset to default** returns to the server's collection.

The selection applies only to this browser and changes nothing about the
server's setting. How to build your own collection including Tutor content is
described in the
[UnoSim-Examples README](https://github.com/ttbombadil/UnoSim-Examples#course-content-and-tutor-authoring).

## Choosing a Board

Under **Tools → Board** you choose the board that UnoSim compiles for and
displays: **Arduino UNO**, **Arduino Nano**, **Arduino Mega 2560** or
**ATtiny85**. The choice is kept in the browser; switching stops a running
sketch. Nano, Mega and ATtiny85 carry the note “preview”: they run in the
emulation, but UnoSim has not yet compared their results with a real board.

| Board | Pins | PWM (`analogWrite`) | Analog inputs | Serial interfaces |
|---|---|---|---|---|
| Uno | 0 to 13, A0 to A5 | 3, 5, 6, 9, 10, 11 | A0 to A5 | `Serial` |
| Nano | like the Uno, plus A6 and A7 (analog only) | like the Uno | A0 to A7 | `Serial` |
| Mega 2560 | 0 to 53, A0 to A15 | 2 to 13 and 44 to 46 | A0 to A15 | `Serial`, `Serial1`, `Serial2`, `Serial3` |
| ATtiny85 | 0 to 4 (PB0 to PB4; PB5 is RESET) | 0, 1, 4 | A0 to A3 on pins 5, 2, 4, 3 | `Serial` (in software, on 0 and 1) |

On the **Mega 2560**:

- The pin numbers are those of the board: `A0` is pin 54, `A15` is pin 69. A
  sketch that prints the pin number of an analog input shows 54 to 69 here
  instead of 14 to 19.
- The Mega has four serial interfaces. The Serial Monitor shows one of them; at
  the top you choose **Serial**, **Serial1**, **Serial2** or **Serial3**.
  The input field sends to the interface shown, “Clear” clears it. The plotter
  always shows `Serial`. System lines such as “Simulation stopped” appear in
  every interface.
- The external interrupts `INT0` to `INT5` (pins 21, 20, 19, 18, 2, 3) and the
  pin-change interrupts exist; `attachInterrupt()` works as on the board.
- Memory: 256 KB flash, 8 KB SRAM, 4 KB EEPROM. If you store more than 64 KB of
  program data in flash, read it with the “far” functions
  (`pgm_read_byte_far`), as on the board. If large amounts of data push the
  Arduino core's pin tables above 64 KB, the core can no longer find them; this
  happens on a real Mega as well.
- The former simulation on the server (Legacy) exists only for the Uno.
- Examples written for the Uno run on the Mega as long as they do not assume a
  pin number above 13 (`A0` to `A5` are numbered differently there, see above).

On the **ATtiny85** (Arduino core ATTinyCore 1.5.2, 8 MHz internal):

- Pins 0 to 5 are PB0 to PB5. `A1` is a second name for pin 2, `A2`
  for pin 4, `A3` for pin 3, `A0` for pin 5; `analogRead(1)` reads like
  `analogRead(A1)`. On the board the pin is therefore labeled “2 (A1)”.
  `LED_BUILTIN` is pin 1.
- PB5 is the RESET pin and cannot be used as an input or output; UnoSim warns
  when the sketch uses it digitally. `analogRead(A0)` works.
- There is no hardware serial interface. `Serial` transmits in software
  on pin 0 (TX) and receives through the analog comparator on pin 1 (RX), in
  8N1 format. This results in limits of the board that UnoSim reproduces:
  - **Half duplex:** While the sketch is transmitting, it receives nothing. Read
    input first (`Serial.parseInt()`) and respond afterwards; a sketch that
    outputs continuously loses input.
  - Anyone who uses pin 0 or pin 1 differently (also for `analogWrite`) disturbs
    `Serial`; UnoSim then warns.
  - The baud rate is in no register. UnoSim detects it from the output;
    until then the value from `Serial.begin()` applies. Use 9600: at 115200 baud
    the output is often unreadable.
- Memory: 8 KB flash, 512 bytes SRAM, 512 bytes EEPROM.
- There is no Legacy simulation; neither are `Serial1` to `Serial3`.

## The Tutor

The Tutor asks learning questions about your current sketch and gives feedback
on your answers. It does not write a finished solution.

### Turning the Tutor On

The Tutor is part of the new workspace, which is still considered experimental:

1. Open **File → Settings**.
2. Under **Workspace & Interaction**, turn on
   **Experimental Workspace Layout**.

Code, simulation and Tutor then appear as separate columns that you can show and
hide individually.

### Entering the API Key

The Tutor uses a language model of an AI provider and needs your **personal API
key** for it. The provider is KI:connect.nrw, whose key you get through your
school or university, or OpenRouter, where you create an account and a key
yourself. For questions, feedback and help, your current sketch
is transmitted to the provider.

If your server offers more than one provider, the settings also show
**Provider**. Changing it clears the key, the model list and the model choice, so
a key never reaches another provider. You choose the provider and the model
yourself and are responsible for costs and for keeping to the terms, which are
linked there. A chat subscription usually does not include API access.
OpenRouter also passes your sketch on to the operator of the chosen model.
Further providers follow one by one
([issue #243](https://github.com/MoDevIO/UnoSim/issues/243)). With the
standard examples repository, **Automatic** works for both providers. If a
provider has no checked model yet, the settings say so; you can then choose a
model yourself as an experiment. A long model list starts with the free models.

1. In the Tutor column (graduation cap icon), click **Set up Tutor**.
   Choose the provider and enter the key under **API key**. As soon as the key
   works, the settings show an overview. Later you reach it through the menu
   **⋯ → Settings**. Every change applies at once.
2. The overview shows your **Access** and your **Model**; **Change** opens each of
   them. **Automatic** is the default model choice and uses a model that the
   operator has approved for it, or else a substitute, which the settings point
   out. If the provider has none, the model choice opens by itself. After the
   first answer the overview also shows which model answered last and whether
   **Automatic** chose it. For a model you choose
   yourself, **Check model** gives it fixed test tasks: it sends up to 11
   requests with your key and uses your quota. Everyone on the server then sees
   for 30 days whether the model passed. A passed check is no approval of the
   model's subject accuracy, but **Automatic** may then use the model as a
   substitute when no approved one is available.
3. Optionally set the **Starting difficulty**: 1 is very easy, 100 very hard.
   The Tutor then adjusts the difficulty itself; the settings also show the
   current value.
4. **Privacy, costs and terms** at the bottom explains what is sent to the
   provider and who pays. The back arrow at the top returns to the Tutor.

The key stays in memory in this browser tab only. After reloading the page you
must enter it again. UnoSim does not store it; with **Clear key** you remove it
immediately.

### Working with the Tutor

1. Request a learning question with **Start question**. The Tutor always shows
   only the current question.
2. Write your answer directly below in the field **Answer or follow-up question …**
   and send it with **Send** (or Enter).
3. The feedback appears below the question; for a rated answer, its
   understanding rating (1–5 stars) appears right next to it. Once the question
   is thereby answered, it stays with your answer and the feedback until you
   choose **Continue to next question**. The column then shows the beginning of
   your answer and of the feedback with the stars; Continue appears as a bar at
   the bottom edge, has focus, and Enter is enough. Continue sends nothing and
   counts nothing. If the answer is not yet sufficient, the same question stays
   open, and you can keep answering directly, even if you have changed the code
   in the meantime.

The question mark icon next to the answer field opens the **Help with the current
question**. Opening it sends nothing and counts nothing. No help is rated, and
none counts as proof of understanding:

- **Explain question**: The Tutor explains what is being asked without
  revealing the answer. You can also simply type a follow-up question such as
  “What is meant by the first pass?”.
- **Give hint**: a short hint about the content. “I don't know” in the answer
  field also gets a hint and does not count as an answer.
- **Skip question**: appears after two explanations of the question; the Tutor
  then asks a different question.
- **Show model answer**: appears after three answers of your own to the same
  question, but only if the teacher has provided a reviewed model answer
  and your program is still exactly the reviewed one: only the initial value that
  the question itself names (such as `a = 200`) may differ. Even a reformatted
  line or a different board counts as a change.

When one of these helps is just being unlocked, a short sentence below the
feedback points it out. Under **When is more help available?** it says how many
answers or explanations are still missing until it is unlocked and whether a
reviewed model answer exists. If you change the code, the question counts from
the start.

If a request fails, your draft is kept, and the Tutor offers the matching action,
such as **Try again** or **Choose model**.
**Try again** resends exactly the failed request, with the same code and the
same answer. If you have changed code or answer since, this action is omitted;
**Send** then sends your current version.

**History** at the top of the Tutor column shows earlier questions, your answers,
the feedback with its stars and the average. Explanations, hints, skipped
questions and answers after the model answer remain without stars.
**Back to question** leads to the current step; your draft is kept.
**⋯ → Start new learning round** ends the current question, resets history and
learning state and asks a first new question. When you load an example or your
own files, the Tutor also starts over; API key and model are kept.

If your sketch comes from an example collection with Tutor content, the Tutor
first asks the teacher's questions. The **History** shows who is currently asking
and how many areas you have understood:

- **Teacher's focus**: The teacher's questions are in progress. If an answer is
  weak, you get a hint, and the question stays open.
- **Teacher's focus completed**: All areas are understood, and the
  free Tutor continues.
- **Teacher's questions used up**: The questions have been asked, but not every
  area is understood. The open areas are named, and the free Tutor keeps working
  on them.
- **Teacher's focus paused**: Your sketch no longer contains the code of the
  example. The free Tutor then asks about your current code.

Experimenting is welcome: a teacher question is dropped only when the code it
asks about is no longer in the sketch. The teacher's questions are fixed.
The difficulty therefore affects feedback and the free Tutor's questions.

Without Tutor content – and also when GitHub is currently unreachable – it
works as a free Tutor directly with your sketch.

### Questions About Aspects of the Sketch

In the Tutor's **Settings**, **Ask by aspects of the sketch** is turned on. The
Tutor then recognizes aspects in the sketch such as variables, branches, loops
or functions and asks about them specifically. If it finds several, you can
choose above the question which aspect you want to deepen.
When turned off, the Tutor asks about the topics of the course content. The
setting is stored locally and applies from the next question. Without aspect
files in the course content, it changes nothing.

### Graphics for Tutor Questions

The Tutor decides itself whether a graphic makes a question easier to
understand. The graphic belongs to the final question. A follow-up graphic
appears together with the follow-up question only after **Continue**.

On a server with the classic UML profile, activity, class or sequence diagrams
are used. Actions, classes and calls must match the code that was sent. The
graphic appears on a light background at its natural size;
**Enlarge UML graphic** opens a view with zoom and scrolling. You close it with
Escape. Switching the theme and enlarging do not create a new model request.
Older servers keep their previous Mermaid format.

Many questions do without a graphic, for example when a graphic does not help,
would give away the answer, or cannot be unambiguously derived from the code. The
question then appears alone without a notice; the reason is shown by the debug
recording. The code check deliberately supports only unambiguous excerpts and not
full C++ semantics. A technically accepted graphic must therefore still be
assessed for its content. If the local renderer rejects a graphic that has already
been delivered, **The graphic could not be displayed.** appears there.

### Tutor Diagnostics in the Debug Tab

In debug mode, the output area under **Debug** also shows Tutor events.
The category **Tutor**, the search by request ID and the filters for step,
result and reason help to trace a test run. **Details** opens
the verified metadata; **Copy debug messages** copies all buffered entries that
match the filter. The scope displayed can be smaller than the scope copied.

The messages distinguish, among other things, a graphic that was not delivered, a
rejection, withholding until **Continue** and the actual SVG rendering.
For server-side steps the operator must additionally enable Tutor diagnostics;
otherwise the trace is marked as incomplete. Credentials,
dialog texts, sketches and graphic source text are not carried into these messages.
The entries stay in memory. Compile/Upload keeps Tutor entries;
**Clear debug messages** and a reload remove them.

#### Copying a Tutor Test Run for Review

In the **Tutor** category, the Debug tab additionally shows the **Tutor review**:
a recording of your test run with the questions asked, your answers,
feedback, ratings and the sketch sent each time, including headers
and board. The overview names steps, context states, models, graphics and whether
the recording is complete; each step can be expanded as text.

**Copy Tutor review** copies the selected recording completely with one click,
independent of filters and of the message buffer. The size is shown next to it.
The text begins with a readable log, followed by code, legend and a
JSON part; the [export format](tutor-review-format.md) describes it and contains
a review checklist. **Start new Tutor review** begins a new recording.

The recording contains conversation content and code. It stays only in the memory
of this browser tab until you choose **Clear debug messages** or reload; by
copying it you deliberately pass it on. Your API key is also removed from texts
before storing. Turning debug mode off ends the recording; turning it on again
begins a new recording.

## Settings

Under **File → Settings** you also find:

- **UI Font Size**: font size of interface and editor (S to XXL),
- **Arduino Color**: color of the board,
- **Pin Monitor**: pin overview above the board,
- **Toast Duration**: display duration of notices.

## Limits of the Simulation

UnoSim first checks every sketch with the real Arduino compiler for the
selected board (default: Uno). What compiles here therefore also compiles on the
hardware. The finished program then runs in the **emulation**: a replica of the
microcontroller (ATmega328P, on the Mega 2560 the ATmega2560, on the ATtiny85 the ATtiny85) in the browser,
which executes the machine code of the sketch, not a program for the
UnoSim server. Data types, overflows, `millis()` and `delay()` therefore behave
as on the selected board. If you need the former kind of simulation, choose
“Legacy” under **File → Settings → Simulation engine** (see below). This exists only for the Uno; for Nano, Mega 2560 and ATtiny85 the setting is visible but fixed to “Emulation” and states the reason.

The emulation is a model. It deviates from the real board in these points:

| Topic | Model in UnoSim |
|---|---|
| Open input (`INPUT`, not set) | reads LOW; on the real board the level is undefined |
| `INPUT_PULLUP` | reads HIGH until you set the pin to LOW |
| Level you set on the board | applies until the sketch switches the pin to `OUTPUT` |
| Analog input | The slider is a voltage from 0 to 5 V in 1024 steps; with the default reference, `analogRead()` returns exactly the slider value. At pin `AREF` (`EXTERNAL`) there are 5 V, because nothing is connected there on the board |
| PWM | UnoSim shows the duty cycle (0 to 255), not a waveform |
| Serial | The receive buffer has 64 bytes as on the Uno (on the Mega per interface, on the ATtiny85 32 bytes as in the core); what the sketch does not pick up is lost. Text you send **before** `Serial.begin()` is lost as on the real board; UnoSim reports this in the Serial Monitor with a line of its own. Sent text ends with the line ending (code 10), as in the Arduino IDE with “New Line” |
| Time | exact in simulated time. If your device is too slow, clock and simulation run slower than the wall clock; the header then shows a real-time factor below 1. The timeout counts wall-clock time: at factor 0.5, a 30-second run ends after about 15 simulated seconds |
| Pause | also stops `millis()` |
| Overflow with `int` and `long` | In C++, overflow of signed types is undefined. UnoSim shows what the code does with the Uno's compiler on the board, e.g. `32767 + 1` gives −32768. This is not a general C++ guarantee: with optimization the same source text can behave differently, on a real Uno just the same |
| EEPROM | is kept in the browser tab per board as long as you do not reload the page; a new tab starts cleared |
| I²C, SPI, USI | The hardware pin assignment is in Pin Infos; the bus peripherals and connected devices are currently not simulated |
| Memory | Sizes and addresses as on the board (2 KB SRAM, on the Mega 8 KB, on the ATtiny85 512 bytes). UnoSim reports only a few cases, such as a stack growing into the global variables or the heap, when the check catches it; a write across an array boundary goes unnoticed as on the real board and shows only in its consequences |
| `random()` | The number sequence is that of the Uno (`randomSeed` and start value as on the board) |

What this means for your programs:

- Programs that depend on value ranges or computing time behave in the
  emulation as on the Uno. Still check them on a real board when timing is in the
  microsecond range: the time is right in the emulation, but
  components, wiring and interference do not exist.
- Unconnected inputs show a random voltage on the board; in UnoSim
  an open input always reads LOW. Wire inputs with `INPUT_PULLUP`
  or a resistor so that your program behaves the same on the board.
- The emulation runs in the browser. If the connection to the server drops, a
  started run continues; compiling, examples and the Tutor need the
  server.

Text sent in the Serial Monitor ends with the line ending you choose there:
“Newline” (code 10, default), “Carriage return” (code 13), “Both NL & CR”
(13 and 10) or “No line ending”.

Unlike the Arduino IDE, the Serial Monitor understands the control sequences of
a terminal such as PuTTY or screen:

- `\r` returns to the start of the line, `\b` removes the last character.
- `ESC[H` (`Serial.print("\033[H")`) moves the cursor to the top left, so the
  next lines overwrite the old ones: an animation stays in place instead of
  scrolling. `ESC[2J` clears the monitor, `ESC[K` the rest of the line;
  `ESC[row;columnH` and `ESC[nA` … `ESC[nD` move the cursor.
- `ESC[…m` colors the text: `ESC[31m` red, `ESC[1m` bold, `ESC[0m` back to
  normal; the 16 terminal colors, 256 colors (`ESC[38;5;nm`) and RGB
  (`ESC[38;2;r;g;bm`) work, for the background too.

The built-in examples **06 Terminal dashboard**, **14 Vector star** and
**15 Meteor dodge** use these codes.

### Legacy: Simulation on the Server

If you choose “Legacy” or the server does not offer the emulation, the
sketch runs as a program for the UnoSim server. The earlier
deviations then apply:

| Topic | Arduino Uno | UnoSim (Legacy) |
|---|---|---|
| Size of `int` and `unsigned int` | 16 bits: `int` ranges from −32768 to 32767 | 32 bits: `32767 + 1` gives 32768 instead of −32768 |
| Size of `long` | 32 bits | 64 bits |
| Size of `double` | 32 bits, same as `float` | 64 bits, calculates more precisely |
| `sizeof` | e.g. `sizeof(int)` = 2 | shows the sizes of the server, e.g. 4 |
| `Serial.print` of a decimal number without a digit count | `2.50` (always 2 decimal places) | `2.5` |
| `Serial.parseInt()` without input | waits 1 second, then returns 0 | returns 0 immediately |
| Speed | 16 MHz | different: how often `loop()` runs per second deviates. `millis()` and `delay()` are correct. |
| Memory | 2 KB | practically unlimited: a large array can run here and crash on the Uno |
| `random()` | fixed number sequence of the Uno | different number sequence |

In Legacy you can observe overflows reliably only with `byte` (0 to 255), and
you print decimal numbers with a digit count, e.g. `Serial.println(value, 2)`.

## When Something Does Not Work

| Message or behavior | Cause and solution |
|---|---|
| **Server connection required** | The browser cannot reach the UnoSim server. Check the connection and reload the page. |
| **Waiting for compile slot** or **Waiting for simulation slot** | Many users are compiling or simulating at the same time; UnoSim starts your run as soon as a slot is free. |
| **Enter your personal Tutor API key first.** | No key has been entered yet, or the page was reloaded. |
| **The Tutor access was rejected.** | The key is invalid or expired. |
| Error in the Output Panel after **Start** | The sketch does not compile. The line number in the message points to the error location. |

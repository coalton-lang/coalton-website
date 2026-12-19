<center><img src="mine-banner800.png" alt="mine"></center>

`mine` is an integrated development environment for Coalton and Common Lisp on Windows, macOS, and Linux.

<center>👉 <a href="https://github.com/coalton-lang/coalton/releases/latest"><strong>Download the latest release.</strong></a></center><br>

`mine` comes in two flavors:

* `mine-app` (Windows, macOS) is the all-in-one desktop application. It comes with its own terminal and fonts. It Just Works™, or it's a bug.
* `mine-core` (Windows, macOS, Linux) is a hacker-friendly "bring your own compliant terminal" variant. It allows you to use `mine` at your own command line, but requires a terminal that has a Unicode font, supports rich colors, and supports the Kitty keyboard protocol.

### Coalton and Common Lisp

Want static types and pattern matching? Write Coalton. Want the flexibility of Common Lisp and its object system? Write Lisp. Both come built in, and you can mix the two in the same file.

### Integrated REPL and Code Beaming

Put your cursor in a function definition and press **Alt+C** to *beam* it to the running Lisp session. Press **Ctrl+R** to try it out at the interactive prompt, called the REPL. Change the definition, beam it again, and keep going. You can also beam a whole file with **Alt+K** or a whole project with **Project > Beam Project**.

Look closely at the output of `(main)` below. The picture on the right is a 50x zoom into the one on the left! This little [Mandelbrot program](https://github.com/coalton-lang/coalton/tree/main/examples/mandelbrot) uses the eight dots of each Braille character as pixels.

{{< mine-screenshot src="mine-repl.png" alt="The escape-time function in Coalton above a REPL showing the Mandelbrot set and a 50x zoom at -1.768." >}}

### Type Hints and Auto-Complete

Put your cursor on a Coalton function to see its type at the bottom of the window. Can't quite remember its name? Type `list:r` and press **Tab**. `mine` knows that `list` is a nickname for `coalton/list` in this package and shows you the type of each completion.

{{< mine-screenshot src="mine-autocomplete.png" alt="Completions for list:r, with list:range highlighted and its argument and return types shown." >}}

### Inline Diagnostics

When you beam a file, `mine` highlights errors and warnings right in the editor. Here we've changed `2` to `2.0` in `escape-time`. What's the difference? `2.0` is a single-precision float (`F32`), but the multiplication needs an `F64`. Write `2.0d0` or just let Coalton infer the type of `2`.

{{< mine-screenshot src="mine-diagnostics.png" alt="The editor highlights 2.0 on line 22 and reports: Expected type 'F64' but got 'F32'." >}}

### Interactive Debugger

What happens if you divide by zero? The debugger shows you the call stack and a choice of ways to recover, called *restarts*. Here you can press **0** to abandon just this calculation and return to the REPL, or **1** to continue with `NIL`.

{{< mine-screenshot src="mine-debugger.png" alt="Miser's division-by-zero debugger with the available restarts and a backtrace." >}}

### Structural Editing Lessons

How do you turn `(a b) c d` into `(a b c) d` without deleting and retyping a parenthesis? Put your cursor just before the `)` and press **Alt+Right**. That's a *join*. Structural editing is optional, and you can try it out under **Editor > Structural Lessons**.

{{< mine-screenshot src="mine-structural.png" alt="The Join lesson confirms that moving c inside the parentheses produced (a b c) d." >}}

### Standalone Executables

Choose **Project > New Project** and call it `hello`. Now choose **Project > Build Executable** and press **Build**. You get a single file you can send to a friend on the same platform. They don't need to install `mine` or Lisp.

Starting with v0.2.0, `mine` uses [Miser](https://github.com/coalton-lang/miser), a Common Lisp implementation that compiles to bytecode. Miser strips out unused code and bundles your bytecode with the virtual machine that runs it. On Windows x64, the resulting `hello.exe` weighs in at about 1.5 MiB.

{{< mine-screenshot src="mine-build.png" alt="The Build Executable dialog for the Hello project, with hello.exe as the output and the Build button selected." >}}

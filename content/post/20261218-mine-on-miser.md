---
title: "Mine on Miser"
date: 2026-12-18
math: false
---

*By Robert Smith*

We've just released the next version of our Coalton/Common Lisp IDE: [Mine v0.2.0](https://github.com/coalton-lang/coalton/releases/tag/mine-v0.2.0). Aside from innumerable bug fixes, it completely replaces SBCL with [Miser](https://www.stylewarning.com/posts/miser/), a new implementation of Common Lisp. Let's talk about why.

{{< toc >}}

## A recap on Mine

When I started learning programming, I could just turn on a computer and, literally, at boot, I could start writing programs. There were no dependencies, downloads, configurations, or anything. For me, this was the Apple //e.

When I got a more serious computer with a more serious operating system, some Pentium box with Windows 95, I decided to engage in more serious programming. What I found as a pre-teen was QBASIC. QBASIC was an all-in-one application that allowed writing and running BASIC programs. It was much fancier than the boot-up experience of the Apple //e, but still just as simple.

The defining feature of QBASIC to me was the fact it was all discoverable through its menus. I never read a QBASIC manual because I never needed to. Instead, I just navigated around its "Run", "Debug", and "Options" menus while reading online programming tutorials. It felt like I could do anything in QBASIC with what it had to offer. One of my very first programs was a Mandelbrot set viewer. (I could never, in my youth, figure out why zooming never worked quite right. Turns out, 32-bit floats don't let you see very far!) I never had to download *anything*, yet I could run what felt like sophisticated graphical programs. Later, with QuickBASIC and FreeBASIC, I could compile my programs into an executable[^exec] that I could share with other people. I still remember the feeling of sending a `.EXE` file to a friend and it just working.

[^exec]: QBASIC couldn't produce executables; it was interpreter-only. As a funny repetition of history, this [Microsoft KnowledgeBase article](https://jeffpar.github.io/kbarchive/kb/028/Q28842/) from 1989 discussed binary sizes from a `PRINT "Hello"` program:
    > In the specific case of a one-line program containing PRINT "Hello",
    > the EXE size is 23,121 bytes when compiled with the BCOM (BC /O)
    > option in QuickBASIC Version 4.00. (Other versions may differ.)

The experience with Common Lisp is just about as far away from that experience as you can get. You're ordinarily recommended to download a gaggle of software: SBCL, Emacs, SLIME, Quicklisp, ... And some of this software is quite odd, like Emacs. I *love* Emacs, but I *learned* to love it. So there's this whole tower of concepts one has to learn before even realistically writing your first line of code.

Mine was created to get a little closer to the QBASIC experience. One download that you can double-click and start right away. And I think Mine mostly lives up to that promise, or at least it's on the path to do so.

In fact, here's how to build a Hello World executable:

1. Open Mine and navigate to Project > New Project
2. Type in the name of the project and where to put it. I'll choose `hello`. Press "Create".
3. You'll see project boilerplate and a Hello program. Navigate to Project > Build Executable.
4. Press "Build". Now you have a `hello` or `hello.exe` that runs with zero dependencies.
   ```
   > .\hello\hello.exe
   Hello!
   ```

I built this on Windows, and I can send it to any Windows user and it will just work, without any extra artifacts.

## Mine on SBCL

Mine was implemented on top of SBCL. SBCL is very well known for its strict ANSI compliance, its blazing fast emitted code, and its overall general pleasure to use. However, using SBCL wasn't without difficulties.

### Fixed heap size

When I'm writing a program, I don't usually know in advance how much memory I could possibly use. SBCL is a funny implementation in that when you start SBCL, you have to specify a maximum "heap size". This is a hard limit on what your program can use. If you exceed it, your program unceremoniously crashes.

If we are shipping an editor with a compiler built-in, what should we set the limit to be? What should Mine's own limit be? It always felt a little arbitrary. We shipped Mine so that REPL sessions had a 4 GiB heap; it seemed to be an inoffensive number. Most people have at least 4 GiB, but it's also enough to write plenty of small programs with. But what about the one person who wants to use more memory? Well, first, my advice was to rebuild Mine from scratch. Then, at least for REPL sessions and creating executables, we allowed a start-up config variable to change the heap size.

More broadly, there really isn't a workaround for this, and it has been a part of SBCL (and many Lisp compilers more generally) for a long time. It's not without reason, but it does make program deployment awkward.

### Executable sizes

When we build the default "Hello World" program in Coalton, what got built?

A 100 MiB executable.

Baked into that 100 MiB executable is a copy of SBCL itself, the compiler, debugger, and everything. SBCL does have a feature to "compress" the resulting executable, but that carries with it an additional system dependency, and it merely brings the executable down to maybe 30ish MiB.

This was a chief complaint of a few users of Mine. Why should such a simple program cost us so much?

### Code signing

Okay, back in the QBASIC days, we didn't care about this. We could send `metallica_-_i_disappear.mp3.exe` to anyone and get away with it. Nowadays, operating systems are a little more strict. Windows and macOS in particular really want programs you download to be signed. What does signing mean? It means somebody like me, Robert, proves my identity to Microsoft and Apple, agrees to some things, pays some yearly fees, and in the end, gives me the ability to mark my executables with a "proof of provenance". If my programs turn out to be malware, Microsoft or Apple can turn off the tap, and stop my program from wreaking too much havoc.

The process is very annoying, but Lisp and SBCL make it nearly unbearable. SBCL makes executables roughly in the following way:

1. Produce a valid, bona fide executable by compiling a small C runtime. This executable will fit the standard expectations of the operating system.
2. Compile all the Lisp code into a blob called the "core".
3. Append this core to the executable, and write an offset at the end of the core to say where the core starts.
4. When we start our C program, the first thing it does is read the end of itself to find the core offset, then it indexes into the executable to the core start location, then it transfers control to the native code in the core.

This is nothing short of a brilliant hack. It allows us to have native executables without committing to each operating system's specific asks, formats, C ABIs, etc.

But go back to step 4. Suppose the last thing a code signing program does is append a signature to our executable. Where's the offset now?

Exactly where we left it! The trouble is that the *end of the file* isn't where we left it. When SBCL goes looking for the offset, it finds the tail end of a signature instead. We haven't clobbered a single byte of the core, and our program won't start.

I made a special patch to SBCL to make it easier to emit signable executables. It was itself a hack, and was never merged, but we used it on the Mine build farm to sign and distribute Mine.

### Entitlements

Okay, so I'd signed Mine. But how was I supposed to sign the code you hadn't written yet?

Every time you beamed a function to the REPL, SBCL compiled it to native machine code. That meant Mine had to be able to write machine code into memory and then execute it.

Operating systems do *not* like that, because it's a vector for malware. An innocent-looking executable could just as well vomit out some Very Naughty Machine Code and run it.

On macOS, with the hardened runtime enabled, I had to ask for a special exception, called an "entitlement", to allow Mine to do this.

It was just another hoop to jump through. And if you wanted to sign a program you'd built with Mine, I hadn't made your life any easier.

## From SBCL to Miser

Miser is a Common Lisp implementation.

Pros:
- ANSI compliance. Most of the open-source Lisp world compiles with Miser.
- Relatively small executables and tree-shaking support. What you don't use doesn't get shipped.
- Relatively low memory usage by default.

Cons:
- Longer compilation times. It takes Miser 130 seconds to compile Coalton, whereas it takes SBCL just 30 seconds.
- Non-native performance. Miser uses a bytecode VM, and is sometimes more than 10x slower than comparable native machine code.
- Less mature implementation. SBCL and its predecessors have existed for decades. Miser was released a week ago.

Would a program like Mine benefit in light of these cons? I think the answer is yes. Mine is supposed to be an easy editor for programming. High-octane performance has its place, but an all-in-one IDE focusing on simplicity may not have it at its highest priority.

The pros actually only scratch the surface. After porting to Miser, we get the following:

- A `mine.exe` executable that's 1/2 the size. In 50 MiB, we get a full compiler, editor, debugger, and multithreaded interactive programming system.
- Much smaller executables. On Windows x64, "Hello World" now weighs in at about 1.5 MiB, down from 100 MiB with SBCL. For little apps and utilities, this is completely in the realm of reasonableness.
- No heap limits. When you use Mine, Mine itself can use as much memory as it needs, but more importantly, your own programs aren't limited.
- Code signing is trivial. No hacks. Just works. Executables built with Miser are truly formatted in the way the operating system expects, not just in a manner that merely works.
- No executable memory entitlements because Miser produces virtual machine bytecode, not native machine code, at run-time.

We've traded the amazing performance of SBCL for an integrated development environment that's compact and flexible with profoundly easier deployment.

I've been driving Mine for a while and I can't even say the performance difference is all that noticeable. Perhaps the biggest thing is that files and projects are a little slower to compile, but that's it. Despite my love for high-performance computing, that's not what I'm using Mine for. But exploratory programming, building little tools, or even revisiting a Mandelbrot that zooms with Coalton's big floats? Mine on Miser gives us everything we need to do those things.
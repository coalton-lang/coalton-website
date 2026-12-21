---
title: "Introducing Coalton: How to Have Our (Typed) Cake and (Safely) Eat It Too, in Common Lisp"
date: 2021-09-10
---

By [Robert Smith](https://twitter.com/stylewarning), [Elias Lawson-Fox](https://github.com/eliaslfox), [Cole Scott](https://github.com/colescott)

*Updated July 1, 2025 by Robert Smith. Examples revised December 20, 2026.*

## Introduction

Coalton is a statically typed functional programming language built with Common Lisp. We can load it like a normal Lisp library. Here we're using SBCL and [a recent checkout of Coalton](/manual/topics/introduction/).

```lisp
(asdf:load-system "coalton")
(in-package #:coalton-user)
(named-readtables:in-readtable coalton:coalton)
```

This is Coalton computing Fibonacci numbers by exponentiating *functions* (not numbers!) and applying the result to the tuple `#[0 1]`:

```lisp
(coalton-toplevel
  (declare function-power (Integer * (:t -> :t) -> (:t -> :t)))
  (define (function-power n f)
    (if (<= n 0)
        id
        (compose f (function-power (1- n) f))))

  (declare fib-step (#[Integer Integer] -> #[Integer Integer]))
  (define (fib-step #[a b])
    #[b (+ a b)])

  (declare fib (Integer -> Integer))
  (define (fib n)
    (fst ((function-power n fib-step) #[0 1]))))
```

```
COALTON-USER> (coalton (fib 10))
55
```

This is Coalton greeting you by calling a Common Lisp function:

```lisp
(coalton-toplevel
  (declare out (String -> Void))
  (define (out s)
    (lisp (-> Void) (s)
      (cl:write-string s))) ; <-- This line is Common Lisp

  (declare hello (String -> Void))
  (define (hello name)
    (out "Hello, ")
    (out name)))
```

This is Coalton detecting a type error at *compile time*:

```
COALTON-USER> (coalton-toplevel
                (define (bad-hello name)
                  (out (concat ["Hello, " name]))))
error: Type mismatch
  --> repl:3:9
   |
 3 |      (out (concat ["Hello, " name]))))
   |           ^^^^^^^^^^^^^^^^^^^^^^^^^ Expected type 'String' but got 'List :A'
```

`concat` flattens a list of *lists*, but `out` expects a string! We meant to write `(string:concat "Hello, " name)`.

This is Coalton computing the discriminant of a quadratic polynomial:

```lisp
(coalton-toplevel
  (define (discriminant a b c)
    (- (* b b) (* 4.0 (* a c)))))
```

```
COALTON-USER> (coalton (discriminant 1 -3 2))
1.0
```

The single-precision literal `4.0` pins down the type of `discriminant` to `F32 * F32 * F32 -> F32`. Here's the native ARM64 code SBCL produced for an earlier build:

```
COALTON-USER> (cl:disassemble #'discriminant)
; disassembly for DISCRIMINANT
; Size: 60 bytes. Origin: #x7018A76F58
; 58:       AA0A40F9         LDR R0, [THREAD, #16]
; 5C:       4A0B00F9         STR R0, [CFP, #16]

; 60:       8108231E         FMUL S1, S4, S3
; 64:       0210221E         FMOV S2, #4.0
; 68:       2108221E         FMUL S1, S1, S2
; 6C:       0208201E         FMUL S2, S0, S0
; 70:       4138211E         FSUB S1, S2, S1

; 74:       2100261E         FMOV WNL1, S1
; 78:       217C60D3         LSL NL1, NL1, #32
; 7C:       2A640091         ADD R0, NL1, #25
; 80:       FB031AAA         MOV CSP, CFP
; 84:       5A7B40A9         LDP CFP, LR, [CFP]
; 88:       BF0300F1         CMP NULL, #0
; 8C:       C0035FD6         RET
; 90:       E00120D4         BRK #15
```

Notice the floating-point multiplies and subtraction. (What you see depends on your processor, Lisp implementation, and optimization settings.)

Though the core of Coalton's power is defined in the packages `#:coalton` and `#:coalton-prelude`, many other functions and data structures are spread across its standard library, imported as needed. Here is a typical package definition that nicknames the standard library functionality for math, strings, and lists:

```lisp
(cl:defpackage #:coalton-intro
  (:use #:coalton #:coalton-prelude)
  (:local-nicknames (#:math #:coalton/math)
                    (#:str #:coalton/string)
                    (#:list #:coalton/list)))
```

In fact, we will use this package for the rest of this post. It doesn't `:use` Common Lisp, so we'll prefix Lisp names with `cl:`.

```lisp
(cl:in-package #:coalton-intro)
```

Coalton embraces the three S's: *Strict* evaluation and a *Static*, *Strong* type system. If you know Standard ML, OCaml, Haskell, Elm, or Scala, then you'll already be familiar with the feel of Coalton. Coalton doesn't aim to be an independent language from Common Lisp, but instead to augment it. In fact, Coalton is a language embedded *inside of* Lisp, so Coalton can use Lisp's existing compiler, REPL, and debugger. We want the freedom and agility of dynamic, interactive, and incremental development, with the safety and expressivity of a powerful type system. Normally these are at odds, but we think that—with Coalton—we can have our cake and eat it too.

We believe Coalton will fundamentally change the way we write Common Lisp.

## Isn't Common Lisp Supposed to Be Dynamic?!

Common Lisp is renowned for being a dynamic language; its type system, its featureful object system, its error-handling system (also known as the *condition system*), and its syntactic foundation of S-expressions all contribute to the language's dynamic nature. In Lisp, at *run-time*, it's possible to re-define classes on-the-fly. The very fact that types can be re-defined during program execution seems to indicate that type and language dynamicism is the only way with Lisp.

However, there is a lot of evidence that Lisp benefits from statically declared types. First, Lisp already has a built-in feature for declaring types, `declare`, which can be used to not only improve the correctness of your code by (possibly) installing run-time checks, but also to drastically increase performance. Second, Lisp implementations like CMUCL and SBCL have rich support for type inference and static type checking. Most SBCL users would positively attest to the benefits of SBCL's type checker. As such, it seems reasonable that there's plenty of room to have benefits of dynamicism and staticism in the same language.

Dynamicism, at the type level and otherwise, is part of Lisp's DNA, and so we believe it's futile to attempt to add any sort of type system on top of ordinary Common Lisp that tries to strong-arm its own built-in system. If we are correct in this belief, this means that the usual approach to "gradual typing" simply isn't practical with modern Lisp codebases.

Our approach is to have a small, easy-to-understand language that can live *within* Common Lisp, that can be type checked using advanced techniques, that doesn't need wholesale adoption, and that can easily interoperate with the rest of the Common Lisp program. It shouldn't be difficult or computationally inefficient to make use of this language within Lisp, or Lisp within this language.

This is what Coalton aims to be.

## What Can Coalton Do?

Coalton doesn't innovate on programming language theory or type systems. Even though it's quite tricky to implement, the technology behind Coalton has been understood for more than 25 years. What we do find innovative about Coalton, however, is the unlikely and generally seamless coexistence of a dynamically typed language and a statically typed one. In the default development mode, we can redefine functions at the REPL as we go, just as we do in Common Lisp. In fact, a Coalton function like

```lisp
(coalton-toplevel
  (define (stutter x)
    (str:concat x x)))
```

does essentially the same thing as the following Common Lisp function on strings:

```lisp
(cl:defun lisp-stutter (x)
  (cl:concatenate 'cl:string x x))
```

Coalton compiles `stutter` to Lisp *within the ordinary compilation process for Common Lisp*. We can call both functions from the very same REPL:

```
COALTON-INTRO> (coalton (stutter "ha"))
"haha"
COALTON-INTRO> (lisp-stutter "ha")
"haha"
```

That's right. *No additional tools are needed.* Using Coalton is as ordinary as using any other Lisp library:

1. Add `#:coalton` to your ASDF dependencies,
2. Create a package and `:use` the packages `#:coalton` and `#:coalton-prelude` (but *not* `#:cl`),
3. Add whatever convenient standard library nicknames you want, and
4. Write Coalton definitions inside of `(coalton-toplevel ...)` and expressions inside of `(coalton ...)`.

From here, you can compile and load the file like any other Lisp file. That's truly all there is to it.

Let's walk through some of Coalton's headline features.

### Headline #1: Coalton's Type System

In terms of its type system, Coalton's closest cousin is Haskell. Coalton's compiler isn't as advanced as the state-of-the-art Glasgow Haskell Compiler, but Coalton does have the following features:

- Parametric polymorphism and type variables:

  ```lisp
  (coalton-toplevel

    (declare my-compose ((:b -> :c) * (:a -> :b) -> (:a -> :c)))
    (define (my-compose f g)
      (fn (x) (f (g x))))

    ;; Note: #:coalton/list contains its own length function
    (declare my-length (List :t -> UFix))
    (define (my-length l)
      (match l
        ((Nil)       0)
        ((Cons _ xs) (1+ (my-length xs))))))
  ```

  Here, the keywords `:a`, `:b`, `:c`, and `:t` are type variables.

- Algebraic data types[^gadts], with or without type parameters:

  ```lisp
  (coalton-toplevel
    (define-type Expr
      (Val Integer)
      (Add Expr Expr)
      (Mul Expr Expr))

    (define-type (BinaryTree :a)
      (Node :a (BinaryTree :a) (BinaryTree :a))
      Leaf))
  ```

- Type classes (both single- and multi-parameter):

  ```lisp
  (coalton-toplevel
    ;; Define a new type class "Evaluable"
    (define-class (Evaluable :s)
      (eval (:s -> Integer)))

    ;; Let Expr participate in the Evaluable type class.
    (define-instance (Evaluable Expr)
      (define (eval e)
        (match e
          ((Val i)     i)
          ((Add e1 e2) (+ (eval e1) (eval e2)))
          ((Mul e1 e2) (* (eval e1) (eval e2))))))

    ;; Num is a built-in type class.
    (declare line (Num :t => :t * :t * :t -> :t))
    (define (line slope y-intercept x)
      (+ y-intercept (* slope x))))
  ```

  Here's our `eval` in action:

  ```
  COALTON-INTRO> (coalton (eval (Add (Val 1) (Mul (Val 2) (Val 3)))))
  7
  ```

- Higher-kinded types:

  ```lisp
  (coalton-toplevel

    ;; Note: Coalton features its own built-in Functor class
    (define-class (MyFunctor :F)
      (map1 ((:a -> :b) * (:F :a) -> (:F :b))))

    (define-instance (MyFunctor BinaryTree)
      (define (map1 f tree)
        (match tree
          ((Node v t1 t2) (Node (f v) (map1 f t1) (map1 f t2)))
          ((Leaf) Leaf)))))
  ```

  Here `:F` stands for a type constructor. For instance, give `BinaryTree` the type `Integer` and you get the type `(BinaryTree Integer)`.

- Type inference:

  ```lisp
  (coalton-toplevel
    (define (f x y z)
      (if (< x y)
          (+ x z)
          (+ y z))))
  ```

  ```
  COALTON-INTRO> (coalton (type-of f))
  ∀ :A. (NUM :A) (ORD :A) ⇒ :A * :A * :A → :A
  ```

  We've been writing out the types of functions with `declare`, but here Coalton figured out on its own that all three arguments have the same type, that we can compare them, and that we can add them.

All of these constructs are well-known in the functional programming community. Some languages refer to these concepts by different names. For instance, a type class closely resembles a trait in Rust, and Scala programmers can express an algebraic data type with a sealed trait and a family of case classes.

### Headline #2: Macros

Yes, Coalton has macros. You write them in Common Lisp. Use `define-expression-macro` for a macro that expands into a Coalton expression, and `define-toplevel-macro` for one that expands into definitions. For example, `pipe` is an expression macro: `(pipe "ha" stutter str:length)` expands to `(str:length (stutter "ha"))`.

Why are macros intended to be written in Common Lisp and not Coalton? We think it's a pragmatic choice; Lisp is already great at manipulating S-expressions, and Coalton is not. However, since (spoiler alert) Coalton and Lisp can freely interop, you can implement your macro logic in Coalton if you want.

### Headline #3: Coalton-Lisp Interop

*Interop is discussed in more detail in [Coalton-Lisp Interoperation](/manual/topics/lisp-interop/).*

We describe the Coalton-Lisp interop in the following way: the *Coalton-calls-Lisp bridge* and the *Lisp-calls-Coalton bridge*.

The Coalton-calls-Lisp bridge is pretty simple. Coalton has a special operator called `lisp` that allows arbitrary Lisp code to be embedded into Coalton. A lot of Coalton's standard library is written this way. For instance, here's a simplified version of `str:concat`, under a new name so we can try it in `coalton-intro`:

```lisp
(coalton-toplevel
  (declare my-concat (String * String -> String))
  (define (my-concat str1 str2)
    (lisp (-> String) (str1 str2)
      (cl:concatenate 'cl:string str1 str2))))
```

`(str1 str2)` makes those two variables available to the Lisp code. With `(-> String)` we're promising Coalton that the Lisp code returns a string. Coalton doesn't type-check the Lisp code for us.

Coalton types can be linked to Lisp types by declaring `(repr :native <cl-type>)` before a `define-type` with no constructors:

```lisp
(coalton-toplevel

  (repr :native cl:hash-table)
  (define-type StringMap))
```

As a result, `StringMap` objects are represented by Common Lisp hash tables. It's up to us to make sure that the keys and values are strings. Let's use `lisp` to define the operations:

```lisp
(coalton-toplevel

  (declare make-table (UFix -> StringMap))
  (define (make-table size)
    (lisp (-> StringMap) (size)
      (cl:make-hash-table :test 'cl:equal
                          :size size)))

  (declare table-set! (StringMap * String * String -> Void))
  (define (table-set! tbl k v)
    (lisp (-> Void) (tbl k v)
      (cl:setf (cl:gethash k tbl) v)))

  (declare table-get (StringMap * String -> Optional String))
  (define (table-get tbl k)
    (lisp (-> (Optional String)) (tbl k)
      (cl:multiple-value-bind (val foundp) (cl:gethash k tbl)
        (cl:if foundp (Some val) None)))))
```

Here's our `StringMap` at the REPL:

```
COALTON-INTRO> (coalton
                 (let ((table (make-table 2)))
                   (table-set! table "hello" "world")
                   (show (table-get table "hello"))))
(Some "world")
```

Here we use the second value of `cl:gethash` to distinguish a missing key (`None`) from a successful lookup (`Some`).

For a dynamic, free-wheeling Lisp type, `(repr :native cl:t)` will allow objects of any Lisp type.

```lisp
(coalton-toplevel

  (repr :native cl:t)
  (define-type AnyLispObject))
```

The Lisp-calls-Coalton bridge is just as easy with the `coalton` operator. Remember that we defined `fib` in `coalton-user`, before switching packages. We can call it from Lisp and have Coalton check the call:

```
COALTON-INTRO> (coalton (coalton-user::fib 10))
55
COALTON-INTRO> (coalton (coalton-user::fib 10.0))
error: Type mismatch
  --> repl:1:28
   |
 1 |  (coalton (coalton-user::fib 10.0))
   |                              ^^^^ Expected type 'Integer' but got 'F32'
```

As it happens, `stutter`, `hello`, and `fib` are also ordinary Lisp functions! We can call them directly, without the `coalton` operator:

```
COALTON-INTRO> (coalton-user::hello "world")
Hello, world
COALTON-INTRO> (coalton-user::fib 30)
832040
```

Note that Coalton will _not_ type-check these direct calls for you. It's up to you to pass values of the right types.

### Headline #4: Functional Programming Conveniences

Because a functional style of programming is expected with Coalton, several features are offered to make this experience nicer.

**Applicative Order:** Unlike Haskell, Coalton is strict. It evaluates the arguments to a function before calling it.

**Immutable Data Structures:** The standard library contains Clojure-style advanced immutable data structures, such as `Seq` (relaxed radix balanced trees implementing immutable vectors) and `HashMap` (hash array mapped tries implementing immutable maps).

**Side Effects Allowed:** We've already seen `table-set!` modify a hash table in place. The standard library also provides mutable data structures, such as `Cell`, `Vector`, and `HashTable`.

**Single Namespace:** Coalton only has a single function/value namespace. Some Lispers might call this a "Lisp-1". There is no need for `#'` or the like within Coalton.

**Fixed Arity and Currying:** Unlike Haskell, Coalton is not curried. We can still curry a function explicitly with `fn`:

```lisp
(coalton-toplevel
  (define (sum3 a b c)
    (+ a (+ b c)))

  (define (curried-sum3 a)
    (fn (b)
      (fn (c)
        (sum3 a b c)))))
```

Or, using `ƒ` as shorthand for `fn`:

```lisp
(coalton-toplevel
  (define curried-sum3 ƒa.ƒb.ƒc.(sum3 a b c)))
```

With `sum3`, we supply all three arguments at once. With `curried-sum3`, we supply them one at a time:

```
COALTON-INTRO> (coalton (sum3 1 2 3))
6
COALTON-INTRO> (coalton (((curried-sum3 1) 2) 3))
6
```

Both expressions give us `6`, but `(sum3 1)` is an error, whereas `(curried-sum3 1)` is a perfectly good function.

**Pattern Matching:** We've already seen `match` at work in `eval`. The `_` in `(Cons _ xs)` in `my-length` is a wildcard: we don't need to know what's in the list to count its elements.

### Headline #5: Monads, If You Want Them

Monads and monad transformers are implemented in the standard library. Coalton also has its own version of Haskell's `do` notation.

Here's a little REPL example to compute the difference between the maximal and minimal element of a list:

```lisp
(coalton-toplevel
  (declare list-width (List Integer -> Optional Integer))
  (define (list-width l)
    (do (max <- (list:maximum l))
        (min <- (list:minimum l))
      (pure (- max min)))))
```

```
COALTON-INTRO> (coalton (show (list-width [1 5 2])))
(Some 4)
COALTON-INTRO> (coalton (show (list-width [])))
None
```

The function `list-width` is using the fact that `Optional` (called `Maybe` in Haskell) implements the `Monad` type class. An empty list has no maximum, so the first binding produces `None` and the rest of the `do` block is skipped. We use `show` so we can see the `Some` and `None` constructors at the Lisp REPL.

While Coalton has monads, they're not as necessary as in a language like Haskell, since Coalton is not a purely functional language.

## Does Coalton Really Work?

Coalton is used in production in the areas of quantum computing and defense.

As a sort of realistic programming stress test of Coalton, we implemented [*Typing Haskell in Haskell*](https://github.com/coalton-lang/coalton/tree/main/examples/thih) by Mark P. Jones in Coalton, and it was a no-nonsense, straightforward translation.

With that said, Coalton is software that's under continued development, and we expect it to stabilize over time.  There are bugs to squash and features to implement. From a UX perspective, there's a *lot* of ironing out that needs to be done. Nonetheless, it's good enough now to actually use it for real projects.

If you're interested in checking out Coalton, head on over to the [GitHub](https://github.com/coalton-lang/coalton)! We both welcome and look forward to your bug submissions and pull requests to help Coalton improve! Anything helps!

## Why Go Through All This Trouble?

Developing compilers for quantum computers is hard. When we started, there was precious little guidance on how to do it. It's a rapidly evolving field of research, but simultaneously the field demands practical results for use on real quantum computers that exist today. Trying to make development of complex programs for quantum computers easier was the initial motivation for Coalton.

More specifically, one of the state-of-the-art optimizing quantum compilers is an open-source program called [QUILC](https://github.com/quil-lang/quilc) with a companion quantum computer simulator called the [Quantum Virtual Machine](https://github.com/quil-lang/qvm). When we first wrote this post, the two programs together contained around 50,000 lines of sophisticated, mathematical, data structure–heavy Common Lisp code. And that excludes the plethora of first-party dependencies.

Common Lisp is a *fantastic* language for developing these programs; it's fast, stable, extremely flexible, and the developer experience is unmatched. But, both new and seasoned developers sometimes get tripped up and tangled in the web of complex data structures, and inadvertently introduce type errors that the relatively comprehensive test suite doesn't catch. In addition, such developers heavily rely on documentation strings ("docstrings") in order to discover what the probable inputs and outputs of the functions are, and those docstrings sometimes go stale.

Coalton's aim is to allow us to reap the benefits of Common Lisp, and not have to rewrite 50,000 lines of tricky code in order to realize some of the benefits offered by statically typed functional programming languages.

Despite still being in development, Coalton has already demonstrated success in implementing advanced new features in QUILC, including whole-program quantum circuit optimization and [number-theoretic discrete compilation](/20220906-quantum-compiler/).


## Acknowledgements

This work was supported in part by [HRL Laboratories' quantum computing group](https://quantum.hrl.com/). Coalton was originally started as an open-source project by Robert Smith in 2018, and was renovated by Elias Lawson-Fox and Cole Scott during their 2021 summer internship at HRL. Development took off from there with contributions from a variety of individuals in both commercial and open-source domains.

The work was inspired by many great projects and people that preceded it. In no particular order:

* Simon Peyton Jones, Mark P. Jones, Phil Wadler, Paul Hudak
* Luis Damas, Roger Hindley, Robin Milner, [HOL88](https://github.com/theoremprover-museum/HOL88), and the LCF theorem prover
* The [Glasgow Haskell Compiler](https://www.haskell.org/ghc/)
* [Yale Haskell](https://github.com/haskell-lisp/yale-haskell), a 30-year-old Haskell implementation in Common Lisp
* The [Standard ML of New Jersey](https://www.smlnj.org/)
* [MLTon](http://mlton.org/) (from which Coalton, neé CLTon, got its name)
* [ACL2](https://www.cs.utexas.edu/users/moore/acl2/)
* [Typed Racket](https://docs.racket-lang.org/ts-guide/index.html), which is an approach to add a more serious and gradual type system to a Lisp
* [Alexis King](https://twitter.com/lexi_lambda) and [Hackett](https://lexi-lambda.github.io/hackett/), a programmer and project which succeeded in bringing advanced features of Haskell to Racket
* [Stephen Diehl](https://twitter.com/smdiehl), who provided many invaluable references
* [Elm](https://elm-lang.org/)

Coalton has benefited from discussions, bug reports, and use by many members of the open-source community.

[^gadts]: We also have GADTs!

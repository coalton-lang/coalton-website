# Mine screenshots

`capture.cjs` runs Mine's Windows core with the desktop app's terminal and fonts in headless Edge. It captures six PNGs without photographing your desktop. Hugo doesn't use this directory.

## Try the Mandelbrot example

In Mine, open `mandelbrot\mandelbrot.asd` with **Project > Open Project**, then choose **Project > Beam Project**. Press Ctrl+R and enter these forms in the Coalton REPL:

```lisp
(in-package #:mandelbrot)
(main)
```

Use a terminal at least 90 columns wide to see the set and the 50x zoom side by side.

## Regenerate the screenshots

On Windows, use Node.js 24, Microsoft Edge, and either `mine.exe` from a `mine-core` [release](https://github.com/coalton-lang/coalton/releases) or `mine-core.exe` from the desktop app.

In a [Coalton checkout](https://github.com/coalton-lang/coalton) at the matching tag, run `make -C mine mine-app-deps mine-app-fonts` in a shell with GNU Make and `unzip` to populate `mine\mine-app\dist`.

From this directory, adjust the paths and run:

```powershell
npm ci
node .\capture.cjs C:\mine\mine.exe C:\src\coalton\mine\mine-app\dist X:\MineDemo
```

Use a **new directory** outside the checkout for the last argument. Keep the path short and free of personal information: it appears in the Build dialog. Review the PNGs in `X:\MineDemo\screenshots` before copying them to `content\mine`; the script never replaces the site's images.

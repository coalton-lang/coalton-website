(asdf:defsystem "mandelbrot"
  :defsystem-depends-on ("coalton-asdf")
  :depends-on ("coalton")
  :pathname "src/"
  :serial t
  :components ((:ct-file "main")))

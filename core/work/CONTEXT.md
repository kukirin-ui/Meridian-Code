# Work

Core runs the family's long work, so closing an app never kills it.

- Kind: service · state: built · after: kernel/json, bus/ports, core/settings, engine/router, engine/residency-manager,
  engine/fit, hardware/system, hardware/profiles, phone/termux-jobs

An app on screen starts WorkService (action com.meridian.core.WORK, permission com.meridian.permission.CORE). Each job's
progress and answer are one entry on the app's tlm.work port (WorkRecord). Kinds:

- http: a page, an https service, or a model job; for a job the router (engine/router) picks the server, holds another
  app's job while Chat's server is busy (Allow / Deny on the phone), starts a server that is down (engine/residency: its
  Fit from the port's own preset and model file, PortFit, read in Termux at that moment) and moves a chain job on when a
  server fails. The owner's internet switches (core/settings, prm.suite) are checked before anything leaves the phone.
- shell: through Core's helper (phone/elevation, Elev). termux: RUN_COMMAND with its answer (TermuxDone), or streamed
  back while it runs over a one-time local socket with the job's token (TermuxStream), stopped by cancel. wake: start one
  server. phone: the phone readings (PhoneReader, hardware/system PhoneTlm: Core is the one reader; names and CPU
  features once). lease: an app's task lease (Leases). watch: Gaming's game profiles (GameWatch, hardware/profiles
  GamePosture; its battery guard reads Core's own phone reading).
- Topology: the servers and jobs from the files the app carries (ports/PORT/conf, engine/router/conf/jobs.json).
- Front: the app on screen (one place). AppWake: Core opens the app a cmd message is for (WakeCmd's rules).
- Hooks: what other parts of Core add (the pulse, a Termux answer for the part that started it, a paired Core's model).

Plain Java, tested: WorkRecord, TermuxStream (with a real shell and socket), WakeCmd (its old tests).
src/android (compiled with Core's app): the service, the receivers and the parts above.

From Clean-Meridian's Core work/: WorkService (split into these classes), Elev, Wake (AppWake), WakeCmd, TermuxDone,
GateAction. Changes: ModelGate and ModelRoles are engine/router now; the wake's memory rule is engine/fit's Fit for the
port (the old 1.2 x file rule is gone, see engine/residency-manager); Mind.netAllowed is core/settings; the game watch's
battery temperature and the front app are no longer read a second time.

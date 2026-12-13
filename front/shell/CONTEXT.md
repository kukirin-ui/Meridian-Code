

src/android: Web (window.MeridianWeb, Custom Tab; its NavGuard.allowOpen is now Links.allowOpen) and PickActivity (the import picker), moved from the old shared Java.

## Core's job records (Watch and the Deck)

Neither starts a Core job of its own. The Watch (web/meridian-watch.js) wraps MeridianPhone.startJob and
MeridianWork.start so that every Termux job any page starts, through MeridianJobs or the phone's own bridge, shows in
its small Termux window; it only adds the window and passes the call on unchanged. It reads tlm.work.<app> to show
how a job ended. The Deck (web/meridian-deck.js) reads tlm.work.<app> for every app to show the family's running work.
Starting a job and waiting for its answer is MeridianJobs' (phone/termux-jobs).

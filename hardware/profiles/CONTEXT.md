# Profiles (Gaming's posture)

What Gaming's helper changes for one game, on top of the profile Core applied, and how it is put back.

- Kind: converter · state: built (moved) · after: engine/router (its old test checks that a game's pause makes other jobs wait: the old ModelGate, now engine/router's Router)
- GamePosture.java: moved unchanged from Clean-Meridian (apps/core/.../work/GamePosture.java, 3.0.00) with its JVM test:
  dnd, gameMode, fps, downscale, refresh, models (keep / efficient / pause / full; 8083 and 8087 never touched), effMask,
  guard (battery °C past which the screen is capped at 60 Hz); restoreCmd, zenArg, the Termux watcher and termuxLeave.

Decision (Master principle): Keep, Move. Still in Clean-Meridian and to come here with their Android parts when Core's
app shell is built: profilesLoad, profilesSave, profilesStatus, profilesWatch, profilesOpenPerm (Core's bridge).
Open: the models posture names 8087 and 8083 as NullCloud's; in the new roster 8083 is the GPU build's port (to change
when Gaming's posture is joined to the router, not here by guess).

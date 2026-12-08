# Device actions

what Android and Termux give: device actions.

- Kind: service · state: planned · after: -

src/android DeviceBridge: clip, haptic, hideKeyboard, from the old shell's smali. Not carried over: keepAwake,
requestBiometricSignature, showKeyboard (no page calls them).

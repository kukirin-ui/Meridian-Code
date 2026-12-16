# Device actions

what Android and Termux give: device actions.

- Kind: service · state: built · after: -

src/android DeviceBridge: clip, haptic (short tap / done / failed), hideKeyboard and showKeyboard. It contains only Android UI actions called by the app pages; it does not own process control or Termux execution. The old keepAwake and requestBiometricSignature calls were intentionally not carried over because no page calls them.

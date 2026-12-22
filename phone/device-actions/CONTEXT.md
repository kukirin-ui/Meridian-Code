# Device actions

what Android and Termux give: device actions.

- Kind: service · state: built · after: - · web after: hardware/task-killer, kernel/page, elevation, net-switch

src/android DeviceBridge: clip, haptic (short tap / done / failed), hideKeyboard and showKeyboard. It contains only Android UI actions called by the app pages; it does not own process control or Termux execution. The old keepAwake and requestBiometricSignature calls were intentionally not carried over because no page calls them.

## phone.do (web/meridian-phone-do.js)

The device actions Meridian already has, by name, as one ask for every engine: free memory, this app's internet switch, Wi-Fi,
mobile data, airplane mode, battery saver, open an app or Android's settings, copy. Each runs the way its button runs it
(Core's typed operations, which check the caller and every argument) and is read back; an app that may not do one says which can.

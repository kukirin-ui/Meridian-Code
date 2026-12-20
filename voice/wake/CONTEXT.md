# Wake

Aurora: wake.

- Kind: service · state: built · after: third/sherpa-onnx

## Files

Aurora's wake word: sherpa-onnx's keyword spotter listening for "Aurora" in her capture frames, a tone and a buzz when heard (AuralisWake). Moved from voice/aurora; what it needs from her (the model pack, whether she speaks, where a wake is recorded) she hands in as a Host.

- `src/android/java/com/meridian/core/auralis/AuralisWake.java`

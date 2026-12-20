# Speed predictor

How fast a model will write on this phone before it is loaded, from speeds this phone really showed.

- Kind: converter · state: built · after: gguf-reader, bench-runner, kernel/jscompat, kernel/json · web after: front/chat-kit, kernel/page
  kernel/json (tests)

src/main/java/meridian/engine/speed/Speed.java (the old Chat speed-predict.js, after Magnitude's estimate, Apache 2.0):
bytesPerToken(m, params), cls (a source's words to cpu/gpu/hybrid), current(m, ngl), points(phone) (speed tests,
Auto-tweak, fit tests), figure(backend) (bytes/s, median of each model's newest), predict(m, backend, ngl, phone).

Phone carries what it reads: the chat models (with their speed-test runs), Auto-tweak's last speeds, the fit tests kept,
the models folder, and how a model's size is read (Gguf.paramsOf). engine/fit takes bytesPerToken from here.

golden/golden.js runs speed-predict.js whole and unchanged, with the chat.js functions it calls cut unchanged.

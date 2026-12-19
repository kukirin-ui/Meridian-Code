// duration(seconds) -> "m:ss"
function duration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + s;
}

module.exports = { duration };

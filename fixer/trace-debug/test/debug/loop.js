const { spawn } = require("child_process");
const child = spawn("sleep", ["31337"]);
let n = 0;
function tick() {
  n += 1;
}
setInterval(tick, 20);

const big = Array.from({ length: 1000000 }, (_, i) => i);
const text = "y".repeat(100000);
const loop = { name: "loop" };
loop.self = loop;
function down(n) {
  if (n === 0) {
    const bottom = true;
    return bottom;
  }
  return down(n - 1);
}
down(1000);

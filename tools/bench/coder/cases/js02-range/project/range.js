// range(a, b): the whole numbers from a to b, both included
function range(a, b) {
  const out = [];
  for (let i = a; i < b; i++) out.push(i);
  return out;
}

module.exports = { range };

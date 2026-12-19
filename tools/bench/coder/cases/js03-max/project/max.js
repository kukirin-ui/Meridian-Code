function max(xs) {
  return xs.reduce((a, b) => (b > a ? b : a));
}

module.exports = { max };

const RATES = { DE: 0.19, HR: 0.25, US: 0 };

function rate(country) {
  return RATES[country] ?? 0;
}

// addTax(net, r): net plus tax at rate r (0.19 = 19 %)
function addTax(net, r) {
  return net + r;
}

module.exports = { rate, addTax };

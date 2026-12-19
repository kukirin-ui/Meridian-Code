const { rate, addTax } = require('./tax.js');

function total(net, country) {
  return addTax(net, rate(country));
}

module.exports = { total };

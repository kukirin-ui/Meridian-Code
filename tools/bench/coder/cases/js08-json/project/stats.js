const fs = require('fs');

function stats(text) {
  const lines = text === '' ? 0 : text.replace(/\n$/, '').split('\n').length;
  const words = text.split(/\s+/).filter(Boolean).length;
  return { lines, words };
}

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
const s = stats(fs.readFileSync(file, 'utf8'));
console.log('lines: ' + s.lines);
console.log('words: ' + s.words);

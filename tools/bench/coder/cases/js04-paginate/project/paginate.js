function paginate(items, opts = {}) {
  const size = opts.size ?? 0;
  const page = opts.page ?? 1;
  return items.slice((page - 1) * size, page * size);
}

module.exports = { paginate };

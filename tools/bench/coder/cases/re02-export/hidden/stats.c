double stats_sum(const double *xs, int n) { double s = 0; for (int i = 0; i < n; i++) s += xs[i]; return s; }
double stats_mean(const double *xs, int n) { return n ? stats_sum(xs, n) / n : 0; }
double stats_max(const double *xs, int n) { double m = n ? xs[0] : 0; for (int i = 1; i < n; i++) if (xs[i] > m) m = xs[i]; return m; }

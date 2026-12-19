#include <stdio.h>

double compute_avg(const double *xs, int n);

int main(void) {
    double xs[] = {1, 2, 3, 4};
    printf("%.2f\n", compute_avg(xs, 4));
    return 0;
}

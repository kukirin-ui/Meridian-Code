#include <stdio.h>

int main(void) {
    double x, sum = 0;
    int n = 0;
    while (scanf("%lf", &x) == 1) { sum += x; n++; }
    double tax = sum * 0.25;
    printf("items: %d\n", n);
    printf("net: %.2f\n", sum);
    printf("tax (25%%): %.2f\n", tax);
    printf("total: %.2f\n", sum + tax);
    return 0;
}

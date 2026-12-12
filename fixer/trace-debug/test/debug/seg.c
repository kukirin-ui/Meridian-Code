#include <stdio.h>
int deref(int *p) {
    int v = 7;
    return *p + v;
}
int main(void) {
    printf("before\n");
    fflush(stdout);
    return deref(0);
}

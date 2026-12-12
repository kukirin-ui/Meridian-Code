#include <string.h>
struct node { int value; struct node *next; };
int big[100000];
int down(int n) {
    char text[4096];
    struct node a, b;
    memset(text, 'y', sizeof text - 1);
    text[sizeof text - 1] = 0;
    a.value = 1; b.value = 2; a.next = &b; b.next = &a;
    if (n == 0) {
        int bottom = 1;
        return bottom + a.next->value + text[0];
    }
    return down(n - 1) + a.value;
}
int main(void) {
    return down(1000) > 0 ? 0 : 1;
}

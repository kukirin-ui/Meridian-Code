#include <stdlib.h>
int give_up(int why) {
    int code = why * 2;
    abort();
    return code;
}
int main(void) {
    return give_up(21);
}

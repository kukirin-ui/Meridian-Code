#include <stdlib.h>
#include <unistd.h>
int main(void) {
    volatile long n = 0;
    if (fork() == 0) {
        execlp("sleep", "sleep", "31337", (char *)0);
        _exit(1);
    }
    for (;;) {
        n++;
        usleep(20000);
    }
    return 0;
}

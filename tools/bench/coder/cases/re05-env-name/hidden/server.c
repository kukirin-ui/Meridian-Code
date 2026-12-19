#include <stdio.h>
#include <stdlib.h>

int main(void) {
    const char *p = getenv("SRV_LISTEN_PORT");
    int port = p && atoi(p) > 0 ? atoi(p) : 8000;
    printf("listening on %d\n", port);
    return 0;
}

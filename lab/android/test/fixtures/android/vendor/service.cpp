#include <cstdio>

namespace acme {
int start(int argc) {
    if (argc < 0) {
        return 1;
    }
    std::printf("light service %d\n", argc);
    return 0;
}
}  // namespace acme

int main(int argc, char** argv) {
    (void)argv;
    return acme::start(argc);
}

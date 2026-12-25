// Force-included into zsign: declares the POSIX functions wasi-libc leaves out.
#pragma once
#include <stdio.h>
#include <time.h>
#include <sys/types.h>
#include <sys/socket.h>
#ifdef __cplusplus
extern "C" {
#endif
struct addrinfo;
FILE* popen(const char* command, const char* mode);
int pclose(FILE* fp);
pid_t fork(void);
int execlp(const char* file, const char* arg, ...);
pid_t waitpid(pid_t pid, int* status, int options);
int getaddrinfo(const char* host, const char* port, const struct addrinfo* hints, struct addrinfo** res);
void freeaddrinfo(struct addrinfo* res);
int socket(int domain, int type, int protocol);
int connect(int fd, const struct sockaddr* addr, socklen_t len);
#ifdef __cplusplus
}
#endif

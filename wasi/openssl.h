// Force-included into OpenSSL: route its getrandom() system call to WASI's random_get.
#pragma once
#ifndef __ASSEMBLER__
#include <unistd.h>
#include <errno.h>
#define __NR_getrandom 1
static inline long zsign_getrandom(unsigned char* buf, size_t len)
{
	for (size_t done = 0; done < len; done += 256) {
		size_t n = len - done < 256 ? len - done : 256;
		if (0 != getentropy(buf + done, n)) return -1;
	}
	return (long)len;
}
#define syscall(nr, buf, len, flags) zsign_getrandom((unsigned char*)(buf), (len))
#endif

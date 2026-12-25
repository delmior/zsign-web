#include "compat.h"
#include <errno.h>
#include <stdlib.h>
#include <unistd.h>
#include <sys/mman.h>

// mmap: a private copy of the file. munmap writes it back, which is when zsign's
// changes become visible. zsign closes the descriptor right after mmap and WASI has no
// dup(), so close() (wrapped by the linker) leaves mapped descriptors open until munmap.
typedef struct Mapping {
	struct Mapping* next;
	char* base;
	size_t len;
	off_t offset;
	int fd; // -1 for read-only mappings
	int closed; // close(fd) was called while mapped
} Mapping;
static Mapping* s_mappings;

int __real_close(int fd);
int __wrap_close(int fd)
{
	for (Mapping* m = s_mappings; NULL != m; m = m->next) {
		if (m->fd == fd && !m->closed) {
			m->closed = 1;
			return 0;
		}
	}
	return __real_close(fd);
}

void* mmap(void* addr, size_t len, int prot, int flags, int fd, off_t offset)
{
	(void)addr;
	(void)flags;
	if (0 == len) {
		errno = EINVAL;
		return MAP_FAILED;
	}
	Mapping* m = (Mapping*)calloc(1, sizeof(Mapping));
	char* base = (char*)aligned_alloc(16, (len + 15) & ~(size_t)15);
	if (NULL == m || NULL == base) {
		errno = ENOMEM;
		goto fail;
	}
	size_t done = 0;
	while (done < len) {
		ssize_t n = pread(fd, base + done, len - done, offset + (off_t)done);
		if (n < 0) {
			goto fail;
		}
		if (0 == n) {
			break;
		}
		done += (size_t)n;
	}
	for (; done < len; done++) {
		base[done] = 0;
	}
	m->fd = (prot & PROT_WRITE) ? fd : -1;
	m->base = base;
	m->len = len;
	m->offset = offset;
	m->next = s_mappings;
	s_mappings = m;
	return base;
fail:
	free(base);
	free(m);
	return MAP_FAILED;
}

int munmap(void* addr, size_t len)
{
	for (Mapping** pp = &s_mappings; NULL != *pp; pp = &(*pp)->next) {
		Mapping* m = *pp;
		if (m->base != addr) {
			continue;
		}
		if (m->len != len) {
			break;
		}
		int ret = 0;
		if (m->fd >= 0) {
			for (size_t done = 0; done < len;) {
				ssize_t n = pwrite(m->fd, m->base + done, len - done, m->offset + (off_t)done);
				if (n <= 0) {
					ret = -1;
					break;
				}
				done += (size_t)n;
			}
			if (m->closed && 0 != __real_close(m->fd)) {
				ret = -1;
			}
		}
		*pp = m->next;
		free(m->base);
		free(m);
		return ret;
	}
	errno = EINVAL;
	return -1;
}

// No processes and no outgoing sockets in WASI preview 1: --install and OCSP report an error.
static int unsupported(void)
{
	errno = ENOSYS;
	return -1;
}
FILE* popen(const char* command, const char* mode) { (void)command; (void)mode; unsupported(); return NULL; }
int pclose(FILE* fp) { (void)fp; return unsupported(); }
pid_t fork(void) { return unsupported(); }
int execlp(const char* file, const char* arg, ...) { (void)file; (void)arg; return unsupported(); }
pid_t waitpid(pid_t pid, int* status, int options) { (void)pid; (void)status; (void)options; return unsupported(); }
int getaddrinfo(const char* host, const char* port, const struct addrinfo* hints, struct addrinfo** res) { (void)host; (void)port; (void)hints; (void)res; return unsupported(); }
void freeaddrinfo(struct addrinfo* res) { (void)res; }
int socket(int domain, int type, int protocol) { (void)domain; (void)type; (void)protocol; return unsupported(); }
int connect(int fd, const struct sockaddr* addr, socklen_t len) { (void)fd; (void)addr; (void)len; return unsupported(); }

// WASI programs start in "/"; continue in the directory the host was started from.
__attribute__((constructor)) static void enter_cwd(void)
{
	const char* pwd = getenv("PWD");
	if (NULL != pwd) {
		chdir(pwd);
	}
}

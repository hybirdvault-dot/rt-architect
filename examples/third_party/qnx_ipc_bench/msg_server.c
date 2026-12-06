/*
 * msg_server.c — THIRD-PARTY QNX example, instrumented.
 *
 * Upstream (code we did NOT write):
 *   https://github.com/ApratimPhadke/QNX-IPC-Benchmark-Message-Passing-Demo
 *   MIT License, files msg_server.c / msg_client.c at repo root.
 *   Verbatim original: ./original/msg_server.c
 *
 * CHANGE CONTRACT: the ONLY edits are #include "rtarch_ipc.h" and the
 * rtarch_* logging calls marked "RTARCH INSTRUMENTATION".  The QNX IPC
 * logic (name_attach / MsgReceive / MsgReply) is byte-for-byte upstream.
 * See ../ATTRIBUTION.md for the line count.
 */
#include <stdio.h>
#include <string.h>
#include <sys/neutrino.h>
#include <sys/dispatch.h>

/* RTARCH INSTRUMENTATION */
#include "rtarch_ipc.h"

typedef struct {
    char text[64];
} message_t;

/* RTARCH INSTRUMENTATION: monotonic per-process message counter */
static int g_seq = 0;

int main() {

    /* RTARCH INSTRUMENTATION */
    rtarch_init("ipc_server");

    name_attach_t *attach;
    attach = name_attach(NULL, "ipc_server", 0);

    if (attach == NULL) {
        perror("name_attach failed");
        return 1;
    }

    printf("Server is ready and waiting\n");
    fflush(stdout);

    message_t msg;
    int rcvid;

    while (1) {
        rcvid = MsgReceive(attach->chid, &msg, sizeof(msg), NULL);

        /* RTARCH INSTRUMENTATION */
        rtarch_log_recv(0, (uint32_t)g_seq, getpid(), "ipc_client", getpid(), "ipc_server", "LOG_REQ", 10);

        printf("Server received: %s\n", msg.text);
        fflush(stdout);

        /* RTARCH INSTRUMENTATION */
        rtarch_log_reply(0, (uint32_t)g_seq, getpid(), "ipc_client", getpid(), "ipc_server", "LOG_REQ", 10);
        g_seq++;

        MsgReply(rcvid, 0, "OK", 3);
    }

    return 0;
}

/*
 * msg_client.c — THIRD-PARTY QNX example, instrumented.
 *
 * Upstream (code we did NOT write):
 *   https://github.com/ApratimPhadke/QNX-IPC-Benchmark-Message-Passing-Demo
 *   MIT License, file msg_client.c at repo root.
 *   Verbatim original: ./original/msg_client.c
 *
 * CHANGE CONTRACT: the ONLY edits are #include "rtarch_ipc.h" and the
 * rtarch_* logging calls marked "RTARCH INSTRUMENTATION".  The QNX IPC
 * logic (name_open / MsgSend / name_close) is byte-for-byte upstream.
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

/* RTARCH INSTRUMENTATION */
static int g_seq = 0;

int main() {

    /* RTARCH INSTRUMENTATION */
    rtarch_init("ipc_client");

    int coid;
    coid = name_open("ipc_server", 0);

    if (coid == -1) {
        perror("name_open failed");
        return 1;
    }

    message_t msg;
    strcpy(msg.text, "Hello from client");

    char reply[64];
    int status;

    /* RTARCH INSTRUMENTATION */
    rtarch_log_send(0, (uint32_t)g_seq, getpid(), "ipc_client", getpid(), "ipc_server", "LOG_REQ", 10);

    status = MsgSend(coid, &msg, sizeof(msg), reply, sizeof(reply));

    /* RTARCH INSTRUMENTATION */
    g_seq++;

    if (status == -1) {
        perror("MsgSend failed");
        return 1;
    }

    printf("Client got reply: %s\n", reply);
    fflush(stdout);

    name_close(coid);
    return 0;
}

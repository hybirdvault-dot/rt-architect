/*
 * tier1_main.c — driver for the THIRD-PARTY QNX example.
 *
 * Not part of the upstream sample.  It exists because the Linux shim's
 * name_attach/name_open registry is in-process (same as the main sim), so the
 * upstream server and client must run as threads in one process here.
 *
 * On real QNX this driver is unnecessary: you build msg_server and
 * msg_client as two separate binaries and run them as two processes — the
 * upstream files are unchanged in their IPC logic, so both work.
 */
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <pthread.h>

extern int msg_server_entry(int argc, char **argv);
extern int msg_client_entry(int argc, char **argv);
extern void sim_flush_log(void);

typedef void *(*thread_fn)(void *);

static void *run_server(void *arg)
{
    (void)arg;
    return (void *)(long)msg_server_entry(0, NULL);
}

static void *run_client(void *arg)
{
    long n = (long)arg;
    char name[32];
    char *argv[] = { name, NULL };
    snprintf(name, sizeof(name), "client_%ld", n);
    return (void *)(long)msg_client_entry(1, argv);
}

int main(int argc, char **argv)
{
    int clients = (argc > 1) ? atoi(argv[1]) : 3;
    pthread_t server, *workers;
    int i;

    workers = calloc((size_t)clients, sizeof(*workers));

    pthread_create(&server, NULL, (thread_fn)run_server, NULL);
    usleep(150 * 1000); /* let name_attach complete first */

    for (i = 0; i < clients; i++)
        pthread_create(&workers[i], NULL, (thread_fn)run_client, (void *)(long)i);

    for (i = 0; i < clients; i++)
        pthread_join(workers[i], NULL);

    /* Server runs forever upstream; this is harness-only so the sim exits. */
    printf("tier1: %d client request(s) completed\n", clients);
    fflush(stdout);
    sim_flush_log();
    free(workers);
    return 0;
}

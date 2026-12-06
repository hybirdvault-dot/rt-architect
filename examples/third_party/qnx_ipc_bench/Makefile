# Build the THIRD-PARTY QNX example against the RTArchitect Linux shim.
#
# The upstream sources' IPC logic is unchanged; only rtarch_ipc.h logging
# was added.  The same two files compile as native QNX binaries with qcc.

CC      := gcc
SIMDIR  := ../../../target/linux_sim
CFLAGS  := -Wall -Wextra -O2 -D_GNU_SOURCE -DRTARCH_SIM \
           -I$(SIMDIR)/include -I../../../target/qnx8_demo/include
LDFLAGS := -lpthread -lrt

BIN := tier1_ipc

all: $(BIN)

$(BIN): shim.o tier1_main.o msg_server.o msg_client.o
	$(CC) $(CFLAGS) -o $@ $^ $(LDFLAGS)

shim.o: $(SIMDIR)/shim.c
	$(CC) $(CFLAGS) -c -o $@ $<

tier1_main.o: tier1_main.c
	$(CC) $(CFLAGS) -c -o $@ $<

# Upstream mains are renamed so tier1_main.c can drive them as threads.
msg_server.o: msg_server.c ../../../target/qnx8_demo/include/rtarch_ipc.h
	$(CC) $(CFLAGS) -Dmain=msg_server_entry -c -o $@ msg_server.c

msg_client.o: msg_client.c ../../../target/qnx8_demo/include/rtarch_ipc.h
	$(CC) $(CFLAGS) -Dmain=msg_client_entry -c -o $@ msg_client.c

clean:
	rm -f $(BIN) *.o

.PHONY: all clean

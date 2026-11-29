# Why doesn't QNX priority inheritance already fix this?

Short answer: **priority inheritance is a mutex protocol, and the flaw here is not a
lock.** It cannot preempt a handler that is already running.

## What priority inheritance actually does

QNX priority inheritance is opt-in per mutex, via
`pthread_mutexattr_setprotocol(&attr, PTHREAD_PRIO_INHERIT)`. When a high-priority
thread blocks on a mutex held by a low-priority thread, the **holder** is temporarily
boosted to the waiter's priority so it can finish and release the lock. It protects
against *lock-induced* inversion: "I can't make progress because you hold my lock."

Two things it does not do:

1. **It does not preempt running work.** If a low-priority request is already being
   processed — the handler is mid-`delay(8)`, no lock involved — boosting anyone's
   priority does not stop that 8 ms from elapsing. A brake command that arrives during
   those 8 ms still waits.
2. **It does not reorder a message.** It is a lock protocol, not a scheduling policy.

## What QNX message passing already gives you

`MsgReceive` queues waiters **by sender priority**, so among *waiting* senders the
highest priority is served first. That is why the flaw is not queue ordering: the brake
command is not stuck behind another *waiting* message, it is stuck behind a message that
has already been **dequeued and is being processed**.

```
t=0    telemetry (prio 10) arrives → dequeued → handler starts 8 ms work
t=1ms  brake command (prio 30) arrives → queues (highest priority, nothing ahead)
t=9ms  handler finishes → brake command finally dequeued
       → the brake command waited 8 ms for work it never contended with
```

## Why the fix is a thread/channel split, not inheritance

The flawed controller is one thread doing serial work, so "already being processed" is a
real state that blocks the critical path. The fixed controller gives the fast path its
own thread and its own channel, so the brake command is never behind the slow handler —
no protocol can preempt the old design because the old design has one execution point.

This is also why `SPOF-001` correctly survives the "fix": two threads in one process is
not redundancy. The real redundancy fix is a second *process*, and the tool clears
`SPOF-001` only then.

## How to verify on the target

```
pidin -p brake_controller args          # show the service
pidin -p brake_controller pri           # show thread priorities
```

The instrumented run logs `prio=` on every event (25 sensor / 30 brake / 10 telemetry
and diagnostics), so the priority classes are visible in the capture itself. On the real
QEMU target the fixed brake path shows p95 processing 0.352 ms against a 5 ms deadline;
the flawed path shows 10.185 ms — the 8 ms of non-preemptable work, measured.

## Bottom line

Priority inheritance is the right tool for lock-induced inversion. RTArchitect's flaw is
*serial execution* inversion, which inheritance cannot touch — and the tool's job is to
say which one you have, with the numbers that prove it.

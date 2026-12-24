package meridian.bus.ports;

import java.util.Objects;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * The last answer to a question asked at every drawing of a page: given at once, read again in the background when it is older
 * than freshMs, and told on when it changed. The page never waits for whoever has to answer. null until it was read once.
 */
public final class Kept<T> {
    private final long freshMs; private final Executor back; private final LongSupplier clock;
    private final AtomicBoolean reading = new AtomicBoolean();
    private volatile T value; private volatile long at = Long.MIN_VALUE;

    public Kept(long freshMs, Executor back, LongSupplier clock) { this.freshMs = freshMs; this.back = back; this.clock = clock; }

    public T now(Supplier<T> read, Consumer<T> changed) {
        long n = clock.getAsLong();
        if ((at == Long.MIN_VALUE || n - at >= freshMs) && reading.compareAndSet(false, true)) {
            try {
                back.execute(() -> {
                    try { T old = value, v = read.get(); value = v; at = clock.getAsLong(); if (!Objects.equals(old, v)) changed.accept(v); }
                    finally { reading.set(false); }
                });
            } catch (RuntimeException full) { reading.set(false); }
        }
        return value;
    }
}

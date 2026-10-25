package com.example.planet_server.dedicated;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/** Keeps one lock per active key, including waiters, without retaining historical keys. */
final class KeyedLocks<K> {
    private final ConcurrentHashMap<K, Entry> entries = new ConcurrentHashMap<>();
    private static final class Entry {
        final ReentrantLock lock = new ReentrantLock();
        int users;
    }

    Lease acquire(K key) {
        Entry entry = entries.compute(key, (ignored, current) -> {
            Entry next = current == null ? new Entry() : current;
            next.users++;
            return next;
        });
        entry.lock.lock();
        return new Lease(key, entry);
    }

    final class Lease implements AutoCloseable {
        private final K key;
        private final Entry entry;
        private boolean closed;
        private Lease(K key, Entry entry) { this.key = key; this.entry = entry; }
        @Override public void close() {
            if (closed) return;
            closed = true;
            entry.lock.unlock();
            entries.compute(key, (ignored, current) -> --current.users == 0 ? null : current);
        }
    }
}

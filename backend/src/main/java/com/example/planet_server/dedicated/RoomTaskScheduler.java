package com.example.planet_server.dedicated;

import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

// room당 대기 작업 한 개와 전체 대기 상한으로 tick 중첩·밀린 tick 연속 실행 방지
final class RoomTaskScheduler implements AutoCloseable {
	private final Set<String> pending = ConcurrentHashMap.newKeySet();
	private final ThreadPoolExecutor executor;
	private final Object completion = new Object();

	RoomTaskScheduler(int workers, int capacity) {
		executor = new ThreadPoolExecutor(workers, workers, 0, TimeUnit.MILLISECONDS,
				new ArrayBlockingQueue<>(capacity));
	}

	boolean execute(String room, Runnable work) {
		if (!pending.add(room)) return false;
		try {
			executor.execute(() -> {
				try { work.run(); }
				finally { synchronized (completion) { pending.remove(room); completion.notifyAll(); } }
			});
			return true;
		} catch (RejectedExecutionException rejected) {
			pending.remove(room);
			return false;
		}
	}

	int queued() { return executor.getQueue().size(); }
	boolean awaitIdle(long timeoutMillis) throws InterruptedException {
		long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMillis);
		synchronized (completion) {
			while (!pending.isEmpty()) {
				long remaining = deadline - System.nanoTime();
				if (remaining <= 0) return false;
				TimeUnit.NANOSECONDS.timedWait(completion, remaining);
			}
			return true;
		}
	}

	@Override public void close() {
		executor.shutdownNow();
		synchronized (completion) { pending.clear(); completion.notifyAll(); }
	}
}

package com.example.planet_server.dedicated;

import java.util.function.Supplier;

import org.slf4j.Logger;

/** 세션 입장 요청 한 건의 락 대기·소유권 검사·RTDB 저장·첫 동기화 소요 시간 누적 */
final class SessionEntryTiming {
	private static final ThreadLocal<SessionEntryTiming> CURRENT = new ThreadLocal<>();

	private final long requestedAt;
	private final long lockedAt = System.nanoTime();
	private long verifyLeaseNanos;
	private int verifyLeaseCount;
	private long storeNanos;
	private int storeCount;
	private long initialSyncNanos;

	private SessionEntryTiming(long requestedAt) {
		this.requestedAt = requestedAt;
	}

	/** 세션 작업 락을 얻은 직후 호출. requestedAt은 락 대기 전 System.nanoTime() */
	static SessionEntryTiming begin(long requestedAt) {
		SessionEntryTiming timing = new SessionEntryTiming(requestedAt);
		CURRENT.set(timing);
		return timing;
	}

	static void verifyLease(Runnable operation) {
		long startedAt = System.nanoTime();
		try {
			operation.run();
		} finally {
			SessionEntryTiming timing = CURRENT.get();
			if (timing != null) {
				timing.verifyLeaseNanos += System.nanoTime() - startedAt;
				timing.verifyLeaseCount++;
			}
		}
	}

	static <T> T store(Supplier<T> operation) {
		long startedAt = System.nanoTime();
		try {
			return operation.get();
		} finally {
			SessionEntryTiming timing = CURRENT.get();
			if (timing != null) {
				timing.storeNanos += System.nanoTime() - startedAt;
				timing.storeCount++;
			}
		}
	}

	static void initialSync(Runnable operation) {
		long startedAt = System.nanoTime();
		try {
			operation.run();
		} finally {
			SessionEntryTiming timing = CURRENT.get();
			if (timing != null) timing.initialSyncNanos += System.nanoTime() - startedAt;
		}
	}

	void finish(Logger log, String operation, String playerId) {
		CURRENT.remove();
		log.info("Session entry timing: operation={} playerId={} totalMs={} lockWaitMs={} verifyLeaseMs={} verifyLeaseCount={} storeMs={} storeCount={} initialSyncMs={}",
				operation, playerId, millis(System.nanoTime() - requestedAt), millis(lockedAt - requestedAt),
				millis(verifyLeaseNanos), verifyLeaseCount, millis(storeNanos), storeCount, millis(initialSyncNanos));
	}

	private static String millis(long nanos) {
		return String.format("%.1f", nanos / 1_000_000.0);
	}
}

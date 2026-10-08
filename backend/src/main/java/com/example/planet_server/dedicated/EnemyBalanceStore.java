package com.example.planet_server.dedicated;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.api.core.ApiFuture;
import com.google.api.core.ApiFutureCallback;
import com.google.api.core.ApiFutures;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.ListenerRegistration;
import com.google.common.util.concurrent.MoreExecutors;
import com.google.firebase.cloud.FirestoreClient;

/**
 * Live Ember balance. Watches Firestore {@code gameBalance/ember} so a console edit applies to the
 * running server without a restart, and saves edits made from the debug Leva panel back to the same
 * document. Invalid documents are rejected and the last good balance stays.
 */
@Component
public class EnemyBalanceStore implements InitializingBean, DisposableBean {
	static final String COLLECTION = "gameBalance";
	static final String DOCUMENT = "ember";
	private static final Logger log = LoggerFactory.getLogger(EnemyBalanceStore.class);

	private final FirebaseAdminProvider firebase;
	private final boolean enabled;
	private final List<Consumer<EnemyBalance>> listeners = new CopyOnWriteArrayList<>();
	private volatile EnemyBalance current = EnemyBalance.DEFAULT;
	private volatile DocumentReference document;
	private ListenerRegistration registration;

	public EnemyBalanceStore(FirebaseAdminProvider firebase,
			@Value("${app.balance.firestore-enabled:true}") boolean enabled) {
		this.firebase = firebase;
		this.enabled = enabled;
	}

	public EnemyBalance current() { return current; }

	/** Called with every balance that actually changes, from the console or from the Leva panel. */
	public void onChange(Consumer<EnemyBalance> listener) { listeners.add(listener); }

	@Override
	public void afterPropertiesSet() {
		if (!enabled) return;
		try {
			firebase.getAuth(); // initializes the shared FirebaseApp
			DocumentReference reference = FirestoreClient.getFirestore().collection(COLLECTION).document(DOCUMENT);
			registration = reference.addSnapshotListener((snapshot, error) -> {
				if (error != null) {
					log.warn("Balance listener failed; keeping the current balance", error);
					return;
				}
				apply(snapshot != null && snapshot.exists() ? snapshot.getData() : null);
			});
			document = reference;
		} catch (RuntimeException error) {
			log.warn("Balance store unavailable; using built-in defaults", error);
		}
	}

	/** Returns false and keeps the previous balance when the document is invalid. */
	boolean apply(Map<String, Object> document) {
		try {
			replace(EnemyBalance.fromDocument(document));
			return true;
		} catch (IllegalArgumentException | ClassCastException error) {
			log.warn("Rejected Ember balance document: {}", error.getMessage());
			return false;
		}
	}

	/**
	 * Applies an edit immediately and persists it, so other servers and restarts keep it.
	 * A null section resets to defaults by deleting the document.
	 *
	 * @throws IllegalArgumentException when the section is invalid; nothing changes in that case
	 */
	public EnemyBalance save(Map<String, Object> enemySection) {
		EnemyBalance next = enemySection == null ? EnemyBalance.DEFAULT : EnemyBalance.fromDocument(Map.of("enemy", enemySection));
		replace(next);
		DocumentReference target = document;
		if (target != null) {
			ApiFuture<?> write = enemySection == null ? target.delete() : target.set(next.toDocument());
			ApiFutures.addCallback(write, new ApiFutureCallback<Object>() {
				@Override public void onFailure(Throwable error) {
					log.warn("Saving the Ember balance failed; it stays applied until this server restarts", error);
				}
				@Override public void onSuccess(Object ignored) {}
			}, MoreExecutors.directExecutor());
		}
		return next;
	}

	private synchronized void replace(EnemyBalance next) {
		if (next.equals(current)) return;
		current = next;
		log.info("Applied Ember balance {}", next);
		listeners.forEach(listener -> listener.accept(next));
	}

	@Override
	public void destroy() {
		if (registration != null) registration.remove();
	}
}

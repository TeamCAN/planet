package com.example.planet_server.firebase;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseError;

class FirebaseDatabaseConnectionMonitorTest {
	@Test void initialOfflineSnapshotDoesNotPreventFirstHandshake() {
		var monitor = new FirebaseDatabaseConnectionMonitor("test.firebaseio.com");
		monitor.onDataChange(snapshot(false));
		assertThatCode(monitor::requireConnected).doesNotThrowAnyException();
		monitor.onDataChange(snapshot(true));
		assertThatCode(monitor::requireConnected).doesNotThrowAnyException();
	}

	@Test void observedDisconnectBlocksNewWorkAndReconnectAllowsItAgain() {
		var monitor = new FirebaseDatabaseConnectionMonitor("test.firebaseio.com");
		monitor.onDataChange(snapshot(true));
		for (int i = 0; i < 3; i++) {
			monitor.onDataChange(snapshot(false));
			monitor.onDataChange(snapshot(false));
			assertThatThrownBy(monitor::requireConnected).isInstanceOf(IllegalStateException.class)
					.hasMessageContaining("disconnected");
			monitor.onDataChange(snapshot(true));
			assertThatCode(monitor::requireConnected).doesNotThrowAnyException();
		}
	}

	@Test void cancelledObserverCannotSilentlyAllowOperations() {
		var monitor = new FirebaseDatabaseConnectionMonitor("test.firebaseio.com");
		monitor.onCancelled(DatabaseError.fromCode(DatabaseError.PERMISSION_DENIED));
		assertThatThrownBy(monitor::requireConnected).isInstanceOf(IllegalStateException.class);
	}

	private static DataSnapshot snapshot(boolean connected) {
		var snapshot = mock(DataSnapshot.class);
		when(snapshot.getValue(Boolean.class)).thenReturn(connected);
		return snapshot;
	}
}

package com.example.planet_server.user;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.example.planet_server.auth.AuthApiException;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.firebase.auth.UserRecord;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.cloud.FirestoreClient;

@Service
public class UserProfileService {

	private final FirebaseAdminProvider firebaseAdminProvider;

	public UserProfileService(FirebaseAdminProvider firebaseAdminProvider) {
		this.firebaseAdminProvider = firebaseAdminProvider;
	}

	public void initializeProfile(UserRecord user) {
		long now = System.currentTimeMillis();
		try {
			DocumentSnapshot snapshot = users().document(user.getUid()).get().get();
			if (snapshot.exists()) {
				users().document(user.getUid()).update("lastLoginAt", now).get();
				return;
			}

			Map<String, Object> profile = new HashMap<>();
			profile.put("uid", user.getUid());
			profile.put("email", valueOrEmpty(user.getEmail()));
			profile.put("displayName", valueOrEmpty(user.getDisplayName()));
			profile.put("lastEntryNickname", "");
			profile.put("photoURL", valueOrEmpty(user.getPhotoUrl()));
			profile.put("createdAt", now);
			profile.put("lastLoginAt", now);
			users().document(user.getUid()).set(profile).get();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	public void initializeProfile(String uid) {
		try {
			initializeProfile(firebaseAdminProvider.getAuth().getUser(uid));
		} catch (FirebaseAuthException error) {
			throw new AuthApiException(HttpStatus.UNAUTHORIZED, "Unable to load authenticated user.");
		}
	}

	public UserProfile getProfile(String uid) {
		try {
			DocumentSnapshot snapshot = users().document(uid).get().get();
			return snapshot.exists() ? fromDocument(snapshot) : null;
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	public UserProfile updateProfile(String uid, UpdateProfileRequest request) {
		Map<String, Object> updates = new HashMap<>();
		if (request.displayName() != null) {
			updates.put("displayName", request.displayName());
		}
		if (request.photoURL() != null) {
			updates.put("photoURL", request.photoURL());
		}
		if (request.lastEntryNickname() != null) {
			updates.put("lastEntryNickname", request.lastEntryNickname());
		}
		if (!updates.isEmpty()) {
			update(uid, updates);
		}
		return getProfile(uid);
	}

	public void removeProfile(String uid) {
		try {
			var userRef = users().document(uid);
			var db = userRef.getFirestore();
			db.batch().delete(userRef).delete(db.collection("settings").document(uid)).commit().get();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	public UserProfile searchByEmail(String email) {
		List<UserProfile> profiles = query("email", email);
		return profiles.isEmpty() ? null : profiles.get(0);
	}

	public List<UserProfile> searchByDisplayName(String displayName) {
		return query("displayName", displayName);
	}

	private List<UserProfile> query(String field, String value) {
		try {
			List<QueryDocumentSnapshot> documents = users().whereEqualTo(field, value).get().get().getDocuments();
			List<UserProfile> profiles = new ArrayList<>();
			for (DocumentSnapshot document : documents) {
				profiles.add(fromDocument(document));
			}
			return profiles;
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	private void update(String uid, Map<String, Object> updates) {
		try {
			users().document(uid).update(updates).get();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	private com.google.cloud.firestore.CollectionReference users() {
		firebaseAdminProvider.getAuth();
		Firestore firestore = FirestoreClient.getFirestore();
		return firestore.collection("users");
	}

	private UserProfile fromDocument(DocumentSnapshot document) {
		return new UserProfile(
				valueOrEmpty(document.getString("uid")),
				valueOrEmpty(document.getString("email")),
				valueOrEmpty(document.getString("displayName")),
				valueOrEmpty(document.getString("lastEntryNickname")),
				valueOrEmpty(document.getString("photoURL")),
				longValue(document, "createdAt"),
				longValue(document, "lastLoginAt"));
	}

	private long longValue(DocumentSnapshot document, String field) {
		Long value = document.getLong(field);
		return value == null ? 0L : value;
	}

	private String valueOrEmpty(String value) {
		return value == null ? "" : value;
	}

	private AuthApiException unavailable(Exception error) {
		return new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to access user profiles.");
	}
}

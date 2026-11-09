package com.example.planet_server.admin;

import java.security.Principal;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.example.planet_server.auth.AdminAccounts;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.firebase.cloud.FirestoreClient;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

@RestController
@RequestMapping("/api")
public class ModerationController {
	private final FirebaseAdminProvider firebase;
	private final AdminAccounts admins;

	public ModerationController(FirebaseAdminProvider firebase, AdminAccounts admins) {
		this.firebase = firebase;
		this.admins = admins;
	}

	@PostMapping("/reports")
	@ResponseStatus(HttpStatus.CREATED)
	Map<String, String> report(Principal principal, @Valid @RequestBody ReportRequest request) throws Exception {
		if (principal.getName().equals(request.targetUid())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot report yourself.");
		var db = db();
		var target = db.collection("users").document(request.targetUid()).get().get();
		if (!target.exists()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Reported player was not found.");
		var reports = db.collection("reports");
		var existing = reports.whereEqualTo("reporterUid", principal.getName()).whereEqualTo("targetUid", request.targetUid()).whereEqualTo("status", "pending").get().get();
		if (!existing.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "You already have a pending report for this player.");
		String id = java.util.UUID.randomUUID().toString();
		reports.document(id).set(Map.of("id", id, "reporterUid", principal.getName(), "targetUid", request.targetUid(), "targetName", request.targetName().trim(), "reason", request.reason(), "details", request.details() == null ? "" : request.details().trim(), "status", "pending", "createdAt", System.currentTimeMillis())).get();
		return Map.of("id", id);
	}

	@GetMapping("/admin/users")
	List<Map<String, Object>> users(Principal principal, @RequestParam(defaultValue = "") String q) throws Exception {
		requireAdmin(principal);
		String query = q.trim().toLowerCase();
		var docs = db().collection("users").limit(200).get().get().getDocuments();
		return docs.stream().map(this::userRow).filter(row -> query.isEmpty() || contains(row, query)).toList();
	}

	@GetMapping("/admin/reports")
	List<Map<String, Object>> reports(Principal principal) throws Exception {
		requireAdmin(principal);
		var docs = db().collection("reports").whereEqualTo("status", "pending").get().get().getDocuments();
		return docs.stream().map(DocumentSnapshot::getData).toList();
	}

	@PostMapping("/admin/users/{uid}/ban")
	Map<String, Object> ban(Principal principal, @PathVariable String uid, @Valid @RequestBody BanRequest request) throws Exception {
		requireAdmin(principal);
		if (admins.roleFor(uid).equals("admin")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Administrators cannot be banned.");
		long now = System.currentTimeMillis();
		Long expiresAt = request.durationHours() == null ? null : now + request.durationHours() * 3_600_000L;
		Map<String, Object> status = Map.of("banned", true, "permanent", expiresAt == null, "reason", request.reason().trim(), "bannedBy", principal.getName(), "bannedAt", now, "expiresAt", expiresAt == null ? 0L : expiresAt);
		db().collection("users").document(uid).update("moderation", status).get();
		db().collection("moderation_logs").document(java.util.UUID.randomUUID().toString()).set(Map.of("targetUid", uid, "adminUid", principal.getName(), "action", "ban", "reason", request.reason().trim(), "durationHours", request.durationHours() == null ? 0 : request.durationHours(), "createdAt", now)).get();
		return status;
	}

	@PostMapping("/admin/users/{uid}/unban")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void unban(Principal principal, @PathVariable String uid, @RequestBody(required = false) Map<String, String> body) throws Exception {
		requireAdmin(principal);
		db().collection("users").document(uid).update("moderation", Map.of("banned", false)).get();
		db().collection("moderation_logs").document(java.util.UUID.randomUUID().toString()).set(Map.of("targetUid", uid, "adminUid", principal.getName(), "action", "unban", "reason", body == null ? "" : body.getOrDefault("reason", ""), "createdAt", System.currentTimeMillis())).get();
	}

	@PatchMapping("/admin/reports/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void resolveReport(Principal principal, @PathVariable String id, @Valid @RequestBody ResolveReportRequest request) throws Exception {
		requireAdmin(principal);
		db().collection("reports").document(id).update(Map.of("status", request.status(), "reviewedBy", principal.getName(), "reviewedAt", System.currentTimeMillis(), "resolution", request.resolution() == null ? "" : request.resolution())).get();
	}

	@GetMapping("/users/me/moderation")
	Map<String, Object> myModeration(Principal principal) throws Exception {
		var snapshot = db().collection("users").document(principal.getName()).get().get();
		if (!snapshot.exists() || !(snapshot.get("moderation") instanceof Map<?, ?> moderation)) return Map.of("banned", false);
		Object expires = moderation.get("expiresAt");
		if (Boolean.TRUE.equals(moderation.get("banned")) && expires instanceof Number number && number.longValue() > 0 && number.longValue() <= System.currentTimeMillis()) {
			db().collection("users").document(principal.getName()).update("moderation", Map.of("banned", false)).get();
			return Map.of("banned", false);
		}
		return new java.util.HashMap<>((Map<String, Object>) moderation);
	}

	@GetMapping("/admin/moderation-logs")
	List<Map<String, Object>> logs(Principal principal) throws Exception {
		requireAdmin(principal);
		return db().collection("moderation_logs").limit(100).get().get().getDocuments().stream().map(DocumentSnapshot::getData).toList();
	}

	private Map<String, Object> userRow(DocumentSnapshot doc) {
		var data = new java.util.HashMap<String, Object>(doc.getData());
		data.put("uid", doc.getId());
		Object moderation = data.get("moderation");
		if (moderation instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get("banned")) && map.get("expiresAt") instanceof Number exp && exp.longValue() > 0 && exp.longValue() <= System.currentTimeMillis()) {
			data.put("moderation", Map.of("banned", false));
		}
		return data;
	}
	private boolean contains(Map<String, Object> row, String query) { return String.valueOf(row.getOrDefault("uid", "")).toLowerCase().contains(query) || String.valueOf(row.getOrDefault("displayName", "")).toLowerCase().contains(query) || String.valueOf(row.getOrDefault("email", "")).toLowerCase().contains(query); }
	private Firestore db() { firebase.getAuth(); return FirestoreClient.getFirestore(); }
	private void requireAdmin(Principal principal) { if (!admins.useAdmin() || !"admin".equals(admins.roleFor(principal.getName()))) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrator access required."); }
	public record ReportRequest(@NotBlank String targetUid, @NotBlank String targetName, @NotBlank String reason, String details) {}
	public record BanRequest(@NotBlank String reason, @NotNull Long durationHours) {}
	public record ResolveReportRequest(@NotBlank String status, String resolution) { public ResolveReportRequest { if (!List.of("resolved", "dismissed").contains(status)) throw new IllegalArgumentException("Invalid report status."); } }
}

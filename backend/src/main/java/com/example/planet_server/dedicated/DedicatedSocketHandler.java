package com.example.planet_server.dedicated;

import java.util.Map;
import java.util.Set;
import java.util.HashSet;
import java.util.UUID;
import java.util.ArrayList;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.ArrayDeque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Autowired;

import com.corundumstudio.socketio.SocketIOClient;
import com.corundumstudio.socketio.SocketIOServer;
import com.example.planet_server.auth.AdminAccounts;
import com.example.planet_server.dedicated.DedicatedClientRegistry.ClientState;
import com.example.planet_server.dedicated.dto.DedicatedCreateSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedJoinSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.example.planet_server.dedicated.dto.DedicatedSessionView;
import com.example.planet_server.dedicated.rtdb.ServerLockLostException;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.google.firebase.auth.FirebaseAuthException;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

@Component
public class DedicatedSocketHandler {
	private static final Logger log = LoggerFactory.getLogger(DedicatedSocketHandler.class);
	private static final long WORLD_STATE_INTERVAL_MS = 50;
	private static final long RECONNECT_GRACE_MS = 10_000;
	private static final int SNOW_SNAPSHOT_PART_CHARS = 48 * 1024;
	private static final int SNOW_SNAPSHOTS_PER_TICK = 2;

	private final ObjectMapper mapper = new ObjectMapper();
	private final KeyedLocks<String> playerOperations = new KeyedLocks<>();
	private final KeyedLocks<String> roomLocks = new KeyedLocks<>();
	private final ActivityLeases activityLeases;
	private final boolean parallelRoomTicks;
	private final SocketIOServer server;
	private final FirebaseAdminProvider firebase;
	private final DedicatedClientRegistry clients;
	private final DedicatedSessionRegistry sessions;
	private final DedicatedRoomRuntime runtime;
	private final SessionColorSlots colorSlots = new SessionColorSlots();
	private final ScheduledExecutorService broadcaster = Executors.newSingleThreadScheduledExecutor();
	private final RoomTaskScheduler roomTasks = new RoomTaskScheduler(Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors())), 128);
	private final Map<String, ClientState> pendingDepartures = new ConcurrentHashMap<>();
	private final Map<String, ScheduledFuture<?>> pendingDepartureTasks = new ConcurrentHashMap<>();
	private final Map<UUID, Set<Integer>> snowSubscriptions = new ConcurrentHashMap<>();
	private final Map<UUID, List<DedicatedNetworkMessage>> pendingSnowDeltas = new ConcurrentHashMap<>();
	private final Map<UUID, LinkedHashSet<Integer>> pendingSnowSnapshots = new ConcurrentHashMap<>();
	private final Map<UUID, ArrayDeque<Map<String, Object>>> pendingSnowSnapshotParts = new ConcurrentHashMap<>();

	@Autowired
	public DedicatedSocketHandler(SocketIOServer server, FirebaseAdminProvider firebase, DedicatedClientRegistry clients,
			DedicatedSessionRegistry sessions, DedicatedRoomRuntime runtime) {
		this(server, firebase, clients, sessions, runtime, new ActivityLeases());
	}

	DedicatedSocketHandler(SocketIOServer server, FirebaseAdminProvider firebase, DedicatedClientRegistry clients,
			DedicatedSessionRegistry sessions, DedicatedRoomRuntime runtime, ActivityLeases activityLeases) {
		this(server, firebase, clients, sessions, runtime, activityLeases, Boolean.parseBoolean(System.getProperty("planet.runtime.parallelRooms", "true")));
	}

	DedicatedSocketHandler(SocketIOServer server, FirebaseAdminProvider firebase, DedicatedClientRegistry clients,
			DedicatedSessionRegistry sessions, DedicatedRoomRuntime runtime, ActivityLeases activityLeases, boolean parallelRoomTicks) {
		this.server = server;
		this.firebase = firebase;
		this.clients = clients;
		this.sessions = sessions;
		this.runtime = runtime;
		this.activityLeases = activityLeases;
		this.parallelRoomTicks = parallelRoomTicks;
	}

	private EnemyBalanceStore balance;
	private AdminAccounts admins;

	@Autowired(required = false)
	void useBalanceEditing(EnemyBalanceStore balance, AdminAccounts admins) {
		this.balance = balance;
		this.admins = admins;
	}

	@PostConstruct
	void register() {
		if (balance != null) registerBalanceEditing();
		server.addConnectListener(this::connect);
		server.addDisconnectListener(this::disconnect);
		server.addEventListener(DedicatedSocketEvents.SESSION_LIST, Object.class, (client, ignored, ack) -> sendSessionList(client));
		server.addEventListener(DedicatedSocketEvents.SESSION_CREATE, DedicatedCreateSessionPayload.class, (client, payload, ack) -> create(client, payload));
		server.addEventListener(DedicatedSocketEvents.SESSION_JOIN, DedicatedJoinSessionPayload.class, (client, payload, ack) -> join(client, payload));
		server.addEventListener(DedicatedSocketEvents.SESSION_AUTO_JOIN, JsonNode.class, (client, payload, ack) -> autoJoin(client, payload));
		server.addEventListener(DedicatedSocketEvents.SESSION_LEAVE, Object.class, (client, ignored, ack) -> leave(client));
		server.addEventListener(DedicatedSocketEvents.SYNC_INITIAL_REQUEST, Object.class, (client, ignored, ack) -> sendInitialSync(client));
		server.addEventListener(DedicatedSocketEvents.NETWORK_MESSAGE, DedicatedNetworkMessage.class, (client, message, ack) -> message(client, message));
		server.addEventListener(DedicatedSocketEvents.ACTIVITY_PROBE, JsonNode.class, (client, payload, ack) -> {
            withClientRoom(client, () -> {
				ClientState state = clients.get(client).orElse(null);
				if (state == null || state.sessionId() == null || payload == null || !ack.isAckRequested()
						|| !runtime.generation(state.sessionId()).equals(payload.path("generation").asText())) return;
				ack.sendAckData(Map.of("generation", runtime.generation(state.sessionId()),
						"activityLease", activityLeases.issue(client.getSessionId())));
            });
		});
		server.addEventListener(DedicatedSocketEvents.SNOW_SUBSCRIBE, JsonNode.class, (client, payload, ack) -> subscribeSnow(client, payload));
		// Fixed delay, not fixed rate: after a stall (GC, slow tick) the next tick waits a full
		// interval instead of firing the missed ticks back to back as one burst of packets.
		broadcaster.scheduleWithFixedDelay(
				this::flushWorldStates,
				WORLD_STATE_INTERVAL_MS,
				WORLD_STATE_INTERVAL_MS,
				TimeUnit.MILLISECONDS);
	}

	private void connect(SocketIOClient client) {
			String token = authToken(client);
			try {
				if (token == null || token.isBlank()) throw new IllegalArgumentException();
				String uid = firebase.getAuth().verifyIdToken(token).getUid();
                try (var playerScope = playerOperations.acquire(uid)) {
				if (!String.valueOf(SnowWorldState.ALGORITHM_VERSION).equals(
						client.getHandshakeData().getSingleUrlParam("snowProtocolVersion"))
						|| !String.valueOf(ActivityLeases.PROTOCOL_VERSION).equals(
						client.getHandshakeData().getSingleUrlParam("activityProtocolVersion"))) {
					error(client, "PROTOCOL_MISMATCH", "Please update the client and reconnect.");
					client.disconnect();
					return;
				}
				ClientState previous = clients.socketIdOf(uid).filter(id -> !id.equals(client.getSessionId())).flatMap(id -> {
					SocketIOClient old = server.getClient(id);
					var removed = clients.removeSocket(id);
					if (old != null) old.disconnect();
					return removed;
				}).orElseGet(() -> takePendingDeparture(uid));
				clients.authenticate(client, uid).map(server::getClient).filter(java.util.Objects::nonNull).ifPresent(SocketIOClient::disconnect);
				restoreSession(client, uid, previous,
						"true".equals(client.getHandshakeData().getSingleUrlParam("freshSession")));
				sendSessionList(client);
                }
			} catch (FirebaseAuthException | IllegalArgumentException error) {
				error(client, "UNAUTHORIZED", "Firebase authentication is required.");
				client.disconnect();
			}
	}

	private void create(SocketIOClient client, DedicatedCreateSessionPayload payload) {
		long requestedAt = System.nanoTime();
		try (var playerScope = playerOperations.acquire(playerKey(client))) {
			ClientState state = requireClient(client);
			if (state == null) return;
			SessionEntryTiming timing = SessionEntryTiming.begin(requestedAt);
			try {
				leaveCurrentSession(client, state);
				enterSession(client, state.playerId(), sessions.create(state.playerId(), payload), payload == null ? null : payload.requestId());
			} catch (DedicatedSessionException error) {
				error(client, error.getCode(), error.getMessage(), payload == null ? null : payload.requestId());
			} catch (ServerLockLostException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage(), payload == null ? null : payload.requestId());
			} catch (IllegalStateException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage(), payload == null ? null : payload.requestId());
			} finally {
				timing.finish(log, "create", state.playerId());
			}
		}
	}

	private void join(SocketIOClient client, DedicatedJoinSessionPayload payload) {
		long requestedAt = System.nanoTime();
		try (var playerScope = playerOperations.acquire(playerKey(client))) {
			ClientState state = requireClient(client);
			if (state == null) return;
			if (payload == null || payload.sessionId() == null || payload.sessionId().isBlank()) {
				error(client, "INVALID_PAYLOAD", "sessionId is required.");
				return;
			}
			SessionEntryTiming timing = SessionEntryTiming.begin(requestedAt);
			try {
				if (payload.sessionId().equals(state.sessionId())) {
					enterSession(client, state.playerId(), sessions.join(state.playerId(), state.sessionId(), payload.invitePassword(), payload.planet()), payload.requestId());
					return;
				}
				leaveCurrentSession(client, state);
				enterSession(client, state.playerId(), sessions.join(state.playerId(), payload.sessionId(), payload.invitePassword(), payload.planet()), payload.requestId());
			} catch (DedicatedSessionException error) {
				error(client, error.getCode(), error.getMessage(), payload == null ? null : payload.requestId());
			} catch (ServerLockLostException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage(), payload == null ? null : payload.requestId());
			} catch (IllegalStateException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage(), payload == null ? null : payload.requestId());
			} finally {
				timing.finish(log, "join", state.playerId());
			}
		}
	}

	private void autoJoin(SocketIOClient client, JsonNode payload) {
		long requestedAt = System.nanoTime();
		try (var playerScope = playerOperations.acquire(playerKey(client))) {
			ClientState state = requireClient(client);
			if (state == null) return;
			SessionEntryTiming timing = SessionEntryTiming.begin(requestedAt);
			try {
				String planet = DedicatedSessionRegistry.normalizePlanet(payload == null ? null : payload.path("planet").asText(null));
                if (state.sessionId() != null && planet.equals(sessions.planetOf(state.sessionId()))) {
                    enterSession(client, state.playerId(), sessions.join(state.playerId(), state.sessionId(), null), payload == null ? null : payload.path("requestId").asText(null));
					return;
				}
				leaveCurrentSession(client, state);
				enterSession(client, state.playerId(), sessions.autoJoin(state.playerId(), planet), payload == null ? null : payload.path("requestId").asText(null));
			} catch (DedicatedSessionException error) {
				error(client, error.getCode(), error.getMessage(), payload == null ? null : payload.path("requestId").asText(null));
			} catch (ServerLockLostException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage(), payload == null ? null : payload.path("requestId").asText(null));
			} catch (IllegalStateException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage(), payload == null ? null : payload.path("requestId").asText(null));
			} finally {
				timing.finish(log, "autoJoin", state.playerId());
			}
		}
	}

	private void enterSession(SocketIOClient client, String playerId, DedicatedSessionView session) {
        enterSession(client, playerId, session, null);
    }

    private void enterSession(SocketIOClient client, String playerId, DedicatedSessionView session, String requestId) {
		try (var roomScope = roomLocks.acquire(session.sessionId())) {
			activityLeases.clear(client.getSessionId());
			snowSubscriptions.remove(client.getSessionId());
			pendingSnowDeltas.remove(client.getSessionId());
			pendingSnowSnapshots.remove(client.getSessionId());
			pendingSnowSnapshotParts.remove(client.getSessionId());
			runtime.createRoom(session.sessionId());
			client.joinRoom(session.sessionId());
			clients.join(client, session.sessionId());
			Map<String, Integer> playerColorSlots = colorSlots.sync(session.sessionId(), session.members());
			client.sendEvent(DedicatedSocketEvents.SESSION_JOINED, Map.of(
					"sessionId", session.sessionId(),
					"playerId", playerId,
					"requestId", requestId == null ? "" : requestId,
                    "activityProtocolVersion", ActivityLeases.PROTOCOL_VERSION,
					"generation", runtime.generation(session.sessionId()),
					"session", session,
					"playerColorSlots", playerColorSlots));
			SessionEntryTiming.initialSync(() -> client.sendEvent(DedicatedSocketEvents.SYNC_INITIAL,
					wire(session.sessionId(), runtime.initialSync(session.sessionId()))));
			server.getRoomOperations(session.sessionId()).sendEvent(DedicatedSocketEvents.SESSION_UPDATED,
					Map.of("session", session, "playerColorSlots", playerColorSlots));
		}
		broadcastSessionList();
	}

	private void message(SocketIOClient client, DedicatedNetworkMessage message) {
        withClientRoom(client, () -> messageInRoom(client, message));
    }

    private void messageInRoom(SocketIOClient client, DedicatedNetworkMessage message) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null || state.sessionId() == null) {
			error(client, "NOT_A_MEMBER", "Join a session first.");
			return;
		}
		if (message == null || message.type() == null || message.data() == null || !message.data().isObject()) {
			error(client, "INVALID_PAYLOAD", "Message type and data are required.");
			return;
		}
		if (!isSupportedMessage(message.type())) {
			error(client, "INVALID_PAYLOAD", "Unsupported message type.");
			return;
		}
		if (!runtime.generation(state.sessionId()).equals(message.generation()) || message.generation() == null) {
			error(client, "PROTOCOL_MISMATCH", "Please update the client and reconnect."); return;
		}
		if (isTransientActivity(message.type())
				&& !activityLeases.accepts(client.getSessionId(), message.activityLease())) return;
		if ("transform".equals(message.type())
                && !java.util.Objects.equals(sessions.planetOf(state.sessionId()), message.data().path("scene").asText())) return;
        DedicatedNetworkMessage trusted = sanitize(message, state.playerId());
		if ("snowTrail".equals(message.type())) {
			handleSnowTrail(client, state, trusted);
			return;
		}
		if ("snowImpactHill".equals(message.type())) {
			handleSnowImpactHill(client, state, trusted);
			return;
		}
		if ("playerDeathRequest".equals(message.type())) {
			runtime.requestPlayerDeath(state.sessionId(), state.playerId()); return;
		}
		if ("playerRespawnRequest".equals(message.type())) {
			runtime.requestPlayerRespawn(state.sessionId(), state.playerId()).ifPresent(result ->
				server.getRoomOperations(state.sessionId()).sendEvent(DedicatedSocketEvents.PLAYER_DAMAGE, wire(state.sessionId(), result)));
			return;
		}
		if ("weaponFire".equals(message.type()) && !runtime.applyWeaponFire(state.sessionId(), state.playerId(), trusted.data())) return;
		if ("grenadeThrow".equals(message.type())) {
			boolean thrown = runtime.applyGrenadeThrow(state.sessionId(), state.playerId(), trusted.data());
			// The thrower always hears the server stock back, so a refused or racing throw cannot leave the counts apart.
			runtime.progressionState(state.sessionId(), state.playerId()).ifPresent(progress ->
					client.sendEvent(DedicatedSocketEvents.PROGRESSION_STATE, wire(state.sessionId(), progress)));
			if (!thrown) return;
		}
		if ("grenadeExplode".equals(message.type())) runtime.applyGrenadeExplode(state.sessionId(), state.playerId(), trusted.data());
		if ("weaponHitscanCandidate".equals(message.type())) {
			runtime.applyHitscanCandidate(state.sessionId(), state.playerId(), trusted.data())
					.ifPresent(result -> client.sendEvent(DedicatedSocketEvents.HITSCAN_RESULT, wire(state.sessionId(), result)));
			return;
		}
		if ("snowballImpact".equals(message.type())) {
			JsonNode applied = runtime.applySnowballImpact(state.sessionId(), state.playerId(), trusted.data());
			if (applied != null) server.getRoomOperations(state.sessionId()).sendEvent(
					DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(),
							new DedicatedNetworkMessage("snowballImpact", applied, state.playerId())));
			return;
		}
		if ("itemPickupRequest".equals(message.type())) {
			runtime.applyItemPickupRequest(state.sessionId(), state.playerId(), trusted.data())
					.ifPresent(result -> {
                        client.sendEvent(DedicatedSocketEvents.ITEM_PICKUP_RESULT, wire(state.sessionId(), result));
                        runtime.progressionState(state.sessionId(), state.playerId()).ifPresent(progress ->
                                client.sendEvent(DedicatedSocketEvents.PROGRESSION_STATE, wire(state.sessionId(), progress)));
                    });
			return;
		}
        // Same gate as the balance panel: only development-mode users may grant themselves upgrades.
        if ("progressionDebugGrant".equals(message.type()) && !canEditBalance(state.playerId())) {
            runtime.progressionState(state.sessionId(), state.playerId()).ifPresent(progress ->
                    client.sendEvent(DedicatedSocketEvents.PROGRESSION_STATE, wire(state.sessionId(),
                            new DedicatedRoomRuntime.ProgressionResult(progress.state(), "FORBIDDEN"))));
            return;
        }
        if ("progressionSelectRequest".equals(message.type()) || "progressionSyncRequest".equals(message.type())
                || "activeSkillRequest".equals(message.type()) || "progressionDebugGrant".equals(message.type())) {
            runtime.progressionRequest(state.sessionId(), state.playerId(), message.type(), trusted.data()).ifPresent(result ->
                    client.sendEvent(DedicatedSocketEvents.PROGRESSION_STATE, wire(state.sessionId(), result)));
            return;
        }
		runtime.apply(state.sessionId(), state.playerId(), trusted);
		if ("transform".equals(message.type()) || "snowballSync".equals(message.type())
				|| "weaponHitscanCandidate".equals(message.type())) return;
		if ("chat".equals(message.type()) && "whisper".equals(message.data().path("channel").asText())) {
			String target = message.data().path("targetId").asText();
			server.getRoomOperations(state.sessionId()).getClients().stream()
					.filter(targetClient -> clients.get(targetClient).map(s -> s.playerId().equals(target) || s.playerId().equals(state.playerId())).orElse(false))
					.forEach(targetClient -> targetClient.sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(), trusted)));
			return;
		}
		server.getRoomOperations(state.sessionId()).sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(), trusted));
	}

	private void handleSnowTrail(SocketIOClient client, ClientState state, DedicatedNetworkMessage message) {
		var outcome = runtime.applySnowTrailOutcome(state.sessionId(), state.playerId(), message.data());
		var applied = outcome.applied();
		if (applied == null) {
			var rejected = new DedicatedNetworkMessage("snowTrailRejected",
					mapper.createObjectNode().put("id", message.data().path("id").asText(""))
							.put("reason", outcome.rejectionReason()), state.playerId());
			client.sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(), rejected));
			return;
		}
		var data = mapper.valueToTree(Map.of(
			"id", applied.id(), "from", applied.from(), "to", applied.to(),
			"radius", applied.radius(), "revisions", applied.revisions()));
		var confirmed = new DedicatedNetworkMessage("snowTrailApplied", data, state.playerId());
		client.sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(), confirmed));
		if (applied.duplicate() || applied.revisions().isEmpty()) return;
		for (SocketIOClient recipient : server.getRoomOperations(state.sessionId()).getClients()) {
			if (recipient.getSessionId().equals(client.getSessionId())) continue;
			Set<Integer> interested = snowSubscriptions.get(recipient.getSessionId());
			if (interested == null || applied.revisions().keySet().stream().noneMatch(interested::contains)) continue;
			pendingSnowDeltas.computeIfAbsent(recipient.getSessionId(), ignored -> new ArrayList<>()).add(confirmed);
		}
	}

	private void handleSnowImpactHill(SocketIOClient client, ClientState state, DedicatedNetworkMessage message) {
		var applied = runtime.applySnowImpactHill(state.sessionId(), state.playerId(), message.data());
		if (applied == null) {
			var rejected = new DedicatedNetworkMessage("snowImpactHillRejected",
					mapper.createObjectNode().put("id", message.data().path("id").asText("")), state.playerId());
			client.sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(), rejected));
			return;
		}
		if (applied.duplicate()) return;
		server.getRoomOperations(state.sessionId()).sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE,
				wire(state.sessionId(), message));
		if (applied.revisions().isEmpty()) return;
		var data = mapper.valueToTree(Map.of("id", applied.id(), "areas", applied.areas(),
				"revisions", applied.revisions()));
		var restored = new DedicatedNetworkMessage("snowRestoreApplied", data, state.playerId());
		client.sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, wire(state.sessionId(), restored));
		for (SocketIOClient recipient : server.getRoomOperations(state.sessionId()).getClients()) {
			if (recipient.getSessionId().equals(client.getSessionId())) continue;
			Set<Integer> interested = snowSubscriptions.get(recipient.getSessionId());
			if (interested == null || applied.revisions().keySet().stream().noneMatch(interested::contains)) continue;
			pendingSnowDeltas.computeIfAbsent(recipient.getSessionId(), ignored -> new ArrayList<>()).add(restored);
		}
	}

	private void subscribeSnow(SocketIOClient client, JsonNode payload) {
        withClientRoom(client, () -> subscribeSnowInRoom(client, payload));
    }

    private void subscribeSnowInRoom(SocketIOClient client, JsonNode payload) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null || state.sessionId() == null || payload == null) return;
		Set<Integer> selected = new LinkedHashSet<>();
		JsonNode chunks = payload.isArray() ? payload : payload.path("chunks");
		if (!chunks.isArray()) return;
		for (JsonNode value : chunks) {
			if (!value.canConvertToInt()) continue;
			int chunkId = value.asInt();
			if (chunkId >= 0 && chunkId < SnowWorldState.CHUNK_COUNT) selected.add(chunkId);
		}
		Set<Integer> previous = snowSubscriptions.put(client.getSessionId(), selected);
		LinkedHashSet<Integer> queued = pendingSnowSnapshots.computeIfAbsent(
				client.getSessionId(), ignored -> new LinkedHashSet<>());
		queued.removeIf(chunkId -> !selected.contains(chunkId));
		ArrayDeque<Map<String, Object>> prepared = pendingSnowSnapshotParts.get(client.getSessionId());
		if (prepared != null) prepared.removeIf(part -> !selected.contains(((Number) part.get("chunkId")).intValue()));
		Set<Integer> forced = new HashSet<>();
		JsonNode force = payload.path("force");
		if (force.isArray()) for (JsonNode value : force) if (value.canConvertToInt()) forced.add(value.asInt());
		if (prepared != null) prepared.removeIf(part -> forced.contains(((Number) part.get("chunkId")).intValue()));
		for (int chunkId : selected) {
			if (previous != null && previous.contains(chunkId) && !forced.contains(chunkId)) continue;
			queued.add(chunkId);
		}
	}

	private void flushSnowSnapshots() {
		int sent = 0;
		for (var entry : pendingSnowSnapshots.entrySet()) {
            SocketIOClient owner = server.getClient(entry.getKey());
            ClientState membership = owner == null ? null : clients.get(owner).orElse(null);
            if (membership == null || membership.sessionId() == null) continue;
            try (var roomScope = roomLocks.acquire(membership.sessionId())) {
                if (!clients.get(owner).filter(membership::equals).isPresent()) continue;

			if (sent >= SNOW_SNAPSHOTS_PER_TICK) break;
			try {
				SocketIOClient client = server.getClient(entry.getKey());
				ClientState state = client == null ? null : clients.get(client).orElse(null);
				if (state == null || state.sessionId() == null) continue;
				ArrayDeque<Map<String, Object>> parts = pendingSnowSnapshotParts.computeIfAbsent(
						entry.getKey(), ignored -> new ArrayDeque<>());
				if (parts.isEmpty() && !entry.getValue().isEmpty()) {
					int chunkId = entry.getValue().iterator().next();
					entry.getValue().remove(chunkId);
					parts.addAll(prepareSnowSnapshotParts(state.sessionId(), chunkId));
				}
				if (parts.isEmpty()) continue;
				client.sendEvent(DedicatedSocketEvents.SNOW_SNAPSHOT,
						wire(state.sessionId(), parts.peekFirst()));
				parts.removeFirst();
				sent++;
			} catch (RuntimeException error) {
				log.warn("Failed to send one snow snapshot.", error);
			}

            }
		}
	}

	private List<Map<String, Object>> prepareSnowSnapshotParts(String sessionId, int chunkId) {
		Map<String, Object> snapshot = runtime.snowSnapshot(sessionId, chunkId);
		String data = (String) snapshot.get("data");
		if (data == null || data.length() <= SNOW_SNAPSHOT_PART_CHARS) {
			return List.of(snapshot);
		}
		int count = (data.length() + SNOW_SNAPSHOT_PART_CHARS - 1) / SNOW_SNAPSHOT_PART_CHARS;
		List<Map<String, Object>> parts = new ArrayList<>(count);
		for (int index = 0; index < count; index++) {
			var part = new java.util.HashMap<>(snapshot);
			part.put("data", data.substring(index * SNOW_SNAPSHOT_PART_CHARS,
					Math.min(data.length(), (index + 1) * SNOW_SNAPSHOT_PART_CHARS)));
			part.put("partIndex", index);
			part.put("partCount", count);
			parts.add(part);
		}
		return parts;
	}

	private DedicatedNetworkMessage sanitize(DedicatedNetworkMessage message, String playerId) {
		JsonNode data = message.data();
		if (!(data instanceof ObjectNode object)) return new DedicatedNetworkMessage(message.type(), data, playerId);
		ObjectNode trusted = object.deepCopy();
		switch (message.type()) {
			case "snowballSync", "grenadeThrow", "grenadeExplode" -> trusted.put("ownerPeerId", playerId);
			case "snowImpactHill" -> trusted.put("creatorPeerId", playerId);
			case "snowImpactHillCarveResult" -> trusted.put("awardedPeerId", playerId);
			case "snowTrail" -> trusted.put("sourcePeerId", playerId);
			case "itemPickup" -> trusted.put("pickedBy", playerId);
			case "nameTagSync" -> trusted.put("peerId", playerId);
			case "chat" -> trusted.put("senderId", playerId);
			default -> { }
		}
		return new DedicatedNetworkMessage(message.type(), trusted, playerId);
	}

	private boolean isSupportedMessage(String type) {
		return switch (type) {
			case "transform", "snowballSync", "snowballImpact", "obstacleBreak", "snowImpactHill", "snowImpactHillCarveResult",
					"snowImpactHillRemove", "snowTrail", "weaponFire", "grenadeThrow", "grenadeExplode",
					"itemPickup", "itemDebugSpawn",
					"chat", "nameTagSync", "playerDeathRequest", "playerRespawnRequest", "weaponHitscanCandidate", "itemPickupRequest",
                    "progressionSelectRequest", "progressionSyncRequest", "activeSkillRequest", "progressionDebugGrant" -> true;
			default -> false;
		};
	}

	private boolean isTransientActivity(String type) {
		return switch (type) {
			case "chat", "nameTagSync", "progressionSelectRequest", "progressionSyncRequest", "progressionDebugGrant" -> false;
			default -> true;
		};
	}

	private void sendInitialSync(SocketIOClient client) {
        withClientRoom(client, () -> sendInitialSyncInRoom(client));
    }

    private void sendInitialSyncInRoom(SocketIOClient client) {
		clients.get(client)
				.filter(state -> state.sessionId() != null)
                .ifPresent(state -> {
                    var initial = new java.util.HashMap<>(runtime.initialSync(state.sessionId()));
                    runtime.progressionState(state.sessionId(), state.playerId()).ifPresent(p -> initial.put("progression", p.state()));
                    client.sendEvent(DedicatedSocketEvents.SYNC_INITIAL, wire(state.sessionId(), initial));
                });
	}

	private void leave(SocketIOClient client) {
		try (var playerScope = playerOperations.acquire(playerKey(client))) {
			clients.get(client).ifPresent(state -> {
				try {
					leaveCurrentSession(client, state);
					clients.leave(client);
				} catch (DedicatedSessionException error) {
					error(client, error.getCode(), error.getMessage());
				} catch (ServerLockLostException error) {
					error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
				} catch (IllegalStateException error) {
					error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
				}
			});
		}
	}

	private void disconnect(SocketIOClient client) {
		try (var playerScope = playerOperations.acquire(playerKey(client))) {
            withClientRoom(client, () -> {
			activityLeases.clear(client.getSessionId());
			snowSubscriptions.remove(client.getSessionId());
			pendingSnowDeltas.remove(client.getSessionId());
			pendingSnowSnapshots.remove(client.getSessionId());
			pendingSnowSnapshotParts.remove(client.getSessionId());
			clients.remove(client).ifPresent(this::scheduleDeparture);
            });
		}
	}

	private void restoreSession(SocketIOClient client, String playerId, ClientState previous, boolean freshSession) {
		if (!freshSession) {
			resumeSession(client, playerId, previous);
			return;
		}
		if (previous == null || previous.sessionId() == null) return;
		try {
			leaveCurrentSession(null, previous);
		} catch (RuntimeException error) {
			log.warn("Failed to persist departure before fresh session entry.", error);
			scheduleDeparture(previous);
		}
	}

	private void resumeSession(SocketIOClient client, String playerId, ClientState previous) {
		if (previous == null || previous.sessionId() == null) return;
		try {
			enterSession(client, playerId, sessions.join(playerId, previous.sessionId(), null));
		} catch (RuntimeException error) {
			log.warn("Failed to resume dedicated session {} for {}.", previous.sessionId(), playerId, error);
			scheduleDeparture(previous);
		}
	}

	private void scheduleDeparture(ClientState state) {
		if (state.sessionId() == null) return;
		pendingDepartures.put(state.playerId(), state);
		ScheduledFuture<?> task = broadcaster.schedule(() -> finalizeDeparture(state), RECONNECT_GRACE_MS, TimeUnit.MILLISECONDS);
		ScheduledFuture<?> previousTask = pendingDepartureTasks.put(state.playerId(), task);
		if (previousTask != null) previousTask.cancel(false);
	}

	private void finalizeDeparture(ClientState state) {
		try (var playerScope = playerOperations.acquire(state.playerId())) {
			if (!pendingDepartures.remove(state.playerId(), state)) return;
			pendingDepartureTasks.remove(state.playerId());
			if (isPlayerInSession(state.playerId(), state.sessionId())) return;
			try {
				leaveCurrentSession(null, state);
			} catch (RuntimeException error) {
				log.warn("Failed to leave dedicated session after reconnect grace period.", error);
			}
		}
	}

	private boolean isPlayerInSession(String playerId, String sessionId) {
		return clients.socketIdOf(playerId)
				.map(server::getClient)
				.flatMap(clients::get)
				.map(state -> sessionId.equals(state.sessionId()))
				.orElse(false);
	}

	private ClientState takePendingDeparture(String playerId) {
		ClientState state = pendingDepartures.remove(playerId);
		ScheduledFuture<?> task = pendingDepartureTasks.remove(playerId);
		if (task != null) task.cancel(false);
		return state;
	}

	private void leaveCurrentSession(SocketIOClient client, ClientState state) {
		if (state.sessionId() == null) return;
		String sessionId = state.sessionId();
		try (var roomScope = roomLocks.acquire(sessionId)) {
		activityLeases.clear(state.socketId());
		// Clear socket membership even if persistence fails; this socket must not keep writing to the old room.
		if (client != null) {
			snowSubscriptions.remove(client.getSessionId());
			pendingSnowDeltas.remove(client.getSessionId());
			pendingSnowSnapshots.remove(client.getSessionId());
			pendingSnowSnapshotParts.remove(client.getSessionId());
			clients.leave(client);
			client.leaveRoom(sessionId);
		}
			runtime.removePlayer(sessionId, state.playerId());
			colorSlots.remove(sessionId, state.playerId());
		server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.PLAYER_LEFT, wire(sessionId, Map.of("playerId", state.playerId())));
		}
		try {
			sessions.leave(state.playerId(), sessionId);
		} finally {
			// Persistence failure must not retain an empty combat room indefinitely.
			try (var roomScope = roomLocks.acquire(sessionId)) {
				if (!clients.hasMembers(sessionId) && !hasPendingDeparture(sessionId)) runtime.removeRoom(sessionId);
			}
		}
		if (client != null) client.sendEvent(DedicatedSocketEvents.SESSION_LEFT, Map.of("sessionId", sessionId));
		broadcastSessionList();
	}

	private boolean hasPendingDeparture(String sessionId) {
		return pendingDepartures.values().stream().anyMatch(state -> sessionId.equals(state.sessionId()));
	}

	private void sendSessionList(SocketIOClient client) {
		client.sendEvent(DedicatedSocketEvents.SESSION_LIST, Map.of("sessions", sessions.list()));
	}

	// Isolated per-event: a lookup/send failure for one player (stale socket id, disconnect race)
	// must not stop other contact-damage events in the same tick from being delivered. Also checks
	// the resolved socket is still a member of the session the damage was generated in — the
	// registry only tracks a player's current socket, not which room that socket last joined, so a
	// player who left and rejoined a different session could otherwise receive a stale room's damage.
	private void sendPlayerDamage(String sessionId, DedicatedRoomRuntime.ContactDamageEvent damage) {
        try (var roomScope = roomLocks.acquire(sessionId)) {
		try {
			server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.PLAYER_DAMAGE, wire(sessionId, damage));
			clients.socketIdOf(damage.playerId())
					.map(server::getClient)
					.filter(client -> clients.get(client).map(state -> sessionId.equals(state.sessionId())).orElse(false))
					.ifPresent(client -> {
						if (damage.hp() == 0) runtime.progressionState(sessionId, damage.playerId()).ifPresent(progress ->
                            client.sendEvent(DedicatedSocketEvents.PROGRESSION_STATE, wire(sessionId, progress)));
                    });
		} catch (RuntimeException error) {
			log.warn("Failed to deliver player:damage to {}", damage.playerId(), error);
		}
        }
	}

	private void broadcastSessionList() {
		server.getBroadcastOperations().sendEvent(DedicatedSocketEvents.SESSIONS_UPDATED, Map.of("sessions", sessions.list()));
	}

	// Simulation and packet sequence/send ordering are isolated per room.
	private void flushWorldStates() {
		for (String sessionId : runtime.sessionIds()) {
			Runnable tick = () -> { try {
				runtime.expirePlayerActivity(sessionId);
				runtime.tickEnemies(sessionId);
				runtime.tickEnemyMovement(sessionId);
				runtime.tickEnemyProjectiles(sessionId);
				runtime.tickProgression(sessionId);
				sendRoomState(sessionId);
			} catch (RuntimeException error) {
				log.error("Failed to tick world/enemy state for session: {}", sessionId, error);
			} };
			if (parallelRoomTicks) roomTasks.execute(sessionId, tick);
			else tick.run();
		}
        flushSnowSnapshots();
        flushSnowDeltas();
	}

	private void sendRoomState(String sessionId) {
        try (var roomScope = roomLocks.acquire(sessionId)) {
			try {
				Map<String, Object> state = runtime.drainWorldState(sessionId);
				if (state != null) server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.WORLD_STATE, wire(sessionId, state));

                for (var skill : runtime.drainSkills(sessionId)) {
                    server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.SKILL_CAST, wire(sessionId, skill));
                }
				for (var hit : runtime.drainEnemyHits(sessionId)) {
                    server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.ENEMY_HIT, wire(sessionId, hit));
                }
                var enemies = runtime.drainEnemyState(sessionId);
				if (enemies != null) {
					server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.ENEMY_STATE, wireSnapshot(sessionId, Map.of("enemies", enemies)));
				}
				var projectiles = runtime.drainProjectileState(sessionId);
				if (projectiles != null) {
					server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.ENEMY_PROJECTILES, wire(sessionId, projectiles));
				}

				for (var death : runtime.drainEnemyDeaths(sessionId)) {
					server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.ENEMY_DEATH, wire(sessionId, death));
				}

				var items = runtime.drainItemState(sessionId);
				if (items != null) {
					server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.ITEM_STATE, wireSnapshot(sessionId, Map.of("items", items)));
				}

				for (var damage : runtime.drainContactDamage(sessionId)) {
					sendPlayerDamage(sessionId, damage);
				}
			} catch (RuntimeException error) {
				log.error("Failed to flush world/enemy state for session: {}", sessionId, error);
			}
        }
	}

	private void flushSnowDeltas() {
		for (var entry : pendingSnowDeltas.entrySet()) {
            SocketIOClient owner = server.getClient(entry.getKey());
            ClientState membership = owner == null ? null : clients.get(owner).orElse(null);
            if (membership == null || membership.sessionId() == null) continue;
            try (var roomScope = roomLocks.acquire(membership.sessionId())) {
                if (!clients.get(owner).filter(membership::equals).isPresent()) continue;

			try {
				SocketIOClient client = server.getClient(entry.getKey());
				ClientState state = client == null ? null : clients.get(client).orElse(null);
				if (state != null && state.sessionId() != null && !entry.getValue().isEmpty()) {
					client.sendEvent(DedicatedSocketEvents.SNOW_DELTA_BATCH,
							wire(state.sessionId(), Map.of("messages", List.copyOf(entry.getValue()))));
				}
			} catch (RuntimeException error) {
				log.warn("Failed to send snow deltas to one client.", error);
				Set<Integer> selected = snowSubscriptions.get(entry.getKey());
				if (selected != null) pendingSnowSnapshots.computeIfAbsent(
						entry.getKey(), ignored -> new LinkedHashSet<>()).addAll(selected);
			}

                pendingSnowDeltas.remove(entry.getKey(), entry.getValue());

            }
		}
	}

	private Map<String, Object> wire(String sessionId, Object payload) {
		return runtime.envelope(sessionId, mapper.convertValue(payload, new TypeReference<Map<String, Object>>() {}));
	}

	// 불변 record 목록으로 확정된 snapshot만 중간 직렬화 생략
	private Map<String, Object> wireSnapshot(String sessionId, Map<String, ?> payload) {
		return runtime.envelope(sessionId, payload);
	}

    private String playerKey(SocketIOClient client) {
        return clients.get(client).map(ClientState::playerId).orElse("socket:" + client.getSessionId());
    }

    private void withClientRoom(SocketIOClient client, Runnable action) {
        ClientState expected = clients.get(client).orElse(null);
        String key = expected != null && expected.sessionId() != null ? expected.sessionId() : "socket:" + client.getSessionId();
        try (var roomScope = roomLocks.acquire(key)) {
            if (!java.util.Objects.equals(expected, clients.get(client).orElse(null))) return;
            action.run();
        }
    }

	private ClientState requireClient(SocketIOClient client) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null) error(client, "UNAUTHORIZED", "Authentication is required.");
		return state;
	}

	private String authToken(SocketIOClient client) {
		String urlToken = client.getHandshakeData().getSingleUrlParam("token");
		if (urlToken != null && !urlToken.isBlank()) return urlToken;
		Object auth = client.getHandshakeData().getAuthToken();
		if (auth instanceof Map<?, ?> values) {
			Object token = values.get("token");
			return token == null ? null : token.toString();
		}
		return auth instanceof String token ? token : null;
	}

	// The debug Leva panel edits the live balance. Everyone receives the current values; only
	// development-mode users (same rule as the client's Leva gate) may change them.
	private void registerBalanceEditing() {
		balance.onChange(next -> server.getBroadcastOperations().sendEvent(DedicatedSocketEvents.BALANCE_STATE, balanceState(next, null)));
		server.addEventListener(DedicatedSocketEvents.BALANCE_SYNC, Object.class, (client, ignored, ack) ->
				client.sendEvent(DedicatedSocketEvents.BALANCE_STATE, balanceState(balance.current(), null)));
		server.addEventListener(DedicatedSocketEvents.BALANCE_UPDATE, JsonNode.class, (client, payload, ack) -> {
			String playerId = clients.get(client).map(ClientState::playerId).orElse(null);
			if (playerId == null || !canEditBalance(playerId)) {
				client.sendEvent(DedicatedSocketEvents.BALANCE_STATE, balanceState(balance.current(), "Only admins can edit the balance."));
				return;
			}
			try {
				boolean reset = payload != null && payload.path("reset").asBoolean(false);
				JsonNode enemy = payload == null ? null : payload.get("enemy");
				if (!reset && (enemy == null || !enemy.isObject())) throw new IllegalArgumentException("enemy must be an object");
				EnemyBalance applied = balance.save(reset ? null : mapper.convertValue(enemy, new TypeReference<Map<String, Object>>() {}));
				log.info("Ember balance edited by {}{}", playerId, reset ? " (reset to defaults)" : "");
				// Unchanged edits do not trigger the broadcast, so always answer the editor.
				client.sendEvent(DedicatedSocketEvents.BALANCE_STATE, balanceState(applied, null));
			} catch (IllegalArgumentException error) {
				client.sendEvent(DedicatedSocketEvents.BALANCE_STATE, balanceState(balance.current(), error.getMessage()));
			}
		});
	}

	private boolean canEditBalance(String playerId) {
		return admins == null || !admins.useAdmin() || "admin".equals(admins.roleFor(playerId));
	}

	private static Map<String, Object> balanceState(EnemyBalance current, String error) {
		Map<String, Object> state = new java.util.HashMap<>(current.toDocument());
		if (error != null) state.put("error", error);
		return state;
	}

	private void error(SocketIOClient client, String code, String message, String requestId) {
        client.sendEvent(DedicatedSocketEvents.SESSION_ERROR, Map.of("code", code, "message", message,
                "requestId", requestId == null ? "" : requestId));
    }

    private void error(SocketIOClient client, String code, String message) {
		client.sendEvent(DedicatedSocketEvents.SESSION_ERROR, Map.of("code", code, "message", message));
	}

	@PreDestroy
	void shutdown() {
		pendingDepartureTasks.values().forEach(task -> task.cancel(false));
		pendingDepartureTasks.clear();
		pendingDepartures.clear();
		broadcaster.shutdownNow();
		roomTasks.close();
	}
}

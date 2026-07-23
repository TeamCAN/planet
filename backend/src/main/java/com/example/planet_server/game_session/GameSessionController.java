package com.example.planet_server.game_session;

import java.security.Principal;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/sessions")
public class GameSessionController {

	private final GameSessionService gameSessionService;

	public GameSessionController(GameSessionService gameSessionService) {
		this.gameSessionService = gameSessionService;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	GameSession createSession(
			Principal principal,
			@Valid @RequestBody CreateGameSessionRequest request) {
		return gameSessionService.createSession(principalName(principal), request);
	}

	@GetMapping
	List<GameSession> listSessions() {
		return gameSessionService.listSessions();
	}

	@GetMapping("/{sessionId}")
	GameSession getSession(@PathVariable String sessionId) {
		return gameSessionService.getSession(sessionId);
	}

	@PostMapping("/{sessionId}/join")
	JoinGameSessionResponse joinSession(
			Principal principal,
			@PathVariable String sessionId,
			@Valid @RequestBody PeerSessionRequest request) {
		GameSession session = gameSessionService.joinSession(
				principalName(principal),
				sessionId,
				request.peerId(),
				request.invitePassword());
		return new JoinGameSessionResponse(session, session.hostPeerId());
	}

	@PostMapping("/{sessionId}/leave")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void leaveSession(
			@PathVariable String sessionId,
			@Valid @RequestBody PeerSessionRequest request) {
		gameSessionService.leaveSession(sessionId, request.peerId());
	}

	@PostMapping("/{sessionId}/heartbeat")
	GameSession heartbeatSession(
			@PathVariable String sessionId,
			@Valid @RequestBody PeerSessionRequest request) {
		return gameSessionService.heartbeatSession(sessionId, request.peerId());
	}

	@PostMapping("/{sessionId}/promote")
	PromoteHostResponse promoteHost(
			@PathVariable String sessionId,
			@Valid @RequestBody PromoteHostRequest request) {
		return gameSessionService.promoteHost(sessionId, request.oldHostPeerId(), request.peerId());
	}

	@DeleteMapping("/{sessionId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteSession(@PathVariable String sessionId) {
		gameSessionService.deleteSession(sessionId);
	}

	private String principalName(Principal principal) {
		return principal == null ? null : principal.getName();
	}
}

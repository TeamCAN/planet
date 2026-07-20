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
		return gameSessionService.createSession(principal.getName(), request);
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
GameSession joinSession(
			Principal principal,
			@PathVariable String sessionId,
			@RequestBody(required = false) JoinSessionRequest request) {
		return gameSessionService.joinSession(principal.getName(), sessionId,
				request == null ? null : request.invitePassword());
	}

	@PostMapping("/{sessionId}/leave")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void leaveSession(
			Principal principal,
			@PathVariable String sessionId,
			@RequestBody(required = false) Object ignored) {
		gameSessionService.leaveSession(sessionId, principal.getName());
	}

	@PostMapping("/{sessionId}/heartbeat")
	GameSession heartbeatSession(
			Principal principal,
			@PathVariable String sessionId,
			@RequestBody(required = false) Object ignored) {
		return gameSessionService.heartbeatSession(sessionId, principal.getName());
	}

	@DeleteMapping("/{sessionId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteSession(@PathVariable String sessionId) {
		gameSessionService.deleteSession(sessionId);
	}

}

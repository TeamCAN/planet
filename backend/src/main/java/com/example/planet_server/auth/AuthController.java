package com.example.planet_server.auth;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.GetMapping;

import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final AuthService authService;
	private final SecurityContextRepository securityContextRepository = new HttpSessionSecurityContextRepository();

	public AuthController(AuthService authService) {
		this.authService = authService;
	}

	@PostMapping("/signup")
	@ResponseStatus(HttpStatus.CREATED)
	AuthResponse signUp(
			@Valid @RequestBody AuthRequest request,
			HttpServletRequest httpRequest,
			HttpServletResponse httpResponse) {
		AuthResponse response = authService.signUp(request);
		createSession(response, httpRequest, httpResponse);
		return response;
	}

	@PostMapping("/login")
	AuthResponse login(
			@Valid @RequestBody AuthRequest request,
			HttpServletRequest httpRequest,
			HttpServletResponse httpResponse) {
		AuthResponse response = authService.login(request);
		createSession(response, httpRequest, httpResponse);
		return response;
	}

	@PostMapping("/reset-password")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void resetPassword(@Valid @RequestBody EmailRequest request) {
		authService.resetPassword(request);
	}

	@GetMapping("/session")
	AuthResponse session(Authentication authentication) {
		return authService.currentUser(authentication.getName());
	}

	@PostMapping("/logout")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void logout(HttpServletRequest request) {
		HttpSession session = request.getSession(false);
		if (session != null) {
			session.invalidate();
		}
		SecurityContextHolder.clearContext();
	}

	private void createSession(
			AuthResponse response,
			HttpServletRequest request,
			HttpServletResponse httpResponse) {
		Authentication authentication = new UsernamePasswordAuthenticationToken(
				response.user().uid(),
				null,
				java.util.List.of());
		SecurityContext context = SecurityContextHolder.createEmptyContext();
		context.setAuthentication(authentication);
		SecurityContextHolder.setContext(context);
		securityContextRepository.saveContext(context, request, httpResponse);
	}
}

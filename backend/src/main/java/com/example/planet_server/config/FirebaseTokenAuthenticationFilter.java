package com.example.planet_server.config;

import java.io.IOException;
import java.util.List;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.firebase.auth.FirebaseAuthException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class FirebaseTokenAuthenticationFilter extends OncePerRequestFilter {

	private final FirebaseAdminProvider firebaseAdminProvider;

	public FirebaseTokenAuthenticationFilter(FirebaseAdminProvider firebaseAdminProvider) {
		this.firebaseAdminProvider = firebaseAdminProvider;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		String authorization = request.getHeader("Authorization");
		if (authorization != null && authorization.startsWith("Bearer ")) {
			try {
				String uid = firebaseAdminProvider.getAuth().verifyIdToken(authorization.substring(7)).getUid();
				SecurityContextHolder.getContext().setAuthentication(
						new UsernamePasswordAuthenticationToken(uid, null, List.of()));
			} catch (FirebaseAuthException | IllegalArgumentException ignored) {
				SecurityContextHolder.clearContext();
			}
		}
		chain.doFilter(request, response);
	}
}

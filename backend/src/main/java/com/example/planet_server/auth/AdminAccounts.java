package com.example.planet_server.auth;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class AdminAccounts {

	private final Set<String> adminUids;
	private final boolean useAdmin;

	public AdminAccounts(
			@Value("${app.auth.admin-uids:}") String configuredUids,
			@Value("${app.auth.use-admin:true}") boolean useAdmin) {
		adminUids = Arrays.stream(configuredUids.split(","))
				.map(String::trim)
				.filter(uid -> !uid.isEmpty())
				.collect(Collectors.toUnmodifiableSet());
		this.useAdmin = useAdmin;
	}

	public boolean useAdmin() {
		return useAdmin;
	}

	public String roleFor(String uid) {
		return uid != null && adminUids.contains(uid) ? "admin" : "player";
	}
}

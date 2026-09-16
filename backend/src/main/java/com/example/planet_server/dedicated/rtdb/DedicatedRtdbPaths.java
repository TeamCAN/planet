package com.example.planet_server.dedicated.rtdb;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class DedicatedRtdbPaths {
	private static final String SERVER_LOCK_PATH = "serverLock";
	private static final String SESSIONS_PATH = "sessions";

	private final String rootPath;

	public DedicatedRtdbPaths(@Value("${dedicated.rtdb.root-path:}") String rootPath) {
		this.rootPath = normalize(rootPath);
	}

	public String serverLockPath() {
		return childPath(SERVER_LOCK_PATH);
	}

	public String sessionsPath() {
		return childPath(SESSIONS_PATH);
	}

	private String childPath(String child) {
		return rootPath.isEmpty() ? child : rootPath + "/" + child;
	}

	static String normalize(String rootPath) {
		if (rootPath == null || rootPath.isBlank()) return "";
		String normalized = rootPath.trim().replace('\\', '/').replaceAll("/+", "/");
		while (normalized.startsWith("/")) {
			normalized = normalized.substring(1);
		}
		while (normalized.endsWith("/")) {
			normalized = normalized.substring(0, normalized.length() - 1);
		}
		return normalized;
	}
}

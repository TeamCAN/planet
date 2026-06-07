package com.example.planet_server.config;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

public final class EnvFileLoader {

	private EnvFileLoader() {
	}

	public static void load() {
		List<Path> candidates = List.of(
				Path.of(".env"),
				Path.of("backend", ".env"));

		for (Path candidate : candidates) {
			if (Files.isRegularFile(candidate)) {
				load(candidate);
				return;
			}
		}
	}

	private static void load(Path path) {
		try {
			for (String line : Files.readAllLines(path)) {
				String trimmed = line.trim();
				if (trimmed.isEmpty() || trimmed.startsWith("#")) {
					continue;
				}

				int delimiter = trimmed.indexOf('=');
				if (delimiter <= 0) {
					continue;
				}

				String key = trimmed.substring(0, delimiter).trim();
				String value = unquote(trimmed.substring(delimiter + 1).trim());
				if (System.getenv(key) == null && System.getProperty(key) == null) {
					System.setProperty(key, value);
				}
			}
		} catch (IOException error) {
			throw new IllegalStateException("Unable to read .env file: " + path, error);
		}
	}

	private static String unquote(String value) {
		if (value.length() >= 2) {
			char first = value.charAt(0);
			char last = value.charAt(value.length() - 1);
			if ((first == '"' && last == '"') || (first == '\'' && last == '\'')) {
				return value.substring(1, value.length() - 1);
			}
		}
		return value;
	}
}

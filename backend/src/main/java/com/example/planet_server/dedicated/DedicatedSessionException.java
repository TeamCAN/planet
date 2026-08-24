package com.example.planet_server.dedicated;

public class DedicatedSessionException extends RuntimeException {
	private final String code;

	public DedicatedSessionException(String code, String message) {
		super(message);
		this.code = code;
	}

	public String getCode() {
		return code;
	}
}

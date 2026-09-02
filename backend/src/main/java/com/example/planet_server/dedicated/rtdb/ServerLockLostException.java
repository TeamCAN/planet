package com.example.planet_server.dedicated.rtdb;

public class ServerLockLostException extends RuntimeException {

	public ServerLockLostException(String message) {
		super(message);
	}
}

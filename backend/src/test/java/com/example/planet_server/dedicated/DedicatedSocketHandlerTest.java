package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class DedicatedSocketHandlerTest {
	private static final ObjectMapper mapper = new ObjectMapper();

	@Test
	void weaponFireIsSupportedAndSenderIdIsTrustedFromServerPlayer() throws Exception {
		DedicatedSocketHandler handler = new DedicatedSocketHandler(null, null, null, null, null);

		assertThat(invokeSupported(handler, "weaponFire")).isTrue();

		ObjectNode payload = mapper.createObjectNode();
		payload.put("shotId", "client-forged:7");
		payload.put("weaponId", "RIFLE");
		payload.put("firedAt", 1234L);
		payload.put("senderId", "client-forged");

		DedicatedNetworkMessage sanitized = invokeSanitize(
				handler,
				new DedicatedNetworkMessage("weaponFire", payload, "client-forged"),
				"server-player");

		assertThat(sanitized.type()).isEqualTo("weaponFire");
		assertThat(sanitized.senderId()).isEqualTo("server-player");
		assertThat(sanitized.data().path("senderId").asText()).isEqualTo("client-forged");
		assertThat(sanitized.data().path("shotId").asText()).isEqualTo("client-forged:7");
	}

	@Test
	void grenadeEventsAreSupportedAndOwnerPeerIdIsTrustedFromServerPlayer() throws Exception {
		DedicatedSocketHandler handler = new DedicatedSocketHandler(null, null, null, null, null);

		assertThat(invokeSupported(handler, "grenadeThrow")).isTrue();
		assertThat(invokeSupported(handler, "grenadeExplode")).isTrue();

		ObjectNode payload = mapper.createObjectNode();
		payload.put("grenadeId", "client-forged:1");
		payload.put("ownerPeerId", "client-forged");
		payload.put("throwableId", "FRAG_GRENADE");

		DedicatedNetworkMessage sanitized = invokeSanitize(
				handler,
				new DedicatedNetworkMessage("grenadeThrow", payload, "client-forged"),
				"server-player");

		assertThat(sanitized.type()).isEqualTo("grenadeThrow");
		assertThat(sanitized.senderId()).isEqualTo("server-player");
		assertThat(sanitized.data().path("ownerPeerId").asText()).isEqualTo("server-player");
	}

	private static boolean invokeSupported(DedicatedSocketHandler handler, String type) throws Exception {
		Method method = DedicatedSocketHandler.class.getDeclaredMethod("isSupportedMessage", String.class);
		method.setAccessible(true);
		return (boolean) method.invoke(handler, type);
	}

	private static DedicatedNetworkMessage invokeSanitize(
			DedicatedSocketHandler handler,
			DedicatedNetworkMessage message,
			String playerId) throws Exception {
		Method method = DedicatedSocketHandler.class.getDeclaredMethod("sanitize", DedicatedNetworkMessage.class, String.class);
		method.setAccessible(true);
		return (DedicatedNetworkMessage) method.invoke(handler, message, playerId);
	}
}

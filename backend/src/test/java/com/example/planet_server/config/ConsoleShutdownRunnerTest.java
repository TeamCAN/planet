package com.example.planet_server.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;
import org.springframework.context.support.GenericApplicationContext;

class ConsoleShutdownRunnerTest {
	@Test
	void stopCommandClosesApplicationContext() {
		CloseCountingContext context = new CloseCountingContext();
		ByteArrayInputStream input = new ByteArrayInputStream("ignored\n stop \n".getBytes(StandardCharsets.UTF_8));

		ConsoleShutdownRunner.waitForStop(input, context);

		assertThat(context.closeCount).isEqualTo(1);
	}

	private static final class CloseCountingContext extends GenericApplicationContext {
		int closeCount;

		@Override
		public void close() {
			closeCount++;
		}
	}
}

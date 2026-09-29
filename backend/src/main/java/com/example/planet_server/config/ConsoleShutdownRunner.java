package com.example.planet_server.config;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

@Component
public class ConsoleShutdownRunner implements ApplicationRunner {
	private static final Logger log = LoggerFactory.getLogger(ConsoleShutdownRunner.class);

	private final ConfigurableApplicationContext applicationContext;
	private final boolean enabled;

	public ConsoleShutdownRunner(
			ConfigurableApplicationContext applicationContext,
			@Value("${app.console-shutdown.enabled:false}") boolean enabled) {
		this.applicationContext = applicationContext;
		this.enabled = enabled;
	}

	@Override
	public void run(ApplicationArguments args) {
		if (!enabled) return;
		Thread consoleThread = new Thread(() -> waitForStop(System.in, applicationContext), "console-shutdown");
		consoleThread.setDaemon(true);
		consoleThread.start();
		log.info("Type 'stop' and press Enter to shut down the backend cleanly.");
	}

	static void waitForStop(InputStream input, ConfigurableApplicationContext applicationContext) {
		BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8));
		try {
			String line;
			while ((line = reader.readLine()) != null) {
				if ("stop".equalsIgnoreCase(line.trim())) {
					applicationContext.close();
					return;
				}
			}
		} catch (IOException error) {
			log.warn("Unable to read console shutdown command.", error);
		}
	}
}

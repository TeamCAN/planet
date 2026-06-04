package com.example.planet_server;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import com.example.planet_server.config.EnvFileLoader;

@SpringBootApplication
public class PlanetServerApplication {

	public static void main(String[] args) {
		EnvFileLoader.load();
		SpringApplication.run(PlanetServerApplication.class, args);
	}

}

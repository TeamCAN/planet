package com.example.planet_server;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = "firebase.database-url=https://planet-test.firebaseio.com")
class PlanetServerApplicationTests {

	@Test
	void contextLoads() {
	}

}

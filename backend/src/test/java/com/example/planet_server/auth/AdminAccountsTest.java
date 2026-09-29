package com.example.planet_server.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class AdminAccountsTest {

	@Test
	void onlyConfiguredUidsHaveAdminRole() {
		AdminAccounts accounts = new AdminAccounts(" admin-1, admin-2 , ", true);

		assertEquals("admin", accounts.roleFor("admin-1"));
		assertEquals("admin", accounts.roleFor("admin-2"));
		assertEquals("player", accounts.roleFor("other-user"));
		assertEquals("player", accounts.roleFor(null));
	}

	@Test
	void emptyConfigurationGrantsNoAdminRole() {
		assertEquals("player", new AdminAccounts("", true).roleFor("any-user"));
	}

	@Test
	void disabledAdminRequirementPreservesAccountRole() {
		AdminAccounts accounts = new AdminAccounts("admin-1", false);

		assertEquals(false, accounts.useAdmin());
		assertEquals("admin", accounts.roleFor("admin-1"));
		assertEquals("player", accounts.roleFor("other-user"));
	}
}

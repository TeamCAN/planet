package com.example.planet_server.settings;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.*;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import com.example.planet_server.config.*;
import com.example.planet_server.firebase.FirebaseAdminProvider;

@SpringJUnitWebConfig(SettingsApiTest.Config.class)
class SettingsApiTest {
    @Configuration @EnableWebMvc @org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
    @Import({SecurityConfig.class, FirebaseTokenAuthenticationFilter.class, UserSettingsController.class, SettingsExceptionHandler.class})
    static class Config {
        @Bean FirebaseAdminProvider provider() { return mock(FirebaseAdminProvider.class); }
        @Bean UserSettingsService service() { return mock(UserSettingsService.class); }
        @Bean static org.springframework.context.support.PropertySourcesPlaceholderConfigurer properties() {
            var p = new org.springframework.context.support.PropertySourcesPlaceholderConfigurer();
            var values = new java.util.Properties(); values.setProperty("app.cors.allowed-origins", "http://localhost:3000"); p.setProperties(values); return p;
        }
    }
    @Autowired WebApplicationContext context;
    @Autowired UserSettingsService service;
    @Test void authenticationOwnershipAndMalformedJson() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        mvc.perform(get("/api/users/me/settings")).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));
        when(service.get("a")).thenReturn(UserSettingsDefaults.create());
        mvc.perform(get("/api/users/me/settings").with(user("a")))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store")).andExpect(jsonPath("$.schemaVersion").value(2));
        verify(service).get("a");
        mvc.perform(patch("/api/users/me/settings").with(user("a")).contentType("application/json").content("{"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SETTINGS_VALIDATION_FAILED"));
        mvc.perform(patch("/api/users/me/settings").with(user("a")).contentType("application/json")
            .content("{\"schemaVersion\":2,\"expectedRevision\":0,\"uid\":\"b\",\"changes\":{\"audio\":{\"masterVolume\":0.5}}}"))
            .andExpect(status().isBadRequest());
        when(service.get("b")).thenThrow(new SettingsApiException(503, "SETTINGS_STORE_UNAVAILABLE", "offline"));
        mvc.perform(get("/api/users/me/settings").with(user("b"))).andExpect(status().isServiceUnavailable());
        verify(service, never()).patch(anyString(), any());
    }
}

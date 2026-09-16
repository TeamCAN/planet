package com.example.planet_server.settings;
import java.security.Principal;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/users/me/settings")
public class UserSettingsController {
    private final UserSettingsService service;
    public UserSettingsController(UserSettingsService service) { this.service = service; }
    @GetMapping
    public ResponseEntity<Map<String, Object>> get(Principal principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.get(principal.getName()));
    }
    @PatchMapping
    public ResponseEntity<Map<String, Object>> patch(Principal principal, @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.patch(principal.getName(), UpdateSettingsRequest.parse(body)));
    }
}

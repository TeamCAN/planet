# 런타임 CPU 조사 — 소스 탐색 목록

목록 생성일: 2026-10-24. `node docs/performance/audit-runtime.mjs --inventory-only`로 목록만 재생성; 옵션 없이 실행하면 합성 벤치마크도 갱신.

이 목록은 모든 대상 소스의 **기계적 탐색 결과**이며, 모든 파일의 수작업 검토나 실제 실행을 뜻하지 않는다. 주석·문자열도 패턴에 잡힐 수 있다. 실행 경로를 따라 읽고 확인한 판단과 우선순위는 [최적화 계획](runtime-cpu-optimization-plan.md)에 기록했다.

대상: frontend/src, backend/src의 TS/TSX/JS/MJS/CJS/Java/CSS 767개 파일, 76,778개 행. 에셋·생성물·의존성·비밀 설정 제외. 테스트와 준비 코드도 목록에 포함하되 정상 플레이의 비용으로 단정하지 않는다.

## 반복 실행 진입점

| 파일 | 신호와 행 |
|---|---|
| [frontend/src/core/systems/updatePlayerUpVector.ts](../frontend/src/core/systems/updatePlayerUpVector.ts) | frame:11 |
| [frontend/src/features/biome/PlayerBiomeTracker.tsx](../frontend/src/features/biome/PlayerBiomeTracker.tsx) | frame:28 |
| [frontend/src/features/camera/hooks/usePersistCameraPosition.ts](../frontend/src/features/camera/hooks/usePersistCameraPosition.ts) | frame:12 |
| [frontend/src/features/cloud/CloudField.tsx](../frontend/src/features/cloud/CloudField.tsx) | frame:75 |
| [frontend/src/features/cloud/CloudLaunchTransition.tsx](../frontend/src/features/cloud/CloudLaunchTransition.tsx) | frame:44 |
| [frontend/src/features/enemy/EnemyProjectileRenderer.tsx](../frontend/src/features/enemy/EnemyProjectileRenderer.tsx) | frame:34 |
| [frontend/src/features/enemy/EnemyRenderer.tsx](../frontend/src/features/enemy/EnemyRenderer.tsx) | frame:96 |
| [frontend/src/features/enemy/EnemyWeakPointMarkers.tsx](../frontend/src/features/enemy/EnemyWeakPointMarkers.tsx) | frame:23 |
| [frontend/src/features/enemy/SlimeFragmentRenderer.tsx](../frontend/src/features/enemy/SlimeFragmentRenderer.tsx) | frame:50 |
| [frontend/src/features/enemy/components/EnemyHealthBar.tsx](../frontend/src/features/enemy/components/EnemyHealthBar.tsx) | frame:26 |
| [frontend/src/features/enemy/lifecycles/EnemyDropItemBridge.tsx](../frontend/src/features/enemy/lifecycles/EnemyDropItemBridge.tsx) | frame:38 |
| [frontend/src/features/enemy/lifecycles/EnemyGameplayTick.tsx](../frontend/src/features/enemy/lifecycles/EnemyGameplayTick.tsx) | frame:6 |
| [frontend/src/features/graphic/effects/StunStars.tsx](../frontend/src/features/graphic/effects/StunStars.tsx) | frame:49, frame:86 |
| [frontend/src/features/graphic/hooks/useDissolveEntry.ts](../frontend/src/features/graphic/hooks/useDissolveEntry.ts) | frame:164 |
| [frontend/src/features/graphic/materials/SnowballMaterial.tsx](../frontend/src/features/graphic/materials/SnowballMaterial.tsx) | frame:25 |
| [frontend/src/features/graphic/postprocessing/PostProcessingManager.tsx](../frontend/src/features/graphic/postprocessing/PostProcessingManager.tsx) | frame:231 |
| [frontend/src/features/graphic/settings/GraphicsRuntimeBridge.tsx](../frontend/src/features/graphic/settings/GraphicsRuntimeBridge.tsx) | frame:112 |
| [frontend/src/features/gravity/SphericalGravitySystem.tsx](../frontend/src/features/gravity/SphericalGravitySystem.tsx) | frame:22 |
| [frontend/src/features/items/components/DropItemInstances.tsx](../frontend/src/features/items/components/DropItemInstances.tsx) | frame:29 |
| [frontend/src/features/items/components/ItemField.tsx](../frontend/src/features/items/components/ItemField.tsx) | frame:136, timer:81 |
| [frontend/src/features/nameTag/components/NameTagDebugOverlay.tsx](../frontend/src/features/nameTag/components/NameTagDebugOverlay.tsx) | timer:75 |
| [frontend/src/features/network/SessionSelectScreen.tsx](../frontend/src/features/network/SessionSelectScreen.tsx) | rAF:70 |
| [frontend/src/features/network/hooks/useServerNetwork.ts](../frontend/src/features/network/hooks/useServerNetwork.ts) | timer:410, timer:424 |
| [frontend/src/features/network/networkEventQueue.ts](../frontend/src/features/network/networkEventQueue.ts) | frame:30 |
| [frontend/src/features/planet/WaterRenderer.tsx](../frontend/src/features/planet/WaterRenderer.tsx) | frame:200 |
| [frontend/src/features/planet/culling/PlanetCullingDebugOverlay.tsx](../frontend/src/features/planet/culling/PlanetCullingDebugOverlay.tsx) | frame:52 |
| [frontend/src/features/planet/culling/PlanetCullingRoot.tsx](../frontend/src/features/planet/culling/PlanetCullingRoot.tsx) | frame:59 |
| [frontend/src/features/planet/ember/EmberLeafWeather.tsx](../frontend/src/features/planet/ember/EmberLeafWeather.tsx) | frame:41 |
| [frontend/src/features/planet/ember/EmberPlanetWorldRenderer.tsx](../frontend/src/features/planet/ember/EmberPlanetWorldRenderer.tsx) | frame:251 |
| [frontend/src/features/planet/ember/EmberWind.tsx](../frontend/src/features/planet/ember/EmberWind.tsx) | frame:11 |
| [frontend/src/features/planet/ice/IcePlateRenderer.tsx](../frontend/src/features/planet/ice/IcePlateRenderer.tsx) | frame:255 |
| [frontend/src/features/planet/objects/rendering/ObjectColliderStreaming.tsx](../frontend/src/features/planet/objects/rendering/ObjectColliderStreaming.tsx) | frame:119 |
| [frontend/src/features/planet/objects/rendering/ObstacleBreakVFX.tsx](../frontend/src/features/planet/objects/rendering/ObstacleBreakVFX.tsx) | frame:43 |
| [frontend/src/features/planet/snow/rendering/SnowAtmosphere.tsx](../frontend/src/features/planet/snow/rendering/SnowAtmosphere.tsx) | frame:61 |
| [frontend/src/features/planet/snow/rendering/SnowShellRenderer.tsx](../frontend/src/features/planet/snow/rendering/SnowShellRenderer.tsx) | frame:401 |
| [frontend/src/features/planet/snow/rendering/TerrainColliderStreamer.tsx](../frontend/src/features/planet/snow/rendering/TerrainColliderStreamer.tsx) | frame:194 |
| [frontend/src/features/player/PlayerMovementVFX.tsx](../frontend/src/features/player/PlayerMovementVFX.tsx) | frame:22 |
| [frontend/src/features/player/PlayerRenderer.tsx](../frontend/src/features/player/PlayerRenderer.tsx) | frame:198 |
| [frontend/src/features/player/RemotePlayerRenderer.tsx](../frontend/src/features/player/RemotePlayerRenderer.tsx) | frame:133 |
| [frontend/src/features/player/components/PlayerNightLight.tsx](../frontend/src/features/player/components/PlayerNightLight.tsx) | frame:20 |
| [frontend/src/features/player/components/ProceduralPlayerModel.tsx](../frontend/src/features/player/components/ProceduralPlayerModel.tsx) | frame:80 |
| [frontend/src/features/player/death/components/PlayerDeathNetworkBridge.tsx](../frontend/src/features/player/death/components/PlayerDeathNetworkBridge.tsx) | timer:13 |
| [frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts](../frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts) | frame:112 |
| [frontend/src/features/progression/AutoAttackDrones.tsx](../frontend/src/features/progression/AutoAttackDrones.tsx) | frame:32 |
| [frontend/src/features/progression/ProgressionHud.tsx](../frontend/src/features/progression/ProgressionHud.tsx) | timer:53 |
| [frontend/src/features/progression/SkillEffects.tsx](../frontend/src/features/progression/SkillEffects.tsx) | frame:23 |
| [frontend/src/features/shadow/CSMProvider.tsx](../frontend/src/features/shadow/CSMProvider.tsx) | frame:93 |
| [frontend/src/features/snowball/RemoteSnowballRenderer.tsx](../frontend/src/features/snowball/RemoteSnowballRenderer.tsx) | frame:100 |
| [frontend/src/features/snowball/SnowballRenderer.tsx](../frontend/src/features/snowball/SnowballRenderer.tsx) | frame:66, frame:120, frame:188 |
| [frontend/src/features/snowball/SnowballSkidMarks.tsx](../frontend/src/features/snowball/SnowballSkidMarks.tsx) | frame:235 |
| [frontend/src/features/snowball/lifecycles/SnowGameplayTick.tsx](../frontend/src/features/snowball/lifecycles/SnowGameplayTick.tsx) | frame:17 |
| [frontend/src/features/snowball/stores/useHitCooldownStore.ts](../frontend/src/features/snowball/stores/useHitCooldownStore.ts) | timer:57 |
| [frontend/src/features/social/friends/components/friendTestUI.tsx](../frontend/src/features/social/friends/components/friendTestUI.tsx) | timer:30 |
| [frontend/src/features/time/CelestialVisuals.tsx](../frontend/src/features/time/CelestialVisuals.tsx) | frame:297 |
| [frontend/src/features/time/SunPositionGizmo.tsx](../frontend/src/features/time/SunPositionGizmo.tsx) | frame:9 |
| [frontend/src/features/time/TimeSystem.tsx](../frontend/src/features/time/TimeSystem.tsx) | frame:97 |
| [frontend/src/features/ui/components/BrowserTab.tsx](../frontend/src/features/ui/components/BrowserTab.tsx) | timer:39 |
| [frontend/src/features/ui/components/Crosshair.tsx](../frontend/src/features/ui/components/Crosshair.tsx) | rAF:33, rAF:36 |
| [frontend/src/features/ui/components/EscapeMenu.tsx](../frontend/src/features/ui/components/EscapeMenu.tsx) | rAF:56, rAF:56, rAF:68, rAF:68, rAF:119 |
| [frontend/src/features/ui/components/Minimap.tsx](../frontend/src/features/ui/components/Minimap.tsx) | rAF:151, rAF:154 |
| [frontend/src/features/ui/components/Nametag.tsx](../frontend/src/features/ui/components/Nametag.tsx) | frame:23 |
| [frontend/src/features/ui/components/Panel.tsx](../frontend/src/features/ui/components/Panel.tsx) | frame:36 |
| [frontend/src/features/ui/components/PlayerCompass.tsx](../frontend/src/features/ui/components/PlayerCompass.tsx) | rAF:53, rAF:116 |
| [frontend/src/features/ui/components/WeaponHud.tsx](../frontend/src/features/ui/components/WeaponHud.tsx) | rAF:17, rAF:19 |
| [frontend/src/features/effects/explosion/GrenadeExplosionFxRenderer.tsx](../frontend/src/features/effects/explosion/GrenadeExplosionFxRenderer.tsx) | frame:29 |
| [frontend/src/features/weapon/GrenadeRenderer.tsx](../frontend/src/features/weapon/GrenadeRenderer.tsx) | rAF:81, rAF:84 |
| [frontend/src/features/weapon/PlayerHeldWeaponRenderer.tsx](../frontend/src/features/weapon/PlayerHeldWeaponRenderer.tsx) | frame:31 |
| [frontend/src/features/weapon/WeaponFireFxRenderer.tsx](../frontend/src/features/weapon/WeaponFireFxRenderer.tsx) | frame:44 |
| [frontend/src/features/weapon/components/GrenadeTrajectoryPreview.tsx](../frontend/src/features/weapon/components/GrenadeTrajectoryPreview.tsx) | frame:61 |
| [frontend/src/features/weapon/lifecycles/WeaponGameplayTick.tsx](../frontend/src/features/weapon/lifecycles/WeaponGameplayTick.tsx) | frame:61, frame:73, frame:82 |
| [frontend/src/features/weather/GlobalWindSystem.tsx](../frontend/src/features/weather/GlobalWindSystem.tsx) | frame:27 |
| [frontend/src/features/weather/LowPolyWeather.tsx](../frontend/src/features/weather/LowPolyWeather.tsx) | frame:425, rAF:362 |
| [frontend/src/features/weather/PlayerWindEffect.tsx](../frontend/src/features/weather/PlayerWindEffect.tsx) | frame:165 |
| [frontend/src/features/weather/WeatherScreenOverlay.tsx](../frontend/src/features/weather/WeatherScreenOverlay.tsx) | rAF:271, rAF:293, rAF:295 |
| [frontend/src/global/components/PhysicsWrapper.tsx](../frontend/src/global/components/PhysicsWrapper.tsx) | physics-hook:9, physics-hook:12 |
| [frontend/src/global/components/canvas/helpers/LandingPerformanceTracker.tsx](../frontend/src/global/components/canvas/helpers/LandingPerformanceTracker.tsx) | frame:14, physics-hook:12, physics-hook:13 |
| [frontend/src/global/components/canvas/helpers/SceneMonitor.tsx](../frontend/src/global/components/canvas/helpers/SceneMonitor.tsx) | frame:115, frame:121, frame:127, frame:133, frame:138 |
| [frontend/src/global/components/canvas/models/DynamicBoxObstacle.tsx](../frontend/src/global/components/canvas/models/DynamicBoxObstacle.tsx) | frame:50 |
| [frontend/src/global/components/canvas/models/DynamicSphereObstacle.tsx](../frontend/src/global/components/canvas/models/DynamicSphereObstacle.tsx) | frame:54 |
| [frontend/src/global/hooks/leva/useSnowballLeva.ts](../frontend/src/global/hooks/leva/useSnowballLeva.ts) | timer:53 |
| [frontend/src/global/lifecycles/NetworkEventDrainer.tsx](../frontend/src/global/lifecycles/NetworkEventDrainer.tsx) | frame:41, frame:50 |
| [frontend/src/global/lifecycles/NetworkTick.tsx](../frontend/src/global/lifecycles/NetworkTick.tsx) | frame:92 |
| [frontend/src/global/lifecycles/PhysicsTick.tsx](../frontend/src/global/lifecycles/PhysicsTick.tsx) | frame:17 |
| [frontend/src/global/lifecycles/WorldTick.tsx](../frontend/src/global/lifecycles/WorldTick.tsx) | frame:31, physics-hook:24 |
| [frontend/src/global/utils/loadingMetrics.ts](../frontend/src/global/utils/loadingMetrics.ts) | rAF:258, rAF:278 |
| [frontend/src/scenes/EntryScreen.tsx](../frontend/src/scenes/EntryScreen.tsx) | rAF:55, rAF:72 |
| [frontend/src/scenes/PlanetBackground.tsx](../frontend/src/scenes/PlanetBackground.tsx) | frame:179, frame:362, frame:393, frame:480, frame:1076 |
| [frontend/src/scenes/PlanetGameplayOverlay.tsx](../frontend/src/scenes/PlanetGameplayOverlay.tsx) | rAF:41, rAF:42 |
| [frontend/src/scenes/PlanetReturnOverlay.tsx](../frontend/src/scenes/PlanetReturnOverlay.tsx) | rAF:15, rAF:16 |
| [frontend/src/scenes/SnowPlanetScene.tsx](../frontend/src/scenes/SnowPlanetScene.tsx) | rAF:44, rAF:52, rAF:54 |
| [frontend/src/scenes/entry/EntryMiniaturePlanet.tsx](../frontend/src/scenes/entry/EntryMiniaturePlanet.tsx) | frame:535 |
| [frontend/src/scenes/entry/entryPlanetTransitionState.ts](../frontend/src/scenes/entry/entryPlanetTransitionState.ts) | rAF:40, rAF:44 |
| [frontend/src/scenes/test/SnowTestScene.tsx](../frontend/src/scenes/test/SnowTestScene.tsx) | frame:88 |
| [frontend/src/scenes/test/SoundTestScene.tsx](../frontend/src/scenes/test/SoundTestScene.tsx) | frame:43 |
| [frontend/src/scripts/_test-cloud-mask-browser.ts](../frontend/src/scripts/_test-cloud-mask-browser.ts) | rAF:80 |
| [frontend/src/scripts/_test-preparation-output-browser.ts](../frontend/src/scripts/_test-preparation-output-browser.ts) | rAF:24 |

## 전체 소스 목록

| 파일 | 행 수 | 탐색 신호 |
|---|---:|---|
| [backend/src/main/java/com/example/planet_server/PlanetServerApplication.java](../backend/src/main/java/com/example/planet_server/PlanetServerApplication.java) | 17 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AdminAccounts.java](../backend/src/main/java/com/example/planet_server/auth/AdminAccounts.java) | 34 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AuthApiException.java](../backend/src/main/java/com/example/planet_server/auth/AuthApiException.java) | 18 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AuthController.java](../backend/src/main/java/com/example/planet_server/auth/AuthController.java) | 89 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AuthExceptionHandler.java](../backend/src/main/java/com/example/planet_server/auth/AuthExceptionHandler.java) | 23 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AuthRequest.java](../backend/src/main/java/com/example/planet_server/auth/AuthRequest.java) | 11 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AuthResponse.java](../backend/src/main/java/com/example/planet_server/auth/AuthResponse.java) | 8 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/AuthService.java](../backend/src/main/java/com/example/planet_server/auth/AuthService.java) | 130 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/auth/EmailRequest.java](../backend/src/main/java/com/example/planet_server/auth/EmailRequest.java) | 8 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/config/ConsoleShutdownRunner.java](../backend/src/main/java/com/example/planet_server/config/ConsoleShutdownRunner.java) | 55 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/config/EnvFileLoader.java](../backend/src/main/java/com/example/planet_server/config/EnvFileLoader.java) | 61 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/config/FirebaseTokenAuthenticationFilter.java](../backend/src/main/java/com/example/planet_server/config/FirebaseTokenAuthenticationFilter.java) | 44 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/config/SecurityConfig.java](../backend/src/main/java/com/example/planet_server/config/SecurityConfig.java) | 64 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/ActivityLeases.java](../backend/src/main/java/com/example/planet_server/dedicated/ActivityLeases.java) | 38 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/CombatBudget.java](../backend/src/main/java/com/example/planet_server/dedicated/CombatBudget.java) | 85 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/CombatCollisionWorld.java](../backend/src/main/java/com/example/planet_server/dedicated/CombatCollisionWorld.java) | 88 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/CombatStructures.java](../backend/src/main/java/com/example/planet_server/dedicated/CombatStructures.java) | 72 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedClientRegistry.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedClientRegistry.java) | 57 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedRoomRuntime.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedRoomRuntime.java) | 2125 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionErrorCodes.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionErrorCodes.java) | 14 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionException.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionException.java) | 15 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionRegistry.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionRegistry.java) | 221 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedSocketEvents.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSocketEvents.java) | 39 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/DedicatedSocketHandler.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSocketHandler.java) | 804 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/EnemyBalance.java](../backend/src/main/java/com/example/planet_server/dedicated/EnemyBalance.java) | 282 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/EnemyBalanceStore.java](../backend/src/main/java/com/example/planet_server/dedicated/EnemyBalanceStore.java) | 117 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/EnemyType.java](../backend/src/main/java/com/example/planet_server/dedicated/EnemyType.java) | 10 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/MeleeSlots.java](../backend/src/main/java/com/example/planet_server/dedicated/MeleeSlots.java) | 234 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/PlayerProgression.java](../backend/src/main/java/com/example/planet_server/dedicated/PlayerProgression.java) | 249 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/PvpBalance.java](../backend/src/main/java/com/example/planet_server/dedicated/PvpBalance.java) | 21 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/SessionColorSlots.java](../backend/src/main/java/com/example/planet_server/dedicated/SessionColorSlots.java) | 36 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/SessionEntryTiming.java](../backend/src/main/java/com/example/planet_server/dedicated/SessionEntryTiming.java) | 77 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/SnowWorldState.java](../backend/src/main/java/com/example/planet_server/dedicated/SnowWorldState.java) | 234 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/SocketIoConfig.java](../backend/src/main/java/com/example/planet_server/dedicated/SocketIoConfig.java) | 43 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/SocketIoLifecycle.java](../backend/src/main/java/com/example/planet_server/dedicated/SocketIoLifecycle.java) | 39 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedCreateSessionPayload.java](../backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedCreateSessionPayload.java) | 10 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedJoinSessionPayload.java](../backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedJoinSessionPayload.java) | 5 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedNetworkMessage.java](../backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedNetworkMessage.java) | 7 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedSessionView.java](../backend/src/main/java/com/example/planet_server/dedicated/dto/DedicatedSessionView.java) | 15 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedRtdbPaths.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedRtdbPaths.java) | 41 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedServerLease.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedServerLease.java) | 13 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedServerLeaseState.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedServerLeaseState.java) | 13 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedSessionRecord.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedSessionRecord.java) | 144 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedSessionStore.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/DedicatedSessionStore.java) | 20 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedServerLease.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedServerLease.java) | 360 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedSessionStore.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedSessionStore.java) | 216 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/ServerLockLostException.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/ServerLockLostException.java) | 9 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/dedicated/rtdb/ServerLockRecord.java](../backend/src/main/java/com/example/planet_server/dedicated/rtdb/ServerLockRecord.java) | 59 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/firebase/FirebaseAdminProvider.java](../backend/src/main/java/com/example/planet_server/firebase/FirebaseAdminProvider.java) | 117 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/FirestoreUserSettingsRepository.java](../backend/src/main/java/com/example/planet_server/settings/FirestoreUserSettingsRepository.java) | 54 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/SettingsApiException.java](../backend/src/main/java/com/example/planet_server/settings/SettingsApiException.java) | 15 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/SettingsExceptionHandler.java](../backend/src/main/java/com/example/planet_server/settings/SettingsExceptionHandler.java) | 20 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UpdateSettingsRequest.java](../backend/src/main/java/com/example/planet_server/settings/UpdateSettingsRequest.java) | 16 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UserSettingsController.java](../backend/src/main/java/com/example/planet_server/settings/UserSettingsController.java) | 20 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UserSettingsDefaults.java](../backend/src/main/java/com/example/planet_server/settings/UserSettingsDefaults.java) | 53 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UserSettingsMigration.java](../backend/src/main/java/com/example/planet_server/settings/UserSettingsMigration.java) | 49 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UserSettingsRepository.java](../backend/src/main/java/com/example/planet_server/settings/UserSettingsRepository.java) | 8 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UserSettingsService.java](../backend/src/main/java/com/example/planet_server/settings/UserSettingsService.java) | 35 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/settings/UserSettingsValidator.java](../backend/src/main/java/com/example/planet_server/settings/UserSettingsValidator.java) | 95 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/user/UpdateProfileRequest.java](../backend/src/main/java/com/example/planet_server/user/UpdateProfileRequest.java) | 8 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/user/UserProfile.java](../backend/src/main/java/com/example/planet_server/user/UserProfile.java) | 12 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/user/UserProfileController.java](../backend/src/main/java/com/example/planet_server/user/UserProfileController.java) | 65 | 직접 신호 없음 |
| [backend/src/main/java/com/example/planet_server/user/UserProfileService.java](../backend/src/main/java/com/example/planet_server/user/UserProfileService.java) | 172 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/PlanetServerApplicationTests.java](../backend/src/test/java/com/example/planet_server/PlanetServerApplicationTests.java) | 89 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/auth/AdminAccountsTest.java](../backend/src/test/java/com/example/planet_server/auth/AdminAccountsTest.java) | 33 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/config/ConsoleShutdownRunnerTest.java](../backend/src/test/java/com/example/planet_server/config/ConsoleShutdownRunnerTest.java) | 31 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/ActivityLeasesTest.java](../backend/src/test/java/com/example/planet_server/dedicated/ActivityLeasesTest.java) | 101 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/CombatAuthorityTest.java](../backend/src/test/java/com/example/planet_server/dedicated/CombatAuthorityTest.java) | 375 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/CombatLoadTest.java](../backend/src/test/java/com/example/planet_server/dedicated/CombatLoadTest.java) | 106 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/CombatStructuresTest.java](../backend/src/test/java/com/example/planet_server/dedicated/CombatStructuresTest.java) | 31 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/DedicatedRoomRuntimeTest.java](../backend/src/test/java/com/example/planet_server/dedicated/DedicatedRoomRuntimeTest.java) | 498 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/DedicatedSessionRegistryTest.java](../backend/src/test/java/com/example/planet_server/dedicated/DedicatedSessionRegistryTest.java) | 511 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/DedicatedSocketHandlerTest.java](../backend/src/test/java/com/example/planet_server/dedicated/DedicatedSocketHandlerTest.java) | 268 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/EnemyBalanceTest.java](../backend/src/test/java/com/example/planet_server/dedicated/EnemyBalanceTest.java) | 162 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/EnemyBehaviourTest.java](../backend/src/test/java/com/example/planet_server/dedicated/EnemyBehaviourTest.java) | 244 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/EnemyTerrainReactionTest.java](../backend/src/test/java/com/example/planet_server/dedicated/EnemyTerrainReactionTest.java) | 75 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/PlayerProgressionTest.java](../backend/src/test/java/com/example/planet_server/dedicated/PlayerProgressionTest.java) | 178 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/ProgressionAuthorityTest.java](../backend/src/test/java/com/example/planet_server/dedicated/ProgressionAuthorityTest.java) | 503 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/ProgressionLoadTest.java](../backend/src/test/java/com/example/planet_server/dedicated/ProgressionLoadTest.java) | 60 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/SessionAuthorityTest.java](../backend/src/test/java/com/example/planet_server/dedicated/SessionAuthorityTest.java) | 307 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/SessionColorSlotsTest.java](../backend/src/test/java/com/example/planet_server/dedicated/SessionColorSlotsTest.java) | 51 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/SnowWorldStateTest.java](../backend/src/test/java/com/example/planet_server/dedicated/SnowWorldStateTest.java) | 142 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/SnowballKnockbackAuthorityTest.java](../backend/src/test/java/com/example/planet_server/dedicated/SnowballKnockbackAuthorityTest.java) | 253 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/SocketIoLifecycleTest.java](../backend/src/test/java/com/example/planet_server/dedicated/SocketIoLifecycleTest.java) | 79 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/WorldStateDeltaTest.java](../backend/src/test/java/com/example/planet_server/dedicated/WorldStateDeltaTest.java) | 61 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/rtdb/DedicatedRtdbPathsTest.java](../backend/src/test/java/com/example/planet_server/dedicated/rtdb/DedicatedRtdbPathsTest.java) | 57 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/rtdb/DedicatedSessionRecordTest.java](../backend/src/test/java/com/example/planet_server/dedicated/rtdb/DedicatedSessionRecordTest.java) | 88 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedServerLeaseTest.java](../backend/src/test/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedServerLeaseTest.java) | 174 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedSessionStoreTest.java](../backend/src/test/java/com/example/planet_server/dedicated/rtdb/FirebaseDedicatedSessionStoreTest.java) | 134 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/firebase/FirebaseAdminProviderTest.java](../backend/src/test/java/com/example/planet_server/firebase/FirebaseAdminProviderTest.java) | 33 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/settings/SettingsApiTest.java](../backend/src/test/java/com/example/planet_server/settings/SettingsApiTest.java) | 50 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/settings/SettingsFirestoreIntegrationTest.java](../backend/src/test/java/com/example/planet_server/settings/SettingsFirestoreIntegrationTest.java) | 81 | 직접 신호 없음 |
| [backend/src/test/java/com/example/planet_server/settings/UserSettingsServiceTest.java](../backend/src/test/java/com/example/planet_server/settings/UserSettingsServiceTest.java) | 149 | 직접 신호 없음 |
| [frontend/src/App.tsx](../frontend/src/App.tsx) | 126 | 직접 신호 없음 |
| [frontend/src/TriplexContext.ts](../frontend/src/TriplexContext.ts) | 4 | 직접 신호 없음 |
| [frontend/src/TriplexProvider.tsx](../frontend/src/TriplexProvider.tsx) | 10 | 직접 신호 없음 |
| [frontend/src/core/events/HitscanHit.ts](../frontend/src/core/events/HitscanHit.ts) | 71 | 직접 신호 없음 |
| [frontend/src/core/events/SnowballHit.ts](../frontend/src/core/events/SnowballHit.ts) | 33 | 직접 신호 없음 |
| [frontend/src/core/hooks/usePlanetLightBounceEntity.ts](../frontend/src/core/hooks/usePlanetLightBounceEntity.ts) | 23 | 직접 신호 없음 |
| [frontend/src/core/systems/getPlayerLocation.ts](../frontend/src/core/systems/getPlayerLocation.ts) | 16 | ecs 1 |
| [frontend/src/core/systems/snowPushRigSolver.ts](../frontend/src/core/systems/snowPushRigSolver.ts) | 289 | query 1 |
| [frontend/src/core/systems/updateBasicCameraPosition.ts](../frontend/src/core/systems/updateBasicCameraPosition.ts) | 353 | ecs 4 |
| [frontend/src/core/systems/updateCullingSystem.ts](../frontend/src/core/systems/updateCullingSystem.ts) | 454 | upload 1, matrix 13, ecs 1 |
| [frontend/src/core/systems/updateDebugCameraPosition.ts](../frontend/src/core/systems/updateDebugCameraPosition.ts) | 136 | ecs 1 |
| [frontend/src/core/systems/updateDefaultPlayerMovement.ts](../frontend/src/core/systems/updateDefaultPlayerMovement.ts) | 55 | ecs 1 |
| [frontend/src/core/systems/updatePlanetLightBounceSystem.ts](../frontend/src/core/systems/updatePlanetLightBounceSystem.ts) | 29 | traverse 1, ecs 1 |
| [frontend/src/core/systems/updatePlanetSnapSystem.ts](../frontend/src/core/systems/updatePlanetSnapSystem.ts) | 42 | ecs 1 |
| [frontend/src/core/systems/updatePlayerMovement.ts](../frontend/src/core/systems/updatePlayerMovement.ts) | 95 | ecs 4 |
| [frontend/src/core/systems/updatePlayerUpVector.ts](../frontend/src/core/systems/updatePlayerUpVector.ts) | 19 | frame 1, ecs 1 |
| [frontend/src/core/systems/updateSnowPlayerMovement.ts](../frontend/src/core/systems/updateSnowPlayerMovement.ts) | 407 | ecs 3 |
| [frontend/src/core/systems/updateSnowballSystem.ts](../frontend/src/core/systems/updateSnowballSystem.ts) | 368 | query 1, ecs 2 |
| [frontend/src/core/systems/updateTpsAimSystem.ts](../frontend/src/core/systems/updateTpsAimSystem.ts) | 32 | ecs 1 |
| [frontend/src/core/systems/updateTpsPlayerMovement.ts](../frontend/src/core/systems/updateTpsPlayerMovement.ts) | 114 | ecs 2 |
| [frontend/src/core/traits/CharacterRef.ts](../frontend/src/core/traits/CharacterRef.ts) | 268 | query 1 |
| [frontend/src/core/traits/Cullable.ts](../frontend/src/core/traits/Cullable.ts) | 57 | 직접 신호 없음 |
| [frontend/src/core/traits/EnemyRef.ts](../frontend/src/core/traits/EnemyRef.ts) | 60 | 직접 신호 없음 |
| [frontend/src/core/traits/GrenadeRef.ts](../frontend/src/core/traits/GrenadeRef.ts) | 46 | 직접 신호 없음 |
| [frontend/src/core/traits/IsCamera.ts](../frontend/src/core/traits/IsCamera.ts) | 4 | 직접 신호 없음 |
| [frontend/src/core/traits/IsDebugCamera.ts](../frontend/src/core/traits/IsDebugCamera.ts) | 4 | 직접 신호 없음 |
| [frontend/src/core/traits/IsObstacle.ts](../frontend/src/core/traits/IsObstacle.ts) | 5 | 직접 신호 없음 |
| [frontend/src/core/traits/IsPlayer.ts](../frontend/src/core/traits/IsPlayer.ts) | 4 | 직접 신호 없음 |
| [frontend/src/core/traits/NetworkRef.ts](../frontend/src/core/traits/NetworkRef.ts) | 29 | 직접 신호 없음 |
| [frontend/src/core/traits/ObstacleRef.ts](../frontend/src/core/traits/ObstacleRef.ts) | 11 | 직접 신호 없음 |
| [frontend/src/core/traits/PlanetTransform.ts](../frontend/src/core/traits/PlanetTransform.ts) | 6 | 직접 신호 없음 |
| [frontend/src/core/traits/ReceivesPlanetLightBounce.ts](../frontend/src/core/traits/ReceivesPlanetLightBounce.ts) | 4 | 직접 신호 없음 |
| [frontend/src/core/traits/SnowballRef.ts](../frontend/src/core/traits/SnowballRef.ts) | 66 | 직접 신호 없음 |
| [frontend/src/core/traits/TargetDummyRef.ts](../frontend/src/core/traits/TargetDummyRef.ts) | 14 | 직접 신호 없음 |
| [frontend/src/core/traits/ThreeRef.ts](../frontend/src/core/traits/ThreeRef.ts) | 5 | 직접 신호 없음 |
| [frontend/src/core/traits/ThrowableRef.ts](../frontend/src/core/traits/ThrowableRef.ts) | 21 | 직접 신호 없음 |
| [frontend/src/core/traits/WeaponRef.ts](../frontend/src/core/traits/WeaponRef.ts) | 28 | 직접 신호 없음 |
| [frontend/src/db/firebase/config.ts](../frontend/src/db/firebase/config.ts) | 25 | 직접 신호 없음 |
| [frontend/src/db/firebase/firestore.ts](../frontend/src/db/firebase/firestore.ts) | 6 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/adminAccess.ts](../frontend/src/features/accounts/auth/adminAccess.ts) | 11 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/components/authGuard.tsx](../frontend/src/features/accounts/auth/components/authGuard.tsx) | 24 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/components/authManager.tsx](../frontend/src/features/accounts/auth/components/authManager.tsx) | 35 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/components/loginForm.tsx](../frontend/src/features/accounts/auth/components/loginForm.tsx) | 66 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/components/signUpForm.tsx](../frontend/src/features/accounts/auth/components/signUpForm.tsx) | 89 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/components/socialLoginButtons.tsx](../frontend/src/features/accounts/auth/components/socialLoginButtons.tsx) | 49 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/constants.ts](../frontend/src/features/accounts/auth/constants.ts) | 23 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/hooks/useAuth.ts](../frontend/src/features/accounts/auth/hooks/useAuth.ts) | 60 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/hooks/useAuthStateListener.ts](../frontend/src/features/accounts/auth/hooks/useAuthStateListener.ts) | 84 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/services/authProviderFactory.ts](../frontend/src/features/accounts/auth/services/authProviderFactory.ts) | 14 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/services/authService.ts](../frontend/src/features/accounts/auth/services/authService.ts) | 102 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/stores/useAuthStore.ts](../frontend/src/features/accounts/auth/stores/useAuthStore.ts) | 55 | 직접 신호 없음 |
| [frontend/src/features/accounts/auth/types.ts](../frontend/src/features/accounts/auth/types.ts) | 20 | 직접 신호 없음 |
| [frontend/src/features/accounts/logs/hooks/useLog.ts](../frontend/src/features/accounts/logs/hooks/useLog.ts) | 36 | 직접 신호 없음 |
| [frontend/src/features/accounts/logs/services/logService.ts](../frontend/src/features/accounts/logs/services/logService.ts) | 46 | 직접 신호 없음 |
| [frontend/src/features/accounts/logs/types.ts](../frontend/src/features/accounts/logs/types.ts) | 13 | 직접 신호 없음 |
| [frontend/src/features/accounts/saves/hooks/useSaveData.ts](../frontend/src/features/accounts/saves/hooks/useSaveData.ts) | 44 | 직접 신호 없음 |
| [frontend/src/features/accounts/saves/services/saveService.ts](../frontend/src/features/accounts/saves/services/saveService.ts) | 24 | 직접 신호 없음 |
| [frontend/src/features/accounts/saves/types.ts](../frontend/src/features/accounts/saves/types.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/components/SettingsSyncStatus.tsx](../frontend/src/features/accounts/settings/components/SettingsSyncStatus.tsx) | 15 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/constants.ts](../frontend/src/features/accounts/settings/constants.ts) | 11 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/hooks/useSettingsSync.ts](../frontend/src/features/accounts/settings/hooks/useSettingsSync.ts) | 4 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/services/SettingsSyncController.ts](../frontend/src/features/accounts/settings/services/SettingsSyncController.ts) | 202 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/services/settingsService.ts](../frontend/src/features/accounts/settings/services/settingsService.ts) | 13 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/services/settingsSyncRuntime.ts](../frontend/src/features/accounts/settings/services/settingsSyncRuntime.ts) | 67 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/storage/settingsCache.ts](../frontend/src/features/accounts/settings/storage/settingsCache.ts) | 49 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/stores/useSettingsStore.ts](../frontend/src/features/accounts/settings/stores/useSettingsStore.ts) | 36 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/stores/useSettingsSyncStore.ts](../frontend/src/features/accounts/settings/stores/useSettingsSyncStore.ts) | 6 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/types.ts](../frontend/src/features/accounts/settings/types.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/accounts/settings/validateUserSettings.ts](../frontend/src/features/accounts/settings/validateUserSettings.ts) | 58 | 직접 신호 없음 |
| [frontend/src/features/accounts/user/components/userProfile.tsx](../frontend/src/features/accounts/user/components/userProfile.tsx) | 67 | 직접 신호 없음 |
| [frontend/src/features/accounts/user/hooks/useUserProfile.ts](../frontend/src/features/accounts/user/hooks/useUserProfile.ts) | 26 | 직접 신호 없음 |
| [frontend/src/features/accounts/user/services/userService.ts](../frontend/src/features/accounts/user/services/userService.ts) | 103 | 직접 신호 없음 |
| [frontend/src/features/accounts/user/types.ts](../frontend/src/features/accounts/user/types.ts) | 11 | 직접 신호 없음 |
| [frontend/src/features/audio/AudioManager.tsx](../frontend/src/features/audio/AudioManager.tsx) | 36 | 직접 신호 없음 |
| [frontend/src/features/audio/CameraSound.tsx](../frontend/src/features/audio/CameraSound.tsx) | 23 | 직접 신호 없음 |
| [frontend/src/features/audio/SoundObject.tsx](../frontend/src/features/audio/SoundObject.tsx) | 54 | 직접 신호 없음 |
| [frontend/src/features/audio/UiClickSound.tsx](../frontend/src/features/audio/UiClickSound.tsx) | 30 | 직접 신호 없음 |
| [frontend/src/features/audio/sound.ts](../frontend/src/features/audio/sound.ts) | 89 | 직접 신호 없음 |
| [frontend/src/features/audio/soundCatalog.ts](../frontend/src/features/audio/soundCatalog.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/biome/BiomeManager.ts](../frontend/src/features/biome/BiomeManager.ts) | 57 | 직접 신호 없음 |
| [frontend/src/features/biome/PlayerBiomeTracker.tsx](../frontend/src/features/biome/PlayerBiomeTracker.tsx) | 59 | frame 1, query 1, ecs 1 |
| [frontend/src/features/biome/biomeCatalog.ts](../frontend/src/features/biome/biomeCatalog.ts) | 32 | 직접 신호 없음 |
| [frontend/src/features/biome/biomeQuery.ts](../frontend/src/features/biome/biomeQuery.ts) | 134 | 직접 신호 없음 |
| [frontend/src/features/biome/biomeWeights.ts](../frontend/src/features/biome/biomeWeights.ts) | 40 | 직접 신호 없음 |
| [frontend/src/features/biome/classifyBiome.ts](../frontend/src/features/biome/classifyBiome.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/AutumnBiomeEffect.ts](../frontend/src/features/biome/effects/AutumnBiomeEffect.ts) | 20 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/BiomeEffect.ts](../frontend/src/features/biome/effects/BiomeEffect.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/IceBiomeEffect.ts](../frontend/src/features/biome/effects/IceBiomeEffect.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/IslandBiomeEffect.ts](../frontend/src/features/biome/effects/IslandBiomeEffect.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/RockBiomeEffect.ts](../frontend/src/features/biome/effects/RockBiomeEffect.ts) | 17 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/SnowBiomeEffect.ts](../frontend/src/features/biome/effects/SnowBiomeEffect.ts) | 17 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/WaterBiomeEffect.ts](../frontend/src/features/biome/effects/WaterBiomeEffect.ts) | 55 | 직접 신호 없음 |
| [frontend/src/features/biome/effects/index.ts](../frontend/src/features/biome/effects/index.ts) | 7 | 직접 신호 없음 |
| [frontend/src/features/biome/iceField.ts](../frontend/src/features/biome/iceField.ts) | 27 | 직접 신호 없음 |
| [frontend/src/features/biome/index.ts](../frontend/src/features/biome/index.ts) | 29 | 직접 신호 없음 |
| [frontend/src/features/biome/stores/useBiomeStore.ts](../frontend/src/features/biome/stores/useBiomeStore.ts) | 51 | 직접 신호 없음 |
| [frontend/src/features/biome/types.ts](../frontend/src/features/biome/types.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/biome/waterTiming.ts](../frontend/src/features/biome/waterTiming.ts) | 4 | 직접 신호 없음 |
| [frontend/src/features/camera/BasicCameraRenderer.tsx](../frontend/src/features/camera/BasicCameraRenderer.tsx) | 91 | 직접 신호 없음 |
| [frontend/src/features/camera/DebugCameraRenderer.tsx](../frontend/src/features/camera/DebugCameraRenderer.tsx) | 116 | matrix 3 |
| [frontend/src/features/camera/cameraInputBuffer.ts](../frontend/src/features/camera/cameraInputBuffer.ts) | 172 | 직접 신호 없음 |
| [frontend/src/features/camera/constants.ts](../frontend/src/features/camera/constants.ts) | 32 | 직접 신호 없음 |
| [frontend/src/features/camera/debugCameraPrewarmRegistry.ts](../frontend/src/features/camera/debugCameraPrewarmRegistry.ts) | 12 | 직접 신호 없음 |
| [frontend/src/features/camera/hooks/useCameraInput.ts](../frontend/src/features/camera/hooks/useCameraInput.ts) | 43 | 직접 신호 없음 |
| [frontend/src/features/camera/hooks/useDebugCameraInput.ts](../frontend/src/features/camera/hooks/useDebugCameraInput.ts) | 71 | 직접 신호 없음 |
| [frontend/src/features/camera/hooks/usePersistCameraPosition.ts](../frontend/src/features/camera/hooks/usePersistCameraPosition.ts) | 30 | frame 1 |
| [frontend/src/features/camera/landingView.ts](../frontend/src/features/camera/landingView.ts) | 26 | 직접 신호 없음 |
| [frontend/src/features/camera/mouseLook.ts](../frontend/src/features/camera/mouseLook.ts) | 5 | 직접 신호 없음 |
| [frontend/src/features/camera/requestCameraPointerLock.ts](../frontend/src/features/camera/requestCameraPointerLock.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/camera/stores/useCameraStore.ts](../frontend/src/features/camera/stores/useCameraStore.ts) | 27 | 직접 신호 없음 |
| [frontend/src/features/camera/types.ts](../frontend/src/features/camera/types.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/cloud/Cloud.tsx](../frontend/src/features/cloud/Cloud.tsx) | 68 | 직접 신호 없음 |
| [frontend/src/features/cloud/CloudField.tsx](../frontend/src/features/cloud/CloudField.tsx) | 106 | frame 1 |
| [frontend/src/features/cloud/CloudLaunchTransition.tsx](../frontend/src/features/cloud/CloudLaunchTransition.tsx) | 70 | frame 1 |
| [frontend/src/features/cloud/cloudMask.ts](../frontend/src/features/cloud/cloudMask.ts) | 27 | 직접 신호 없음 |
| [frontend/src/features/effects/CollisionPopEmitter.ts](../frontend/src/features/effects/CollisionPopEmitter.ts) | 113 | upload 2 |
| [frontend/src/features/effects/ObstacleBreakEmitter.ts](../frontend/src/features/effects/ObstacleBreakEmitter.ts) | 135 | upload 2 |
| [frontend/src/features/effects/SnowFlurryEmitter.ts](../frontend/src/features/effects/SnowFlurryEmitter.ts) | 114 | upload 1 |
| [frontend/src/features/effects/constants.ts](../frontend/src/features/effects/constants.ts) | 68 | 직접 신호 없음 |
| [frontend/src/features/effects/utils/createSoftCircleTexture.ts](../frontend/src/features/effects/utils/createSoftCircleTexture.ts) | 18 | upload 1 |
| [frontend/src/features/enemy/EnemyProjectileRenderer.tsx](../frontend/src/features/enemy/EnemyProjectileRenderer.tsx) | 102 | frame 1, upload 2, matrix 2 |
| [frontend/src/features/enemy/EnemyRenderer.tsx](../frontend/src/features/enemy/EnemyRenderer.tsx) | 227 | frame 1 |
| [frontend/src/features/enemy/EnemySpawner.tsx](../frontend/src/features/enemy/EnemySpawner.tsx) | 30 | 직접 신호 없음 |
| [frontend/src/features/enemy/EnemyWeakPointMarkers.tsx](../frontend/src/features/enemy/EnemyWeakPointMarkers.tsx) | 54 | frame 1, upload 1, matrix 1, ecs 1 |
| [frontend/src/features/enemy/SlimeFragmentRenderer.tsx](../frontend/src/features/enemy/SlimeFragmentRenderer.tsx) | 73 | frame 1 |
| [frontend/src/features/enemy/components/EnemyHealthBar.tsx](../frontend/src/features/enemy/components/EnemyHealthBar.tsx) | 86 | frame 1, ecs 1 |
| [frontend/src/features/enemy/constants.ts](../frontend/src/features/enemy/constants.ts) | 15 | 직접 신호 없음 |
| [frontend/src/features/enemy/enemyProjectileFeed.ts](../frontend/src/features/enemy/enemyProjectileFeed.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/enemy/lifecycles/EnemyDropItemBridge.tsx](../frontend/src/features/enemy/lifecycles/EnemyDropItemBridge.tsx) | 97 | frame 1, ecs 1 |
| [frontend/src/features/enemy/lifecycles/EnemyGameplayTick.tsx](../frontend/src/features/enemy/lifecycles/EnemyGameplayTick.tsx) | 13 | frame 1 |
| [frontend/src/features/enemy/slimeFragmentEvents.ts](../frontend/src/features/enemy/slimeFragmentEvents.ts) | 44 | 직접 신호 없음 |
| [frontend/src/features/enemy/stores/useEnemyBalanceStore.ts](../frontend/src/features/enemy/stores/useEnemyBalanceStore.ts) | 27 | 직접 신호 없음 |
| [frontend/src/features/enemy/stores/useEnemySpawnStore.ts](../frontend/src/features/enemy/stores/useEnemySpawnStore.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/enemy/systems/processEnemyDeathSystem.ts](../frontend/src/features/enemy/systems/processEnemyDeathSystem.ts) | 13 | 직접 신호 없음 |
| [frontend/src/features/enemy/systems/processEnemyServerStateSystem.ts](../frontend/src/features/enemy/systems/processEnemyServerStateSystem.ts) | 36 | 직접 신호 없음 |
| [frontend/src/features/enemy/types.ts](../frontend/src/features/enemy/types.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/graphic/effects/StunParticleSystems.tsx](../frontend/src/features/graphic/effects/StunParticleSystems.tsx) | 76 | 직접 신호 없음 |
| [frontend/src/features/graphic/effects/StunStars.tsx](../frontend/src/features/graphic/effects/StunStars.tsx) | 142 | frame 2 |
| [frontend/src/features/graphic/gpuPreparation/GpuPreparationProvider.tsx](../frontend/src/features/graphic/gpuPreparation/GpuPreparationProvider.tsx) | 30 | 직접 신호 없음 |
| [frontend/src/features/graphic/gpuPreparation/GpuPreparationRegistry.ts](../frontend/src/features/graphic/gpuPreparation/GpuPreparationRegistry.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/graphic/gpuPreparation/gameplayBackgroundPreparation.ts](../frontend/src/features/graphic/gpuPreparation/gameplayBackgroundPreparation.ts) | 28 | 직접 신호 없음 |
| [frontend/src/features/graphic/gpuPreparation/landingScenePreparation.ts](../frontend/src/features/graphic/gpuPreparation/landingScenePreparation.ts) | 122 | traverse 3, upload 5, matrix 4 |
| [frontend/src/features/graphic/gpuPreparation/planetSelectPreparation.ts](../frontend/src/features/graphic/gpuPreparation/planetSelectPreparation.ts) | 73 | 직접 신호 없음 |
| [frontend/src/features/graphic/gpuPreparation/preparationOutput.ts](../frontend/src/features/graphic/gpuPreparation/preparationOutput.ts) | 14 | 직접 신호 없음 |
| [frontend/src/features/graphic/gpuPreparation/sceneBatchPreparation.ts](../frontend/src/features/graphic/gpuPreparation/sceneBatchPreparation.ts) | 91 | traverse 1 |
| [frontend/src/features/graphic/gpuPreparation/sceneViewPreparation.ts](../frontend/src/features/graphic/gpuPreparation/sceneViewPreparation.ts) | 62 | 직접 신호 없음 |
| [frontend/src/features/graphic/hooks/useDissolveEntry.ts](../frontend/src/features/graphic/hooks/useDissolveEntry.ts) | 209 | frame 1, traverse 1 |
| [frontend/src/features/graphic/materials/FoliageMaterial.ts](../frontend/src/features/graphic/materials/FoliageMaterial.ts) | 45 | 직접 신호 없음 |
| [frontend/src/features/graphic/materials/SnowCoveredMaterial.ts](../frontend/src/features/graphic/materials/SnowCoveredMaterial.ts) | 18 | 직접 신호 없음 |
| [frontend/src/features/graphic/materials/SnowSurfaceMaterial.tsx](../frontend/src/features/graphic/materials/SnowSurfaceMaterial.tsx) | 91 | 직접 신호 없음 |
| [frontend/src/features/graphic/materials/SnowballMaterial.tsx](../frontend/src/features/graphic/materials/SnowballMaterial.tsx) | 39 | frame 1 |
| [frontend/src/features/graphic/materials/StandardNodeMaterial.tsx](../frontend/src/features/graphic/materials/StandardNodeMaterial.tsx) | 14 | 직접 신호 없음 |
| [frontend/src/features/graphic/materials/TerrainBiomeMaterial.ts](../frontend/src/features/graphic/materials/TerrainBiomeMaterial.ts) | 12 | 직접 신호 없음 |
| [frontend/src/features/graphic/materials/WaterMaterial.tsx](../frontend/src/features/graphic/materials/WaterMaterial.tsx) | 33 | 직접 신호 없음 |
| [frontend/src/features/graphic/materials/nodeMaterialUtils.ts](../frontend/src/features/graphic/materials/nodeMaterialUtils.ts) | 14 | 직접 신호 없음 |
| [frontend/src/features/graphic/modifiers/injectDissolveShader.ts](../frontend/src/features/graphic/modifiers/injectDissolveShader.ts) | 22 | upload 1 |
| [frontend/src/features/graphic/modifiers/injectPlanetLightBounceShader.ts](../frontend/src/features/graphic/modifiers/injectPlanetLightBounceShader.ts) | 16 | upload 1 |
| [frontend/src/features/graphic/planetBounceTexture.ts](../frontend/src/features/graphic/planetBounceTexture.ts) | 77 | upload 3 |
| [frontend/src/features/graphic/postprocessing/DashRadialBlurEffect.tsx](../frontend/src/features/graphic/postprocessing/DashRadialBlurEffect.tsx) | 31 | 직접 신호 없음 |
| [frontend/src/features/graphic/postprocessing/DashSpeedLinesEffect.tsx](../frontend/src/features/graphic/postprocessing/DashSpeedLinesEffect.tsx) | 87 | 직접 신호 없음 |
| [frontend/src/features/graphic/postprocessing/PostProcessingManager.tsx](../frontend/src/features/graphic/postprocessing/PostProcessingManager.tsx) | 268 | frame 1, traverse 1 |
| [frontend/src/features/graphic/postprocessing/TimeColorGradingEffect.ts](../frontend/src/features/graphic/postprocessing/TimeColorGradingEffect.ts) | 63 | 직접 신호 없음 |
| [frontend/src/features/graphic/renderer/asyncComputePreparation.ts](../frontend/src/features/graphic/renderer/asyncComputePreparation.ts) | 75 | 직접 신호 없음 |
| [frontend/src/features/graphic/renderer/createWebGPURenderer.ts](../frontend/src/features/graphic/renderer/createWebGPURenderer.ts) | 51 | 직접 신호 없음 |
| [frontend/src/features/graphic/renderer/graphicsPerformanceCounters.ts](../frontend/src/features/graphic/renderer/graphicsPerformanceCounters.ts) | 52 | 직접 신호 없음 |
| [frontend/src/features/graphic/renderer/matchFramebufferCopyFormat.ts](../frontend/src/features/graphic/renderer/matchFramebufferCopyFormat.ts) | 33 | upload 1 |
| [frontend/src/features/graphic/renderer/rendererCapabilities.ts](../frontend/src/features/graphic/renderer/rendererCapabilities.ts) | 72 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/GraphicsRuntimeBridge.tsx](../frontend/src/features/graphic/settings/GraphicsRuntimeBridge.tsx) | 118 | frame 1 |
| [frontend/src/features/graphic/settings/GraphicsRuntimeContext.ts](../frontend/src/features/graphic/settings/GraphicsRuntimeContext.ts) | 17 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/GraphicsSettingsPanel.tsx](../frontend/src/features/graphic/settings/GraphicsSettingsPanel.tsx) | 172 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/graphicsPresetStorage.ts](../frontend/src/features/graphic/settings/graphicsPresetStorage.ts) | 24 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/graphicsSnapshotStorage.ts](../frontend/src/features/graphic/settings/graphicsSnapshotStorage.ts) | 29 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/resolveGraphicsSettings.ts](../frontend/src/features/graphic/settings/resolveGraphicsSettings.ts) | 47 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/snapshots.ts](../frontend/src/features/graphic/settings/snapshots.ts) | 64 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/types.ts](../frontend/src/features/graphic/settings/types.ts) | 49 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/useGraphicsSettingsStore.ts](../frontend/src/features/graphic/settings/useGraphicsSettingsStore.ts) | 152 | 직접 신호 없음 |
| [frontend/src/features/graphic/settings/validateGraphicsSettings.ts](../frontend/src/features/graphic/settings/validateGraphicsSettings.ts) | 62 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/cloudLayerShader.ts](../frontend/src/features/graphic/shader/tsl/cloudLayerShader.ts) | 96 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/cloudNoise.ts](../frontend/src/features/graphic/shader/tsl/cloudNoise.ts) | 131 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/cloudShader.ts](../frontend/src/features/graphic/shader/tsl/cloudShader.ts) | 116 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/cloudTransitionShader.ts](../frontend/src/features/graphic/shader/tsl/cloudTransitionShader.ts) | 119 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/depthOfFieldShader.ts](../frontend/src/features/graphic/shader/tsl/depthOfFieldShader.ts) | 28 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/dissolveShader.ts](../frontend/src/features/graphic/shader/tsl/dissolveShader.ts) | 44 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/foliageShader.ts](../frontend/src/features/graphic/shader/tsl/foliageShader.ts) | 72 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/icePlateShader.ts](../frontend/src/features/graphic/shader/tsl/icePlateShader.ts) | 79 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/invulnerabilityBlinkShader.ts](../frontend/src/features/graphic/shader/tsl/invulnerabilityBlinkShader.ts) | 34 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/optimizedDepthOfField.ts](../frontend/src/features/graphic/shader/tsl/optimizedDepthOfField.ts) | 67 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/planetLightBounceShader.ts](../frontend/src/features/graphic/shader/tsl/planetLightBounceShader.ts) | 75 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/proceduralNoise.ts](../frontend/src/features/graphic/shader/tsl/proceduralNoise.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/snowCoverageShader.ts](../frontend/src/features/graphic/shader/tsl/snowCoverageShader.ts) | 47 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/snowSurfaceShader.ts](../frontend/src/features/graphic/shader/tsl/snowSurfaceShader.ts) | 158 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/snowTrailDepth.ts](../frontend/src/features/graphic/shader/tsl/snowTrailDepth.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/snowballShader.ts](../frontend/src/features/graphic/shader/tsl/snowballShader.ts) | 29 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/terrainBiomeShader.ts](../frontend/src/features/graphic/shader/tsl/terrainBiomeShader.ts) | 24 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/waterShader.ts](../frontend/src/features/graphic/shader/tsl/waterShader.ts) | 140 | 직접 신호 없음 |
| [frontend/src/features/graphic/shader/tsl/windRibbonShader.ts](../frontend/src/features/graphic/shader/tsl/windRibbonShader.ts) | 114 | 직접 신호 없음 |
| [frontend/src/features/graphic/toon/ToonOutlineEffect.tsx](../frontend/src/features/graphic/toon/ToonOutlineEffect.tsx) | 59 | 직접 신호 없음 |
| [frontend/src/features/graphic/toon/toonUniforms.ts](../frontend/src/features/graphic/toon/toonUniforms.ts) | 14 | 직접 신호 없음 |
| [frontend/src/features/graphic/visualPalette.ts](../frontend/src/features/graphic/visualPalette.ts) | 67 | 직접 신호 없음 |
| [frontend/src/features/gravity/SphericalGravitySystem.tsx](../frontend/src/features/gravity/SphericalGravitySystem.tsx) | 45 | frame 1 |
| [frontend/src/features/items/components/DropItemInstances.tsx](../frontend/src/features/items/components/DropItemInstances.tsx) | 71 | frame 1, upload 4, matrix 5 |
| [frontend/src/features/items/components/ItemField.tsx](../frontend/src/features/items/components/ItemField.tsx) | 272 | frame 1, timer 1, upload 2, matrix 2, ecs 2 |
| [frontend/src/features/items/components/ItemTypeBatch.tsx](../frontend/src/features/items/components/ItemTypeBatch.tsx) | 82 | 직접 신호 없음 |
| [frontend/src/features/items/constants.ts](../frontend/src/features/items/constants.ts) | 86 | 직접 신호 없음 |
| [frontend/src/features/items/debugSlots.ts](../frontend/src/features/items/debugSlots.ts) | 65 | ecs 1 |
| [frontend/src/features/items/itemPlacementConfig.ts](../frontend/src/features/items/itemPlacementConfig.ts) | 39 | 직접 신호 없음 |
| [frontend/src/features/items/itemSlots.ts](../frontend/src/features/items/itemSlots.ts) | 76 | 직접 신호 없음 |
| [frontend/src/features/items/stores/useItemEffectStore.ts](../frontend/src/features/items/stores/useItemEffectStore.ts) | 89 | 직접 신호 없음 |
| [frontend/src/features/items/stores/useItemSpawnStore.ts](../frontend/src/features/items/stores/useItemSpawnStore.ts) | 102 | 직접 신호 없음 |
| [frontend/src/features/items/systems/processItemPickupResultSystem.ts](../frontend/src/features/items/systems/processItemPickupResultSystem.ts) | 24 | 직접 신호 없음 |
| [frontend/src/features/items/systems/processItemServerStateSystem.ts](../frontend/src/features/items/systems/processItemServerStateSystem.ts) | 25 | 직접 신호 없음 |
| [frontend/src/features/items/types.ts](../frontend/src/features/items/types.ts) | 30 | 직접 신호 없음 |
| [frontend/src/features/items/utils/createGlowTexture.ts](../frontend/src/features/items/utils/createGlowTexture.ts) | 32 | 직접 신호 없음 |
| [frontend/src/features/killFeed/components/KillFeed.tsx](../frontend/src/features/killFeed/components/KillFeed.tsx) | 47 | 직접 신호 없음 |
| [frontend/src/features/killFeed/stores/useKillFeedStore.ts](../frontend/src/features/killFeed/stores/useKillFeedStore.ts) | 43 | 직접 신호 없음 |
| [frontend/src/features/nameTag/components/NameTagDebugOverlay.tsx](../frontend/src/features/nameTag/components/NameTagDebugOverlay.tsx) | 245 | timer 1 |
| [frontend/src/features/nameTag/components/NameTagLabel.tsx](../frontend/src/features/nameTag/components/NameTagLabel.tsx) | 90 | 직접 신호 없음 |
| [frontend/src/features/nameTag/stores/useNameTagStore.ts](../frontend/src/features/nameTag/stores/useNameTagStore.ts) | 53 | 직접 신호 없음 |
| [frontend/src/features/nameTag/types.ts](../frontend/src/features/nameTag/types.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/network/NetworkManager.tsx](../frontend/src/features/network/NetworkManager.tsx) | 83 | 직접 신호 없음 |
| [frontend/src/features/network/NetworkUI.tsx](../frontend/src/features/network/NetworkUI.tsx) | 522 | 직접 신호 없음 |
| [frontend/src/features/network/SessionSelectScreen.tsx](../frontend/src/features/network/SessionSelectScreen.tsx) | 287 | rAF 1 |
| [frontend/src/features/network/activityConnection.ts](../frontend/src/features/network/activityConnection.ts) | 56 | 직접 신호 없음 |
| [frontend/src/features/network/applyLocalRecovery.ts](../frontend/src/features/network/applyLocalRecovery.ts) | 50 | 직접 신호 없음 |
| [frontend/src/features/network/clearRemoteNetworkState.ts](../frontend/src/features/network/clearRemoteNetworkState.ts) | 89 | 직접 신호 없음 |
| [frontend/src/features/network/client/socketClient.ts](../frontend/src/features/network/client/socketClient.ts) | 28 | 직접 신호 없음 |
| [frontend/src/features/network/client/socketEvents.ts](../frontend/src/features/network/client/socketEvents.ts) | 35 | 직접 신호 없음 |
| [frontend/src/features/network/combatProtocol.ts](../frontend/src/features/network/combatProtocol.ts) | 70 | 직접 신호 없음 |
| [frontend/src/features/network/constants.ts](../frontend/src/features/network/constants.ts) | 5 | 직접 신호 없음 |
| [frontend/src/features/network/hooks/useServerNetwork.ts](../frontend/src/features/network/hooks/useServerNetwork.ts) | 753 | timer 2 |
| [frontend/src/features/network/networkEventQueue.ts](../frontend/src/features/network/networkEventQueue.ts) | 186 | frame 1 |
| [frontend/src/features/network/sendNetworkMessage.ts](../frontend/src/features/network/sendNetworkMessage.ts) | 15 | 직접 신호 없음 |
| [frontend/src/features/network/snowProtocol.ts](../frontend/src/features/network/snowProtocol.ts) | 2 | 직접 신호 없음 |
| [frontend/src/features/network/snowSync.ts](../frontend/src/features/network/snowSync.ts) | 269 | 직접 신호 없음 |
| [frontend/src/features/network/stores/useNetworkStore.ts](../frontend/src/features/network/stores/useNetworkStore.ts) | 72 | 직접 신호 없음 |
| [frontend/src/features/network/types.ts](../frontend/src/features/network/types.ts) | 321 | 직접 신호 없음 |
| [frontend/src/features/planet/Geometry.ts](../frontend/src/features/planet/Geometry.ts) | 337 | upload 2 |
| [frontend/src/features/planet/PlanetGeometryBoundary.tsx](../frontend/src/features/planet/PlanetGeometryBoundary.tsx) | 14 | 직접 신호 없음 |
| [frontend/src/features/planet/WaterRenderer.tsx](../frontend/src/features/planet/WaterRenderer.tsx) | 265 | frame 1, matrix 1 |
| [frontend/src/features/planet/constants.ts](../frontend/src/features/planet/constants.ts) | 46 | 직접 신호 없음 |
| [frontend/src/features/planet/culling/PlanetCullingContext.ts](../frontend/src/features/planet/culling/PlanetCullingContext.ts) | 10 | 직접 신호 없음 |
| [frontend/src/features/planet/culling/PlanetCullingDebugOverlay.tsx](../frontend/src/features/planet/culling/PlanetCullingDebugOverlay.tsx) | 95 | frame 1, upload 2, matrix 3, ecs 1 |
| [frontend/src/features/planet/culling/PlanetCullingRoot.tsx](../frontend/src/features/planet/culling/PlanetCullingRoot.tsx) | 99 | frame 1, matrix 2 |
| [frontend/src/features/planet/ember/EmberGrass.tsx](../frontend/src/features/planet/ember/EmberGrass.tsx) | 22 | 직접 신호 없음 |
| [frontend/src/features/planet/ember/EmberLeafWeather.tsx](../frontend/src/features/planet/ember/EmberLeafWeather.tsx) | 133 | frame 1, ecs 1 |
| [frontend/src/features/planet/ember/EmberPlanetWorldRenderer.tsx](../frontend/src/features/planet/ember/EmberPlanetWorldRenderer.tsx) | 343 | frame 1, ecs 1 |
| [frontend/src/features/planet/ember/EmberVegetation.tsx](../frontend/src/features/planet/ember/EmberVegetation.tsx) | 49 | 직접 신호 없음 |
| [frontend/src/features/planet/ember/EmberWind.tsx](../frontend/src/features/planet/ember/EmberWind.tsx) | 36 | frame 1 |
| [frontend/src/features/planet/ember/emberTerrain.ts](../frontend/src/features/planet/ember/emberTerrain.ts) | 128 | upload 2 |
| [frontend/src/features/planet/hooks/useCullableObject.ts](../frontend/src/features/planet/hooks/useCullableObject.ts) | 129 | 직접 신호 없음 |
| [frontend/src/features/planet/hooks/useProgressiveMeshCount.ts](../frontend/src/features/planet/hooks/useProgressiveMeshCount.ts) | 13 | 직접 신호 없음 |
| [frontend/src/features/planet/ice/IcePlateRenderer.tsx](../frontend/src/features/planet/ice/IcePlateRenderer.tsx) | 346 | frame 1, upload 2 |
| [frontend/src/features/planet/ice/icePlate.worker.ts](../frontend/src/features/planet/ice/icePlate.worker.ts) | 21 | 직접 신호 없음 |
| [frontend/src/features/planet/ice/icePlateGeometry.ts](../frontend/src/features/planet/ice/icePlateGeometry.ts) | 529 | 직접 신호 없음 |
| [frontend/src/features/planet/ice/icePlatePreparation.ts](../frontend/src/features/planet/ice/icePlatePreparation.ts) | 53 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/ProceduralPlanetObjects.tsx](../frontend/src/features/planet/objects/ProceduralPlanetObjects.tsx) | 438 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/bush/config/bushPalette.ts](../frontend/src/features/planet/objects/bush/config/bushPalette.ts) | 8 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/bush/config/bushPresets.ts](../frontend/src/features/planet/objects/bush/config/bushPresets.ts) | 74 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/bush/geometry/proceduralBush.ts](../frontend/src/features/planet/objects/bush/geometry/proceduralBush.ts) | 287 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/bush/rendering/BushBatch.tsx](../frontend/src/features/planet/objects/bush/rendering/BushBatch.tsx) | 92 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/foliage/createFoliageShadowProxy.ts](../frontend/src/features/planet/objects/foliage/createFoliageShadowProxy.ts) | 75 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/foliage/createWatercolorLeafTexture.ts](../frontend/src/features/planet/objects/foliage/createWatercolorLeafTexture.ts) | 69 | upload 1 |
| [frontend/src/features/planet/objects/grass/ProceduralGrass.tsx](../frontend/src/features/planet/objects/grass/ProceduralGrass.tsx) | 194 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/grass/SnowGrass.tsx](../frontend/src/features/planet/objects/grass/SnowGrass.tsx) | 26 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/proceduralPlacement.ts](../frontend/src/features/planet/objects/proceduralPlacement.ts) | 176 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rendering/ObjectColliderStreaming.tsx](../frontend/src/features/planet/objects/rendering/ObjectColliderStreaming.tsx) | 131 | frame 1 |
| [frontend/src/features/planet/objects/rendering/ObjectColliderStreamingContext.ts](../frontend/src/features/planet/objects/rendering/ObjectColliderStreamingContext.ts) | 18 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rendering/ObstacleBreakVFX.tsx](../frontend/src/features/planet/objects/rendering/ObstacleBreakVFX.tsx) | 56 | frame 1 |
| [frontend/src/features/planet/objects/rendering/PlanetObjectColliders.tsx](../frontend/src/features/planet/objects/rendering/PlanetObjectColliders.tsx) | 188 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rendering/objectColliderStream.ts](../frontend/src/features/planet/objects/rendering/objectColliderStream.ts) | 112 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rendering/obstacleColliderRegistry.ts](../frontend/src/features/planet/objects/rendering/obstacleColliderRegistry.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rendering/rockColliderHull.ts](../frontend/src/features/planet/objects/rendering/rockColliderHull.ts) | 36 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rock/config/rockPalette.ts](../frontend/src/features/planet/objects/rock/config/rockPalette.ts) | 9 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rock/config/rockPresets.ts](../frontend/src/features/planet/objects/rock/config/rockPresets.ts) | 165 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/rock/geometry/proceduralRock.ts](../frontend/src/features/planet/objects/rock/geometry/proceduralRock.ts) | 219 | upload 1 |
| [frontend/src/features/planet/objects/rock/rendering/RockBatch.tsx](../frontend/src/features/planet/objects/rock/rendering/RockBatch.tsx) | 93 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/snowyPlanetObjectConfig.ts](../frontend/src/features/planet/objects/snowyPlanetObjectConfig.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/stores/useBrokenObstacleStore.ts](../frontend/src/features/planet/objects/stores/useBrokenObstacleStore.ts) | 37 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/config/broadleafPresets.ts](../frontend/src/features/planet/objects/tree/config/broadleafPresets.ts) | 114 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/config/coniferPresets.ts](../frontend/src/features/planet/objects/tree/config/coniferPresets.ts) | 20 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/config/deadTreePresets.ts](../frontend/src/features/planet/objects/tree/config/deadTreePresets.ts) | 20 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/config/deadwoodPresets.ts](../frontend/src/features/planet/objects/tree/config/deadwoodPresets.ts) | 36 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/config/treePalette.ts](../frontend/src/features/planet/objects/tree/config/treePalette.ts) | 27 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/geometry/coniferGeometry.ts](../frontend/src/features/planet/objects/tree/geometry/coniferGeometry.ts) | 291 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/geometry/deadTreeGeometry.ts](../frontend/src/features/planet/objects/tree/geometry/deadTreeGeometry.ts) | 105 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/geometry/deadwoodGeometry.ts](../frontend/src/features/planet/objects/tree/geometry/deadwoodGeometry.ts) | 132 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/geometry/referenceBroadleaf.ts](../frontend/src/features/planet/objects/tree/geometry/referenceBroadleaf.ts) | 360 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/rendering/ConiferBatch.tsx](../frontend/src/features/planet/objects/tree/rendering/ConiferBatch.tsx) | 101 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/rendering/DeadTreeBatch.tsx](../frontend/src/features/planet/objects/tree/rendering/DeadTreeBatch.tsx) | 55 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/rendering/DeadwoodBatch.tsx](../frontend/src/features/planet/objects/tree/rendering/DeadwoodBatch.tsx) | 62 | 직접 신호 없음 |
| [frontend/src/features/planet/objects/tree/rendering/ReferenceBroadleafBatch.tsx](../frontend/src/features/planet/objects/tree/rendering/ReferenceBroadleafBatch.tsx) | 108 | 직접 신호 없음 |
| [frontend/src/features/planet/planetBounceMapData.ts](../frontend/src/features/planet/planetBounceMapData.ts) | 169 | 직접 신호 없음 |
| [frontend/src/features/planet/planetColliderGeometry.ts](../frontend/src/features/planet/planetColliderGeometry.ts) | 225 | 직접 신호 없음 |
| [frontend/src/features/planet/planetGeometry.worker.ts](../frontend/src/features/planet/planetGeometry.worker.ts) | 167 | 직접 신호 없음 |
| [frontend/src/features/planet/planetGeometryCache.ts](../frontend/src/features/planet/planetGeometryCache.ts) | 90 | 직접 신호 없음 |
| [frontend/src/features/planet/planetGeometryResource.ts](../frontend/src/features/planet/planetGeometryResource.ts) | 91 | 직접 신호 없음 |
| [frontend/src/features/planet/planetGeometryWorkerRun.ts](../frontend/src/features/planet/planetGeometryWorkerRun.ts) | 49 | 직접 신호 없음 |
| [frontend/src/features/planet/renderLayers.ts](../frontend/src/features/planet/renderLayers.ts) | 4 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/config/constants.ts](../frontend/src/features/planet/snow/config/constants.ts) | 9 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/depth/SnowChunkStore.ts](../frontend/src/features/planet/snow/depth/SnowChunkStore.ts) | 309 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/depth/SnowDepthField.ts](../frontend/src/features/planet/snow/depth/SnowDepthField.ts) | 338 | upload 1, matrix 1 |
| [frontend/src/features/planet/snow/depth/WebGlSnowDepthBackend.ts](../frontend/src/features/planet/snow/depth/WebGlSnowDepthBackend.ts) | 492 | upload 3 |
| [frontend/src/features/planet/snow/depth/WebGpuSnowDepthBackend.ts](../frontend/src/features/planet/snow/depth/WebGpuSnowDepthBackend.ts) | 490 | upload 3 |
| [frontend/src/features/planet/snow/depth/snowDepthBackend.ts](../frontend/src/features/planet/snow/depth/snowDepthBackend.ts) | 53 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/depth/snowDepthMath.ts](../frontend/src/features/planet/snow/depth/snowDepthMath.ts) | 130 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/geometry/IndexedIcosahedron.ts](../frontend/src/features/planet/snow/geometry/IndexedIcosahedron.ts) | 561 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/geometry/SnowGeometry.ts](../frontend/src/features/planet/snow/geometry/SnowGeometry.ts) | 719 | upload 1 |
| [frontend/src/features/planet/snow/geometry/SnowableAttribute.ts](../frontend/src/features/planet/snow/geometry/SnowableAttribute.ts) | 25 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/geometry/snowLodCache.ts](../frontend/src/features/planet/snow/geometry/snowLodCache.ts) | 52 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/geometry/snowLodPreparation.ts](../frontend/src/features/planet/snow/geometry/snowLodPreparation.ts) | 87 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/geometry/snowSubchunk.worker.ts](../frontend/src/features/planet/snow/geometry/snowSubchunk.worker.ts) | 64 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/impact/SnowImpactHillRenderer.tsx](../frontend/src/features/planet/snow/impact/SnowImpactHillRenderer.tsx) | 123 | upload 1 |
| [frontend/src/features/planet/snow/impact/SnowImpactHillStore.ts](../frontend/src/features/planet/snow/impact/SnowImpactHillStore.ts) | 379 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/index.ts](../frontend/src/features/planet/snow/index.ts) | 21 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/rendering/SnowAtmosphere.tsx](../frontend/src/features/planet/snow/rendering/SnowAtmosphere.tsx) | 113 | frame 1 |
| [frontend/src/features/planet/snow/rendering/SnowShellRenderer.tsx](../frontend/src/features/planet/snow/rendering/SnowShellRenderer.tsx) | 905 | frame 1, upload 1, matrix 4 |
| [frontend/src/features/planet/snow/rendering/SnowSurfaceProvider.tsx](../frontend/src/features/planet/snow/rendering/SnowSurfaceProvider.tsx) | 29 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/rendering/SnowyPlanetObjects.tsx](../frontend/src/features/planet/snow/rendering/SnowyPlanetObjects.tsx) | 53 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/rendering/SnowyPlanetRenderer.tsx](../frontend/src/features/planet/snow/rendering/SnowyPlanetRenderer.tsx) | 140 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/rendering/SnowyPlanetWorldRenderer.tsx](../frontend/src/features/planet/snow/rendering/SnowyPlanetWorldRenderer.tsx) | 121 | 직접 신호 없음 |
| [frontend/src/features/planet/snow/rendering/TerrainColliderStreamer.tsx](../frontend/src/features/planet/snow/rendering/TerrainColliderStreamer.tsx) | 252 | frame 1 |
| [frontend/src/features/planet/sphericalSubchunkGeometry.ts](../frontend/src/features/planet/sphericalSubchunkGeometry.ts) | 129 | 직접 신호 없음 |
| [frontend/src/features/planet/terrainElevation.ts](../frontend/src/features/planet/terrainElevation.ts) | 573 | 직접 신호 없음 |
| [frontend/src/features/planet/terrainSurfaceIndex.ts](../frontend/src/features/planet/terrainSurfaceIndex.ts) | 322 | 직접 신호 없음 |
| [frontend/src/features/player/PlayerMovementVFX.tsx](../frontend/src/features/player/PlayerMovementVFX.tsx) | 51 | frame 1, ecs 1 |
| [frontend/src/features/player/PlayerRenderer.tsx](../frontend/src/features/player/PlayerRenderer.tsx) | 456 | frame 1, traverse 1, ecs 2 |
| [frontend/src/features/player/RemotePlayerRenderer.tsx](../frontend/src/features/player/RemotePlayerRenderer.tsx) | 281 | frame 1 |
| [frontend/src/features/player/RemotePlayersRenderer.tsx](../frontend/src/features/player/RemotePlayersRenderer.tsx) | 25 | 직접 신호 없음 |
| [frontend/src/features/player/bodyScale.ts](../frontend/src/features/player/bodyScale.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/player/components/PlayerNightLight.tsx](../frontend/src/features/player/components/PlayerNightLight.tsx) | 48 | frame 1 |
| [frontend/src/features/player/components/ProceduralPlayerModel.tsx](../frontend/src/features/player/components/ProceduralPlayerModel.tsx) | 168 | frame 1, traverse 1 |
| [frontend/src/features/player/constants.ts](../frontend/src/features/player/constants.ts) | 51 | 직접 신호 없음 |
| [frontend/src/features/player/death/components/PlayerDeathNetworkBridge.tsx](../frontend/src/features/player/death/components/PlayerDeathNetworkBridge.tsx) | 30 | timer 1 |
| [frontend/src/features/player/death/components/PlayerDeathOverlay.tsx](../frontend/src/features/player/death/components/PlayerDeathOverlay.tsx) | 91 | 직접 신호 없음 |
| [frontend/src/features/player/death/components/player-death-overlay.css](../frontend/src/features/player/death/components/player-death-overlay.css) | 89 | 직접 신호 없음 |
| [frontend/src/features/player/death/deathMessages.ts](../frontend/src/features/player/death/deathMessages.ts) | 30 | 직접 신호 없음 |
| [frontend/src/features/player/death/index.ts](../frontend/src/features/player/death/index.ts) | 7 | 직접 신호 없음 |
| [frontend/src/features/player/death/stores/usePlayerDeathStore.ts](../frontend/src/features/player/death/stores/usePlayerDeathStore.ts) | 93 | 직접 신호 없음 |
| [frontend/src/features/player/death/types.ts](../frontend/src/features/player/death/types.ts) | 17 | 직접 신호 없음 |
| [frontend/src/features/player/groundProbe.ts](../frontend/src/features/player/groundProbe.ts) | 28 | query 1 |
| [frontend/src/features/player/hooks/useInputListener.ts](../frontend/src/features/player/hooks/useInputListener.ts) | 59 | 직접 신호 없음 |
| [frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts](../frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts) | 276 | frame 1, matrix 1 |
| [frontend/src/features/player/movementBurst.ts](../frontend/src/features/player/movementBurst.ts) | 32 | 직접 신호 없음 |
| [frontend/src/features/player/playerColor.ts](../frontend/src/features/player/playerColor.ts) | 25 | 직접 신호 없음 |
| [frontend/src/features/player/playerStun.ts](../frontend/src/features/player/playerStun.ts) | 21 | 직접 신호 없음 |
| [frontend/src/features/player/remotePlayerRegistry.ts](../frontend/src/features/player/remotePlayerRegistry.ts) | 11 | 직접 신호 없음 |
| [frontend/src/features/player/stores/useCharacterInputStore.ts](../frontend/src/features/player/stores/useCharacterInputStore.ts) | 16 | 직접 신호 없음 |
| [frontend/src/features/player/stores/usePlayerStatsStore.ts](../frontend/src/features/player/stores/usePlayerStatsStore.ts) | 70 | 직접 신호 없음 |
| [frontend/src/features/player/stores/useRemotePlayerStore.ts](../frontend/src/features/player/stores/useRemotePlayerStore.ts) | 61 | 직접 신호 없음 |
| [frontend/src/features/player/stores/useTouchInputStore.ts](../frontend/src/features/player/stores/useTouchInputStore.ts) | 21 | 직접 신호 없음 |
| [frontend/src/features/player/systems/processPlayerDamageSystem.ts](../frontend/src/features/player/systems/processPlayerDamageSystem.ts) | 50 | 직접 신호 없음 |
| [frontend/src/features/player/types.ts](../frontend/src/features/player/types.ts) | 26 | 직접 신호 없음 |
| [frontend/src/features/progression/AutoAttackDrones.tsx](../frontend/src/features/progression/AutoAttackDrones.tsx) | 97 | frame 1, upload 2, matrix 2 |
| [frontend/src/features/progression/ProgressionHud.tsx](../frontend/src/features/progression/ProgressionHud.tsx) | 122 | timer 1 |
| [frontend/src/features/progression/SkillEffects.tsx](../frontend/src/features/progression/SkillEffects.tsx) | 74 | frame 1, upload 3, matrix 2 |
| [frontend/src/features/progression/catalog.ts](../frontend/src/features/progression/catalog.ts) | 37 | 직접 신호 없음 |
| [frontend/src/features/progression/droneRegistry.ts](../frontend/src/features/progression/droneRegistry.ts) | 18 | 직접 신호 없음 |
| [frontend/src/features/progression/progression.css](../frontend/src/features/progression/progression.css) | 31 | 직접 신호 없음 |
| [frontend/src/features/progression/progressionInput.ts](../frontend/src/features/progression/progressionInput.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/progression/skillEffectQueue.ts](../frontend/src/features/progression/skillEffectQueue.ts) | 14 | 직접 신호 없음 |
| [frontend/src/features/progression/types.ts](../frontend/src/features/progression/types.ts) | 48 | 직접 신호 없음 |
| [frontend/src/features/progression/useProgressionStore.ts](../frontend/src/features/progression/useProgressionStore.ts) | 41 | 직접 신호 없음 |
| [frontend/src/features/shadow/CSMProvider.tsx](../frontend/src/features/shadow/CSMProvider.tsx) | 145 | frame 1, matrix 3 |
| [frontend/src/features/shadow/GraphicsCSMShadowNode.ts](../frontend/src/features/shadow/GraphicsCSMShadowNode.ts) | 70 | 직접 신호 없음 |
| [frontend/src/features/shadow/shadowLayers.ts](../frontend/src/features/shadow/shadowLayers.ts) | 3 | 직접 신호 없음 |
| [frontend/src/features/snowball/RemoteSnowballRenderer.tsx](../frontend/src/features/snowball/RemoteSnowballRenderer.tsx) | 290 | frame 1, query 1 |
| [frontend/src/features/snowball/SnowballRenderer.tsx](../frontend/src/features/snowball/SnowballRenderer.tsx) | 282 | frame 3 |
| [frontend/src/features/snowball/SnowballScoreboard.tsx](../frontend/src/features/snowball/SnowballScoreboard.tsx) | 116 | 직접 신호 없음 |
| [frontend/src/features/snowball/SnowballSkidMarks.tsx](../frontend/src/features/snowball/SnowballSkidMarks.tsx) | 540 | frame 1, upload 4 |
| [frontend/src/features/snowball/clipTrailToTerrain.ts](../frontend/src/features/snowball/clipTrailToTerrain.ts) | 130 | 직접 신호 없음 |
| [frontend/src/features/snowball/constants.ts](../frontend/src/features/snowball/constants.ts) | 43 | 직접 신호 없음 |
| [frontend/src/features/snowball/createSnowTrailSurfaceMaterial.ts](../frontend/src/features/snowball/createSnowTrailSurfaceMaterial.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/snowball/debug/SnowballDummy.tsx](../frontend/src/features/snowball/debug/SnowballDummy.tsx) | 198 | ecs 1 |
| [frontend/src/features/snowball/debug/useSnowballDummyStore.ts](../frontend/src/features/snowball/debug/useSnowballDummyStore.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/snowball/lifecycles/SnowGameplayTick.tsx](../frontend/src/features/snowball/lifecycles/SnowGameplayTick.tsx) | 36 | frame 1, ecs 1 |
| [frontend/src/features/snowball/score.ts](../frontend/src/features/snowball/score.ts) | 45 | 직접 신호 없음 |
| [frontend/src/features/snowball/snowTrailCorner.ts](../frontend/src/features/snowball/snowTrailCorner.ts) | 7 | 직접 신호 없음 |
| [frontend/src/features/snowball/stores/useHitCooldownStore.ts](../frontend/src/features/snowball/stores/useHitCooldownStore.ts) | 69 | timer 1 |
| [frontend/src/features/snowball/stores/useRemoteSnowballStore.ts](../frontend/src/features/snowball/stores/useRemoteSnowballStore.ts) | 139 | 직접 신호 없음 |
| [frontend/src/features/snowball/stores/useSnowballStore.ts](../frontend/src/features/snowball/stores/useSnowballStore.ts) | 107 | 직접 신호 없음 |
| [frontend/src/features/snowball/systems/predictedKnockback.ts](../frontend/src/features/snowball/systems/predictedKnockback.ts) | 24 | 직접 신호 없음 |
| [frontend/src/features/snowball/systems/processDefensiveHit.ts](../frontend/src/features/snowball/systems/processDefensiveHit.ts) | 77 | ecs 2 |
| [frontend/src/features/snowball/systems/processOffensiveHit.ts](../frontend/src/features/snowball/systems/processOffensiveHit.ts) | 49 | ecs 1 |
| [frontend/src/features/snowball/utils/calcRemoteHitDamage.ts](../frontend/src/features/snowball/utils/calcRemoteHitDamage.ts) | 32 | 직접 신호 없음 |
| [frontend/src/features/snowball/utils/createNoisySnowballGeometry.ts](../frontend/src/features/snowball/utils/createNoisySnowballGeometry.ts) | 35 | upload 1 |
| [frontend/src/features/snowball/utils/probeSnowballGround.ts](../frontend/src/features/snowball/utils/probeSnowballGround.ts) | 91 | query 2 |
| [frontend/src/features/snowball/utils/snowballContact.ts](../frontend/src/features/snowball/utils/snowballContact.ts) | 13 | 직접 신호 없음 |
| [frontend/src/features/social/chat/components/chatTestUI.tsx](../frontend/src/features/social/chat/components/chatTestUI.tsx) | 206 | 직접 신호 없음 |
| [frontend/src/features/social/chat/constants.ts](../frontend/src/features/social/chat/constants.ts) | 9 | 직접 신호 없음 |
| [frontend/src/features/social/chat/hooks/useChat.ts](../frontend/src/features/social/chat/hooks/useChat.ts) | 149 | 직접 신호 없음 |
| [frontend/src/features/social/chat/services/directMessageService.ts](../frontend/src/features/social/chat/services/directMessageService.ts) | 55 | 직접 신호 없음 |
| [frontend/src/features/social/chat/stores/useChatStore.ts](../frontend/src/features/social/chat/stores/useChatStore.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/social/chat/types.ts](../frontend/src/features/social/chat/types.ts) | 21 | 직접 신호 없음 |
| [frontend/src/features/social/friends/components/friendTestUI.tsx](../frontend/src/features/social/friends/components/friendTestUI.tsx) | 171 | timer 1 |
| [frontend/src/features/social/friends/hooks/useFriends.ts](../frontend/src/features/social/friends/hooks/useFriends.ts) | 135 | 직접 신호 없음 |
| [frontend/src/features/social/friends/services/friendService.ts](../frontend/src/features/social/friends/services/friendService.ts) | 166 | 직접 신호 없음 |
| [frontend/src/features/social/friends/services/presenceService.ts](../frontend/src/features/social/friends/services/presenceService.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/social/friends/stores/useFriendStore.ts](../frontend/src/features/social/friends/stores/useFriendStore.ts) | 37 | 직접 신호 없음 |
| [frontend/src/features/social/friends/types.ts](../frontend/src/features/social/friends/types.ts) | 66 | 직접 신호 없음 |
| [frontend/src/features/spawn/getNetworkSpawnPlayers.ts](../frontend/src/features/spawn/getNetworkSpawnPlayers.ts) | 19 | 직접 신호 없음 |
| [frontend/src/features/spawn/hooks/useLocalPlayerSpawn.ts](../frontend/src/features/spawn/hooks/useLocalPlayerSpawn.ts) | 174 | 직접 신호 없음 |
| [frontend/src/features/spawn/playerSpawn.ts](../frontend/src/features/spawn/playerSpawn.ts) | 263 | query 1 |
| [frontend/src/features/spawn/stores/useSpawnProtectionStore.ts](../frontend/src/features/spawn/stores/useSpawnProtectionStore.ts) | 48 | 직접 신호 없음 |
| [frontend/src/features/spawn/stores/useSpawnStore.ts](../frontend/src/features/spawn/stores/useSpawnStore.ts) | 56 | 직접 신호 없음 |
| [frontend/src/features/time/CelestialVisuals.tsx](../frontend/src/features/time/CelestialVisuals.tsx) | 403 | frame 1 |
| [frontend/src/features/time/SunPositionGizmo.tsx](../frontend/src/features/time/SunPositionGizmo.tsx) | 38 | frame 1 |
| [frontend/src/features/time/TimeSystem.tsx](../frontend/src/features/time/TimeSystem.tsx) | 231 | frame 1 |
| [frontend/src/features/time/celestialScene.ts](../frontend/src/features/time/celestialScene.ts) | 7 | 직접 신호 없음 |
| [frontend/src/features/time/constants.ts](../frontend/src/features/time/constants.ts) | 40 | 직접 신호 없음 |
| [frontend/src/features/time/index.ts](../frontend/src/features/time/index.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/time/stores/useTimeStore.ts](../frontend/src/features/time/stores/useTimeStore.ts) | 15 | 직접 신호 없음 |
| [frontend/src/features/time/timeMath.ts](../frontend/src/features/time/timeMath.ts) | 111 | 직접 신호 없음 |
| [frontend/src/features/time/timeRuntime.ts](../frontend/src/features/time/timeRuntime.ts) | 71 | 직접 신호 없음 |
| [frontend/src/features/time/types.ts](../frontend/src/features/time/types.ts) | 36 | 직접 신호 없음 |
| [frontend/src/features/ui/Hud.tsx](../frontend/src/features/ui/Hud.tsx) | 59 | 직접 신호 없음 |
| [frontend/src/features/ui/UiManager.tsx](../frontend/src/features/ui/UiManager.tsx) | 13 | 직접 신호 없음 |
| [frontend/src/features/ui/components/AudioSettingsPanel.tsx](../frontend/src/features/ui/components/AudioSettingsPanel.tsx) | 66 | 직접 신호 없음 |
| [frontend/src/features/ui/components/BrowserTab.tsx](../frontend/src/features/ui/components/BrowserTab.tsx) | 49 | timer 1 |
| [frontend/src/features/ui/components/Button.tsx](../frontend/src/features/ui/components/Button.tsx) | 32 | 직접 신호 없음 |
| [frontend/src/features/ui/components/ControlsSettingsPanel.tsx](../frontend/src/features/ui/components/ControlsSettingsPanel.tsx) | 31 | 직접 신호 없음 |
| [frontend/src/features/ui/components/Crosshair.tsx](../frontend/src/features/ui/components/Crosshair.tsx) | 61 | rAF 2 |
| [frontend/src/features/ui/components/DebugHudManager.tsx](../frontend/src/features/ui/components/DebugHudManager.tsx) | 94 | 직접 신호 없음 |
| [frontend/src/features/ui/components/EscapeMenu.tsx](../frontend/src/features/ui/components/EscapeMenu.tsx) | 232 | rAF 5 |
| [frontend/src/features/ui/components/HtmlButton.tsx](../frontend/src/features/ui/components/HtmlButton.tsx) | 40 | 직접 신호 없음 |
| [frontend/src/features/ui/components/LoadingOverlay.tsx](../frontend/src/features/ui/components/LoadingOverlay.tsx) | 39 | 직접 신호 없음 |
| [frontend/src/features/ui/components/LoadingScreen.tsx](../frontend/src/features/ui/components/LoadingScreen.tsx) | 153 | 직접 신호 없음 |
| [frontend/src/features/ui/components/Minimap.tsx](../frontend/src/features/ui/components/Minimap.tsx) | 174 | rAF 2 |
| [frontend/src/features/ui/components/MobileControlIcon.tsx](../frontend/src/features/ui/components/MobileControlIcon.tsx) | 10 | 직접 신호 없음 |
| [frontend/src/features/ui/components/MobileControls.tsx](../frontend/src/features/ui/components/MobileControls.tsx) | 268 | 직접 신호 없음 |
| [frontend/src/features/ui/components/MobileLayoutEditor.tsx](../frontend/src/features/ui/components/MobileLayoutEditor.tsx) | 68 | 직접 신호 없음 |
| [frontend/src/features/ui/components/Nametag.tsx](../frontend/src/features/ui/components/Nametag.tsx) | 46 | frame 1 |
| [frontend/src/features/ui/components/Panel.tsx](../frontend/src/features/ui/components/Panel.tsx) | 73 | frame 1 |
| [frontend/src/features/ui/components/PlanetControlsHint.tsx](../frontend/src/features/ui/components/PlanetControlsHint.tsx) | 27 | 직접 신호 없음 |
| [frontend/src/features/ui/components/PlanetUiModeSwitch.tsx](../frontend/src/features/ui/components/PlanetUiModeSwitch.tsx) | 37 | 직접 신호 없음 |
| [frontend/src/features/ui/components/PlayerCompass.tsx](../frontend/src/features/ui/components/PlayerCompass.tsx) | 160 | rAF 2 |
| [frontend/src/features/ui/components/PlayerHealthHud.tsx](../frontend/src/features/ui/components/PlayerHealthHud.tsx) | 24 | 직접 신호 없음 |
| [frontend/src/features/ui/components/PositionDisplay.tsx](../frontend/src/features/ui/components/PositionDisplay.tsx) | 37 | 직접 신호 없음 |
| [frontend/src/features/ui/components/SniperScopeOverlay.tsx](../frontend/src/features/ui/components/SniperScopeOverlay.tsx) | 15 | 직접 신호 없음 |
| [frontend/src/features/ui/components/SnowHud.tsx](../frontend/src/features/ui/components/SnowHud.tsx) | 111 | 직접 신호 없음 |
| [frontend/src/features/ui/components/StatusBar.tsx](../frontend/src/features/ui/components/StatusBar.tsx) | 54 | 직접 신호 없음 |
| [frontend/src/features/ui/components/WeaponHud.tsx](../frontend/src/features/ui/components/WeaponHud.tsx) | 56 | rAF 2 |
| [frontend/src/features/ui/components/WorldDissolveReveal.tsx](../frontend/src/features/ui/components/WorldDissolveReveal.tsx) | 68 | 직접 신호 없음 |
| [frontend/src/features/ui/components/mobile-controls.css](../frontend/src/features/ui/components/mobile-controls.css) | 263 | 직접 신호 없음 |
| [frontend/src/features/ui/components/mobile-layout-editor.css](../frontend/src/features/ui/components/mobile-layout-editor.css) | 125 | 직접 신호 없음 |
| [frontend/src/features/ui/components/mobileControlIcons.ts](../frontend/src/features/ui/components/mobileControlIcons.ts) | 22 | 직접 신호 없음 |
| [frontend/src/features/ui/hooks/useDevelopmentMode.ts](../frontend/src/features/ui/hooks/useDevelopmentMode.ts) | 13 | 직접 신호 없음 |
| [frontend/src/features/ui/isMobileBrowser.ts](../frontend/src/features/ui/isMobileBrowser.ts) | 11 | 직접 신호 없음 |
| [frontend/src/features/ui/mobileLayout.ts](../frontend/src/features/ui/mobileLayout.ts) | 60 | 직접 신호 없음 |
| [frontend/src/features/ui/stores/types.ts](../frontend/src/features/ui/stores/types.ts) | 23 | 직접 신호 없음 |
| [frontend/src/features/ui/stores/useLoadingStore.ts](../frontend/src/features/ui/stores/useLoadingStore.ts) | 102 | 직접 신호 없음 |
| [frontend/src/features/ui/stores/useObstacleStore.ts](../frontend/src/features/ui/stores/useObstacleStore.ts) | 74 | 직접 신호 없음 |
| [frontend/src/features/ui/stores/usePlanetUiModeStore.ts](../frontend/src/features/ui/stores/usePlanetUiModeStore.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/ui/stores/useUiManager.ts](../frontend/src/features/ui/stores/useUiManager.ts) | 12 | 직접 신호 없음 |
| [frontend/src/features/ui/stores/useUiStore.ts](../frontend/src/features/ui/stores/useUiStore.ts) | 37 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/entry-screen.css](../frontend/src/features/ui/styles/entry-screen.css) | 2496 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/escape-menu.css](../frontend/src/features/ui/styles/escape-menu.css) | 242 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/hud.css](../frontend/src/features/ui/styles/hud.css) | 54 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/kill-feed.css](../frontend/src/features/ui/styles/kill-feed.css) | 28 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/loading-screen.css](../frontend/src/features/ui/styles/loading-screen.css) | 623 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/minimap.css](../frontend/src/features/ui/styles/minimap.css) | 31 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/network-dev-panel.css](../frontend/src/features/ui/styles/network-dev-panel.css) | 34 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/planet-controls.css](../frontend/src/features/ui/styles/planet-controls.css) | 58 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/planet-return-overlay.css](../frontend/src/features/ui/styles/planet-return-overlay.css) | 16 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/planet-select-screen.css](../frontend/src/features/ui/styles/planet-select-screen.css) | 546 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/planet-ui-mode.css](../frontend/src/features/ui/styles/planet-ui-mode.css) | 22 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/player-compass.css](../frontend/src/features/ui/styles/player-compass.css) | 35 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/player-health-hud.css](../frontend/src/features/ui/styles/player-health-hud.css) | 36 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/position-display.css](../frontend/src/features/ui/styles/position-display.css) | 13 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/session-select-screen.css](../frontend/src/features/ui/styles/session-select-screen.css) | 270 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/snow-hud.css](../frontend/src/features/ui/styles/snow-hud.css) | 33 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/snowball-scoreboard.css](../frontend/src/features/ui/styles/snowball-scoreboard.css) | 42 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/status-bar.css](../frontend/src/features/ui/styles/status-bar.css) | 41 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/ui-button.css](../frontend/src/features/ui/styles/ui-button.css) | 136 | 직접 신호 없음 |
| [frontend/src/features/ui/styles/weapon-hud.css](../frontend/src/features/ui/styles/weapon-hud.css) | 222 | 직접 신호 없음 |
| [frontend/src/features/effects/explosion/GrenadeExplosionFxRenderer.tsx](../frontend/src/features/effects/explosion/GrenadeExplosionFxRenderer.tsx) | 67 | frame 1, upload 2, matrix 1 |
| [frontend/src/features/weapon/GrenadeRenderer.tsx](../frontend/src/features/weapon/GrenadeRenderer.tsx) | 130 | rAF 2 |
| [frontend/src/features/weapon/HeldWeaponModel.tsx](../frontend/src/features/weapon/HeldWeaponModel.tsx) | 17 | 직접 신호 없음 |
| [frontend/src/features/weapon/PlayerHeldWeaponRenderer.tsx](../frontend/src/features/weapon/PlayerHeldWeaponRenderer.tsx) | 57 | frame 1, ecs 1 |
| [frontend/src/features/weapon/WeaponFireFxRenderer.tsx](../frontend/src/features/weapon/WeaponFireFxRenderer.tsx) | 147 | frame 1, upload 2, matrix 1 |
| [frontend/src/features/weapon/components/GrenadeTrajectoryPreview.tsx](../frontend/src/features/weapon/components/GrenadeTrajectoryPreview.tsx) | 138 | frame 1, matrix 2, ecs 1 |
| [frontend/src/features/weapon/crosshairScreenPoint.ts](../frontend/src/features/weapon/crosshairScreenPoint.ts) | 18 | 직접 신호 없음 |
| [frontend/src/features/weapon/heldWeaponAim.ts](../frontend/src/features/weapon/heldWeaponAim.ts) | 18 | 직접 신호 없음 |
| [frontend/src/features/weapon/hitFeelSettings.ts](../frontend/src/features/weapon/hitFeelSettings.ts) | 72 | 직접 신호 없음 |
| [frontend/src/features/weapon/hooks/useWeaponInputListener.ts](../frontend/src/features/weapon/hooks/useWeaponInputListener.ts) | 118 | 직접 신호 없음 |
| [frontend/src/features/weapon/lifecycles/WeaponGameplayTick.tsx](../frontend/src/features/weapon/lifecycles/WeaponGameplayTick.tsx) | 100 | frame 3, ecs 1 |
| [frontend/src/features/weapon/liveLaserBeam.ts](../frontend/src/features/weapon/liveLaserBeam.ts) | 17 | 직접 신호 없음 |
| [frontend/src/features/weapon/pendingHits.ts](../frontend/src/features/weapon/pendingHits.ts) | 4 | 직접 신호 없음 |
| [frontend/src/features/weapon/screenAim.ts](../frontend/src/features/weapon/screenAim.ts) | 69 | query 1, matrix 2, ecs 1 |
| [frontend/src/features/weapon/secondaryWeaponModels.tsx](../frontend/src/features/weapon/secondaryWeaponModels.tsx) | 106 | 직접 신호 없음 |
| [frontend/src/features/effects/explosion/useGrenadeFxStore.ts](../frontend/src/features/effects/explosion/useGrenadeFxStore.ts) | 33 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useGrenadeStore.ts](../frontend/src/features/weapon/stores/useGrenadeStore.ts) | 37 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useScreenAimStore.ts](../frontend/src/features/weapon/stores/useScreenAimStore.ts) | 8 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useThrowableHudStore.ts](../frontend/src/features/weapon/stores/useThrowableHudStore.ts) | 34 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useThrowableInputStore.ts](../frontend/src/features/weapon/stores/useThrowableInputStore.ts) | 27 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useWeaponFxStore.ts](../frontend/src/features/weapon/stores/useWeaponFxStore.ts) | 118 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useWeaponHudStore.ts](../frontend/src/features/weapon/stores/useWeaponHudStore.ts) | 41 | 직접 신호 없음 |
| [frontend/src/features/weapon/stores/useWeaponInputStore.ts](../frontend/src/features/weapon/stores/useWeaponInputStore.ts) | 45 | 직접 신호 없음 |
| [frontend/src/features/weapon/systems/clearWeaponFrameInputSystem.ts](../frontend/src/features/weapon/systems/clearWeaponFrameInputSystem.ts) | 19 | ecs 2 |
| [frontend/src/features/weapon/systems/processHitscanFeedback.ts](../frontend/src/features/weapon/systems/processHitscanFeedback.ts) | 84 | ecs 2 |
| [frontend/src/features/weapon/systems/processRemoteGrenadeSystem.ts](../frontend/src/features/weapon/systems/processRemoteGrenadeSystem.ts) | 26 | 직접 신호 없음 |
| [frontend/src/features/weapon/systems/processRemoteWeaponFireSystem.ts](../frontend/src/features/weapon/systems/processRemoteWeaponFireSystem.ts) | 71 | query 1, ecs 1 |
| [frontend/src/features/weapon/systems/routeGrenadeInputSystem.ts](../frontend/src/features/weapon/systems/routeGrenadeInputSystem.ts) | 19 | ecs 1 |
| [frontend/src/features/weapon/systems/syncGrenadeStockSystem.ts](../frontend/src/features/weapon/systems/syncGrenadeStockSystem.ts) | 18 | ecs 1 |
| [frontend/src/features/weapon/systems/syncSecondaryWeaponSystem.ts](../frontend/src/features/weapon/systems/syncSecondaryWeaponSystem.ts) | 23 | ecs 1 |
| [frontend/src/features/weapon/systems/syncThrowableHudSystem.ts](../frontend/src/features/weapon/systems/syncThrowableHudSystem.ts) | 22 | ecs 1 |
| [frontend/src/features/weapon/systems/syncWeaponHudSystem.ts](../frontend/src/features/weapon/systems/syncWeaponHudSystem.ts) | 70 | ecs 2 |
| [frontend/src/features/weapon/systems/updateGrenadeSystem.ts](../frontend/src/features/weapon/systems/updateGrenadeSystem.ts) | 81 | ecs 2 |
| [frontend/src/features/weapon/systems/updateHitscanFireSystem.ts](../frontend/src/features/weapon/systems/updateHitscanFireSystem.ts) | 248 | matrix 2, ecs 2 |
| [frontend/src/features/weapon/systems/updateReloadSystem.ts](../frontend/src/features/weapon/systems/updateReloadSystem.ts) | 41 | ecs 1 |
| [frontend/src/features/weapon/systems/updateSecondaryGaugeSystem.ts](../frontend/src/features/weapon/systems/updateSecondaryGaugeSystem.ts) | 40 | ecs 1 |
| [frontend/src/features/weapon/systems/updateThrowableInputSystem.ts](../frontend/src/features/weapon/systems/updateThrowableInputSystem.ts) | 23 | ecs 1 |
| [frontend/src/features/weapon/systems/updateThrowableSystem.ts](../frontend/src/features/weapon/systems/updateThrowableSystem.ts) | 83 | ecs 2 |
| [frontend/src/features/weapon/systems/updateWeaponInputSystem.ts](../frontend/src/features/weapon/systems/updateWeaponInputSystem.ts) | 30 | ecs 1 |
| [frontend/src/features/weapon/systems/updateWeaponSwitchSystem.ts](../frontend/src/features/weapon/systems/updateWeaponSwitchSystem.ts) | 20 | ecs 1 |
| [frontend/src/features/weapon/throwableDefs.ts](../frontend/src/features/weapon/throwableDefs.ts) | 35 | 직접 신호 없음 |
| [frontend/src/features/weapon/utils/computeGrenadeThrowKinematics.ts](../frontend/src/features/weapon/utils/computeGrenadeThrowKinematics.ts) | 59 | 직접 신호 없음 |
| [frontend/src/features/weapon/utils/predictGrenadeTrajectory.ts](../frontend/src/features/weapon/utils/predictGrenadeTrajectory.ts) | 78 | query 1 |
| [frontend/src/features/weapon/weaponAmmo.ts](../frontend/src/features/weapon/weaponAmmo.ts) | 23 | 직접 신호 없음 |
| [frontend/src/features/weapon/weaponDefs.ts](../frontend/src/features/weapon/weaponDefs.ts) | 233 | 직접 신호 없음 |
| [frontend/src/features/weapon/weaponModelRegistry.tsx](../frontend/src/features/weapon/weaponModelRegistry.tsx) | 78 | 직접 신호 없음 |
| [frontend/src/features/weapon/weaponMuzzle.ts](../frontend/src/features/weapon/weaponMuzzle.ts) | 82 | 직접 신호 없음 |
| [frontend/src/features/weather/GlobalWindSystem.tsx](../frontend/src/features/weather/GlobalWindSystem.tsx) | 65 | frame 1 |
| [frontend/src/features/weather/GroundWeatherRegions.tsx](../frontend/src/features/weather/GroundWeatherRegions.tsx) | 70 | upload 1 |
| [frontend/src/features/weather/LowPolyWeather.tsx](../frontend/src/features/weather/LowPolyWeather.tsx) | 986 | frame 1, rAF 1, traverse 1, upload 1, ecs 1 |
| [frontend/src/features/weather/PlayerWindEffect.tsx](../frontend/src/features/weather/PlayerWindEffect.tsx) | 278 | frame 1, ecs 1 |
| [frontend/src/features/weather/WeatherScreenOverlay.css](../frontend/src/features/weather/WeatherScreenOverlay.css) | 80 | 직접 신호 없음 |
| [frontend/src/features/weather/WeatherScreenOverlay.tsx](../frontend/src/features/weather/WeatherScreenOverlay.tsx) | 321 | rAF 3 |
| [frontend/src/features/weather/groundWeatherConfig.ts](../frontend/src/features/weather/groundWeatherConfig.ts) | 144 | 직접 신호 없음 |
| [frontend/src/features/weather/index.ts](../frontend/src/features/weather/index.ts) | 6 | 직접 신호 없음 |
| [frontend/src/features/weather/types.ts](../frontend/src/features/weather/types.ts) | 9 | 직접 신호 없음 |
| [frontend/src/features/weather/useGroundWeatherStore.ts](../frontend/src/features/weather/useGroundWeatherStore.ts) | 58 | 직접 신호 없음 |
| [frontend/src/features/weather/windUniforms.ts](../frontend/src/features/weather/windUniforms.ts) | 11 | 직접 신호 없음 |
| [frontend/src/global/components/PhysicsWrapper.tsx](../frontend/src/global/components/PhysicsWrapper.tsx) | 43 | physics-hook 2 |
| [frontend/src/global/components/canvas/helpers/DeferredLevaProvider.tsx](../frontend/src/global/components/canvas/helpers/DeferredLevaProvider.tsx) | 12 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/helpers/InstancedPlanetObjects.tsx](../frontend/src/global/components/canvas/helpers/InstancedPlanetObjects.tsx) | 157 | upload 1, matrix 2 |
| [frontend/src/global/components/canvas/helpers/LandingPerformanceTracker.tsx](../frontend/src/global/components/canvas/helpers/LandingPerformanceTracker.tsx) | 53 | frame 1, physics-hook 2 |
| [frontend/src/global/components/canvas/helpers/LevaProvider.tsx](../frontend/src/global/components/canvas/helpers/LevaProvider.tsx) | 165 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/helpers/PlanetContext.ts](../frontend/src/global/components/canvas/helpers/PlanetContext.ts) | 9 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/helpers/PlanetObject.tsx](../frontend/src/global/components/canvas/helpers/PlanetObject.tsx) | 71 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/helpers/SceneMonitor.tsx](../frontend/src/global/components/canvas/helpers/SceneMonitor.tsx) | 515 | frame 5 |
| [frontend/src/global/components/canvas/helpers/ScenePreparationTracker.tsx](../frontend/src/global/components/canvas/helpers/ScenePreparationTracker.tsx) | 15 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/helpers/ShaderCompileTracker.tsx](../frontend/src/global/components/canvas/helpers/ShaderCompileTracker.tsx) | 110 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/helpers/planetInstanceTransforms.ts](../frontend/src/global/components/canvas/helpers/planetInstanceTransforms.ts) | 61 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/models/DynamicBoxObstacle.tsx](../frontend/src/global/components/canvas/models/DynamicBoxObstacle.tsx) | 66 | frame 1 |
| [frontend/src/global/components/canvas/models/DynamicSphereObstacle.tsx](../frontend/src/global/components/canvas/models/DynamicSphereObstacle.tsx) | 71 | frame 1 |
| [frontend/src/global/components/canvas/models/GroundRenderer.tsx](../frontend/src/global/components/canvas/models/GroundRenderer.tsx) | 23 | 직접 신호 없음 |
| [frontend/src/global/components/canvas/models/SphereRenderer.tsx](../frontend/src/global/components/canvas/models/SphereRenderer.tsx) | 20 | 직접 신호 없음 |
| [frontend/src/global/components/formField.tsx](../frontend/src/global/components/formField.tsx) | 34 | 직접 신호 없음 |
| [frontend/src/global/constants.ts](../frontend/src/global/constants.ts) | 111 | 직접 신호 없음 |
| [frontend/src/global/framePriorities.ts](../frontend/src/global/framePriorities.ts) | 11 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useAudioLeva.ts](../frontend/src/global/hooks/leva/useAudioLeva.ts) | 24 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useAugmentLeva.ts](../frontend/src/global/hooks/leva/useAugmentLeva.ts) | 79 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useDebugCameraLeva.ts](../frontend/src/global/hooks/leva/useDebugCameraLeva.ts) | 36 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useEnemyBalanceLeva.ts](../frontend/src/global/hooks/leva/useEnemyBalanceLeva.ts) | 164 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useHitFeelLeva.ts](../frontend/src/global/hooks/leva/useHitFeelLeva.ts) | 129 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useItemLeva.ts](../frontend/src/global/hooks/leva/useItemLeva.ts) | 30 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/usePlayerDeathLeva.ts](../frontend/src/global/hooks/leva/usePlayerDeathLeva.ts) | 34 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/usePlayerLeva.ts](../frontend/src/global/hooks/leva/usePlayerLeva.ts) | 20 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useSceneMonitorLeva.ts](../frontend/src/global/hooks/leva/useSceneMonitorLeva.ts) | 18 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useSnowImpactHillLeva.ts](../frontend/src/global/hooks/leva/useSnowImpactHillLeva.ts) | 65 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useSnowballDummyLeva.ts](../frontend/src/global/hooks/leva/useSnowballDummyLeva.ts) | 29 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useSnowballLeva.ts](../frontend/src/global/hooks/leva/useSnowballLeva.ts) | 75 | timer 1, ecs 1 |
| [frontend/src/global/hooks/leva/useTimeLeva.ts](../frontend/src/global/hooks/leva/useTimeLeva.ts) | 134 | matrix 1 |
| [frontend/src/global/hooks/leva/useToonRenderingLeva.ts](../frontend/src/global/hooks/leva/useToonRenderingLeva.ts) | 57 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useWeaponRecoilLeva.ts](../frontend/src/global/hooks/leva/useWeaponRecoilLeva.ts) | 56 | 직접 신호 없음 |
| [frontend/src/global/hooks/leva/useWeatherLeva.ts](../frontend/src/global/hooks/leva/useWeatherLeva.ts) | 71 | 직접 신호 없음 |
| [frontend/src/global/hooks/useAsyncAction.ts](../frontend/src/global/hooks/useAsyncAction.ts) | 41 | 직접 신호 없음 |
| [frontend/src/global/hooks/usePlanetEntity.ts](../frontend/src/global/hooks/usePlanetEntity.ts) | 43 | 직접 신호 없음 |
| [frontend/src/global/hooks/usePlanetFrameSnap.ts](../frontend/src/global/hooks/usePlanetFrameSnap.ts) | 21 | 직접 신호 없음 |
| [frontend/src/global/hooks/usePlanetInitialSnap.ts](../frontend/src/global/hooks/usePlanetInitialSnap.ts) | 26 | 직접 신호 없음 |
| [frontend/src/global/hooks/useSkipUnfocusedFrame.ts](../frontend/src/global/hooks/useSkipUnfocusedFrame.ts) | 20 | 직접 신호 없음 |
| [frontend/src/global/lifecycles/NetworkEventDrainer.tsx](../frontend/src/global/lifecycles/NetworkEventDrainer.tsx) | 177 | frame 2, ecs 1 |
| [frontend/src/global/lifecycles/NetworkTick.tsx](../frontend/src/global/lifecycles/NetworkTick.tsx) | 207 | frame 1, ecs 6 |
| [frontend/src/global/lifecycles/PhysicsTick.tsx](../frontend/src/global/lifecycles/PhysicsTick.tsx) | 42 | frame 1 |
| [frontend/src/global/lifecycles/WorldTick.tsx](../frontend/src/global/lifecycles/WorldTick.tsx) | 53 | frame 1, physics-hook 1 |
| [frontend/src/global/services/ApiError.ts](../frontend/src/global/services/ApiError.ts) | 10 | 직접 신호 없음 |
| [frontend/src/global/services/apiClient.ts](../frontend/src/global/services/apiClient.ts) | 11 | 직접 신호 없음 |
| [frontend/src/global/services/createApiRequest.ts](../frontend/src/global/services/createApiRequest.ts) | 29 | 직접 신호 없음 |
| [frontend/src/global/services/firestoreService.ts](../frontend/src/global/services/firestoreService.ts) | 68 | 직접 신호 없음 |
| [frontend/src/global/stores/useLevaRuntimeStore.ts](../frontend/src/global/stores/useLevaRuntimeStore.ts) | 18 | 직접 신호 없음 |
| [frontend/src/global/stores/useSceneMonitorStore.ts](../frontend/src/global/stores/useSceneMonitorStore.ts) | 22 | 직접 신호 없음 |
| [frontend/src/global/stores/useSceneStore.ts](../frontend/src/global/stores/useSceneStore.ts) | 14 | 직접 신호 없음 |
| [frontend/src/global/types.ts](../frontend/src/global/types.ts) | 13 | 직접 신호 없음 |
| [frontend/src/global/utils/PhysicsService.ts](../frontend/src/global/utils/PhysicsService.ts) | 93 | query 4 |
| [frontend/src/global/utils/backendOrigin.ts](../frontend/src/global/utils/backendOrigin.ts) | 8 | 직접 신호 없음 |
| [frontend/src/global/utils/cpuFrameProfiler.ts](../frontend/src/global/utils/cpuFrameProfiler.ts) | 90 | 직접 신호 없음 |
| [frontend/src/global/utils/loadingMetrics.ts](../frontend/src/global/utils/loadingMetrics.ts) | 299 | rAF 2 |
| [frontend/src/global/utils/loadingScheduler.ts](../frontend/src/global/utils/loadingScheduler.ts) | 146 | 직접 신호 없음 |
| [frontend/src/global/utils/planetSourcePositions.ts](../frontend/src/global/utils/planetSourcePositions.ts) | 10 | 직접 신호 없음 |
| [frontend/src/global/utils/rendererCpuProfiler.ts](../frontend/src/global/utils/rendererCpuProfiler.ts) | 53 | 직접 신호 없음 |
| [frontend/src/index.css](../frontend/src/index.css) | 453 | 직접 신호 없음 |
| [frontend/src/main.tsx](../frontend/src/main.tsx) | 22 | 직접 신호 없음 |
| [frontend/src/scenes/EmberPlanetScene.tsx](../frontend/src/scenes/EmberPlanetScene.tsx) | 82 | 직접 신호 없음 |
| [frontend/src/scenes/EntryScreen.tsx](../frontend/src/scenes/EntryScreen.tsx) | 471 | rAF 2 |
| [frontend/src/scenes/Game.tsx](../frontend/src/scenes/Game.tsx) | 40 | 직접 신호 없음 |
| [frontend/src/scenes/GameCanvas.tsx](../frontend/src/scenes/GameCanvas.tsx) | 145 | 직접 신호 없음 |
| [frontend/src/scenes/PlanetBackground.tsx](../frontend/src/scenes/PlanetBackground.tsx) | 1353 | frame 5, upload 2, matrix 10 |
| [frontend/src/scenes/PlanetGameplayOverlay.tsx](../frontend/src/scenes/PlanetGameplayOverlay.tsx) | 74 | rAF 2 |
| [frontend/src/scenes/PlanetReturnOverlay.tsx](../frontend/src/scenes/PlanetReturnOverlay.tsx) | 31 | rAF 2 |
| [frontend/src/scenes/PlanetSelectScreen.tsx](../frontend/src/scenes/PlanetSelectScreen.tsx) | 286 | 직접 신호 없음 |
| [frontend/src/scenes/PlayerDeathOverlayHost.tsx](../frontend/src/scenes/PlayerDeathOverlayHost.tsx) | 59 | 직접 신호 없음 |
| [frontend/src/scenes/SceneManager.tsx](../frontend/src/scenes/SceneManager.tsx) | 39 | 직접 신호 없음 |
| [frontend/src/scenes/SnowPlanetScene.tsx](../frontend/src/scenes/SnowPlanetScene.tsx) | 110 | rAF 3 |
| [frontend/src/scenes/entry/EntryFbxDecor.tsx](../frontend/src/scenes/entry/EntryFbxDecor.tsx) | 87 | traverse 1, matrix 1 |
| [frontend/src/scenes/entry/EntryMiniaturePlanet.tsx](../frontend/src/scenes/entry/EntryMiniaturePlanet.tsx) | 884 | frame 1, upload 3 |
| [frontend/src/scenes/entry/entryPlanetOrientation.ts](../frontend/src/scenes/entry/entryPlanetOrientation.ts) | 16 | 직접 신호 없음 |
| [frontend/src/scenes/entry/entryPlanetTransitionState.ts](../frontend/src/scenes/entry/entryPlanetTransitionState.ts) | 61 | rAF 2 |
| [frontend/src/scenes/entry/landingReadiness.ts](../frontend/src/scenes/entry/landingReadiness.ts) | 32 | 직접 신호 없음 |
| [frontend/src/scenes/entry/lobbyPreparation.ts](../frontend/src/scenes/entry/lobbyPreparation.ts) | 67 | 직접 신호 없음 |
| [frontend/src/scenes/hooks/useHasLeftEntry.ts](../frontend/src/scenes/hooks/useHasLeftEntry.ts) | 19 | 직접 신호 없음 |
| [frontend/src/scenes/lobbyAssets.ts](../frontend/src/scenes/lobbyAssets.ts) | 13 | 직접 신호 없음 |
| [frontend/src/scenes/lobbyModules.ts](../frontend/src/scenes/lobbyModules.ts) | 43 | 직접 신호 없음 |
| [frontend/src/scenes/stores/useEntryUiStore.ts](../frontend/src/scenes/stores/useEntryUiStore.ts) | 100 | 직접 신호 없음 |
| [frontend/src/scenes/stores/useGamePhaseStore.ts](../frontend/src/scenes/stores/useGamePhaseStore.ts) | 147 | 직접 신호 없음 |
| [frontend/src/scenes/stores/usePlanetReturnStore.ts](../frontend/src/scenes/stores/usePlanetReturnStore.ts) | 16 | 직접 신호 없음 |
| [frontend/src/scenes/stores/useSceneMonitorStore.ts](../frontend/src/scenes/stores/useSceneMonitorStore.ts) | 22 | 직접 신호 없음 |
| [frontend/src/scenes/stores/useSceneStore.ts](../frontend/src/scenes/stores/useSceneStore.ts) | 32 | 직접 신호 없음 |
| [frontend/src/scenes/test/NameTagTestScene.tsx](../frontend/src/scenes/test/NameTagTestScene.tsx) | 33 | 직접 신호 없음 |
| [frontend/src/scenes/test/SnowTestScene.tsx](../frontend/src/scenes/test/SnowTestScene.tsx) | 226 | frame 1, ecs 1 |
| [frontend/src/scenes/test/SoundTestScene.tsx](../frontend/src/scenes/test/SoundTestScene.tsx) | 93 | frame 1 |
| [frontend/src/scenes/test/UiTestScene.tsx](../frontend/src/scenes/test/UiTestScene.tsx) | 83 | 직접 신호 없음 |
| [frontend/src/scenes/test/authTestScene.tsx](../frontend/src/scenes/test/authTestScene.tsx) | 20 | 직접 신호 없음 |
| [frontend/src/scenes/test/integratedTestScene.tsx](../frontend/src/scenes/test/integratedTestScene.tsx) | 48 | 직접 신호 없음 |
| [frontend/src/scenes/types.ts](../frontend/src/scenes/types.ts) | 9 | 직접 신호 없음 |
| [frontend/src/scripts/_preview-snow-groove.mjs](../frontend/src/scripts/_preview-snow-groove.mjs) | 68 | upload 3 |
| [frontend/src/scripts/_test-admin-mode.ts](../frontend/src/scripts/_test-admin-mode.ts) | 75 | 직접 신호 없음 |
| [frontend/src/scripts/_test-async-compute-preparation.ts](../frontend/src/scripts/_test-async-compute-preparation.ts) | 84 | 직접 신호 없음 |
| [frontend/src/scripts/_test-audio-loading.ts](../frontend/src/scripts/_test-audio-loading.ts) | 33 | 직접 신호 없음 |
| [frontend/src/scripts/_test-augments.ts](../frontend/src/scripts/_test-augments.ts) | 194 | 직접 신호 없음 |
| [frontend/src/scripts/_test-background-hit.ts](../frontend/src/scripts/_test-background-hit.ts) | 60 | 직접 신호 없음 |
| [frontend/src/scripts/_test-background-loading-scheduler.ts](../frontend/src/scripts/_test-background-loading-scheduler.ts) | 118 | 직접 신호 없음 |
| [frontend/src/scripts/_test-chunk-lookup.ts](../frontend/src/scripts/_test-chunk-lookup.ts) | 115 | 직접 신호 없음 |
| [frontend/src/scripts/_test-cloud-mask-browser.ts](../frontend/src/scripts/_test-cloud-mask-browser.ts) | 104 | rAF 1, matrix 2 |
| [frontend/src/scripts/_test-combat-authority.ts](../frontend/src/scripts/_test-combat-authority.ts) | 152 | 직접 신호 없음 |
| [frontend/src/scripts/_test-entry-return.ts](../frontend/src/scripts/_test-entry-return.ts) | 96 | 직접 신호 없음 |
| [frontend/src/scripts/_test-gameplay-background-preparation.ts](../frontend/src/scripts/_test-gameplay-background-preparation.ts) | 43 | 직접 신호 없음 |
| [frontend/src/scripts/_test-graphics-settings.ts](../frontend/src/scripts/_test-graphics-settings.ts) | 176 | 직접 신호 없음 |
| [frontend/src/scripts/_test-hitscan-aim.ts](../frontend/src/scripts/_test-hitscan-aim.ts) | 76 | matrix 1, ecs 3 |
| [frontend/src/scripts/_test-ice-plate-collision.ts](../frontend/src/scripts/_test-ice-plate-collision.ts) | 42 | query 2 |
| [frontend/src/scripts/_test-ice-preparation.ts](../frontend/src/scripts/_test-ice-preparation.ts) | 50 | 직접 신호 없음 |
| [frontend/src/scripts/_test-indexer.ts](../frontend/src/scripts/_test-indexer.ts) | 47 | 직접 신호 없음 |
| [frontend/src/scripts/_test-item-slots.ts](../frontend/src/scripts/_test-item-slots.ts) | 44 | 직접 신호 없음 |
| [frontend/src/scripts/_test-jump-support.ts](../frontend/src/scripts/_test-jump-support.ts) | 34 | 직접 신호 없음 |
| [frontend/src/scripts/_test-knockback-ground.ts](../frontend/src/scripts/_test-knockback-ground.ts) | 40 | 직접 신호 없음 |
| [frontend/src/scripts/_test-landing-preparation.ts](../frontend/src/scripts/_test-landing-preparation.ts) | 133 | 직접 신호 없음 |
| [frontend/src/scripts/_test-landing-view.ts](../frontend/src/scripts/_test-landing-view.ts) | 60 | matrix 2 |
| [frontend/src/scripts/_test-large-snowball-contact.ts](../frontend/src/scripts/_test-large-snowball-contact.ts) | 42 | query 2 |
| [frontend/src/scripts/_test-loading-metrics.ts](../frontend/src/scripts/_test-loading-metrics.ts) | 94 | 직접 신호 없음 |
| [frontend/src/scripts/_test-network-activity.mjs](../frontend/src/scripts/_test-network-activity.mjs) | 139 | 직접 신호 없음 |
| [frontend/src/scripts/_test-network-spawn.ts](../frontend/src/scripts/_test-network-spawn.ts) | 46 | 직접 신호 없음 |
| [frontend/src/scripts/_test-object-collider-stream.ts](../frontend/src/scripts/_test-object-collider-stream.ts) | 134 | query 3 |
| [frontend/src/scripts/_test-planet-culling-frustum.ts](../frontend/src/scripts/_test-planet-culling-frustum.ts) | 114 | matrix 1 |
| [frontend/src/scripts/_test-preparation-output-browser.ts](../frontend/src/scripts/_test-preparation-output-browser.ts) | 53 | rAF 1 |
| [frontend/src/scripts/_test-progression.ts](../frontend/src/scripts/_test-progression.ts) | 95 | 직접 신호 없음 |
| [frontend/src/scripts/_test-scene-batch-preparation.ts](../frontend/src/scripts/_test-scene-batch-preparation.ts) | 78 | 직접 신호 없음 |
| [frontend/src/scripts/_test-scene-view-preparation.ts](../frontend/src/scripts/_test-scene-view-preparation.ts) | 42 | 직접 신호 없음 |
| [frontend/src/scripts/_test-select-preparation.ts](../frontend/src/scripts/_test-select-preparation.ts) | 123 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-depth-compute.ts](../frontend/src/scripts/_test-snow-depth-compute.ts) | 83 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-depth-preparation.ts](../frontend/src/scripts/_test-snow-depth-preparation.ts) | 27 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-geometry.ts](../frontend/src/scripts/_test-snow-geometry.ts) | 16 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-lod-preparation.ts](../frontend/src/scripts/_test-snow-lod-preparation.ts) | 51 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-network-sync.ts](../frontend/src/scripts/_test-snow-network-sync.ts) | 101 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-respawn.ts](../frontend/src/scripts/_test-snow-respawn.ts) | 62 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snow-trail-turns.cjs](../frontend/src/scripts/_test-snow-trail-turns.cjs) | 200 | 직접 신호 없음 |
| [frontend/src/scripts/_test-snowball-ground.ts](../frontend/src/scripts/_test-snowball-ground.ts) | 92 | query 1 |
| [frontend/src/scripts/_test-snowball-score.ts](../frontend/src/scripts/_test-snowball-score.ts) | 44 | 직접 신호 없음 |
| [frontend/src/scripts/_test-terrain-surface-index.ts](../frontend/src/scripts/_test-terrain-surface-index.ts) | 180 | query 2 |
| [frontend/src/scripts/_test-trail-terrain-clipping.ts](../frontend/src/scripts/_test-trail-terrain-clipping.ts) | 53 | 직접 신호 없음 |
| [frontend/src/scripts/_test-user-settings.ts](../frontend/src/scripts/_test-user-settings.ts) | 313 | 직접 신호 없음 |
| [frontend/src/scripts/_test-weapon-fx.ts](../frontend/src/scripts/_test-weapon-fx.ts) | 28 | 직접 신호 없음 |
| [frontend/src/scripts/export-combat-colliders.ts](../frontend/src/scripts/export-combat-colliders.ts) | 20 | 직접 신호 없음 |
| [frontend/src/scripts/export-ember-combat-colliders.ts](../frontend/src/scripts/export-ember-combat-colliders.ts) | 27 | 직접 신호 없음 |
| [frontend/src/scripts/sync-planet-position.ts](../frontend/src/scripts/sync-planet-position.ts) | 95 | 직접 신호 없음 |
| [frontend/src/types.d.ts](../frontend/src/types.d.ts) | 2 | 직접 신호 없음 |

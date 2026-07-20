# Dedicated Server 아키텍처

> 구현 상태: PeerJS 제거, Firebase UID 인증, Spring REST 세션, Netty Socket.IO 실시간 room 구조가 반영되었다.

## 요약

이 프로젝트는 PeerJS 기반 P2P 멀티플레이 구조에서 Dedicated Server 구조로 전환한다.

목표 구조는 다음과 같다.

```txt
Frontend
  socket.io-client 사용
  로컬 게임 이벤트를 backend로 전송
  backend에서 room 상태와 이벤트를 수신

Backend
  Spring REST API 유지
  netty-socketio 기반 realtime server 추가
  session room과 멀티플레이 runtime state 관리
```

프론트의 기존 feature-sliced 구조는 대부분 유지한다. 핵심 변경 지점은 `features/network`이며, 이 안의 P2P 전용 코드를 Socket.IO 서버 클라이언트 구조로 교체한다.

백엔드는 기존 REST 세션 API를 유지하고, 새 `realtime` 패키지에서 Socket.IO 연결, room, broadcast, room runtime state를 담당한다.

## 프론트엔드 트리

```txt
frontend/
  src/
    App.tsx
    main.tsx

    core/
      events/
      systems/
      traits/

    features/
      accounts/
      biome/
      camera/
      graphic/
      gravity/
      items/
      nameTag/

      network/
        client/
          socketClient.ts
          socketEvents.ts
        hooks/
          useServerNetwork.ts
        services/
          RoomService.ts
        stores/
          useNetworkStore.ts
        types.ts
        NetworkManager.tsx
        NetworkUI.tsx
        SessionSelectScreen.tsx
        clearRemoteNetworkState.ts

      planet/
      player/
      shadow/
      snowball/
      social/
      spawn/
      ui/

    global/
      components/
      hooks/
      lifecycles/
        NetworkTick.tsx
        NetworkEventDrainer.tsx
        PhysicsTick.tsx
        WorldTick.tsx
      services/
      stores/
      utils/
      constants.ts
      types.ts

    scenes/
      EntryScreen.tsx
      Game.tsx
      PlanetBackground.tsx
      PlanetSelectScreen.tsx
      SceneManager.tsx
      stores/
      test/

    db/
      firebase/

    scripts/
```

## 프론트엔드 책임

`features/network/client`

- `socket.io-client` 연결을 생성하고 설정한다.
- 공통 Socket.IO 이벤트 이름을 정의한다.
- `VITE_API_BASE_URL`과 별도로 `VITE_SOCKET_URL`을 사용한다.

`features/network/hooks/useServerNetwork.ts`

- 기존 `usePeerNetwork.ts`를 대체한다.
- Socket.IO 연결 생명주기를 관리한다.
- backend session에 join/leave 한다.
- `useNetworkStore`에 sync action을 등록한다.
- 서버 이벤트를 받아 remote player, snowball, chat, nameTag, snow 관련 store에 반영한다.

`features/network/stores/useNetworkStore.ts`

- React canvas lifecycle 바깥에서도 접근해야 하는 전역 network state를 가진다.
- `NetworkTick`, chat, nameTag, snowball, death/leave flow에서 쓰는 sync 함수를 노출한다.

`features/network/services/RoomService.ts`

- REST 세션 API 호출을 유지한다.
- session create/list/get/join/leave/heartbeat를 담당한다.
- realtime game state는 담당하지 않는다.

`features/network/types.ts`

- `NetworkMessage`, `NetworkTransform`, `SnowballSyncPayload`, `InitialSyncPayload`, `WorldStateData` 같은 공통 payload type을 유지한다.
- P2P 전용 이름은 점진적으로 바꾼다. 예: `peerId` -> `playerId`.

## 프론트엔드 P2P 제거 대상

제거하거나 교체할 것:

- `peerjs`
- `DataConnection`
- `usePeerDispatcher`
- direct peer ID connect flow
- `host` / `client` role logic
- `hostPeerId`
- host migration / `promoteHost` flow

현재 구현에서는 Firebase UID를 `playerId`로 사용하며, Email/Password 사용자와 Anonymous Auth 게스트 모두 Firebase ID 토큰으로 REST 및 Socket.IO 인증을 수행한다. 기존 `hostPeerId` 기반 Firestore 문서는 `schemaVersion: 2` 세션 목록에서 제외한다.

유지하고 수정할 것:

- REST 기반 session create/list/join/leave UI
- `NetworkTick`의 30Hz local transform/snowball sync
- `initialSync`
- `worldState`
- `transform`
- `snowballSync`
- `snowImpactHill`
- `snowTrail`
- `chat`
- `nameTagSync`
- `playerLeave`

## 백엔드 트리

```txt
backend/
  src/main/java/com/example/planet_server/
    PlanetServerApplication.java

    auth/
      AuthController.java
      AuthService.java
      ...

    config/
      EnvFileLoader.java
      SecurityConfig.java

    firebase/
      FirebaseAdminProvider.java

    game_session/
      GameSessionController.java
      GameSessionService.java
      GameSession.java
      CreateGameSessionRequest.java
      JoinGameSessionResponse.java
      PeerSessionRequest.java
      ...

    realtime/
      SocketIoConfig.java
      SocketIoLifecycle.java
      GameSocketHandler.java
      GameRoomRuntimeService.java
      GameClientRegistry.java

      dto/
        NetworkMessage.java
        NetworkTransform.java
        SnowballSyncPayload.java
        SnowImpactHillSyncPayload.java
        SnowTrailSyncPayload.java
        InitialSyncPayload.java
        WorldStateData.java
        NameTagSyncPayload.java
        ChatMessagePayload.java

      event/
        SocketEventNames.java

    user/
      UserProfileController.java
      UserProfileService.java
      ...

  src/main/resources/
    application.properties
```

## 백엔드 책임

`game_session`

- session metadata를 담당한다.
- create, list, get, join, leave, heartbeat REST API를 처리한다.
- session metadata를 Firebase/Firestore에 저장한다.
- 목표 구조에서는 더 이상 peer host를 선택하거나 promote하지 않는다.

`realtime/SocketIoConfig.java`

- `netty-socketio`를 설정한다.
- host, port, allowed origin, transport, Socket.IO option을 정의한다.
- REST와 별도 포트를 사용한다. 예: REST `8080`, Socket.IO `9092`.

`realtime/SocketIoLifecycle.java`

- Spring 시작 시 `SocketIOServer`를 시작한다.
- Spring 종료 시 Socket.IO server를 안전하게 종료한다.

`realtime/GameSocketHandler.java`

- Socket.IO connect/disconnect listener를 등록한다.
- join, leave, transform, snowball, chat, nameTag, snow event listener를 등록한다.
- client를 `sessionId` 기준 Socket.IO room에 입장시킨다.
- 같은 session의 다른 client에게 event를 broadcast한다.

`realtime/GameRoomRuntimeService.java`

- room runtime state를 memory에 저장한다.
- 최신 player transform, snowball, nameTag, snow impact hill, connected player를 추적한다.
- 신규 room member에게 보낼 `InitialSyncPayload`를 만든다.
- disconnect 또는 leave 시 player state를 정리한다.

`realtime/GameClientRegistry.java`

- Socket.IO client session id와 프로젝트의 `playerId`, `sessionId`를 매핑한다.
- 오래된 disconnect 이벤트가 잘못된 room state를 수정하지 않도록 보호한다.

## Socket.IO 이벤트 모델

권장 client-to-server event:

```txt
joinSession
leaveSession
networkMessage
requestInitialSync
```

권장 server-to-client event:

```txt
joinedSession
initialSync
worldState
networkMessage
playerLeave
sessionError
```

Payload 전략:

- 기존 프론트의 `NetworkMessage` 형태를 최대한 유지한다.
- `senderId`는 서버가 부여하거나 검증한다.
- `sessionId`를 Socket.IO room 이름으로 사용한다.
- 신규 backend DTO에서는 `peerId` 대신 `playerId`를 사용한다.

## 환경 변수 및 설정

Frontend:

```env
VITE_API_BASE_URL=http://localhost:8080
VITE_SOCKET_URL=http://localhost:9092
```

Backend:

```properties
app.socket.host=0.0.0.0
app.socket.port=9092
app.cors.allowed-origin=http://localhost:3000
```

Gradle dependency:

```gradle
implementation 'com.corundumstudio.socketio:netty-socketio:2.0.13'
```

Frontend dependency:

```bash
npm install socket.io-client
```

## 아키텍처 이름

Frontend:

```txt
Feature-Sliced Game Client
```

Backend:

```txt
Spring REST + Netty Socket.IO Realtime Server
```

DDD 관점 매핑:

```txt
game_session        = session domain
realtime            = realtime game runtime domain
auth/user           = account domain
frontend network    = realtime adapter/client
frontend core       = game simulation/ECS core
```

## 1차 마이그레이션 기본 범위

1차 목표는 완전한 authoritative gameplay server가 아니다.

기본 범위:

- P2P를 완전히 제거한다.
- 모든 realtime transport를 backend로 옮긴다.
- backend가 room membership과 최신 room state를 관리한다.
- 기존 client-side movement, physics, collision, snowball simulation은 유지한다.
- 치팅 방지나 더 엄격한 동기화가 필요해지면 server authority를 후속 단계에서 추가한다.

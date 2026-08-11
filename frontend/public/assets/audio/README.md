# Audio assets

`src/features/audio/soundCatalog.ts`에 등록한 경로대로 음원을 배치합니다.

- `ambient/wind.mp3`
- `sfx/snowball-throw.mp3`
- `sfx/snowball-hit.mp3`
- `sfx/left-sound.mp3`
- `sfx/right-sound.mp3`
- `sfx/water-splash.mp3`

```tsx
sound.play("snowballThrow");
<CameraSound soundName="wind" volume={0.35} />
<SoundObject soundName="wind" position={[10, 2, 0]} maxDistance={50} />
```

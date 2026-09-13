# HTTPS Deployment Checklist

This project uses WebGPU on the first screen, so public access must use a secure
context. `localhost` works over HTTP during development, but a public IP such as
`http://115.0.198.253:3000` does not expose WebGPU globals in Chrome.

## Temporary Verification Without a Domain

Use this only to confirm that the white screen is caused by insecure public HTTP.
On the external test device, add this exact origin in Chrome:

```txt
chrome://flags/#unsafely-treat-insecure-origin-as-secure
http://115.0.198.253:3000
```

Restart Chrome completely, then open:

```txt
http://115.0.198.253:3000/
```

Check the browser console:

```js
window.isSecureContext
navigator.gpu
GPUShaderStage
```

Expected result:

- `window.isSecureContext === true`
- `navigator.gpu` exists
- `GPUShaderStage` exists
- `Cannot read properties of undefined (reading 'VERTEX')` no longer appears

## Production Build Env

`frontend/src/global/utils/backendOrigin.ts` reads `VITE_API_BASE_URL` and
`VITE_SOCKET_URL` through `import.meta.env`. These values are embedded at build
time, not read from the server at runtime.

Create `frontend/.env.production` from `frontend/.env.production.example` before
building:

```env
VITE_API_BASE_URL=https://api.example.com
VITE_SOCKET_URL=https://socket.example.com
```

Then rebuild the frontend:

```powershell
cd frontend
npm run build
```

If these values are omitted, the frontend falls back to the page hostname with
fixed ports:

```txt
https://<frontend-host>:8080
https://<frontend-host>:9092
```

That fallback conflicts with a production proxy setup where only ports `80` and
`443` are exposed publicly.

## Caddy Target Shape

After buying a domain, use HTTPS hostnames that point to local services:

```txt
planet.example.com  -> frontend/dist
api.example.com     -> localhost:8080
socket.example.com  -> localhost:9092
```

Use `https://socket.example.com` for `VITE_SOCKET_URL`. `socket.io-client`
receives the HTTPS origin and performs the WebSocket upgrade internally through
the reverse proxy.

Keep public inbound access limited to `80` and `443`; expose `8080` and `9092`
only to the local reverse proxy.

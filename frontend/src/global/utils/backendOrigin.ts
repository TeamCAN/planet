// Resolves the backend REST/Socket.IO origin from env, falling back to the page's own
// hostname so the same build works whether it's opened via localhost or a LAN/public IP —
// the ports are fixed regardless of which hostname served the page.
const withHostPort = (port: number) => `${window.location.protocol}//${window.location.hostname}:${port}`;

export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? withHostPort(8080)).replace(/\/+$/, '');
export const socketUrl = import.meta.env.VITE_SOCKET_URL ?? withHostPort(9092);

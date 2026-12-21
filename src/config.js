// Adresse des Servers (PocketBase hinter dem Cloudflare Tunnel), z. B. https://api.deine-domain.de
// Kommt beim Build aus der Datei .env (VITE_API_URL). Leer = nur lokale Nutzung ohne Konten.
export const API_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
export const HAS_SERVER = API_URL !== '';

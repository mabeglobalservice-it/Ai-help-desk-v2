import { io, type Socket } from "socket.io-client";
import { refreshAccessTokenSilently } from "./api";
import { getToken } from "./session";

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

// Single shared connection reused by every component that listens for
// real-time events (docs/11-documentation-api.md §13), rather than one
// socket per component.
let socket: Socket | null = null;

export function getSocket(): Socket | null {
  if (!getToken()) return null;

  if (!socket) {
    // `auth` en fonction : chaque (re)connexion envoie le jeton le plus
    // récent, pas celui du premier appel.
    socket = io(SOCKET_URL, {
      auth: (cb) => cb({ token: getToken() }),
      autoConnect: false,
    });
    // Le backend ferme le socket quand le jeton d'accès expire (ou si le
    // compte est désactivé) : on rafraîchit le jeton puis on se reconnecte,
    // pour que les notifications en temps réel continuent sans recharger
    // la page. Sans session valide, on n'insiste pas.
    socket.on("disconnect", async (reason) => {
      if (reason !== "io server disconnect") return;
      const token = await refreshAccessTokenSilently();
      if (token && socket) socket.connect();
    });
  }

  if (!socket.connected) socket.connect();
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

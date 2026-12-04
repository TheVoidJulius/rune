// One Socket.IO connection for the whole site, opened the first time it's needed.
import { io, type Socket } from "socket.io-client";
import { API_URL, getToken } from "./api";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) socket = io(API_URL, { auth: (send) => send({ token: getToken() }) });
  return socket;
}

/** After logging in or out: reconnect, so the server knows who this is now. */
export function refreshSocket() {
  socket?.disconnect().connect();
}

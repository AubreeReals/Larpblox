import { SFOTH_EXTRA_TOOL_IDS } from "@/games/sfoth/tools";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  MultiplayerChatMessage,
  MultiplayerProjectile,
  MultiplayerPlayer,
  MultiplayerWorldDamage,
  MultiplayerTrowelWall,
  MultiplayerTrowelWallDamage,
  MultiplayerExplosion,
  ClientMultiplayerPlayerState,
  MultiplayerStatus,
  AdminAccess,
  AdminSettings,
  MultiplayerKillFeedEntry,
} from "@/game/multiplayer";
import type { PlayerAppearance } from "@workspace/api-client-react";

interface MultiplayerState {
  status: MultiplayerStatus;
  adminAccess: AdminAccess;
  adminSettings: AdminSettings;
  adminNotice: string;
  killFeed: MultiplayerKillFeedEntry[];
  self: MultiplayerPlayer | null;
  players: MultiplayerPlayer[];
  friendUsernames: string[];
  messages: MultiplayerChatMessage[];
  projectiles: MultiplayerProjectile[];
  worldDamage: MultiplayerWorldDamage[];
  armorClaimedBy: string | null;
  /** The server (room) code this connection joined; known after the welcome message. */
  roomCode: string | null;
  error: string;
  paintSplats: Array<{
    id: string; ownerId: string; x: number; y: number; z: number;
    nx: number; ny: number; nz: number; color: number; sentAt: number;
    targetId?: string; surfacePath?: string; projectileId?: string;
  }>;
  paintColors: Array<{ surfacePath: string; color: number; sentAt: number }>;
  trowelWalls: MultiplayerTrowelWall[];
  trowelWallDamageEvents: MultiplayerTrowelWallDamage[];
  explosions: MultiplayerExplosion[];
}

const INITIAL_STATE: MultiplayerState = {
  status: "idle",
  adminAccess: null,
  adminSettings: { noclip: false, walkSpeed: 16, jumpHeight: 52, toolCooldownMultiplier: 1 },
  adminNotice: "",
  killFeed: [],
  self: null,
  players: [],
  friendUsernames: [],
  messages: [],
  projectiles: [],
  worldDamage: [],
  armorClaimedBy: null,
  roomCode: null,
  error: "",
  paintSplats: [],
  paintColors: [],
  trowelWalls: [],
  trowelWallDamageEvents: [],
  explosions: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asPlayer(value: unknown): MultiplayerPlayer | null {
  if (!isRecord(value) || !isRecord(value.state) || !isRecord(value.appearance)) {
    return null;
  }
  if (
    typeof value.id !== "string" ||
    typeof value.displayName !== "string" ||
    typeof value.guest !== "boolean" ||
    typeof value.state.kos !== "number" ||
    typeof value.state.deaths !== "number"
  ) {
    return null;
  }
  const level = typeof value.botLevel === "number" && Number.isFinite(value.botLevel)
    ? Math.max(1, Math.min(6, Math.floor(value.botLevel)))
    : undefined;
  return {
    ...(value as unknown as MultiplayerPlayer),
    isBot: value.isBot === true,
    botLevel: level,
    gender: value.gender === "female" || value.gender === "male" ? value.gender : undefined,
  };
}

function asChatMessage(value: unknown): MultiplayerChatMessage | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.authorId !== "string" ||
    typeof value.author !== "string" ||
    typeof value.text !== "string" ||
    typeof value.sentAt !== "number"
  ) {
    return null;
  }
  return value as unknown as MultiplayerChatMessage;
}

function asProjectile(value: unknown): MultiplayerProjectile | null {
  if (!isRecord(value)) return null;
  const tuple = (candidate: unknown): candidate is [number, number, number] =>
    Array.isArray(candidate) &&
    candidate.length === 3 &&
    candidate.every((part) => typeof part === "number" && Number.isFinite(part));
  if (
    typeof value.id !== "string" ||
    typeof value.ownerId !== "string" ||
    !["rocket", "pellet", "paintball", "superball", "timebomb"].includes(String(value.kind)) ||
    !tuple(value.position) ||
    !tuple(value.velocity) ||
    typeof value.damage !== "number" ||
    typeof value.duration !== "number" ||
    typeof value.sentAt !== "number"
  ) {
    return null;
  }
  return value as unknown as MultiplayerProjectile;
}

function asWorldDamage(value: unknown): MultiplayerWorldDamage | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.x !== "number" ||
    typeof value.y !== "number" ||
    typeof value.z !== "number" ||
    typeof value.radius !== "number" ||
    typeof value.sentAt !== "number"
  ) {
    return null;
  }
  return value as unknown as MultiplayerWorldDamage;
}

function asPaintSplat(value: unknown): MultiplayerState["paintSplats"][number] | null {
  if (!isRecord(value)) return null;
  const keys = ["x", "y", "z", "nx", "ny", "nz", "color", "sentAt"] as const;
  if (typeof value.id !== "string" || typeof value.ownerId !== "string" || keys.some((key) => typeof value[key] !== "number" || !Number.isFinite(value[key] as number))) return null;
  return value as unknown as MultiplayerState["paintSplats"][number];
}

function asPaintColor(value: unknown): MultiplayerState["paintColors"][number] | null {
  if (!isRecord(value) || typeof value.surfacePath !== "string" || typeof value.color !== "number" || typeof value.sentAt !== "number") return null;
  return value as unknown as MultiplayerState["paintColors"][number];
}

function asTrowelWall(value: unknown): MultiplayerTrowelWall | null {
  if (!isRecord(value)) return null;
  const numeric = ["x", "y", "z", "yaw", "color", "sentAt"] as const;
  if (typeof value.id !== "string" || typeof value.ownerId !== "string" || numeric.some((key) => typeof value[key] !== "number" || !Number.isFinite(value[key] as number)) || !Array.isArray(value.destroyedBricks) || !value.destroyedBricks.every((item) => typeof item === "number" && Number.isInteger(item))) return null;
  return value as unknown as MultiplayerTrowelWall;
}

function asTrowelWallDamage(value: unknown): MultiplayerTrowelWallDamage | null {
  if (!isRecord(value) || typeof value.wallId !== "string" || typeof value.sentAt !== "number" || !Array.isArray(value.brickIndices) || !value.brickIndices.every((item) => typeof item === "number" && Number.isInteger(item))) return null;
  return value as unknown as MultiplayerTrowelWallDamage;
}

function asExplosion(value: unknown): MultiplayerExplosion | null {
  if (!isRecord(value)) return null;
  const numeric = ["x", "y", "z", "radius", "damage", "sentAt"] as const;
  if (typeof value.id !== "string" || typeof value.ownerId !== "string" || typeof value.projectileId !== "string" || !["rocket", "timebomb"].includes(String(value.kind)) || numeric.some((key) => typeof value[key] !== "number" || !Number.isFinite(value[key] as number))) return null;
  if (value.effectStyle !== undefined && value.effectStyle !== "admin" && value.effectStyle !== "normal") return null;
  return value as unknown as MultiplayerExplosion;
}

export function useCrossroadsMultiplayer(
  active: boolean,
  serverCode?: string,
  gameId: 'crossroads' | 'rocket-arena' | 'sfoth' = 'crossroads',
  localOptions?: {
    displayName: string;
    appearance: PlayerAppearance;
    catalogAppearance?: MultiplayerPlayer["catalogAppearance"];
  },
) {
  const socketRef = useRef<WebSocket | null>(null);
  const localSendRef = useRef<(message: unknown) => void>(() => undefined);
  const localStateRef = useRef<MultiplayerState>(INITIAL_STATE);
  const [connection, setConnection] =
    useState<MultiplayerState>(INITIAL_STATE);

  useEffect(() => {
    if (!active) {
      setConnection(INITIAL_STATE);
      return;
    }

    if (localOptions) {
      const localId = "local-player";
      const names = ["Guest-Maple", "BrickKid", "PixelGuest"];
      const createBot = (index: number, x: number, y: number, z: number): MultiplayerPlayer => ({
        id: `local-bot-${index}`,
        username: null,
        displayName: names[index]!,
        guest: true,
        isBot: true,
        botLevel: index + 1,
        appearance: {
          femaleBody: false,
          headColor: "#F5CD30",
          torsoColor: ["#c4281c", "#4b974b", "#957977"][index]!,
          leftArmColor: "#F5CD30",
          rightArmColor: "#F5CD30",
          leftLegColor: "#287F47",
          rightLegColor: "#287F47",
        },
        state: { x, y, z, yaw: Math.PI, tool: "ClassicSword", health: 100, kos: 0, deaths: 0, armor: false, moving: false, attacking: false },
      });
      const initial: MultiplayerState = {
        ...INITIAL_STATE,
        status: "connected",
        self: {
          id: localId,
          username: null,
          displayName: localOptions.displayName,
          guest: true,
          appearance: localOptions.appearance,
          state: { x: 0, y: 8, z: 0, yaw: 0, tool: "ClassicSword", health: 100, kos: 0, deaths: 0, armor: false, moving: false, attacking: false },
          currency: 0,
          badges: [],
          catalogAppearance: localOptions.catalogAppearance,
        },
        players: [
          createBot(0, 10, 8, 0),
          createBot(1, -8, 8, 7),
          createBot(2, 0, 8, -12),
        ],
        roomCode: "LOCAL",
      };
      localStateRef.current = initial;
      setConnection(initial);
      const nextBotAttack = new Map<string, number>();
      const commit = (update: (current: MultiplayerState) => MultiplayerState) => {
        const next = update(localStateRef.current);
        localStateRef.current = next;
        setConnection(next);
      };
      localSendRef.current = (rawMessage) => {
        if (!isRecord(rawMessage) || typeof rawMessage.type !== "string") return;
        const message = rawMessage;
        if (message.type === "state" && isRecord(message.state)) {
          const playerState = message.state;
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, ...playerState } } } : current);
        } else if (message.type === "equip" && typeof message.tool === "string") {
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, tool: message.tool as MultiplayerPlayer["state"]["tool"] } } } : current);
        } else if (message.type === "chat" && typeof message.text === "string") {
          const text = message.text.trim().slice(0, 160);
          if (!text) return;
          const sentAt = Date.now();
          const chat = { id: `local-chat-${sentAt}-${Math.random()}`, authorId: localId, author: localOptions.displayName, text, sentAt };
          commit(current => ({ ...current, messages: [...current.messages, chat].slice(-40) }));
        } else if (message.type === "hit" && typeof message.targetId === "string" && typeof message.damage === "number") {
          const damage = Math.max(0, Math.min(100, message.damage));
          commit(current => {
            const target = current.players.find(player => player.id === message.targetId);
            if (!target || target.state.health <= 0) return current;
            const health = Math.max(0, target.state.health - damage);
            const players = current.players.map(player => player.id === target.id
              ? { ...player, state: { ...player.state, health, attacking: false } }
              : player);
            const self = current.self && health === 0
              ? { ...current.self, state: { ...current.self.state, kos: current.self.state.kos + 1 } }
              : current.self;
            if (health === 0) {
              const now = Date.now();
              const feed: MultiplayerKillFeedEntry = { id: `local-ko-${now}`, text: `${current.self?.displayName ?? "Guest"} knocked out ${target.displayName}.`, sentAt: now };
              window.setTimeout(() => commit(state => ({
                ...state,
                players: state.players.map(player => player.id === target.id
                  ? { ...player, state: { ...player.state, x: (Math.random() - 0.5) * 24, y: state.self?.state.y ?? 8, z: (Math.random() - 0.5) * 24, health: 100, deaths: player.state.deaths + 1 } }
                  : player),
              })), 1800);
              return { ...current, players, self, killFeed: [...current.killFeed, feed].slice(-8) };
            }
            return { ...current, players, self };
          });
        } else if (message.type === "self-damage" && typeof message.damage === "number") {
          const damage = message.damage;
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, health: Math.max(0, current.self.state.health - damage) } } } : current);
        } else if (message.type === "world-heal") {
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, health: Math.min(current.self.state.armor ? 200 : 100, current.self.state.health + 25) } } } : current);
        } else if (message.type === "claim-armor") {
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, armor: true, health: 200 } }, armorClaimedBy: localId } : current);
        } else if (message.type === "respawn" && isRecord(message.position)) {
          const position = message.position;
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, ...position, health: current.self.state.armor ? 200 : 100 } } } : current);
        } else if (message.type === "reset") {
          commit(current => current.self ? { ...current, self: { ...current.self, state: { ...current.self.state, health: 0, deaths: current.self.state.deaths + 1 } } } : current);
        }
      };

      const interval = window.setInterval(() => {
        commit(current => {
          if (!current.self) return current;
          const now = Date.now();
          let self = current.self;
          const players = current.players.map(bot => {
            if (bot.state.health <= 0) return bot;
            let dx = self.state.x - bot.state.x;
            let dz = self.state.z - bot.state.z;
            let distance = Math.hypot(dx, dz);
            let attacking = false;
            if (distance > 6) {
              const step = Math.min(0.65, (distance - 5) * 0.08);
              bot = { ...bot, state: { ...bot.state, x: bot.state.x + dx / Math.max(distance, 1) * step, z: bot.state.z + dz / Math.max(distance, 1) * step, y: self.state.y, yaw: Math.atan2(dx, dz), moving: true } };
              dx = self.state.x - bot.state.x;
              dz = self.state.z - bot.state.z;
              distance = Math.hypot(dx, dz);
            } else if (distance < 3) {
              const angle = Math.atan2(dz, dx);
              bot = { ...bot, state: { ...bot.state, x: bot.state.x + Math.cos(angle) * 0.5, z: bot.state.z + Math.sin(angle) * 0.5, moving: true } };
            } else {
              bot = { ...bot, state: { ...bot.state, moving: false } };
            }
            const attackAt = nextBotAttack.get(bot.id) ?? 0;
            if (distance <= 8 && now >= attackAt) {
              attacking = true;
              nextBotAttack.set(bot.id, now + 1900 + (bot.botLevel ?? 1) * 350);
              self = { ...self, state: { ...self.state, health: Math.max(0, self.state.health - 5 - (bot.botLevel ?? 1) * 2) } };
            }
            return { ...bot, state: { ...bot.state, attacking } };
          });
          return { ...current, self, players };
        });
      }, 250);
      return () => {
        window.clearInterval(interval);
        localSendRef.current = () => undefined;
      };
    }

    localSendRef.current = () => undefined;
    let stopped = false;
    let retryTimer: number | undefined;
    let welcomeTimer: number | undefined;
    let retryCount = 0;
    setConnection({ ...INITIAL_STATE, status: "connecting", error: "Contacting the multiplayer server…" });

    const connect = () => {
      if (stopped) return;
      let url: URL;
      try {
        // The API artifact explicitly mounts /ws at the origin root.
        url = new URL("/ws", window.location.origin);
        url.protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        if (serverCode) url.searchParams.set("serverCode", serverCode);
        if (gameId === 'rocket-arena' || gameId === 'sfoth') url.searchParams.set("game", gameId);
      } catch {
        setConnection((current) => ({ ...current, status: "reconnecting", error: "Could not build the multiplayer connection URL." }));
        retryTimer = window.setTimeout(connect, 2000);
        return;
      }
      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch {
        setConnection((current) => ({ ...current, status: "reconnecting", error: "The multiplayer socket could not be created. Retrying…" }));
        retryTimer = window.setTimeout(connect, 2000);
        return;
      }
      let receivedWelcome = false;
      socketRef.current = socket;

      socket.onopen = () => {
        setConnection((current) => ({
          ...current,
          status: "connecting",
          error: "Socket opened; waiting for Crossroads to initialize…",
        }));
        welcomeTimer = window.setTimeout(() => {
          if (!receivedWelcome && socket.readyState === WebSocket.OPEN) {
            setConnection((current) => ({
              ...current,
              status: "reconnecting",
              error: "The API accepted the socket but never initialized Crossroads. Check the API startup and database logs.",
            }));
            socket.close(1011, "Crossroads welcome message timed out");
          }
        }, 10000);
      };

      socket.onmessage = (event) => {
        let message: unknown;
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!isRecord(message) || typeof message.type !== "string") return;

        if (message.type === "welcome") {
          const self = asPlayer(message.self);
          if (!self) return;
          receivedWelcome = true;
          if (welcomeTimer !== undefined) window.clearTimeout(welcomeTimer);
          retryCount = 0;
          const players = Array.isArray(message.players)
            ? message.players.map(asPlayer).filter(
                (player): player is MultiplayerPlayer =>
                  player !== null && player.id !== self.id,
              )
            : [];
          const friendUsernames = Array.isArray(message.friendUsernames)
            ? message.friendUsernames.filter((username): username is string => typeof username === "string").map((username) => username.toLowerCase())
            : [];
          const messages = Array.isArray(message.messages)
            ? message.messages
                .map(asChatMessage)
                .filter(
                  (chat): chat is MultiplayerChatMessage => chat !== null,
                )
                .slice(-40)
            : [];
          const worldDamage = Array.isArray(message.worldDamage)
            ? message.worldDamage
                .map(asWorldDamage)
                .filter(
                  (damage): damage is MultiplayerWorldDamage =>
                    damage !== null,
                )
            : [];
          const paintSplats = Array.isArray(message.paintSplats)
            ? message.paintSplats.map(asPaintSplat).filter((item): item is NonNullable<typeof item> => item !== null)
            : [];
          const paintColors = Array.isArray(message.paintColors)
            ? message.paintColors.map(asPaintColor).filter((item): item is NonNullable<typeof item> => item !== null)
            : [];
          const trowelWalls = Array.isArray(message.trowelWalls)
            ? message.trowelWalls.map(asTrowelWall).filter((item): item is MultiplayerTrowelWall => item !== null)
            : [];
          const explosions = Array.isArray(message.explosions)
            ? message.explosions.map(asExplosion).filter((item): item is MultiplayerExplosion => item !== null)
            : [];
          setConnection((current) => ({
            ...current,
            status: "connected",
            self,
            players,
            friendUsernames,
            messages,
            worldDamage,
            paintSplats,
            paintColors,
            trowelWalls,
            trowelWallDamageEvents: [],
            explosions,
            roomCode: typeof message.roomCode === "string" ? message.roomCode : null,
            armorClaimedBy:
              typeof message.armorClaimedBy === "string"
                ? message.armorClaimedBy
                : null,
            error: "",
            adminAccess: message.adminAccess === "moderator" || message.adminAccess === "server-owner" ? message.adminAccess : null,
            adminSettings: isRecord(message.adminSettings) ? {
              noclip: message.adminSettings.noclip === true,
              walkSpeed: typeof message.adminSettings.walkSpeed === "number" ? message.adminSettings.walkSpeed : 16,
              jumpHeight: typeof message.adminSettings.jumpHeight === "number" ? message.adminSettings.jumpHeight : 52,
              toolCooldownMultiplier: typeof message.adminSettings.toolCooldownMultiplier === "number" ? message.adminSettings.toolCooldownMultiplier : 1,
            } : { noclip: false, walkSpeed: 16, jumpHeight: 52, toolCooldownMultiplier: 1 },
            killFeed: Array.isArray(message.killFeed) ? message.killFeed.filter((item): item is MultiplayerKillFeedEntry => isRecord(item) && typeof item.id === "string" && typeof item.text === "string" && typeof item.sentAt === "number").slice(-8) : [],
          }));
          return;
        }

        // ---- Sword Fight on the Heights IV events ----
        if (message.type === "tool-grant" && typeof message.action === "string") {
          const tools = message.action === "reset" ? [...SFOTH_EXTRA_TOOL_IDS] : typeof message.tool === "string" ? [message.tool] : [];
          for (const tool of tools) window.dispatchEvent(new CustomEvent("larpblox:tool", { detail: { action: message.action === "give" ? "give" : "take", tool } }));
          return;
        }
        if (message.type === "sfoth-stands" && Array.isArray(message.taken)) {
          window.dispatchEvent(new CustomEvent("larpblox:sfoth", { detail: { kind: "stands", taken: message.taken.filter((id): id is string => typeof id === "string") } }));
          return;
        }
        if (message.type === "sfoth-knockback") {
          window.dispatchEvent(new CustomEvent("larpblox:sfoth", { detail: { kind: "knockback", vx: Number(message.vx) || 0, vy: Number(message.vy) || 0, vz: Number(message.vz) || 0, ms: Number(message.ms) || 250 } }));
          return;
        }
        if (message.type === "sfoth-teleport") {
          window.dispatchEvent(new CustomEvent("larpblox:sfoth", { detail: { kind: "teleport", x: Number(message.x) || 0, y: Number(message.y) || 0, z: Number(message.z) || 0 } }));
          return;
        }
        if (message.type === "sfoth-plates") {
          window.dispatchEvent(new CustomEvent("larpblox:sfoth", { detail: { kind: "plates", tick: Number(message.tick) || 0 } }));
          return;
        }
        if (message.type === "notice" && typeof message.text === "string") {
          window.dispatchEvent(new CustomEvent("larpblox:sfoth", { detail: { kind: "notice", text: message.text } }));
          return;
        }

        if (message.type === "kill-feed") {
          const entry = message.entry;
          if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.text !== "string" || typeof entry.sentAt !== "number") return;
          setConnection(current => ({ ...current, killFeed: [...current.killFeed.filter(item => item.id !== entry.id), entry as unknown as MultiplayerKillFeedEntry].slice(-8) }));
          return;
        }

        if (message.type === "admin-result") {
          setConnection(current => ({
            ...current,
            adminNotice: typeof message.message === "string" ? message.message : "",
            ...(isRecord(message.settings) ? { adminSettings: {
              noclip: message.settings.noclip === true,
              walkSpeed: typeof message.settings.walkSpeed === "number" ? message.settings.walkSpeed : current.adminSettings.walkSpeed,
              jumpHeight: typeof message.settings.jumpHeight === "number" ? message.settings.jumpHeight : current.adminSettings.jumpHeight,
              toolCooldownMultiplier: typeof message.settings.toolCooldownMultiplier === "number" ? message.settings.toolCooldownMultiplier : current.adminSettings.toolCooldownMultiplier,
            } } : {}),
          }));
          return;
        }

        if (
          message.type === "armor-claimed" &&
          (typeof message.playerId === "string" || message.playerId === null)
        ) {
          setConnection((current) => ({
            ...current,
            armorClaimedBy: message.playerId as string | null,
          }));
          return;
        }

        if (
          (message.type === "player-joined" ||
            message.type === "player-updated") &&
          message.player
        ) {
          const player = asPlayer(message.player);
          if (!player) return;
          setConnection((current) => {
            if (current.self?.id === player.id) {
              return { ...current, self: player };
            }
            return {
              ...current,
              players: current.players.some(item => item.id === player.id)
              ? current.players.map(item => item.id === player.id ? player : item)
              : [...current.players, player],
            };
          });
          return;
        }

        if (message.type === "player-left" && typeof message.id === "string") {
          setConnection((current) => ({
            ...current,
            players: current.players.filter((player) => player.id !== message.id),
          }));
          return;
        }

        if (message.type === "chat-message") {
          const chat = asChatMessage(message.message);
          if (!chat) return;
          setConnection((current) => ({
            ...current,
            messages: [...current.messages, chat].slice(-40),
          }));
          return;
        }

        if (message.type === "projectile-fired") {
          const projectile = asProjectile(message.projectile);
          if (!projectile) return;
          setConnection((current) => ({
            ...current,
            projectiles: [...current.projectiles, projectile].slice(-32),
          }));
          return;
        }

        if (message.type === "world-damage") {
          const damage = asWorldDamage(message.damage);
          if (!damage) return;
          setConnection((current) => ({
            ...current,
            worldDamage: [...current.worldDamage, damage].slice(-100),
          }));
          return;
        }

        if (message.type === "explosion-detonated") {
          const explosion = asExplosion(message.explosion);
          if (!explosion) return;
          setConnection((current) => ({ ...current, explosions: [...current.explosions.filter((item) => item.id !== explosion.id), explosion].slice(-32) }));
          return;
        }

        if (message.type === "trowel-wall-built") {
          const wall = asTrowelWall(message.wall);
          if (!wall) return;
          setConnection((current) => ({
            ...current,
            trowelWalls: [...current.trowelWalls.filter((item) => item.id !== wall.id), wall].slice(-80),
          }));
          return;
        }

        if (message.type === "trowel-wall-damaged") {
          const damage = asTrowelWallDamage({ wallId: message.wallId, brickIndices: message.brickIndices, sentAt: message.sentAt });
          if (!damage) return;
          setConnection((current) => ({
            ...current,
            trowelWalls: current.trowelWalls.map((wall) => wall.id !== damage.wallId ? wall : { ...wall, destroyedBricks: [...new Set([...wall.destroyedBricks, ...damage.brickIndices])] }),
            trowelWallDamageEvents: [...current.trowelWallDamageEvents, damage].slice(-100),
          }));
          return;
        }

        if (message.type === "paint-splat") {
          const splat = asPaintSplat(message.splat);
          if (!splat) return;
          setConnection((current) => ({
            ...current,
            paintSplats: [...current.paintSplats.filter((item) => item.id !== splat.id), splat].slice(-100),
          }));
          return;
        }

        if (message.type === "paint-color-updated") {
          const paintColor = asPaintColor(message.paintColor);
          if (!paintColor) return;
          setConnection((current) => ({
            ...current,
            paintColors: [...current.paintColors.filter((item) => item.surfacePath !== paintColor.surfacePath), paintColor].slice(-1000),
          }));
          return;
        }

        if (
          message.type === "error" &&
          message.code !== "CHAT_SIGNIN_REQUIRED" &&
          typeof message.message === "string"
        ) {
          setConnection((current) => ({ ...current, error: message.message as string }));
        }
      };

      socket.onerror = () => {
        setConnection((current) => ({
          ...current,
          status: "reconnecting",
          error: "The multiplayer API could not be reached. Retrying…",
        }));
      };

      socket.onclose = (event) => {
        if (welcomeTimer !== undefined) window.clearTimeout(welcomeTimer);
        if (socketRef.current === socket) socketRef.current = null;
        if (stopped) return;
        if (event.code === 1008 || event.code === 1013) {
          setConnection((current) => ({
            ...current,
            status: "idle",
            players: [],
            error: current.error || "This Crossroads server is unavailable.",
          }));
          return;
        }
        setConnection((current) => ({
          ...current,
          status: "reconnecting",
          players: [],
          error: current.error || (event.reason
            ? `Multiplayer server disconnected: ${event.reason}`
            : `Multiplayer server disconnected (code ${event.code}). Retrying…`),
        }));
        const delay = Math.min(10_000, 500 * 2 ** Math.min(retryCount, 5));
        retryCount += 1;
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      stopped = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      if (welcomeTimer !== undefined) window.clearTimeout(welcomeTimer);
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close(1000, "Leaving Crossroads");
      }
    };
  }, [active, serverCode, gameId, localOptions?.displayName, localOptions?.appearance, localOptions?.catalogAppearance]);

  const send = useCallback((message: unknown) => {
    if (localOptions) {
      localSendRef.current(message);
      return;
    }
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }, [localOptions]);

  const sendPlayerState = useCallback(
    (state: ClientMultiplayerPlayerState) => send({ type: "state", state }),
    [send],
  );

  const sendChat = useCallback(
    (text: string) => send({ type: "chat", text }),
    [send],
  );

  const sendPlayerHit = useCallback(
    (targetId: string, damage: number, weapon?: string, projectileId?: string, impactPosition?: [number, number, number], lunge?: boolean) =>
      send({ type: "hit", targetId, damage, weapon, projectileId, impactPosition, lunge }),
    [send],
  );

  const sendProjectile = useCallback(
    (projectile: {
      id: string;
      kind: MultiplayerProjectile["kind"];
      position: [number, number, number];
      velocity: [number, number, number];
      damage: number;
      duration: number;
      color?: number;
    }) => send({ type: "projectile", projectile }),
    [send],
  );

  const sendEquip = useCallback((tool: string) => send({ type: "equip", tool }), [send]);
  const sendExplosion = useCallback((explosion: { x: number; y: number; z: number; radius: number; damage: number; kind: "rocket" | "timebomb"; projectileId: string }) => send({ type: "explosion", explosion }), [send]);
  const sendWorldHeal = useCallback(() => send({ type: "world-heal" }), [send]);
  const sendSfothPickup = useCallback((standId: string) => send({ type: "sfoth-pickup", standId }), [send]);
  const sendSfothPlates = useCallback(() => send({ type: "sfoth-plates" }), [send]);
  const sendSfothUse = useCallback((tool: string) => send({ type: "sfoth-use", tool }), [send]);
  const sendSelfDamage = useCallback((damage: number, reason: "fall" | "hazard" | "lava") => send({ type: "self-damage", damage, reason }), [send]);
  const sendReset = useCallback(() => send({ type: "reset" }), [send]);
  const sendRespawn = useCallback((position: { x: number; y: number; z: number; yaw: number }) => send({ type: "respawn", position }), [send]);
  const sendPaintSplat = useCallback((splat: { x: number; y: number; z: number; nx: number; ny: number; nz: number; color: number; projectileId: string; targetId?: string; surfacePath?: string }) => send({ type: "paint-splat", splat }), [send]);
  const sendTrowelWall = useCallback((wall: { x: number; y: number; z: number; yaw: number; color: number; clientId: string }) => send({ type: "trowel-wall", wall }), [send]);
  const sendAdminCommand = useCallback((command: Record<string, unknown>) => send({ type: "admin-command", ...command }), [send]);

  const sendWorldDamage = useCallback(
    (damage: Omit<MultiplayerWorldDamage, "id" | "sentAt">) =>
      send({ type: "world-damage", damage }),
    [send],
  );
  const claimArmor = useCallback(() => send({ type: "claim-armor" }), [send]);

  return {
    ...connection,
    sendPlayerState,
    sendChat,
    sendPlayerHit,
    sendProjectile,
    sendWorldDamage,
    sendEquip,
    sendExplosion,
    sendSelfDamage,
    sendWorldHeal,
    sendSfothPickup,
    sendSfothUse,
    sendSfothPlates,
    sendReset,
    sendRespawn,
    sendPaintSplat,
    sendTrowelWall,
    sendAdminCommand,
    claimArmor,
  };
}

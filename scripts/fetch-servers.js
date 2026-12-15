"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const protobuf = require("protobufjs");

const SOURCES = [
  "https://frontend.cfx-services.net/api/servers/streamRedir/",
  "https://frontend.cfx-services.net/api/servers/streamRedir"
];

const DATA_DIR = path.join(process.cwd(), "data");
const SECRET_PATTERN = /cfxk_[A-Za-z0-9_-]{8,}/gi;

const PROTO = `
syntax = "proto3";
package master;

message Player {
  string name = 1;
  repeated string identifiers = 2;
  string endpoint = 3;
  int32 ping = 4;
  int32 id = 5;
}

message ServerData {
  int32 svMaxclients = 1;
  int32 clients = 2;
  int32 protocol = 3;
  string hostname = 4;
  string gametype = 5;
  string mapname = 6;
  repeated string resources = 8;
  string server = 9;
  repeated Player players = 10;
  int32 iconVersion = 11;
  map<string, string> vars = 12;
  bool enhancedHostSupport = 16;
  int32 upvotePower = 17;
  repeated string connectEndPoints = 18;
  int32 burstPower = 19;
}

message Server {
  string EndPoint = 1;
  ServerData Data = 2;
  int32 id = 3;
}
`;

const root = protobuf.parse(PROTO).root;
const ServerMessage = root.lookupType("master.Server");

function redactSecrets(value) {
  return String(value || "").replace(SECRET_PATTERN, "cfxk_[REDACTED]");
}

function stripColorCodes(value) {
  return redactSecrets(value).replace(/\^[0-9]/g, "").replace(/\s+/g, " ").trim();
}

function splitTags(value) {
  return [...new Set(
    String(value || "")
      .split(/[,;]/)
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean)
  )];
}

function isEnabled(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return ["1", "true", "yes", "on", "enabled"].includes(normalized);
}

function decodeServerStream(buffer) {
  const servers = [];
  let offset = 0;

  while (offset + 4 <= buffer.length) {
    const messageLength = buffer.readUInt32LE(offset);
    offset += 4;

    if (messageLength === 0) {
      continue;
    }

    if (messageLength > 16 * 1024 * 1024 || offset + messageLength > buffer.length) {
      console.warn(`Invalid message length ${messageLength} at byte ${offset - 4}; stopping decode.`);
      break;
    }

    const messageBuffer = buffer.subarray(offset, offset + messageLength);
    offset += messageLength;

    try {
      const decoded = ServerMessage.decode(messageBuffer);
      const object = ServerMessage.toObject(decoded, {
        longs: String,
        enums: String,
        defaults: true,
        arrays: true,
        objects: true
      });

      servers.push(object);
    } catch (error) {
      console.warn(`Skipped an undecodable server message: ${error.message}`);
    }
  }

  return servers;
}

async function downloadMasterStream() {
  let lastError = null;

  for (const source of SOURCES) {
    try {
      console.log(`Downloading ${source}`);

      const response = await fetch(source, {
        redirect: "follow",
        headers: {
          "Accept": "application/octet-stream",
          "User-Agent": "fivem-static-server-browser/1.0"
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (buffer.length < 8) {
        throw new Error(`Response is unexpectedly small (${buffer.length} bytes)`);
      }

      console.log(`Downloaded ${(buffer.length / 1024 / 1024).toFixed(2)} MB`);
      return buffer;
    } catch (error) {
      lastError = error;
      console.warn(`Source failed: ${error.message}`);
    }
  }

  throw new Error(`All server-list sources failed. Last error: ${lastError?.message || "unknown"}`);
}

function normalizeServer(rawServer) {
  const data = rawServer.Data || {};
  const vars = data.vars || {};
  const endpoint = String(rawServer.EndPoint || "").trim();

  if (!endpoint) {
    return null;
  }

  const gamename = String(vars.gamename || "").trim();
  const gametype = String(data.gametype || "").trim();
  const gameIdentity = `${gamename} ${gametype}`.toLowerCase();

  if (/redm|rdr3/.test(gameIdentity)) {
    return null;
  }

  const enhanced = /gta5enhanced|gta5[_-]enhanced|enhanced/.test(gameIdentity)
    || isEnabled(vars.sv_enhanced)
    || isEnabled(vars.enhanced);

  const maxPlayers = Math.max(0, Number(data.svMaxclients) || 0);
  const players = Math.max(0, Number(data.clients) || 0);
  const iconVersion = Math.max(0, Number(data.iconVersion) || 0);
  const locale = String(vars.locale || vars.language || "unknown").trim();

  const tags = splitTags(
    vars.tags
    || vars.sv_tags
    || [gametype, vars.sv_projectName ? "roleplay" : ""].filter(Boolean).join(",")
  );

  const playerList = Array.isArray(data.players)
    ? data.players.slice(0, 1024).map((player) => ({
        name: stripColorCodes(player.name) || "Unknown player",
        ping: Math.max(0, Number(player.ping) || 0)
      }))
    : [];

  const resources = Array.isArray(data.resources)
    ? [...new Set(data.resources.map((resource) => redactSecrets(resource).trim()).filter(Boolean))].sort()
    : [];

  const connectEndpoints = Array.isArray(data.connectEndPoints)
    ? data.connectEndPoints.map((entry) => redactSecrets(entry).trim()).filter(Boolean)
    : [];

  return {
    endpoint,
    joinId: endpoint,
    joinUrl: `https://cfx.re/join/${encodeURIComponent(endpoint)}`,
    name: stripColorCodes(vars.sv_projectName || data.hostname || "Unnamed server"),
    rawName: redactSecrets(vars.sv_projectName || data.hostname || "Unnamed server"),
    description: stripColorCodes(vars.sv_projectDesc || ""),
    rawDescription: redactSecrets(vars.sv_projectDesc || ""),
    iconVersion,
    icon: iconVersion > 0
      ? `https://frontend.cfx-services.net/api/servers/icon/${encodeURIComponent(endpoint)}/${iconVersion}.png`
      : "",
    locale,
    tags,
    players,
    maxPlayers,
    gametype,
    mapname: stripColorCodes(data.mapname || ""),
    gameBuild: redactSecrets(vars.sv_enforceGameBuild || "").trim(),
    oneSync: isEnabled(vars.onesync_enabled) || isEnabled(vars.onesync),
    pureMode: isEnabled(vars.sv_pureMode) || isEnabled(vars.pureMode),
    serverVersion: redactSecrets(data.server || "").trim(),
    upvotePower: Math.max(0, Number(data.upvotePower) || 0),
    burstPower: Math.max(0, Number(data.burstPower) || 0),
    protocol: Math.max(0, Number(data.protocol) || 0),
    resources,
    playersList: playerList,
    connectEndpoints,
    enhanced
  };
}

function calculateStats(servers) {
  return {
    servers: servers.length,
    online: servers.filter((server) => server.players > 0).length,
    players: servers.reduce((total, server) => total + server.players, 0)
  };
}

async function writeJson(filename, value, pretty = false) {
  const target = path.join(DATA_DIR, filename);
  const sanitize = (key, item) => typeof item === "string" ? redactSecrets(item) : item;
  const contents = pretty
    ? `${JSON.stringify(value, sanitize, 2)}\n`
    : JSON.stringify(value, sanitize);

  await fs.writeFile(target, contents, "utf8");
  console.log(`Wrote ${filename} (${(Buffer.byteLength(contents) / 1024 / 1024).toFixed(2)} MB)`);
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const buffer = await downloadMasterStream();
  const decoded = decodeServerStream(buffer);

  console.log(`Decoded ${decoded.length} Protobuf server messages`);

  const unique = new Map();

  for (const rawServer of decoded) {
    const server = normalizeServer(rawServer);

    if (server && !unique.has(server.endpoint)) {
      unique.set(server.endpoint, server);
    }
  }

  const allServers = [...unique.values()].sort((a, b) => {
    if (b.players !== a.players) {
      return b.players - a.players;
    }

    return a.name.localeCompare(b.name);
  });

  const legacy = allServers.filter((server) => !server.enhanced);
  const enhanced = allServers.filter((server) => server.enhanced);

  if (!legacy.length && !enhanced.length) {
    throw new Error("The stream decoded successfully, but no FiveM servers were found.");
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    source: SOURCES[0],
    totalServers: allServers.length,
    totalPlayers: allServers.reduce((total, server) => total + server.players, 0),
    editions: {
      legacy: calculateStats(legacy),
      enhanced: calculateStats(enhanced)
    }
  };

  await writeJson("legacy.json", legacy);
  await writeJson("enhanced.json", enhanced);
  await writeJson("meta.json", meta, true);

  console.log(`Legacy: ${legacy.length} servers, ${meta.editions.legacy.players} players`);
  console.log(`Enhanced: ${enhanced.length} servers, ${meta.editions.enhanced.players} players`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

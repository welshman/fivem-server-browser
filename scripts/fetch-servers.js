"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const protobuf = require("protobufjs");

const SOURCES = [
  "https://frontend.cfx-services.net/api/servers/streamRedir/",
  "https://frontend.cfx-services.net/api/servers/streamRedir"
];

const DATA_DIR = path.join(process.cwd(), "data");
const DETAILS_DIR = path.join(DATA_DIR, "details");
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

function safeImageUrl(value) {
  const url = String(value || "").trim();
  return /^https:\/\/[^\s"'<>]+$/i.test(url) ? url : "";
}

function shardKey(endpoint) {
  const first = String(endpoint).charAt(0).toLowerCase();
  return /[a-z0-9]/.test(first) ? first : "_";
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

  const playersList = Array.isArray(data.players)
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

  // Since the Cfx Portal metadata change, the logo lives in the icon_url server variable.
  const icon = safeImageUrl(vars.icon_url)
    || (iconVersion > 0
      ? `https://frontend.cfx-services.net/api/servers/icon/${encodeURIComponent(endpoint)}/${iconVersion}.png`
      : "");

  const list = {
    endpoint,
    name: stripColorCodes(vars.sv_projectName || data.hostname || "Unnamed server"),
    rawName: redactSecrets(vars.sv_projectName || data.hostname || "Unnamed server"),
    description: stripColorCodes(vars.sv_projectDesc || ""),
    icon,
    locale,
    tags,
    players,
    maxPlayers,
    gametype,
    mapname: stripColorCodes(data.mapname || ""),
    gameBuild: redactSecrets(vars.sv_enforceGameBuild || "").trim(),
    oneSync: isEnabled(vars.onesync_enabled) || isEnabled(vars.onesync),
    pureMode: isEnabled(vars.sv_pureMode) || isEnabled(vars.pureMode),
    enhanced
  };

  const detail = {
    serverVersion: redactSecrets(data.server || "").trim(),
    upvotePower: Math.max(0, Number(data.upvotePower) || 0),
    burstPower: Math.max(0, Number(data.burstPower) || 0),
    protocol: Math.max(0, Number(data.protocol) || 0),
    banner: safeImageUrl(vars.banner_detail),
    resources,
    playersList,
    connectEndpoints
  };

  return { list, detail };
}

function calculateStats(servers) {
  return {
    servers: servers.length,
    online: servers.filter((server) => server.players > 0).length,
    players: servers.reduce((total, server) => total + server.players, 0)
  };
}

const sanitize = (key, item) => (typeof item === "string" ? redactSecrets(item) : item);

async function writeJson(target, value, pretty = false) {
  const contents = pretty
    ? `${JSON.stringify(value, sanitize, 2)}\n`
    : JSON.stringify(value, sanitize);

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, contents, "utf8");
  return Buffer.byteLength(contents);
}

async function writeDetailShards(edition, entries) {
  const shards = new Map();

  for (const { list, detail } of entries) {
    const key = shardKey(list.endpoint);

    if (!shards.has(key)) {
      shards.set(key, {});
    }

    shards.get(key)[list.endpoint] = detail;
  }

  let bytes = 0;

  for (const [key, shard] of shards) {
    bytes += await writeJson(path.join(DETAILS_DIR, edition, `${key}.json`), shard);
  }

  console.log(`Wrote ${shards.size} ${edition} detail shards (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
}

async function probeIcons(entries) {
  const withIcon = entries.filter((entry) => entry.list.icon);
  console.log(`Icon check: ${withIcon.length} of ${entries.length} servers have an icon URL`);

  for (const { list } of withIcon.slice(0, 3)) {
    try {
      const response = await fetch(list.icon, { method: "GET", redirect: "follow" });
      const bytes = (await response.arrayBuffer()).byteLength;
      console.log(`Icon probe ${list.endpoint}: HTTP ${response.status} ${response.headers.get("content-type") || "no content-type"} ${bytes} bytes`);
    } catch (error) {
      console.log(`Icon probe ${list.endpoint}: failed (${error.message})`);
    }
  }
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const buffer = await downloadMasterStream();
  const decoded = decodeServerStream(buffer);

  console.log(`Decoded ${decoded.length} Protobuf server messages`);

  const unique = new Map();

  for (const rawServer of decoded) {
    const entry = normalizeServer(rawServer);

    if (entry && !unique.has(entry.list.endpoint)) {
      unique.set(entry.list.endpoint, entry);
    }
  }

  const all = [...unique.values()].sort((a, b) => {
    if (b.list.players !== a.list.players) {
      return b.list.players - a.list.players;
    }

    return a.list.name.localeCompare(b.list.name);
  });

  const legacyEntries = all.filter((entry) => !entry.list.enhanced);
  const enhancedEntries = all.filter((entry) => entry.list.enhanced);

  if (!all.length) {
    throw new Error("The stream decoded successfully, but no FiveM servers were found.");
  }

  const legacy = legacyEntries.map((entry) => entry.list);
  const enhanced = enhancedEntries.map((entry) => entry.list);

  const meta = {
    generatedAt: new Date().toISOString(),
    source: SOURCES[0],
    totalServers: all.length,
    totalPlayers: all.reduce((total, entry) => total + entry.list.players, 0),
    editions: {
      legacy: calculateStats(legacy),
      enhanced: calculateStats(enhanced)
    }
  };

  await fs.rm(DETAILS_DIR, { recursive: true, force: true });

  const legacyBytes = await writeJson(path.join(DATA_DIR, "legacy.json"), legacy);
  const enhancedBytes = await writeJson(path.join(DATA_DIR, "enhanced.json"), enhanced);
  await writeJson(path.join(DATA_DIR, "meta.json"), meta, true);
  await writeDetailShards("legacy", legacyEntries);
  await writeDetailShards("enhanced", enhancedEntries);

  console.log(`legacy.json ${(legacyBytes / 1024 / 1024).toFixed(2)} MB, enhanced.json ${(enhancedBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Legacy: ${legacy.length} servers, ${meta.editions.legacy.players} players`);
  console.log(`Enhanced: ${enhanced.length} servers, ${meta.editions.enhanced.players} players`);

  await probeIcons(all);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

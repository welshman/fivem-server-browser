"use strict";

const BASE = "https://frontend.cfx-services.net/api/servers";
const KNOWN = new Set([1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 16, 17, 18, 19]);

function readVarint(buffer, position) {
  let result = 0n;
  let shift = 0n;

  while (position < buffer.length) {
    const byte = buffer[position++];
    result |= BigInt(byte & 0x7f) << shift;
    if (!(byte & 0x80)) return [result, position];
    shift += 7n;
  }

  return [result, position];
}

function parseFields(buffer, visit) {
  let position = 0;

  while (position < buffer.length) {
    let tag;
    [tag, position] = readVarint(buffer, position);
    const field = Number(tag >> 3n);
    const wireType = Number(tag & 7n);

    if (wireType === 0) {
      let value;
      [value, position] = readVarint(buffer, position);
      visit(field, wireType, value);
    } else if (wireType === 1) {
      visit(field, wireType, buffer.subarray(position, position + 8));
      position += 8;
    } else if (wireType === 2) {
      let length;
      [length, position] = readVarint(buffer, position);
      const end = position + Number(length);
      visit(field, wireType, buffer.subarray(position, end));
      position = end;
    } else if (wireType === 5) {
      visit(field, wireType, buffer.subarray(position, position + 4));
      position += 4;
    } else {
      return;
    }
  }
}

async function main() {
  const response = await fetch(`${BASE}/streamRedir/`, { redirect: "follow", headers: { "User-Agent": "fivem-static-server-browser/1.0" } });
  const buffer = Buffer.from(await response.arrayBuffer());

  const unknown = new Map();
  const iconVarKeys = new Map();
  const sampleIds = [];
  let offset = 0;
  let total = 0;
  let iconField11 = 0;

  while (offset + 4 <= buffer.length) {
    const length = buffer.readUInt32LE(offset);
    offset += 4;
    const message = buffer.subarray(offset, offset + length);
    offset += length;
    total += 1;

    let endpoint = "";
    let data = null;

    parseFields(message, (field, wireType, value) => {
      if (field === 1 && wireType === 2) endpoint = value.toString("utf8");
      if (field === 2 && wireType === 2) data = value;
    });

    if (!data) continue;
    if (sampleIds.length < 3 && endpoint) sampleIds.push(endpoint);

    parseFields(data, (field, wireType, value) => {
      if (field === 11 && wireType === 0 && value > 0n) iconField11 += 1;

      if (field === 12 && wireType === 2) {
        const entry = {};
        parseFields(value, (entryField, entryWire, entryValue) => {
          if (entryWire === 2) entry[entryField] = entryValue.toString("utf8");
        });
        const key = entry[1] || "";
        if (/icon|image|logo|avatar|banner|portal|profile/i.test(key)) {
          const current = iconVarKeys.get(key) || { count: 0, sample: "" };
          current.count += 1;
          current.sample = current.sample || String(entry[2] || "").slice(0, 120);
          iconVarKeys.set(key, current);
        }
      }

      if (!KNOWN.has(field)) {
        const current = unknown.get(field) || { count: 0, wireType, sample: "" };
        current.count += 1;
        if (!current.sample) {
          current.sample = wireType === 2 ? Buffer.from(value).toString("utf8").slice(0, 80) : String(value);
        }
        unknown.set(field, current);
      }
    });
  }

  console.log(`Diagnostics: scanned ${total} messages; field 11 non-zero in ${iconField11}`);

  for (const [field, info] of [...unknown.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`Unknown ServerData field ${field}: wireType ${info.wireType}, seen ${info.count} times, sample ${JSON.stringify(info.sample)}`);
  }

  for (const [key, info] of iconVarKeys) {
    console.log(`Icon-like var "${key}": seen ${info.count} times, sample ${JSON.stringify(info.sample)}`);
  }

  for (const id of sampleIds) {
    try {
      const single = await fetch(`${BASE}/single/${id}`, { headers: { "User-Agent": "Mozilla/5.0" } });
      const text = await single.text();
      console.log(`Single ${id}: HTTP ${single.status}, ${text.length} chars`);

      try {
        const json = JSON.parse(text);
        const payload = json.Data || json;
        const keys = Object.keys(payload);
        console.log(`Single ${id} keys: ${keys.join(", ")}`);
        console.log(`Single ${id} iconVersion: ${JSON.stringify(payload.iconVersion)}; icon-like keys: ${keys.filter((key) => /icon|image|logo/i.test(key)).join(", ") || "none"}`);
        const vars = payload.vars || {};
        console.log(`Single ${id} icon-like vars: ${Object.keys(vars).filter((key) => /icon|image|logo|banner|avatar/i.test(key)).map((key) => `${key}=${String(vars[key]).slice(0, 100)}`).join(" | ") || "none"}`);
      } catch {
        console.log(`Single ${id} was not JSON: ${text.slice(0, 120)}`);
      }
    } catch (error) {
      console.log(`Single ${id} failed: ${error.message}`);
    }

    for (const variant of [`icon/${id}/0.png`, `icon/${id}/1.png`, `icon/${id}.png`]) {
      try {
        const icon = await fetch(`${BASE}/${variant}`, { headers: { "User-Agent": "Mozilla/5.0" } });
        const bytes = (await icon.arrayBuffer()).byteLength;
        console.log(`Icon variant ${variant}: HTTP ${icon.status} ${icon.headers.get("content-type") || ""} ${bytes} bytes`);
      } catch (error) {
        console.log(`Icon variant ${variant}: failed (${error.message})`);
      }
    }
  }
}

main().catch((error) => console.log(`Diagnostics failed: ${error.message}`));

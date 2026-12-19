import { statSync } from "node:fs";
import { setImmediate } from "node:timers/promises";

// Keep only usage metadata in memory. An active SQLite log can change before
// its main file is checkpointed.
const conversations = new Map();

export function clearAntigravityCache() {
  conversations.clear();
}

// Read only the requested fields of a length-delimited Protobuf message.
// Unknown fields are skipped, including fixed-width fields and uint64 sentinels.
function fields(bytes, wanted) {
  if (!(bytes instanceof Uint8Array)) return null;
  let pos = 0;
  function varint() {
    let n = 0;
    for (let shift = 0; shift < 70 && pos < bytes.length; shift += 7) {
      const byte = bytes[pos++];
      n += (byte & 127) * 2 ** shift;
      if (byte < 128) return n;
    }
    return NaN;
  }

  const result = {};
  while (pos < bytes.length) {
    const tag = varint();
    if (!Number.isSafeInteger(tag) || tag < 8 || tag > 0xffffffff) return null;
    const field = tag >>> 3;
    const type = tag & 7;
    const keep = wanted.includes(field);
    if (type === 0) {
      const value = varint();
      if (!Number.isFinite(value) || (keep && !Number.isSafeInteger(value))) return null;
      if (keep) result[field] = value;
    } else if (type === 2 || type === 1 || type === 5) {
      const length = type === 2 ? varint() : type === 1 ? 8 : 4;
      if (!Number.isSafeInteger(length) || length > bytes.length - pos) return null;
      if (keep && type === 2) result[field] = bytes.subarray(pos, pos + length);
      pos += length;
    } else {
      return null;
    }
  }
  return result;
}

async function readConversation(filePath) {
  // Loaded here because the CLI also runs on Node 20, which has no SQLite.
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(filePath, { readOnly: true });
  const models = new Map();
  const calls = [];
  try {
    db.exec("BEGIN");
    // gen_metadata identifies the model. Its counts duplicate the step counters.
    for (const { data } of db.prepare("SELECT data FROM gen_metadata").iterate()) {
      const chat = fields(fields(data, [1])?.[1], [4, 19, 21]);
      const model = fields(chat?.[4], [1])?.[1];
      const name = chat?.[19] ?? chat?.[21];
      if (Number.isSafeInteger(model) && name instanceof Uint8Array && name.length <= 256) {
        models.set(model, Buffer.from(name).toString("utf8"));
      }
    }

    // Steps 15 and 23 carry model turns and context compactions respectively.
    const steps = db.prepare("SELECT metadata FROM steps WHERE step_type IN (15, 23)");
    for (const { metadata } of steps.iterate()) {
      const step = fields(metadata, [1, 9]);
      const seconds = fields(step?.[1], [1])?.[1];
      const usage = fields(step?.[9], [1, 2, 3, 4, 5, 11]);
      const id = usage?.[11];
      if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 253402300799 ||
          !(id instanceof Uint8Array) || !id.length || id.length > 256) continue;

      // Cache writes and reads are separate from prompt input. Field 3 already
      // includes both reasoning and visible output.
      const { 1: model, 2: prompt = 0, 3: output = 0, 4: write = 0, 5: read = 0 } = usage;
      if (![prompt, output, write, read].every(Number.isSafeInteger)) continue;
      const input = prompt + write + read;
      if (!Number.isSafeInteger(input + output) || input + output === 0) continue;
      calls.push({
        id: Buffer.from(id).toString("hex"),
        model,
        timestampMs: seconds * 1000,
        inputTokens: input,
        outputTokens: output,
        cachedTokens: read,
      });
    }
  } finally {
    db.close();
  }
  return { models, calls };
}

export async function readAntigravityCalls(files) {
  const active = new Set(files.map(file => file.filePath));
  for (const key of conversations.keys()) {
    if (!active.has(key)) conversations.delete(key);
  }

  const unique = new Map();
  const names = new Map();
  let opened = 0;
  for (const { filePath, size, mtimeMs } of files) {
    let snapshot = conversations.get(filePath);
    try {
      const wal = statSync(filePath + "-wal", { throwIfNoEntry: false });
      const version = [size, mtimeMs, wal?.size, wal?.mtimeMs].join(":");
      if (snapshot?.version !== version) {
        if (++opened % 12 === 0) await setImmediate();
        snapshot = { version, ...await readConversation(filePath) };
        conversations.set(filePath, snapshot);
      }
    } catch {
      // Skip a locked, incomplete or unreadable local log and retry on refresh.
      conversations.delete(filePath);
      continue;
    }
    for (const [model, name] of snapshot.models) names.set(model, name);
    for (const call of snapshot.calls) unique.set(call.id, call);
  }
  return Array.from(unique.values(), ({ timestampMs, model, inputTokens, outputTokens, cachedTokens }) => ({
    timestampMs, model: names.get(model), inputTokens, outputTokens, cachedTokens,
  }));
}

// Stands in for the `pg` package during local checks only. The original backend's SQL runs unchanged on PGlite: PostgreSQL
// compiled to WebAssembly, held inside this process. There is no database server, address, user or password, so this
// harness cannot reach any existing Upfund database even by mistake.
//
// Known limit: PGlite has one session. Transactions therefore run one after another, never truly at the same time,
// so row-lock contention between two connections is NOT exercised by anything that uses this file.
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const fromOriginal = createRequire(`${process.env.UPFUND_SOURCE ?? process.cwd()}/package.json`);
const pgRequire = createRequire(fromOriginal.resolve("pg"));
const { getTypeParser, builtins } = pgRequire("pg-types");
const { prepareValue } = pgRequire("./utils.js");

// Same JavaScript values as the real driver: bigint and numeric stay text, dates become Date.
const oids = [...new Set([...Object.values(builtins), 1000, 1001, 1005, 1007, 1009, 1015, 1016, 1021, 1022, 1115, 1182, 1185, 1231, 2951, 3807, 199])];
const parsers = Object.fromEntries(oids.map((oid) => [oid, (value) => getTypeParser(oid, "text")(value)]));
const asIs = (value) => value;
const serializers = Object.fromEntries(oids.map((oid) => [oid, asIs]));

let opening;
async function open() {
  opening ??= (async () => {
    const image = process.env.UPFUND_EMBEDDED_IMAGE;
    return PGlite.create({
      extensions: { pgcrypto },
      ...(image ? { loadDataDir: new Blob([readFileSync(image)]) } : {}),
    });
  })();
  return opening;
}
export const embedded = open;

// One session shared by every client: a transaction owns it until it ends.
let owner = null;
const waiting = [];
async function take(client) {
  while (owner !== null && owner !== client) await new Promise((go) => waiting.push(go));
  owner = client;
}
function give(client) {
  if (owner !== client) return;
  owner = null;
  waiting.splice(0).forEach((go) => go());
}
function toResult(r) {
  const rows = r?.rows ?? [];
  return { rows, rowCount: rows.length || (r?.affectedRows ?? 0), fields: r?.fields ?? [], command: "" };
}
async function execute(text, values) {
  const db = await open();
  if (!values?.length) {
    // Several statements at once (migrations) are only allowed without values, as in the real driver.
    const all = await db.exec(text, { parsers });
    return toResult(all.at(-1));
  }
  return toResult(await db.query(text, values.map((v) => prepareValue(v)), { parsers, serializers }));
}
function normalise(config, values) {
  return typeof config === "string" ? { text: config, values } : { text: config.text, values: values ?? config.values };
}

export class Client extends EventEmitter {
  #open = false;
  async connect() { return this; }
  async query(config, values, callback) {
    if (typeof values === "function") { callback = values; values = undefined; }
    const work = async () => {
      const q = normalise(config, values);
      const word = q.text.trimStart().slice(0, 9).toUpperCase();
      const begins = /^(BEGIN|START TRA)/.test(word), ends = /^(COMMIT|ROLLBACK|END)/.test(word) && !/^\s*ROLLBACK\s+TO/i.test(q.text);
      if (begins && this.#open) return execute(q.text, q.values);
      await take(this);
      if (begins) this.#open = true;
      try { return await execute(q.text, q.values); }
      finally { if (ends) this.#open = false; if (!this.#open) give(this); }
    };
    if (!callback) return work();
    work().then((r) => callback(null, r), callback);
  }
  release() { if (this.#open) { this.#open = false; void execute("ROLLBACK").catch(() => {}).finally(() => give(this)); } }
  async end() { this.release(); }
}
export class Pool extends EventEmitter {
  options; totalCount = 0; idleCount = 0; waitingCount = 0;
  constructor(options = {}) { super(); this.options = options; }
  async connect() { this.totalCount = 1; return new Client(); }
  query(config, values, callback) { return new Client().query(config, values, callback); }
  async end() {}
}
export const types = { builtins, getTypeParser };
export default { Pool, Client, types };

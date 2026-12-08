/* 사용권(등록증). 단어출제마스터와 같은 사용 코드·같은 서버를 쓴다. 한 번 등록하면 인터넷 없이 서명과 기기 번호만 확인한다.
   이 PC 에 단어출제마스터가 이미 등록돼 있으면 그 등록증을 그대로 가져와 코드를 다시 묻지 않는다. 코드를 발행하는 기능은 여기에 없다. */
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const SERVER = "https://wordtest.wordtestmaster.workers.dev";
const PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA6wloQ0jw9IscDkptWXS0iWMfWgRsi7qcykRBSkZ7Lso=\n-----END PUBLIC KEY-----\n";
/* 해제 마스터키: 글자 그대로가 아니라 scrypt 로 섞은 값만 둔다. 맞으면 이 PC 는 코드 없이 열린다. */
const MASTER = { salt: "26ad88783d4b18d3d8746fee8864c19b", hash: "de2e3fd39ba8b9c1818613188355b36bbdde214a33afceb49a127e0f7c00df32" };
function isMaster(text) {
  try { const k = crypto.scryptSync(String(text).trim().normalize("NFC"), Buffer.from(MASTER.salt, "hex"), 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }); return crypto.timingSafeEqual(k, Buffer.from(MASTER.hash, "hex")); } catch { return false; }
}
const masterMark = (dev) => crypto.createHash("sha256").update(MASTER.hash + ":" + dev).digest("hex");
const SIBLINGS = ["WordTestMasterAcademy", "WordTestMaster"];
const MSG = { bad_code: "사용 코드가 맞지 않습니다. 다시 확인해 주세요.", stopped: "사용이 중지된 코드입니다. 코드를 주신 분께 문의해 주세요.", device_limit: "이 코드로 등록할 수 있는 PC 대수를 넘었습니다. 코드를 주신 분께 문의해 주세요.", rate_limited: "잠시 뒤 다시 시도해 주세요." };
function open(env) {
  try {
    if (!env || typeof env.payload !== "string" || typeof env.sig !== "string") return null;
    const b = Buffer.from(env.payload, "base64");
    return crypto.verify(null, b, PUBLIC_KEY, Buffer.from(env.sig, "base64")) ? JSON.parse(b.toString("utf8")) : null;
  } catch { return null; }
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const deviceOf = (dir) => { const d = (readJson(path.join(dir, "device.json")) || {}).id; return /^[a-f0-9]{32}$/.test(d || "") ? d : null; };
function validIn(dir) { const l = open(readJson(path.join(dir, "license.json"))), d = deviceOf(dir); return l && l.v === 1 && l.academyId && d && l.deviceId === d ? l : null; }
function writeSafe(f, text) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", text, { mode: 0o600 }); fs.renameSync(f + ".tmp", f); }
function createLicense({ userData, appData, fetchFn = fetch }) {
  const adopt = () => {
    for (const n of SIBLINGS) {
      const dir = path.join(appData, n);
      if (!validIn(dir)) continue;
      try { for (const f of ["device.json", "license.json"]) writeSafe(path.join(userData, f), fs.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
      if (validIn(userData)) return true;
    }
    return false;
  };
  return {
    ok() {
      const m = readJson(path.join(userData, "master.json")), d = deviceOf(userData);
      if (m && d && m.k === masterMark(d)) return true;
      return !!validIn(userData) || adopt();
    },
    name() { const l = validIn(userData); return l && typeof l.name === "string" ? l.name : ""; },
    async register(code) {
      let dev = deviceOf(userData);
      try { if (!dev) { dev = crypto.randomBytes(16).toString("hex"); writeSafe(path.join(userData, "device.json"), JSON.stringify({ id: dev })); } } catch { return { ok: false, reason: "이 PC 에 등록 정보를 저장하지 못했습니다." }; }
      if (isMaster(code)) {
        try { writeSafe(path.join(userData, "master.json"), JSON.stringify({ k: masterMark(dev) })); } catch { return { ok: false, reason: "이 PC 에 등록 정보를 저장하지 못했습니다." }; }
        return { ok: true, name: "" };
      }
      let r, j;
      try { r = await fetchFn(SERVER + "/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: String(code), deviceId: dev, terms: 1 }), signal: AbortSignal.timeout(15000) }); }
      catch { return { ok: false, reason: "인터넷에 연결되지 않았습니다. 연결한 뒤 다시 눌러 주세요." }; }
      try { j = await r.json(); } catch { return { ok: false, reason: "서버 응답을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요." }; }
      if (!r.ok) return { ok: false, reason: MSG[j.error] || "등록하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
      const l = open(j.license);
      if (!l || l.deviceId !== dev) return { ok: false, reason: "등록증을 확인하지 못했습니다." };
      try { writeSafe(path.join(userData, "license.json"), JSON.stringify(j.license)); } catch { return { ok: false, reason: "이 PC 에 등록 정보를 저장하지 못했습니다." }; }
      return { ok: true, name: l.name || "" };
    },
  };
}
module.exports = { createLicense, open };

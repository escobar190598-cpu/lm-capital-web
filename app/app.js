// LM App v0.2.1 - chat -> acciones (identity + passkey + vault export/import)
import {
  deriveKey, encryptJSON, decryptJSON,
  getStoredVaultBlob, setStoredVaultBlob,
  getSalt, getVaultMeta, setVaultMeta
} from "./vault.js";

const $ = (id) => document.getElementById(id);

// Robust lookup: allow either id="feed" or class="feed"
const getFeed = () => document.getElementById("feed") || document.querySelector(".feed");
let feed = null;
const input = $("input");
const send = $("send");
const micBtn = $("mic");

const STATE = {
  identity: null,        // { did, createdAt }
  passkey: null,         // { credentialId, createdAt }
  vaultOpen: false,
  vaultKey: null,
  vault: null            // decrypted data
};

function nowISO(){ return new Date().toISOString(); }
function rand(n=12){
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  let s=""; for(let i=0;i<n;i++) s += a[Math.floor(Math.random()*a.length)];
  return s;
}
async function sha256Hex(str){
  const bytes = new TextEncoder().encode(str);
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
}

function addMsg(text, who="system", extraSmall=null){
  const d = document.createElement("div");
  d.className = `msg ${who}`;
  d.textContent = text;
  if (extraSmall){
    const s = document.createElement("div");
    s.className = "small";
    s.textContent = extraSmall;
    d.appendChild(s);
  }
  feed.appendChild(d);
  feed.scrollTop = feed.scrollHeight;
}

function banner(){
  addMsg(
`LM App (v0.2.3)
Di o escribe:
- "crear mi identidad"
- "crear passkey"
- "crear vault" (y luego: vault <tu_clave>)
- "emitir token temporal para una fiesta"
- "listar tokens"
- "exportar vault"
- "importar vault" (y luego: import <codigo>)
- "estado"

Regla: IdentityToken + Passkey al inicio. Después, todo es "token temporal con scope".`,
"system"
  );
}

function loadState(){
  try{
    const id = localStorage.getItem("lm:identity");
    if (id) STATE.identity = JSON.parse(id);
  }catch{}
  try{
    const pk = localStorage.getItem("lm:passkey");
    if (pk) STATE.passkey = JSON.parse(pk);
  }catch{}
}

function persistIdentity(){
  localStorage.setItem("lm:identity", JSON.stringify(STATE.identity));
}
function persistPasskey(){
  localStorage.setItem("lm:passkey", JSON.stringify(STATE.passkey));
}

function showIdentity(){
  if(!STATE.identity) return;
  addMsg(`Identidad detectada: ${STATE.identity.did}`, "system", `creada: ${new Date(STATE.identity.createdAt).toLocaleString()}`);
}
function showPasskey(){
  if(!STATE.passkey) return;
  addMsg("Passkey creada ✅", "system", `credentialId: ${STATE.passkey.credentialId}`);
}

function stateSummary(){
  const vaultBlob = getStoredVaultBlob();
  const meta = getVaultMeta();
  return {
    identity: !!STATE.identity,
    passkey: !!STATE.passkey,
    vaultStored: !!vaultBlob,
    vaultOpen: STATE.vaultOpen,
    tokens: (STATE.vault?.tokens?.length || 0),
    vaultMeta: meta || null
  };
}

async function ensureIdentity(){
  if (STATE.identity){
    addMsg("IdentityToken ya existe.", "system");
    return;
  }
  const did = `did:lm:${crypto.randomUUID()}`;
  STATE.identity = { did, createdAt: Date.now(), kind:"IdentityToken", v:"0.2" };
  persistIdentity();
  addMsg("IdentityToken creada ✅", "system", did);
}

async function createPasskey(){
  if (!("credentials" in navigator) || !("PublicKeyCredential" in window)){
    addMsg("Este navegador no soporta Passkeys (WebAuthn).", "system");
    return;
  }
  if (STATE.passkey){
    addMsg("Passkey ya existe.", "system", `credentialId: ${STATE.passkey.credentialId}`);
    return;
  }
  // Minimal WebAuthn create (local device / platform)
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const publicKey = {
    challenge,
    rp: { name: "LM", id: window.location.hostname },
    user: {
      id: userId,
      name: STATE.identity?.did || `user-${rand(6)}`,
      displayName: "LM User"
    },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "preferred" },
    timeout: 60000,
    attestation: "none"
  };

  try{
    const cred = await navigator.credentials.create({ publicKey });
    const rawId = new Uint8Array(cred.rawId);
    const credentialId = btoa(String.fromCharCode(...rawId)).replace(/=+$/,"");
    STATE.passkey = { credentialId, createdAt: Date.now(), kind:"Passkey", v:"0.2" };
    persistPasskey();
    showPasskey();
  } catch (e){
    addMsg("No se pudo crear la passkey (cancelado o bloqueado).", "system", String(e));
  }
}

// Vault flows
async function promptVaultKey(){
  addMsg("Para crear/abrir vault: responde con `vault <tu_clave_larga>`.", "system");
}

async function openOrCreateVault(passphrase){
  if (!passphrase || passphrase.length < 8){
    addMsg("Clave demasiado corta. Usa mínimo 8 caracteres (ideal 16+).", "system");
    return;
  }
  const salt = getSalt();
  const key = await deriveKey(passphrase, salt);

  const existing = getStoredVaultBlob();
  if (!existing){
    const fresh = {
      v: "0.2",
      createdAt: nowISO(),
      updatedAt: nowISO(),
      identity: STATE.identity?.did || null,
      passkeyId: STATE.passkey?.credentialId || null,
      tokens: []
    };
    const blob = await encryptJSON(key, fresh);
    setStoredVaultBlob({ v:"0.2", alg:"AES-GCM", kdf:"PBKDF2-SHA256", ...blob });
    setVaultMeta({ createdAt: nowISO(), updatedAt: nowISO(), v:"0.2" });

    STATE.vaultKey = key;
    STATE.vault = fresh;
    STATE.vaultOpen = true;

    addMsg("Vault creado y abierto ✅", "system");
    return;
  }

  try{
    const data = await decryptJSON(key, existing);
    STATE.vaultKey = key;
    STATE.vault = data;
    STATE.vaultOpen = true;
    addMsg("Vault abierto ✅", "system", `tokens: ${data.tokens?.length || 0}`);
  } catch (e){
    addMsg("No pude abrir el vault. Clave incorrecta o vault corrupto.", "system", String(e));
  }
}

async function saveVault(){
  if (!STATE.vaultOpen || !STATE.vaultKey || !STATE.vault) return;
  STATE.vault.updatedAt = nowISO();
  const blob = await encryptJSON(STATE.vaultKey, STATE.vault);
  setStoredVaultBlob({ v:"0.2", alg:"AES-GCM", kdf:"PBKDF2-SHA256", ...blob });
  setVaultMeta({ createdAt: getVaultMeta()?.createdAt || nowISO(), updatedAt: nowISO(), v:"0.2" });
}

function requireVault(){
  if (!STATE.vaultOpen){
    addMsg("Primero abre el vault: escribe `crear vault` y luego `vault <tu_clave>`.", "system");
    return false;
  }
  return true;
}

async function emitTempToken(intentText){
  if (!requireVault()) return;

  // MVP: scope naive from text
  let scope = "general";
  if (/fiesta|evento|entrada/i.test(intentText)) scope = "evento/entrada";
  if (/trabajo|obra|site/i.test(intentText)) scope = "obra/acceso";
  if (/renta|alquiler|airbnb|hotel/i.test(intentText)) scope = "hospedaje/checkin";

  const expires = new Date(Date.now() + 1000*60*60*6).toISOString(); // 6h default
  const evidence = { type: "photo_hash", note: "v0.2.1: aún sin cámara. placeholder." };

  const token = {
    kind: "TokenTemporal",
    id: `tt_${rand(10)}_${Date.now()}`,
    issuedAt: nowISO(),
    expiresAt: expires,
    scope,
    subject: STATE.identity?.did || null,
    evidence,
    status: "issued"
  };
  // pseudo hash
  token.hash = await sha256Hex(JSON.stringify(token));

  STATE.vault.tokens.push(token);
  await saveVault();

  addMsg(
`TokenTemporal emitido ✅
scope: ${scope}
expira: ${expires}
evidencia: ${evidence.type}
hash: ${token.hash.slice(0,16)}…`,
"system",
`id: ${token.id}`
  );
}

function listTokens(){
  if (!requireVault()) return;
  const t = STATE.vault.tokens || [];
  if (!t.length){
    addMsg("No hay tokens aún.", "system");
    return;
  }
  const lines = t.slice().reverse().map(x => `- ${x.kind} | ${x.scope} | exp: ${x.expiresAt} | id: ${x.id}`);
  addMsg("Tokens en vault:\n" + lines.join("\n"), "system");
}

function makeExportPayload(){
  const blob = getStoredVaultBlob();
  const salt = localStorage.getItem("lm:vault:salt") || null;
  const meta = getVaultMeta();
  return {
    v: "0.2",
    exportedAt: nowISO(),
    origin: window.location.origin,
    identity: STATE.identity || null,
    passkey: STATE.passkey || null,
    vault: { blob, salt, meta }
  };
}

function toExportCode(obj){
  const json = JSON.stringify(obj);
  // base64url
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  return "LMX." + b64;
}

function fromExportCode(code){
  const raw = code.replace(/^LMX\./,"").replace(/-/g,"+").replace(/_/g,"/");
  const pad = raw.length % 4 ? "=".repeat(4-(raw.length%4)) : "";
  const json = decodeURIComponent(escape(atob(raw+pad)));
  return JSON.parse(json);
}

function downloadText(filename, content){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type:"application/json" }));
  a.download = filename;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
}

function exportVault(){
  const payload = makeExportPayload();
  if (!payload.vault.blob){
    addMsg("No hay vault guardado todavía. Crea/abre el vault primero.", "system");
    return;
  }
  const code = toExportCode(payload);

  addMsg(
`Export listo ✅
Copia este código y guárdalo seguro (sirve para migrar a otro dominio/dispositivo):

${code}

También descargaré un archivo .json por si lo prefieres.`,
"system"
  );

  downloadText("lm-vault-export-v0.2.1.json", JSON.stringify(payload, null, 2));
}

async function importVaultFlow(codeOrNull){
  if (!codeOrNull){
    addMsg("Para importar: responde con `import <codigo_LMX...>`", "system");
    return;
  }
  try{
    const payload = fromExportCode(codeOrNull);
    if (!payload?.vault?.blob || !payload?.vault?.salt){
      addMsg("Código inválido: no contiene vault.", "system");
      return;
    }
    // write identity/passkey (optional)
    if (payload.identity){
      STATE.identity = payload.identity;
      persistIdentity();
    }
    if (payload.passkey){
      STATE.passkey = payload.passkey;
      persistPasskey();
    }
    // write vault blob + salt + meta
    localStorage.setItem("lm:vault:salt", payload.vault.salt);
    localStorage.setItem("lm:vault:blob", JSON.stringify(payload.vault.blob));
    if (payload.vault.meta) setVaultMeta(payload.vault.meta);

    addMsg("Import OK ✅ Ahora abre el vault con tu clave: `vault <tu_clave>`.", "system");
  } catch(e){
    addMsg("No pude importar. Código corrupto o incompleto.", "system", String(e));
  }
}

// Intent router
function normalize(s){
  return (s||"").trim().toLowerCase();
}

async function handle(text){
  const t = text.trim();
  if (!t) return;

  addMsg(t, "user");

  const n = normalize(t);

  // direct patterns
  if (/(^|\b)crear( mi)? identidad\b/.test(n)){
    await ensureIdentity(); return;
  }
  if (/(^|\b)crear passkey\b/.test(n)){
    if (!STATE.identity) await ensureIdentity();
    await createPasskey(); return;
  }
  if (/(^|\b)crear vault\b/.test(n)){
    await promptVaultKey(); return;
  }
  if (/^vault\s+/.test(n)){
    const pass = t.replace(/^vault\s+/i,"").trim();
    await openOrCreateVault(pass); return;
  }
  if (/(^|\b)emitir token temporal\b/.test(n)){
    await emitTempToken(t); return;
  }
  if (/(^|\b)listar tokens\b/.test(n)){
    listTokens(); return;
  }
  if (/(^|\b)exportar vault\b/.test(n)){
    exportVault(); return;
  }
  if (/(^|\b)importar vault\b/.test(n)){
    await importVaultFlow(null); return;
  }
  if (/^import\s+LMX\./i.test(t.trim())){
    await importVaultFlow(t.trim().replace(/^import\s+/i,"").trim()); return;
  }
  if (/(^|\b)estado\b/.test(n)){
    const st = stateSummary();
    addMsg("Estado:\n" + JSON.stringify(st, null, 2), "system");
    return;
  }

  addMsg('No reconozco esa intención todavía. Prueba: "crear mi identidad", "crear passkey", "crear vault", "emitir token temporal", "listar tokens", "exportar vault", "estado".', "system");
}

// Voice (optional)
let rec = null;
function setupVoice(){
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  rec = new SR();
  rec.lang = "es-ES";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    const txt = e.results?.[0]?.[0]?.transcript || "";
    input.value = txt;
    handle(txt);
  };
  rec.onerror = () => addMsg("Voz: error (permiso o soporte).", "system");
}

function registerSW(){
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(()=>{});
}

function boot(){
  banner();
  loadState();
  showIdentity();
  showPasskey();

  // If a vault exists but not open, hint.
  if (getStoredVaultBlob()){
    addMsg("Vault detectado (cerrado). Para abrirlo: `vault <tu_clave>`.", "system");
  }

  setupVoice();
  registerSW();
}

send.addEventListener("click", () => {
  const v = input.value;
  input.value = "";
  handle(v);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter"){
    e.preventDefault();
    send.click();
  }
});
micBtn.addEventListener("click", async () => {
  if (!rec){
    addMsg("Voz no disponible en este navegador.", "system");
    return;
  }
  try{
    rec.start();
  }catch(e){
    // Already started
  }
});

boot();

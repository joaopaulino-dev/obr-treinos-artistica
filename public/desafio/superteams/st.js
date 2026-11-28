// Super Teams · Resgate: pontuador do juiz e painel do admin. Mesmo login do Desafio Técnico (sessão dt-sessao).
import { ROBOS, PERIGOS, LETRAS_ROBO, TEMPO_RODADA_SEG, pontosFinal, calcular, normalizar, ranking, mmss } from "/desafio/superteams/pontuacao.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const hora = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const ls = {
  get(k, def = null) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const K = { sessao: "dt-sessao", rascunho: "st-rascunho", pend: "st-pendentes" };
const st = {
  sessao: ls.get(K.sessao),
  times: [], rodadas: [],
  escolha: { time: null, equipes: "" },
  r: (() => { const r = ls.get(K.rascunho); return r?.dados?.robos ? r : null; })(),
  admin: { dados: null, abertos: new Set(), todos: false },
  visao: null,
};

/* ---------- API ---------- */
async function api(acao, dados = {}) {
  const resp = await fetch("/api/desafio", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ acao, token: st.sessao?.token, ...dados }),
  });
  let j = {};
  try { j = await resp.json(); } catch {}
  if (!resp.ok) {
    const e = new Error(j.erro || "Não foi possível falar com o servidor.");
    e.status = resp.status;
    if (resp.status === 401 && acao !== "entrar") sair(e.message);
    throw e;
  }
  return j;
}

let toastT;
function toast(msg, erro = false) {
  const t = $("toast");
  t.textContent = msg; t.classList.toggle("erro", erro); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), erro ? 5000 : 2800);
}

/* ---------- sessão ---------- */
function mostrar(visao) {
  st.visao = visao;
  for (const v of ["login", "setup", "pontuar", "admin"]) $(v).hidden = visao !== v;
  const logado = !!st.sessao;
  $("user").hidden = !logado;
  $("userNome").textContent = logado ? `${st.sessao.nome}${st.sessao.papel === "admin" ? " · admin" : ""}` : "";
  const ehAdmin = st.sessao?.papel === "admin";
  $("abasAdmin").hidden = !ehAdmin || visao === "pontuar";
  for (const b of $("abasAdmin").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.visao === (visao === "admin" ? "admin" : "juiz")));
  window.scrollTo({ top: 0 });
}
function sair(msg) {
  st.sessao = null; ls.set(K.sessao, null);
  pararTimer(); mostrar("login");
  if (msg) { $("loginErro").textContent = msg; $("loginErro").hidden = false; }
}
$("loginForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = $("entrar"); btn.disabled = true; $("loginErro").hidden = true;
  try {
    const j = await api("entrar", { login: $("loginUser").value, senha: $("loginSenha").value });
    st.sessao = { token: j.token, nome: j.nome, papel: j.papel, login: j.login };
    ls.set(K.sessao, st.sessao);
    $("loginSenha").value = "";
    await iniciarLogado();
  } catch (e) { $("loginErro").textContent = e.message; $("loginErro").hidden = false; }
  finally { btn.disabled = false; }
});
$("sair").addEventListener("click", () => {
  if (st.r && !confirm("Há uma rodada em andamento neste aparelho. Sair mesmo assim? O rascunho fica guardado.")) return;
  sair();
});
$("abasAdmin").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-visao]"); if (!b) return;
  if (b.dataset.visao === "admin") abrirAdmin(); else abrirJuiz();
});
const iniciarLogado = () => (st.sessao.papel === "admin" && !st.r ? abrirAdmin() : abrirJuiz());

/* ---------- juiz: escolha ---------- */
async function abrirJuiz() {
  if (st.r) { mostrar("pontuar"); renderPontuar(); retomarTimer(); return; }
  mostrar("setup"); renderSetup();
  try { const j = await api("stEstado"); st.times = j.times; st.rodadas = j.rodadas; } catch (e) { if (e.status !== 401) toast(e.message, true); }
  renderSetup(); enviarPendentes();
}
const feita = (time) => st.rodadas.find((r) => r.time === time);

function renderSetup() {
  const e = st.escolha, q = norm($("busca").value);
  const lista = st.times.filter((t) => !q || norm(t.nome).includes(q) || t.equipes.some((x) => norm(x.equipe).includes(q)));
  const livre = e.time && !st.times.some((t) => t.nome === e.time);
  const linhas = lista.map((t) => {
    const f = feita(t.nome);
    const badge = !f ? '<span class="dt-badge">a pontuar</span>' : f.noShow ? '<span class="dt-badge ns">no-show</span>' : `<span class="dt-badge ok">${fmt(f.pontos)} pts</span>`;
    return `<button type="button" class="dt-time" role="option" data-time="${esc(t.nome)}" aria-selected="${e.time === t.nome}" ${f ? "disabled" : ""}>
      <span><span class="nm">${esc(t.nome)}</span><span class="st-membros">${t.equipes.map((x) => `${esc(x.equipe)} (N${x.nivel})`).join(" · ")}</span></span><span class="dt-badges">${badge}</span></button>`;
  });
  if (livre) linhas.unshift(`<button type="button" class="dt-time" role="option" aria-selected="true"><span><span class="nm">${esc(e.time)}</span><span class="st-membros">${esc(e.equipes || "time digitado")}</span></span><span class="dt-badges"><span class="dt-badge">a pontuar</span></span></button>`);
  $("times").innerHTML = linhas.length ? linhas.join("")
    : `<p class="dt-vazio">${st.times.length ? "Nenhum time com esse nome." : "Os times do Super Teams ainda não foram sorteados. Digite o nome do time abaixo."}</p>`;
  const pronto = !!e.time && !feita(e.time);
  $("iniciar").disabled = !pronto; $("noShow").disabled = !pronto;
  const pend = ls.get(K.pend, []);
  $("pendentes").hidden = !pend.length;
  $("pendentes").textContent = `${pend.length} envio(s) pendente(s)`;
}
$("busca").addEventListener("input", renderSetup);
$("times").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-time]"); if (!b || b.disabled) return;
  st.escolha = { time: b.dataset.time, equipes: "" }; renderSetup();
});
$("livreUsar").addEventListener("click", () => {
  const nome = $("livreNome").value.replace(/\s+/g, " ").trim();
  if (nome.length < 2) { toast("Digite o nome do time.", true); return; }
  if (feita(nome)) { toast("Esse time já foi pontuado.", true); return; }
  st.escolha = { time: nome, equipes: $("livreEquipes").value.trim() }; renderSetup();
});

function novaRodada(noShow = false) {
  return {
    time: st.escolha.time, equipes: st.escolha.equipes,
    envio: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    dados: { noShow, robos: { A: { itens: {}, perigos: {}, falhas: 0 }, B: { itens: {}, perigos: {}, falhas: 0 } }, tempoSeg: 0 },
    timer: { acumuladoMs: 0, inicioTs: null, alarmou: false },
  };
}
$("iniciar").addEventListener("click", () => { st.r = novaRodada(); salvar(); mostrar("pontuar"); renderPontuar(); atualizarTimer(); });
$("noShow").addEventListener("click", () => {
  if (!confirm(`Registrar NO-SHOW de ${st.escolha.time}?\nA rodada fica com 0 pontos.`)) return;
  enviar(novaRodada(true));
});

/* ---------- juiz: pontuação ---------- */
const salvar = () => ls.set(K.rascunho, st.r);
const stepper = (key, val) => `<div class="dt-step" data-step="${key}">
  <button type="button" data-d="-1" aria-label="Diminuir" ${val <= 0 ? "disabled" : ""}>−</button><output>${val}</output>
  <button type="button" data-d="1" aria-label="Aumentar" ${val >= 99 ? "disabled" : ""}>+</button></div>`;

function htmlRobo(k) {
  const r = st.r.dados.robos[k];
  const itens = ROBOS[k].itens.map((i) => {
    const v = r.itens[i.id];
    if (i.tipo === "opcao") return `<div class="dt-item dt-item-op"><span class="nm">${esc(i.nome)}<small>só registro, não pontua</small></span>
      <div class="dt-seg" role="group">${i.opcoes.map((o) => `<button type="button" data-robo="${k}" data-opcao="${i.id}" data-valor="${o.id}" aria-pressed="${v === o.id}">${esc(o.nome)}</button>`).join("")}</div></div>`;
    const pts = i.tipo === "final" ? pontosFinal(r.falhas || 0) : i.pontos;
    return `<label class="dt-toggle"><input type="checkbox" data-robo="${k}" data-sim="${i.id}" ${v ? "checked" : ""}> <span>${esc(i.nome)} <b>+${pts}</b></span></label>`;
  }).join("");
  const perigos = PERIGOS.map((p) => {
    const n = r.perigos[p.id] || 0;
    return `<div class="dt-item"><span class="nm">${esc(p.nome)}<small>${p.pontos} pts cada${n ? ` · ${n * p.pontos} pts` : ""}</small></span>${stepper(`${k}.p.${p.id}`, n)}</div>`;
  }).join("");
  const f = r.falhas || 0;
  return `${itens}<p class="st-sub-h">Perigos do percurso (Manual Nacional)</p>${perigos}
    <div class="dt-item st-falhas"><span class="nm">Falhas de progresso do robô ${k}<small>−5 no ladrilho final (mín. 10)${f ? ` · final vale ${pontosFinal(f)}` : ""}</small></span>${stepper(`${k}.falhas`, f)}</div>`;
}
function renderPontuar() {
  const r = st.r; if (!r) return;
  $("pTime").textContent = r.time;
  $("pMeta").textContent = r.equipes || (st.times.find((t) => t.nome === r.time)?.equipes.map((x) => x.equipe).join(" · ") ?? "");
  $("itensA").innerHTML = htmlRobo("A");
  $("itensB").innerHTML = htmlRobo("B");
  const c = calcular(r.dados);
  $("pTotal").textContent = fmt(c.total);
  $("subA").textContent = `${fmt(c.robos.A.subtotal)} pts`;
  $("subB").textContent = `${fmt(c.robos.B.subtotal)} pts`;
}
const mudou = () => { salvar(); renderPontuar(); };

for (const id of ["itensA", "itensB"]) {
  $(id).addEventListener("click", (ev) => {
    if (!st.r) return;
    const op = ev.target.closest("button[data-opcao]");
    if (op) {
      const it = st.r.dados.robos[op.dataset.robo].itens;
      it[op.dataset.opcao] = it[op.dataset.opcao] === op.dataset.valor ? "" : op.dataset.valor;
      navigator.vibrate?.(8); return mudou();
    }
    const s = ev.target.closest(".dt-step button");
    if (!s || s.disabled) return;
    const [k, tipo, pid] = s.closest(".dt-step").dataset.step.split(".");
    const r = st.r.dados.robos[k], d = Number(s.dataset.d);
    if (tipo === "falhas") r.falhas = Math.min(99, Math.max(0, (r.falhas || 0) + d));
    else r.perigos[pid] = Math.min(99, Math.max(0, (r.perigos[pid] || 0) + d));
    navigator.vibrate?.(8); mudou();
  });
  $(id).addEventListener("change", (ev) => {
    const c = ev.target.closest("[data-sim]"); if (!c || !st.r) return;
    st.r.dados.robos[c.dataset.robo].itens[c.dataset.sim] = c.checked; mudou();
  });
}
$("cancelar").addEventListener("click", () => {
  if (!confirm("Cancelar esta rodada? Nada será enviado e o que foi marcado será perdido.")) return;
  st.r = null; salvar(); pararTimer(); abrirJuiz();
});

/* ---------- timer (8 min) ---------- */
let tick = null, audio = null;
const decorridoMs = () => { const t = st.r?.timer; return t ? t.acumuladoMs + (t.inicioTs ? Date.now() - t.inicioTs : 0) : 0; };
function pararTimer() { clearInterval(tick); tick = null; }
function retomarTimer() { pararTimer(); atualizarTimer(); if (st.r?.timer.inicioTs) tick = setInterval(atualizarTimer, 250); }
function beep() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    [0, .35, .7].forEach((t0) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "square"; o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(.0001, audio.currentTime + t0); g.gain.exponentialRampToValueAtTime(.3, audio.currentTime + t0 + .02);
      g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + t0 + .28);
      o.start(audio.currentTime + t0); o.stop(audio.currentTime + t0 + .3);
    });
  } catch {}
}
function atualizarTimer() {
  const r = st.r; if (!r) return;
  const totalMs = TEMPO_RODADA_SEG * 1000;
  let el = decorridoMs();
  const barra = $("timer").closest(".dt-barra");
  if (el >= totalMs && r.timer.inicioTs) {
    r.timer.acumuladoMs = totalMs; r.timer.inicioTs = null; el = totalMs; pararTimer();
    if (!r.timer.alarmou) { r.timer.alarmou = true; beep(); navigator.vibrate?.([300, 150, 300, 150, 500]); barra.classList.add("zerou"); }
    salvar();
  }
  const resta = Math.max(0, totalMs - el);
  $("relogio").textContent = mmss(Math.ceil(resta / 1000));
  $("tempoBarra").style.transform = `scaleX(${resta / totalMs})`;
  barra.classList.toggle("alerta", resta <= 60000);
  const rodando = !!r.timer.inicioTs, acabou = el >= totalMs;
  $("play").textContent = rodando ? "❚❚" : "▶";
  $("play").setAttribute("aria-label", rodando ? "Pausar o tempo" : "Iniciar o tempo");
  $("play").disabled = acabou;
  $("esgotado").hidden = !acabou;
  r.dados.tempoSeg = Math.round(el / 1000);
}
$("play").addEventListener("click", () => {
  const t = st.r?.timer; if (!t) return;
  if (audio === null) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
  if (t.inicioTs) { t.acumuladoMs += Date.now() - t.inicioTs; t.inicioTs = null; pararTimer(); }
  else { t.inicioTs = Date.now(); tick = setInterval(atualizarTimer, 250); }
  salvar(); atualizarTimer();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && st.visao === "pontuar") atualizarTimer(); });

/* ---------- revisão e envio ---------- */
function resumoHTML(c, meta) {
  const d = c.d;
  if (d.noShow) return `<div class="dt-res"><div class="dt-res-ns">NO-SHOW · 0 pontos</div>${meta ? `<p class="dt-res-meta">${meta}</p>` : ""}</div>`;
  const robo = (k) => {
    const R = c.robos[k];
    const linhas = R.itens.map((i) => {
      const marca = i.tipo === "opcao" ? ` · ${i.opcao ? i.opcao.nome : "não marcado"}` : i.valor ? " · sim" : " · não";
      return `<tr class="${i.subtotal || (i.info && i.opcao) ? "" : "zero"}"><td>${esc(i.nome)}${esc(marca)}</td><td>${i.info ? "–" : fmt(i.subtotal)}</td></tr>`;
    }).concat(R.perigos.map((p) => `<tr class="${p.subtotal ? "" : "zero"}"><td>${esc(p.nome)} × ${p.valor}</td><td>${fmt(p.subtotal)}</td></tr>`))
      .concat(`<tr class="${R.falhas ? "" : "zero"}"><td>Falhas de progresso: ${R.falhas}</td><td>–</td></tr>`).join("");
    return `<div class="dt-res-sec st-res-robo"><h3>${esc(ROBOS[k].nome)} · ${fmt(R.subtotal)} pts</h3><table>${linhas}</table></div>`;
  };
  return `<div class="dt-res">${LETRAS_ROBO.map(robo).join("")}
    <p class="dt-res-conta">Robô A + Robô B · ${c.falhas} falha(s) no total · tempo ${mmss(d.tempoSeg)}</p>
    <div class="dt-res-total"><span>Total</span><strong>${fmt(c.total)}</strong></div>
    ${meta ? `<p class="dt-res-meta">${meta}</p>` : ""}</div>`;
}
$("fim").addEventListener("click", () => {
  const r = st.r; if (!r) return;
  if (r.timer.inicioTs) { r.timer.acumuladoMs += Date.now() - r.timer.inicioTs; r.timer.inicioTs = null; pararTimer(); }
  atualizarTimer(); salvar();
  $("revCorpo").innerHTML = `<p class="dt-res-meta"><b>${esc(r.time)}</b></p>${resumoHTML(calcular(r.dados))}`;
  $("revisao").showModal();
});
$("revisao").addEventListener("close", () => { if ($("revisao").returnValue === "enviar" && st.r) enviar(st.r); });

async function enviar(r) {
  const payload = { time: r.time, equipes: r.equipes, envio: r.envio, dados: normalizar(r.dados) };
  const limpar = () => { if (st.r && st.r.envio === r.envio) { st.r = null; salvar(); } pararTimer(); st.escolha = { time: null, equipes: "" }; $("busca").value = ""; };
  try {
    const j = await api("stRegistrar", payload);
    st.rodadas = j.rodadas;
    toast(r.dados.noShow ? "No-show registrado." : `Rodada enviada: ${fmt(j.pontos)} pts.`);
    limpar(); abrirJuiz();
  } catch (e) {
    if (e.status && e.status < 500) { toast(e.message, true); return; }
    const pend = ls.get(K.pend, []);
    if (!pend.some((p) => p.envio === payload.envio)) pend.push(payload);
    ls.set(K.pend, pend);
    toast("Sem conexão: a rodada ficou guardada neste aparelho e será enviada sozinha.", true);
    limpar(); abrirJuiz();
  }
}
let enviando = false;
async function enviarPendentes() {
  const pend = ls.get(K.pend, []);
  if (!pend.length || enviando || !st.sessao) return;
  enviando = true;
  const restantes = [];
  for (const p of pend) {
    try { const j = await api("stRegistrar", p); st.rodadas = j.rodadas; }
    catch (e) { if (e.status && e.status < 500) toast(`${p.time}: ${e.message}`, true); else restantes.push(p); }
  }
  ls.set(K.pend, restantes);
  enviando = false;
  if (pend.length !== restantes.length) toast(`${pend.length - restantes.length} rodada(s) pendente(s) enviada(s).`);
  if (st.visao === "setup") renderSetup();
}
window.addEventListener("online", enviarPendentes);
setInterval(enviarPendentes, 30000);

/* ---------- admin ---------- */
let autoAdmin = null;
async function abrirAdmin() {
  mostrar("admin");
  await carregarAdmin();
  clearInterval(autoAdmin);
  autoAdmin = setInterval(() => { if (st.visao === "admin" && !document.hidden) carregarAdmin(true); }, 20000);
}
async function carregarAdmin(silencioso = false) {
  try { st.admin.dados = await api("stPainel"); renderAdmin(); }
  catch (e) { if (!silencioso && e.status !== 401) toast(e.message, true); }
}
function renderAdmin() {
  const A = st.admin, D = A.dados; if (!D) return;
  const linhas = ranking(D.rodadas);
  $("kpis").innerHTML = [
    [D.rodadas.length, "rodadas pontuadas"],
    [`${D.rodadas.length}/${Math.max(D.times.length, D.rodadas.length)}`, "times com nota"],
    [D.rodadas.filter((r) => r.noShow).length, "no-shows"],
    [linhas[0] && !linhas[0].noShow ? fmt(linhas[0].pontos) : "–", "maior nota"],
  ].map(([v, t]) => `<div class="dt-kpi"><b>${v}</b><span>${t}</span></div>`).join("");
  $("expandir").textContent = A.todos ? "Recolher tudo" : "Expandir tudo";
  const pendentes = D.times.filter((t) => !D.rodadas.some((r) => r.time === t.nome));
  $("ranking").innerHTML = `<div class="cab"><span>#</span><span>Time</span><span>Falhas</span><span>Tempo</span><span>Total</span></div>` + linhas.map((l) => {
    const c = calcular(l.dados);
    const meta = `${esc(l.equipes)}${l.equipes ? " · " : ""}juiz ${esc(l.juizNome || l.juiz)} · ${hora(l.criadoEm)}`;
    return `<details data-time="${esc(l.time)}" class="${l.posicao <= 3 && !l.noShow ? `p${l.posicao}` : ""}" ${A.abertos.has(l.time) ? "open" : ""}>
      <summary><span class="pos">${l.posicao}</span><span class="nm">${esc(l.time)}</span>
        <span class="col">${l.noShow ? "–" : l.falhas}</span><span class="col">${l.noShow ? "NS" : mmss(l.tempoSeg)}</span>
        <span class="col best">${l.noShow ? "0" : fmt(l.pontos)}<small>A ${fmt(c.robos.A.subtotal)} · B ${fmt(c.robos.B.subtotal)}</small></span></summary>
      <div class="dt-det"><div class="dt-card">${resumoHTML(c, meta)}
        <button class="dt-apagar" type="button" data-apagar="${l.id}" data-rot="${esc(l.time)}">Apagar rodada</button></div></div>
    </details>`;
  }).join("") + pendentes.map((t) => `<details><summary><span class="pos">–</span><span class="nm">${esc(t.nome)}</span><span class="col">–</span><span class="col">–</span><span class="col best">–</span></summary></details>`).join("");
}
$("ranking").addEventListener("toggle", (ev) => {
  const d = ev.target; if (!d.dataset?.time) return;
  if (d.open) st.admin.abertos.add(d.dataset.time); else st.admin.abertos.delete(d.dataset.time);
}, true);
$("expandir").addEventListener("click", () => {
  st.admin.todos = !st.admin.todos;
  st.admin.abertos = new Set(st.admin.todos ? st.admin.dados.rodadas.map((r) => r.time) : []);
  renderAdmin();
});
$("atualizar").addEventListener("click", () => carregarAdmin());
$("admin").addEventListener("click", async (ev) => {
  const ap = ev.target.closest("[data-apagar]");
  if (ap) {
    ev.preventDefault();
    if (!confirm(`Apagar a rodada de ${ap.dataset.rot}? O juiz poderá pontuar de novo.`)) return;
    try { await api("stApagar", { id: Number(ap.dataset.apagar) }); toast("Rodada apagada."); carregarAdmin(); } catch (e) { toast(e.message, true); }
    return;
  }
  const bx = ev.target.closest("[data-baixar]");
  if (bx) baixar(bx.dataset.baixar);
});

/* ---------- exportação ---------- */
function linhasExport() {
  return ranking(st.admin.dados.rodadas).map((l) => {
    const c = calcular(l.dados);
    const o = { "Posição": l.posicao, "Time": l.time, "Equipes": l.equipes, "No-show": l.noShow ? "sim" : "não" };
    for (const k of LETRAS_ROBO) {
      const R = c.robos[k];
      for (const i of R.itens) o[`${k} · ${i.nome}`] = i.tipo === "opcao" ? (i.opcao?.nome || "") : i.valor ? "sim" : "não";
      for (const p of R.perigos) o[`${k} · ${p.nome} (qtd)`] = p.valor;
      o[`${k} · Falhas de progresso`] = R.falhas;
      o[`${k} · Subtotal`] = R.subtotal;
    }
    Object.assign(o, { "Total": l.pontos, "Falhas (A + B)": l.falhas, "Tempo": mmss(l.tempoSeg), "Tempo (s)": l.tempoSeg, "Juiz": l.juizNome || l.juiz, "Registrado em": hora(l.criadoEm) });
    return o;
  });
}
function salvarArquivo(conteudo, nome, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function carregarSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    s.onload = () => ok(window.XLSX); s.onerror = () => falha(new Error("Não deu para carregar o gerador de XLSX. Tente CSV."));
    document.head.append(s);
  });
}
async function baixar(tipo) {
  if (!st.admin.dados) return;
  const carimbo = new Date().toLocaleString("sv-SE", { timeZone: "America/Fortaleza" }).slice(0, 16).replace(/[: ]/g, "-");
  const base = `superteams-resgate-${carimbo}`;
  const rows = linhasExport();
  if (tipo === "csv") {
    const cols = rows.length ? Object.keys(rows[0]) : ["Time"];
    const cel = (v) => { const s = typeof v === "number" ? String(v).replace(".", ",") : String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return salvarArquivo("﻿" + [cols.join(";"), ...rows.map((r) => cols.map((c) => cel(r[c])).join(";"))].join("\r\n"), `${base}.csv`, "text/csv;charset=utf-8");
  }
  try {
    const X = await carregarSheetJS();
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows.length ? rows : [{ Time: "Nenhuma rodada ainda" }]), "Super Teams");
    X.writeFile(wb, `${base}.xlsx`);
  } catch (e) { toast(e.message, true); }
}

/* ---------- início ---------- */
(async function () {
  if (!st.sessao) return mostrar("login");
  try { await iniciarLogado(); } catch (e) { toast(e.message, true); }
})();

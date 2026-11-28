// Super Teams · Resgate (OBR 2026, Etapa Nacional): pontuação do desafio com dois robôs (A guia, B resgata).
// Regras: PDF "Resgate - SuperTeams 2026" (public/materiais/pdf/superteams-resgate-regras.pdf).
// Arquivo compartilhado: o navegador mostra a nota ao vivo e o servidor (lib/desafio.js) grava com o mesmo cálculo.

export const TEMPO_RODADA_SEG = 8 * 60; // 1 rodada de até 8 minutos, contando calibração e execução

// Ladrilho final: 60 − 5 por falha de progresso DAQUELE robô, nunca abaixo de 10.
export const FINAL_MAX = 60, FINAL_POR_FALHA = 5, FINAL_MIN = 10;

// Perigos do percurso, pontuados como no Manual de Regras do Resgate Nacional 2026 (por superação).
export const PERIGOS = [
  { id: "gap", nome: "Gap superado", pontos: 10 },
  { id: "redutor", nome: "Redutor de velocidade superado", pontos: 10 },
  { id: "rampa", nome: "Rampa superada", pontos: 10 },
  { id: "intersecao", nome: "Outra interseção superada (fora das AIs da lista)", pontos: 20 },
];

// tipo "sim": pontua uma vez; "final": ladrilho final (depende das falhas); "opcao" com info: só registro.
export const ROBOS = {
  A: {
    nome: "Robô A · guia",
    itens: [
      { id: "ladrilhoAI1", nome: "Ladrilho sorteado na AI 1", tipo: "opcao", info: true, opcoes: [
        { id: "frente", nome: "Seguir em frente" }, { id: "esquerda", nome: "Esquerda" }, { id: "direita", nome: "Direita" }] },
      { id: "ai1", nome: "Seguiu o caminho correto na Área de Intersecção 1", tipo: "sim", pontos: 50 },
      { id: "contato", nome: "Parou na Zona de Contato para esperar o Robô B", tipo: "sim", pontos: 40 },
      { id: "ai3Retorno", nome: "Superou a Área de Intersecção 3 no retorno", tipo: "sim", pontos: 150 },
      { id: "final", nome: "Parou 5 s no Ladrilho Final", tipo: "final" },
    ],
  },
  B: {
    nome: "Robô B · resgate",
    itens: [
      { id: "posse", nome: "Ficou em posse da vítima", tipo: "sim", pontos: 60 },
      { id: "saiuZona", nome: "Saiu da Zona de Evacuação", tipo: "sim", pontos: 30 },
      { id: "frenteA", nome: "Posicionou-se em frente ao Robô A na Zona de Contato", tipo: "sim", pontos: 100 },
      { id: "ai3", nome: "Superou a Área de Intersecção 3", tipo: "sim", pontos: 50 },
      { id: "ai2", nome: "Superou a Área de Intersecção 2", tipo: "sim", pontos: 50 },
      { id: "ai1", nome: "Superou a Área de Intersecção 1", tipo: "sim", pontos: 50 },
      { id: "final", nome: "Parou 5 s no Ladrilho Final (faixa prata)", tipo: "final" },
      { id: "vitimaVerde", nome: "Colocou a vítima na Área de Resgate Verde", tipo: "sim", pontos: 60 },
    ],
  },
};
export const LETRAS_ROBO = ["A", "B"];
const QTD_MAX = 99;

const int = (v, min, max) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

export const pontosFinal = (falhas) => Math.max(FINAL_MIN, FINAL_MAX - FINAL_POR_FALHA * falhas);

// Normaliza o que veio do pontuador.
export function normalizar(d = {}) {
  const robos = {};
  for (const k of LETRAS_ROBO) {
    const src = d.robos?.[k] || {};
    const itens = {};
    for (const i of ROBOS[k].itens) {
      const v = src.itens?.[i.id];
      itens[i.id] = i.tipo === "opcao" ? (i.opcoes.some((o) => o.id === v) ? v : "") : v === true;
    }
    const perigos = {};
    for (const p of PERIGOS) perigos[p.id] = int(src.perigos?.[p.id], 0, QTD_MAX);
    robos[k] = { itens, perigos, falhas: int(src.falhas, 0, QTD_MAX) };
  }
  return { noShow: d.noShow === true, robos, tempoSeg: int(d.tempoSeg, 0, 3600) };
}

// Nota detalhada: { d, robos: { A: { itens, perigos, subtotal }, B: ... }, falhas, total }.
export function calcular(dados) {
  const d = normalizar(dados);
  const robos = {};
  for (const k of LETRAS_ROBO) {
    const r = d.robos[k];
    const itens = ROBOS[k].itens.map((i) => {
      const v = r.itens[i.id];
      let pts = 0;
      if (i.tipo === "sim") pts = v ? i.pontos : 0;
      else if (i.tipo === "final") pts = v ? pontosFinal(r.falhas) : 0;
      const opcao = i.tipo === "opcao" ? i.opcoes.find((o) => o.id === v) || null : null;
      return { ...i, valor: v, opcao, subtotal: d.noShow ? 0 : pts };
    });
    const perigos = PERIGOS.map((p) => ({ ...p, valor: r.perigos[p.id], subtotal: d.noShow ? 0 : r.perigos[p.id] * p.pontos }));
    const subtotal = [...itens, ...perigos].reduce((s, x) => s + x.subtotal, 0);
    robos[k] = { itens, perigos, falhas: r.falhas, subtotal };
  }
  const falhas = d.robos.A.falhas + d.robos.B.falhas;
  return { d, robos, falhas, total: robos.A.subtotal + robos.B.subtotal };
}

// Ranking: maior total; desempate 1 = menos falhas (A + B); desempate 2 = menor tempo da rodada.
export function ranking(rodadas) {
  const linhas = rodadas.map((r) => ({ ...r, tempo: r.noShow ? null : r.tempoSeg }));
  linhas.sort((a, b) =>
    b.pontos - a.pontos ||
    (a.noShow - b.noShow) ||
    a.falhas - b.falhas ||
    (a.tempo ?? 1e9) - (b.tempo ?? 1e9) ||
    a.time.localeCompare(b.time, "pt-BR"));
  let pos = 0, anterior = null;
  linhas.forEach((l, i) => {
    const chave = `${l.pontos}|${l.noShow}|${l.falhas}|${l.tempo}`;
    if (chave !== anterior) pos = i + 1;
    anterior = chave;
    l.posicao = pos;
  });
  return linhas;
}

export const mmss = (seg) => {
  const s = Math.max(0, Math.round(Number(seg) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

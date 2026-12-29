import { supabase } from "@/lib/supabase";
import {
  extrairAnoMes,
  projetarCompraParaMes,
  getPeriodoAtivo,
  NOMES_MESES,
  type CompraProjetada,
} from "./periodo";

export interface RecebimentoItem {
  id: string;
  user_id?: string;
  descricao: string;
  valor: number;
  data: string; // YYYY-MM-DD or DD/MM/YYYY
  categoria: string;
  banco?: string | undefined;
  tipoConta?: "pessoal" | "empresa";
  created_at?: string;
}

export interface PagamentoMensalGastoFixo {
  status: "Pendente" | "Pago";
  formaPagamento?: string;
  cartaoId?: string;
}

export interface GastoFixoItem {
  id: string;
  user_id?: string;
  nome: string;
  valor: number;
  diaVenc: number;
  status: "Pendente" | "Pago";
  categoria: string;
  formaPagamento: string;
  ativo: boolean;
  tipoConta?: "pessoal" | "empresa";
  observacao?: string | undefined;
  valorVariavel?: boolean;
  valoresMensais?: Record<string, number>;
  pagamentosMensais?: Record<string, PagamentoMensalGastoFixo>;
  cartaoId?: string | undefined;
  compraCartaoId?: string | undefined;
  created_at?: string;
}

const OBS_META_REGEX = /\n?<!--ORG_VM:([\s\S]*?)-->\s*$/;

export function chaveMesAno(ano: number, mesIndex: number): string {
  return `${ano}-${String(mesIndex + 1).padStart(2, "0")}`;
}

export function parseObservacaoGastoFixo(raw?: string | null): {
  observacaoLimpa: string;
  valorVariavel: boolean;
  valoresMensais: Record<string, number>;
  pagamentosMensais: Record<string, PagamentoMensalGastoFixo>;
} {
  if (!raw || typeof raw !== "string") {
    return { observacaoLimpa: "", valorVariavel: false, valoresMensais: {}, pagamentosMensais: {} };
  }
  const match = raw.match(OBS_META_REGEX);
  if (!match) {
    return { observacaoLimpa: raw, valorVariavel: false, valoresMensais: {}, pagamentosMensais: {} };
  }
  const observacaoLimpa = raw.replace(OBS_META_REGEX, "").trimEnd();
  try {
    const parsed = JSON.parse(match[1] || "{}") as {
      v?: boolean;
      m?: Record<string, unknown>;
      p?: Record<string, unknown>;
    };
    const valoresMensais: Record<string, number> = {};
    if (parsed.m && typeof parsed.m === "object") {
      for (const [k, val] of Object.entries(parsed.m)) {
        const num = Number(val);
        if (/^\d{4}-\d{2}$/.test(k) && Number.isFinite(num) && num >= 0) {
          valoresMensais[k] = num;
        }
      }
    }
    const pagamentosMensais: Record<string, PagamentoMensalGastoFixo> = {};
    if (parsed.p && typeof parsed.p === "object") {
      for (const [k, val] of Object.entries(parsed.p)) {
        if (/^\d{4}-\d{2}$/.test(k) && val && typeof val === "object") {
          const obj = val as Record<string, unknown>;
          const st = obj["status"] === "Pago" ? "Pago" : "Pendente";
          const entry: PagamentoMensalGastoFixo = { status: st };
          if (typeof obj["formaPagamento"] === "string" && obj["formaPagamento"]) {
            entry.formaPagamento = obj["formaPagamento"];
          }
          if (typeof obj["cartaoId"] === "string" && obj["cartaoId"]) {
            entry.cartaoId = obj["cartaoId"];
          }
          pagamentosMensais[k] = entry;
        }
      }
    }
    return {
      observacaoLimpa,
      valorVariavel:
        Boolean(parsed.v) ||
        Object.keys(valoresMensais).length > 0 ||
        Object.keys(pagamentosMensais).length > 0,
      valoresMensais,
      pagamentosMensais,
    };
  } catch {
    return { observacaoLimpa, valorVariavel: false, valoresMensais: {}, pagamentosMensais: {} };
  }
}

export function serializeObservacaoGastoFixo(
  observacaoLimpa?: string | null,
  valorVariavel?: boolean,
  valoresMensais?: Record<string, number>,
  pagamentosMensais?: Record<string, PagamentoMensalGastoFixo>
): string | null {
  const texto = (observacaoLimpa || "").replace(OBS_META_REGEX, "").trim();
  const mapaLimpo: Record<string, number> = {};
  if (valoresMensais) {
    for (const [k, val] of Object.entries(valoresMensais)) {
      const num = Number(val);
      if (/^\d{4}-\d{2}$/.test(k) && Number.isFinite(num) && num >= 0) {
        mapaLimpo[k] = num;
      }
    }
  }
  const pagLimpo: Record<string, PagamentoMensalGastoFixo> = {};
  if (pagamentosMensais) {
    for (const [k, val] of Object.entries(pagamentosMensais)) {
      if (/^\d{4}-\d{2}$/.test(k) && val) {
        const entry: PagamentoMensalGastoFixo = {
          status: val.status === "Pago" ? "Pago" : "Pendente",
        };
        if (val.status === "Pago" && val.formaPagamento) {
          entry.formaPagamento = val.formaPagamento;
        }
        if (val.status === "Pago" && val.cartaoId) {
          entry.cartaoId = val.cartaoId;
        }
        pagLimpo[k] = entry;
      }
    }
  }
  const temMeta =
    Boolean(valorVariavel) ||
    Object.keys(mapaLimpo).length > 0 ||
    Object.keys(pagLimpo).length > 0;
  if (!temMeta) {
    return texto || null;
  }
  const metaPayload: Record<string, unknown> = {
    v: Boolean(valorVariavel),
    m: mapaLimpo,
  };
  if (Object.keys(pagLimpo).length > 0) {
    metaPayload["p"] = pagLimpo;
  }
  const metaStr = `<!--ORG_VM:${JSON.stringify(metaPayload)}-->`;
  return texto ? `${texto}\n${metaStr}` : metaStr;
}

export function obterStatusGastoFixoNoMes(
  gasto: Pick<GastoFixoItem, "status" | "valorVariavel" | "pagamentosMensais">,
  ano: number,
  mesIndex: number
): "Pendente" | "Pago" {
  const chave = chaveMesAno(ano, mesIndex);
  if (gasto.pagamentosMensais && Object.prototype.hasOwnProperty.call(gasto.pagamentosMensais, chave)) {
    return gasto.pagamentosMensais[chave]?.status === "Pago" ? "Pago" : "Pendente";
  }
  // Para gastos fixos com regra de valor variável, o pagamento é exclusivo por mês:
  // meses ainda não pagos aparecem sempre como "Pendente".
  if (gasto.valorVariavel) {
    return "Pendente";
  }
  return gasto.status === "Pago" ? "Pago" : "Pendente";
}

export function obterFormaPagamentoGastoFixoNoMes(
  gasto: Pick<GastoFixoItem, "formaPagamento" | "valorVariavel" | "pagamentosMensais">,
  ano: number,
  mesIndex: number
): string {
  const chave = chaveMesAno(ano, mesIndex);
  if (gasto.pagamentosMensais && Object.prototype.hasOwnProperty.call(gasto.pagamentosMensais, chave)) {
    return gasto.pagamentosMensais[chave]?.formaPagamento || "A definir";
  }
  if (gasto.valorVariavel) {
    return "A definir";
  }
  return gasto.formaPagamento || "A definir";
}

export function obterCartaoIdGastoFixoNoMes(
  gasto: Pick<GastoFixoItem, "cartaoId" | "valorVariavel" | "pagamentosMensais">,
  ano: number,
  mesIndex: number
): string | undefined {
  const chave = chaveMesAno(ano, mesIndex);
  if (gasto.pagamentosMensais && Object.prototype.hasOwnProperty.call(gasto.pagamentosMensais, chave)) {
    return gasto.pagamentosMensais[chave]?.cartaoId;
  }
  if (gasto.valorVariavel) {
    return undefined;
  }
  return gasto.cartaoId;
}

export function gastoFixoTemValorDefinidoNoMes(
  gasto: Pick<GastoFixoItem, "valorVariavel" | "valoresMensais">,
  ano: number,
  mesIndex: number
): boolean {
  if (!gasto.valorVariavel) return true;
  const chave = chaveMesAno(ano, mesIndex);
  return Boolean(
    gasto.valoresMensais && Object.prototype.hasOwnProperty.call(gasto.valoresMensais, chave)
  );
}

export function obterValorGastoFixoNoMes(
  gasto: Pick<GastoFixoItem, "valor" | "valorVariavel" | "valoresMensais">,
  ano: number,
  mesIndex: number
): number {
  const chave = chaveMesAno(ano, mesIndex);
  if (gasto.valoresMensais && Object.prototype.hasOwnProperty.call(gasto.valoresMensais, chave)) {
    const val = Number(gasto.valoresMensais[chave]);
    if (Number.isFinite(val)) return val;
  }
  // Se a despesa fixa for de valor variável entre meses, meses ainda não preenchidos ficam em 0
  // para não replicar o valor de um mês para os outros meses.
  if (gasto.valorVariavel) {
    return 0;
  }
  return Number(gasto.valor) || 0;
}

/**
 * Verifica se um gasto fixo já estava cadastrado/vigente no mês/ano informado.
 * Valores fixos passam a valer a partir do mês/ano de cadastro (created_at), sem retroagir para períodos anteriores.
 */
export function gastoFixoVigenteNoMes(
  gasto: Pick<GastoFixoItem, "created_at" | "valoresMensais">,
  ano: number,
  mesIndex: number
): boolean {
  const chave = chaveMesAno(ano, mesIndex);
  // Se o usuário definiu explicitamente um valor para este mês, considera vigente
  if (gasto.valoresMensais && Object.prototype.hasOwnProperty.call(gasto.valoresMensais, chave)) {
    return true;
  }
  if (!gasto.created_at) return true;
  const dt = new Date(gasto.created_at);
  if (Number.isNaN(dt.getTime())) {
    const p = extrairAnoMes(gasto.created_at);
    return ano * 12 + mesIndex >= p.ano * 12 + p.mesIndex;
  }
  const anoCriacao = dt.getFullYear();
  const mesCriacao = dt.getMonth();
  return ano * 12 + mesIndex >= anoCriacao * 12 + mesCriacao;
}

/**
 * Verifica se um gasto fixo está vigente para uma data específica (usado na visão semanal).
 * Não retroage para datas anteriores ao dia em que o gasto foi cadastrado no sistema.
 */
export function gastoFixoVigenteNaData(
  gasto: Pick<GastoFixoItem, "created_at" | "valoresMensais">,
  dataOcorrencia: Date
): boolean {
  const ano = dataOcorrencia.getFullYear();
  const mesIndex = dataOcorrencia.getMonth();
  const chave = chaveMesAno(ano, mesIndex);
  if (gasto.valoresMensais && Object.prototype.hasOwnProperty.call(gasto.valoresMensais, chave)) {
    return true;
  }
  if (!gasto.created_at) return true;
  const dt = new Date(gasto.created_at);
  if (Number.isNaN(dt.getTime())) return gastoFixoVigenteNoMes(gasto, ano, mesIndex);
  const inicioDiaCriacao = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0);
  const fimDiaOcorrencia = new Date(ano, mesIndex, dataOcorrencia.getDate(), 23, 59, 59, 999);
  return fimDiaOcorrencia.getTime() >= inicioDiaCriacao.getTime();
}

export interface GastoVariavelItem {
  id: string;
  user_id?: string;
  descricao: string;
  valor: number;
  data: string; // YYYY-MM-DD or DD/MM/YYYY
  status: "Pago" | "Pendente";
  categoria: string;
  formaPagamento: string;
  tipoConta?: "pessoal" | "empresa";
  cartaoId?: string | undefined;
  parcelasTotal?: number | undefined;
  compraCartaoId?: string | undefined;
  created_at?: string;
}

export interface ContaBancariaItem {
  id: string;
  user_id?: string;
  banco: string;
  tipo: string;
  saldo: number;
  agencia?: string | undefined;
  conta?: string | undefined;
  tipoConta?: "pessoal" | "empresa";
  created_at?: string;
}

export interface CartaoItem {
  id: string;
  user_id?: string;
  nome: string;
  ultimosDigitos: string;
  limiteTotal: number;
  faturaAtual: number;
  diaFechamento: number;
  diaVencimento: number;
  cor: string;
  tipoConta?: "pessoal" | "empresa";
  created_at?: string;
}

export interface CompraCartaoItem {
  id: string;
  cartaoId: string;
  descricao: string;
  categoria: string;
  valor: number;
  data: string;
  parcelaAtual?: number;
  parcelasTotal?: number;
  tipoConta?: "pessoal" | "empresa";
  gastoOrigemId?: string | undefined;
  origemTipo?: "gasto_variavel" | "gasto_fixo" | undefined;
  created_at?: string;
}

export interface CofrinhoItem {
  id: string;
  user_id?: string;
  titulo: string;
  metaValor: number;
  valorAtual: number;
  prazo?: string | undefined;
  categoria?: string | undefined;
  tipoConta?: "pessoal" | "empresa";
  created_at?: string;
}

export interface InvestimentoItem {
  id: string;
  user_id?: string;
  titulo: string;
  tipo: string;
  valorAplicado: number;
  saldoAtual: number;
  instituicao?: string | undefined;
  rendimentoPct?: number | undefined;
  aporteMensal?: number | undefined;
  prazoMeses?: number | undefined;
  dataInicio?: string | undefined;
  tipoConta?: "pessoal" | "empresa";
  created_at?: string;
}

export interface GastosPorCategoriaItem {
  categoria: string;
  valor: number;
  porcentagem: number;
  cor: string;
}

export interface ResumoFinanceiro {
  totalGastos: number;
  totalReceitas: number;
  totalPago: number;
  faltaPagar: number;
  percentualPago: number;
  saldoDisponivel: number;
  totalInvestido: number;
  totalCofrinhos: number;
  gastosFixosTotal: number;
  gastosVariaveisTotal: number;
  gastosVariaveisBrutoTotal: number;
  gastosVariaveisLista: GastoVariavelItem[];
  faturaCartaoTotal: number;
  comprasCartaoLista: CompraProjetada[];
  gastosPorCategoria: GastosPorCategoriaItem[];
  gastosFixosLista: GastoFixoItem[];
  evolucaoSaldoDiario: { dia: number; saldo: number }[];
  comparativoMensal: {
    mes: string;
    receitas: number;
    despesas: number;
    fixos: number;
    variaveis: number;
    cartao: number;
    saldo: number;
  }[];
  recebimentosMensal: { mes: string; valor: number }[];
  rotuloPeriodo: string;
  mesIndex: number;
  ano: number;
}

export interface EvolucaoMensalItem {
  chave: string; // YYYY-MM
  mesIndex: number;
  ano: number;
  rotulo: string; // ex: "Jan/26"
  rotuloCompleto: string; // ex: "Janeiro de 2026"
  receitas: number;
  gastosFixos: number;
  gastosVariaveis: number;
  faturaCartao: number;
  totalDespesas: number;
  saldo: number;
}

export interface RelatorioEvolucaoPeriodo {
  meses: EvolucaoMensalItem[];
  totalReceitas: number;
  totalGastosFixos: number;
  totalGastosVariaveis: number;
  totalFaturaCartao: number;
  totalDespesas: number;
  saldoAcumulado: number;
  mediaReceitas: number;
  mediaDespesas: number;
  taxaPoupancaPct: number;
}

const CATEGORIA_CORES: Record<string, string> = {
  Moradia: "#F97316",
  Alimentação: "#EF4444",
  Transporte: "#3B82F6",
  Lazer: "#8B5CF6",
  Saúde: "#10B981",
  Educação: "#F59E0B",
  Serviços: "#06B6D4",
  Outros: "#A8A29E",
};

const MESES_ROTULOS = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"
];

export function calcularResumoFinanceiro(
  recebimentos: RecebimentoItem[],
  gastosFixos: GastoFixoItem[],
  gastosVariaveis: GastoVariavelItem[],
  bancos: ContaBancariaItem[],
  investimentos: InvestimentoItem[] = [],
  cofrinhos: CofrinhoItem[] = [],
  tipoConta?: "pessoal" | "empresa",
  periodo?: { mesIndex: number; ano: number },
  comprasCartao: CompraCartaoItem[] = [],
  cartoes: CartaoItem[] = []
): ResumoFinanceiro {
  const perAtivo = periodo ?? getPeriodoAtivo();
  const mesAlvo = perAtivo.mesIndex;
  const anoAlvo = perAtivo.ano;

  // Mapa rápido de dia de fechamento por cartão
  const fechamentoPorCartao: Record<string, number> = {};
  for (const c of cartoes) {
    if (c.id && typeof c.diaFechamento === "number") {
      fechamentoPorCartao[c.id] = c.diaFechamento;
    }
  }

  const recConta = tipoConta
    ? recebimentos.filter((r) => (r.tipoConta || "pessoal") === tipoConta)
    : recebimentos;
  const fixosBase = tipoConta
    ? gastosFixos.filter((g) => (g.tipoConta || "pessoal") === tipoConta)
    : gastosFixos;
  const varConta = tipoConta
    ? gastosVariaveis.filter((v) => (v.tipoConta || "pessoal") === tipoConta)
    : gastosVariaveis;
  const cartaoConta = tipoConta
    ? comprasCartao.filter((c) => (c.tipoConta || "pessoal") === tipoConta)
    : comprasCartao;

  // Receitas do mês/ano ativo
  const recMes = recConta.filter((r) => {
    const { ano, mesIndex } = extrairAnoMes(r.data);
    return ano === anoAlvo && mesIndex === mesAlvo;
  });
  const totalReceitas = recMes.reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0);

  // Gastos fixos ativos e vigentes no mês/ano selecionado (não retroativos à data de cadastro)
  const gastosFixosAtivos = fixosBase
    .filter((g) => g.ativo && gastoFixoVigenteNoMes(g, anoAlvo, mesAlvo))
    .map((g) => ({
      ...g,
      valor: obterValorGastoFixoNoMes(g, anoAlvo, mesAlvo),
      status: obterStatusGastoFixoNoMes(g, anoAlvo, mesAlvo),
      formaPagamento: obterFormaPagamentoGastoFixoNoMes(g, anoAlvo, mesAlvo),
      cartaoId: obterCartaoIdGastoFixoNoMes(g, anoAlvo, mesAlvo),
    }));
  // Se for pago no cartão de crédito E já estiver vinculado à compras_cartao, evita duplicidade com a fatura
  const gastosFixosSemCartao = gastosFixosAtivos.filter(
    (g) => !(g.formaPagamento === "Cartão de Crédito" && g.compraCartaoId)
  );
  const gastosFixosTotal = gastosFixosSemCartao.reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0);

  // Gastos variáveis do mês/ano ativo
  const varMes = varConta.filter((v) => {
    const { ano, mesIndex } = extrairAnoMes(v.data);
    return ano === anoAlvo && mesIndex === mesAlvo;
  });
  const gastosVariaveisBrutoTotal = varMes.reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0);

  // Evita duplicidade com compras_cartao somente quando existe registro vinculado em compras_cartao
  const comprasCartaoIds = new Set(cartaoConta.map((c) => c.id));
  const gastosVariaveisSemCartao = varMes.filter((v) => {
    if (v.formaPagamento === "Cartão de Crédito") {
      if (v.compraCartaoId && comprasCartaoIds.has(v.compraCartaoId)) return false;
      if (cartaoConta.some((c) => c.gastoOrigemId === v.id)) return false;
    }
    return true;
  });
  const gastosVariaveisTotal = gastosVariaveisSemCartao.reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0);

  // Projeção das parcelas de cartão de crédito no mês/ano ativo (respeitando dia de fechamento)
  const comprasCartaoProjetadas: CompraProjetada[] = [];
  for (const cp of cartaoConta) {
    const proj = projetarCompraParaMes(cp, mesAlvo, anoAlvo, fechamentoPorCartao[cp.cartaoId]);
    if (proj) {
      comprasCartaoProjetadas.push(proj);
    }
  }
  const faturaCartaoTotal = comprasCartaoProjetadas.reduce(
    (acc, curr) => acc + (Number(curr.valor) || 0),
    0
  );

  // Total de gastos consolidados do período selecionado
  const totalGastos = gastosFixosTotal + gastosVariaveisTotal + faturaCartaoTotal;

  const fixosPagos = gastosFixosSemCartao
    .filter((g) => g.status === "Pago")
    .reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0);
  const variaveisPagos = gastosVariaveisSemCartao
    .filter((v) => v.status === "Pago")
    .reduce((acc, curr) => acc + (Number(curr.valor) || 0), 0);
  const totalPago = fixosPagos + variaveisPagos;

  const faltaPagar = Math.max(0, totalGastos - totalPago);
  const percentualPago = totalGastos > 0 ? Math.round((totalPago / totalGastos) * 100) : 0;

  const bancosFiltrados = tipoConta
    ? bancos.filter((b) => (b.tipoConta || "pessoal") === tipoConta)
    : bancos;
  const saldoBancos = bancosFiltrados.reduce((acc, curr) => acc + (Number(curr.saldo) || 0), 0);
  const saldoDisponivel = bancosFiltrados.length > 0 ? saldoBancos : totalReceitas - totalPago;

  const investFiltrados = tipoConta
    ? investimentos.filter((i) => (i.tipoConta || "pessoal") === tipoConta)
    : investimentos;
  const totalInvestido = investFiltrados.reduce((acc, curr) => acc + (Number(curr.saldoAtual) || 0), 0);
  const cofrinhosFiltrados = tipoConta
    ? cofrinhos.filter((c) => (c.tipoConta || "pessoal") === tipoConta)
    : cofrinhos;
  const totalCofrinhos = cofrinhosFiltrados.reduce((acc, curr) => acc + (Number(curr.valorAtual) || 0), 0);

  // Gastos por categoria no mês/ano ativo
  const catMap: Record<string, number> = {};
  gastosFixosSemCartao.forEach((g) => {
    const c = g.categoria || "Outros";
    catMap[c] = (catMap[c] || 0) + (Number(g.valor) || 0);
  });
  gastosVariaveisSemCartao.forEach((g) => {
    const c = g.categoria || "Outros";
    catMap[c] = (catMap[c] || 0) + (Number(g.valor) || 0);
  });
  comprasCartaoProjetadas.forEach((cp) => {
    const c = cp.categoria || "Outros";
    catMap[c] = (catMap[c] || 0) + (Number(cp.valor) || 0);
  });

  const gastosPorCategoria: GastosPorCategoriaItem[] = Object.entries(catMap)
    .map(([categoria, valor]) => ({
      categoria,
      valor,
      porcentagem: totalGastos > 0 ? Math.round((valor / totalGastos) * 100) : 0,
      cor: CATEGORIA_CORES[categoria] || "#F97316",
    }))
    .sort((a, b) => b.valor - a.valor);

  // Evolução do saldo diário (dias 1 a 30) do mês selecionado
  const diaMovimentos: Record<number, { entradas: number; saidas: number }> = {};
  for (let i = 1; i <= 30; i++) {
    diaMovimentos[i] = { entradas: 0, saidas: 0 };
  }

  recMes.forEach((r) => {
    const dia = Math.min(30, Math.max(1, extrairAnoMes(r.data).dia));
    if (diaMovimentos[dia]) {
      diaMovimentos[dia].entradas += Number(r.valor) || 0;
    }
  });

  gastosFixosSemCartao.forEach((g) => {
    const dia = Math.min(30, Math.max(1, g.diaVenc || 5));
    if (diaMovimentos[dia]) {
      diaMovimentos[dia].saidas += Number(g.valor) || 0;
    }
  });

  gastosVariaveisSemCartao.forEach((g) => {
    const dia = Math.min(30, Math.max(1, extrairAnoMes(g.data).dia));
    if (diaMovimentos[dia]) {
      diaMovimentos[dia].saidas += Number(g.valor) || 0;
    }
  });

  comprasCartaoProjetadas.forEach((cp) => {
    const dia = Math.min(30, Math.max(1, extrairAnoMes(cp.dataOriginal).dia));
    if (diaMovimentos[dia]) {
      diaMovimentos[dia].saidas += Number(cp.valor) || 0;
    }
  });

  let acumulado = 0;
  const evolucaoSaldoDiario: { dia: number; saldo: number }[] = [];
  for (let i = 1; i <= 30; i++) {
    const mov = diaMovimentos[i] || { entradas: 0, saidas: 0 };
    acumulado += mov.entradas - mov.saidas;
    evolucaoSaldoDiario.push({ dia: i, saldo: acumulado });
  }

  // Comparativo Mensal (12 meses do ano selecionado anoAlvo)
  const mesReceitas: number[] = new Array(12).fill(0);
  const mesFixos: number[] = new Array(12).fill(0);
  const mesVariaveis: number[] = new Array(12).fill(0);
  const mesCartao: number[] = new Array(12).fill(0);

  recConta.forEach((r) => {
    const { ano, mesIndex } = extrairAnoMes(r.data);
    if (ano === anoAlvo && mesIndex >= 0 && mesIndex < 12) {
      mesReceitas[mesIndex] = (mesReceitas[mesIndex] || 0) + (Number(r.valor) || 0);
    }
  });

  const fixosAtivosRawSemCartao = fixosBase.filter(
    (g) => g.ativo && !(g.formaPagamento === "Cartão de Crédito" && g.compraCartaoId)
  );
  fixosAtivosRawSemCartao.forEach((g) => {
    for (let m = 0; m < 12; m++) {
      if (!gastoFixoVigenteNoMes(g, anoAlvo, m)) continue;
      mesFixos[m] = (mesFixos[m] || 0) + obterValorGastoFixoNoMes(g, anoAlvo, m);
    }
  });

  varConta.forEach((g) => {
    if (g.formaPagamento === "Cartão de Crédito") {
      if (g.compraCartaoId && comprasCartaoIds.has(g.compraCartaoId)) return;
      if (cartaoConta.some((c) => c.gastoOrigemId === g.id)) return;
    }
    const { ano, mesIndex } = extrairAnoMes(g.data);
    if (ano === anoAlvo && mesIndex >= 0 && mesIndex < 12) {
      mesVariaveis[mesIndex] = (mesVariaveis[mesIndex] || 0) + (Number(g.valor) || 0);
    }
  });

  cartaoConta.forEach((cp) => {
    const fech = fechamentoPorCartao[cp.cartaoId];
    for (let m = 0; m < 12; m++) {
      const proj = projetarCompraParaMes(cp, m, anoAlvo, fech);
      if (proj) {
        mesCartao[m] = (mesCartao[m] || 0) + (Number(proj.valor) || 0);
      }
    }
  });

  const comparativoMensal = MESES_ROTULOS.map((mes, idx) => {
    const receitas = mesReceitas[idx] || 0;
    const fixos = mesFixos[idx] || 0;
    const variaveis = mesVariaveis[idx] || 0;
    const cartao = mesCartao[idx] || 0;
    const despesas = fixos + variaveis + cartao;
    return {
      mes,
      receitas,
      despesas,
      fixos,
      variaveis,
      cartao,
      saldo: receitas - despesas,
    };
  });

  const recebimentosMensal = MESES_ROTULOS.map((mes, idx) => ({
    mes,
    valor: mesReceitas[idx] || 0,
  }));

  const rotuloPeriodo = `${NOMES_MESES[mesAlvo]} de ${anoAlvo}`;

  return {
    totalGastos,
    totalReceitas,
    totalPago,
    faltaPagar,
    percentualPago,
    saldoDisponivel,
    totalInvestido,
    totalCofrinhos,
    gastosFixosTotal,
    gastosVariaveisTotal,
    gastosVariaveisBrutoTotal,
    gastosVariaveisLista: varMes,
    faturaCartaoTotal,
    comprasCartaoLista: comprasCartaoProjetadas,
    gastosPorCategoria,
    gastosFixosLista: gastosFixosAtivos,
    evolucaoSaldoDiario,
    comparativoMensal,
    recebimentosMensal,
    rotuloPeriodo,
    mesIndex: mesAlvo,
    ano: anoAlvo,
  };
}

export type GranularidadeEvolucao = "semanal" | "mensal" | "anual";

/**
 * Calcula a evolução financeira por granularidade (semanal, mensal ou anual) entre duas datas.
 */
export function calcularEvolucaoPorPeriodo(params: {
  recebimentos: RecebimentoItem[];
  gastosFixos: GastoFixoItem[];
  gastosVariaveis: GastoVariavelItem[];
  comprasCartao?: CompraCartaoItem[];
  cartoes?: CartaoItem[];
  granularidade: GranularidadeEvolucao;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
  tipoConta?: "pessoal" | "empresa" | "todos";
}): RelatorioEvolucaoPeriodo {
  const {
    recebimentos,
    gastosFixos,
    gastosVariaveis,
    comprasCartao = [],
    cartoes = [],
    granularidade,
    tipoConta = "todos",
  } = params;

  const pIni = extrairAnoMes(params.dataInicio);
  const pFim = extrairAnoMes(params.dataFim);

  if (granularidade === "mensal") {
    return calcularEvolucaoMensalPorPeriodo({
      recebimentos,
      gastosFixos,
      gastosVariaveis,
      comprasCartao,
      cartoes,
      inicio: { ano: pIni.ano, mesIndex: pIni.mesIndex },
      fim: { ano: pFim.ano, mesIndex: pFim.mesIndex },
      tipoConta,
    });
  }

  if (granularidade === "anual") {
    let anoIni = pIni.ano;
    let anoFim = pFim.ano;
    if (anoFim < anoIni) [anoIni, anoFim] = [anoFim, anoIni];
    if (anoFim - anoIni > 9) anoIni = anoFim - 9;

    const mensalCompleto = calcularEvolucaoMensalPorPeriodo({
      recebimentos,
      gastosFixos,
      gastosVariaveis,
      comprasCartao,
      cartoes,
      inicio: { ano: anoIni, mesIndex: 0 },
      fim: { ano: anoFim, mesIndex: 11 },
      tipoConta,
    });

    const porAno: Record<number, EvolucaoMensalItem> = {};
    for (let y = anoIni; y <= anoFim; y++) {
      porAno[y] = {
        chave: String(y),
        mesIndex: 0,
        ano: y,
        rotulo: String(y),
        rotuloCompleto: `Ano de ${y}`,
        receitas: 0,
        gastosFixos: 0,
        gastosVariaveis: 0,
        faturaCartao: 0,
        totalDespesas: 0,
        saldo: 0,
      };
    }

    for (const m of mensalCompleto.meses) {
      const bucket = porAno[m.ano];
      if (!bucket) continue;
      bucket.receitas += m.receitas;
      bucket.gastosFixos += m.gastosFixos;
      bucket.gastosVariaveis += m.gastosVariaveis;
      bucket.faturaCartao += m.faturaCartao;
      bucket.totalDespesas += m.totalDespesas;
      bucket.saldo += m.saldo;
    }

    const itens = Object.values(porAno).sort((a, b) => a.ano - b.ano);
    const totalReceitas = itens.reduce((a, i) => a + i.receitas, 0);
    const totalGastosFixos = itens.reduce((a, i) => a + i.gastosFixos, 0);
    const totalGastosVariaveis = itens.reduce((a, i) => a + i.gastosVariaveis, 0);
    const totalFaturaCartao = itens.reduce((a, i) => a + i.faturaCartao, 0);
    const totalDespesas = itens.reduce((a, i) => a + i.totalDespesas, 0);
    const saldoAcumulado = totalReceitas - totalDespesas;
    const qtd = Math.max(1, itens.length);

    return {
      meses: itens,
      totalReceitas,
      totalGastosFixos,
      totalGastosVariaveis,
      totalFaturaCartao,
      totalDespesas,
      saldoAcumulado,
      mediaReceitas: totalReceitas / qtd,
      mediaDespesas: totalDespesas / qtd,
      taxaPoupancaPct: totalReceitas > 0 ? Math.round((saldoAcumulado / totalReceitas) * 100) : 0,
    };
  }

  // Granularidade SEMANAL (blocos de 7 dias dentro do período selecionado)
  let dStart = new Date(pIni.ano, pIni.mesIndex, pIni.dia, 0, 0, 0, 0);
  let dEnd = new Date(pFim.ano, pFim.mesIndex, pFim.dia, 23, 59, 59, 999);
  if (dEnd.getTime() < dStart.getTime()) {
    const tmp = dStart;
    dStart = new Date(dEnd.getFullYear(), dEnd.getMonth(), dEnd.getDate(), 0, 0, 0, 0);
    dEnd = new Date(tmp.getFullYear(), tmp.getMonth(), tmp.getDate(), 23, 59, 59, 999);
  }
  // Limite de segurança de até 26 semanas (~6 meses) no modo semanal
  const maxMs = 26 * 7 * 24 * 60 * 60 * 1000;
  if (dEnd.getTime() - dStart.getTime() > maxMs) {
    dStart = new Date(dEnd.getTime() - maxMs);
    dStart.setHours(0, 0, 0, 0);
  }

  const filtroConta = tipoConta === "todos" ? undefined : tipoConta;
  const fechamentoPorCartao: Record<string, number> = {};
  for (const c of cartoes) {
    if (c.id && typeof c.diaFechamento === "number") {
      fechamentoPorCartao[c.id] = c.diaFechamento;
    }
  }

  const recConta = filtroConta
    ? recebimentos.filter((r) => (r.tipoConta || "pessoal") === filtroConta)
    : recebimentos;
  const fixosAtivos = (
    filtroConta
      ? gastosFixos.filter((g) => (g.tipoConta || "pessoal") === filtroConta)
      : gastosFixos
  ).filter((g) => g.ativo && !(g.formaPagamento === "Cartão de Crédito" && g.compraCartaoId));
  const varConta = filtroConta
    ? gastosVariaveis.filter((v) => (v.tipoConta || "pessoal") === filtroConta)
    : gastosVariaveis;
  const cartaoConta = filtroConta
    ? comprasCartao.filter((c) => (c.tipoConta || "pessoal") === filtroConta)
    : comprasCartao;

  const comprasCartaoIds = new Set(cartaoConta.map((c) => c.id));
  const fmtDiaMes = (d: Date) =>
    `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

  // Monta os intervalos semanais
  const semanas: {
    start: Date;
    end: Date;
    item: EvolucaoMensalItem;
  }[] = [];

  let cursor = new Date(dStart.getTime());
  let idxSem = 1;
  while (cursor.getTime() <= dEnd.getTime()) {
    const semStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 0, 0, 0, 0);
    const semEndRaw = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6, 23, 59, 59, 999);
    const semEnd = semEndRaw.getTime() > dEnd.getTime() ? new Date(dEnd.getTime()) : semEndRaw;

    semanas.push({
      start: semStart,
      end: semEnd,
      item: {
        chave: `sem-${idxSem}-${semStart.toISOString().slice(0, 10)}`,
        mesIndex: semStart.getMonth(),
        ano: semStart.getFullYear(),
        rotulo: `${fmtDiaMes(semStart)}`,
        rotuloCompleto: `Semana ${idxSem} (${fmtDiaMes(semStart)} a ${fmtDiaMes(semEnd)})`,
        receitas: 0,
        gastosFixos: 0,
        gastosVariaveis: 0,
        faturaCartao: 0,
        totalDespesas: 0,
        saldo: 0,
      },
    });

    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7, 0, 0, 0, 0);
    idxSem++;
  }

  const alocarEmSemana = (
    dt: Date,
    campo: "receitas" | "gastosFixos" | "gastosVariaveis" | "faturaCartao",
    valor: number
  ) => {
    const t = dt.getTime();
    if (t < dStart.getTime() || t > dEnd.getTime()) return;
    for (const s of semanas) {
      if (t >= s.start.getTime() && t <= s.end.getTime()) {
        s.item[campo] += valor;
        break;
      }
    }
  };

  // Receitas
  for (const r of recConta) {
    const d = extrairAnoMes(r.data);
    alocarEmSemana(new Date(d.ano, d.mesIndex, d.dia, 12), "receitas", Number(r.valor) || 0);
  }

  // Variáveis (sem duplicar cartão)
  for (const v of varConta) {
    if (v.formaPagamento === "Cartão de Crédito") {
      if (v.compraCartaoId && comprasCartaoIds.has(v.compraCartaoId)) continue;
      if (cartaoConta.some((c) => c.gastoOrigemId === v.id)) continue;
    }
    const d = extrairAnoMes(v.data);
    alocarEmSemana(new Date(d.ano, d.mesIndex, d.dia, 12), "gastosVariaveis", Number(v.valor) || 0);
  }

  // Meses cobertos pelo intervalo para projetar fixos e cartão
  const startMonthTotal = dStart.getFullYear() * 12 + dStart.getMonth();
  const endMonthTotal = dEnd.getFullYear() * 12 + dEnd.getMonth();
  for (let mt = startMonthTotal; mt <= endMonthTotal; mt++) {
    const ano = Math.floor(mt / 12);
    const mesIndex = mt % 12;
    const ultimoDiaMes = new Date(ano, mesIndex + 1, 0).getDate();

    for (const g of fixosAtivos) {
      const dia = Math.min(ultimoDiaMes, Math.max(1, g.diaVenc || 5));
      const dataVenc = new Date(ano, mesIndex, dia, 12);
      if (!gastoFixoVigenteNaData(g, dataVenc)) continue;
      const val = obterValorGastoFixoNoMes(g, ano, mesIndex);
      alocarEmSemana(dataVenc, "gastosFixos", val);
    }

    for (const cp of cartaoConta) {
      const proj = projetarCompraParaMes(cp, mesIndex, ano, fechamentoPorCartao[cp.cartaoId]);
      if (proj) {
        const dOrig = extrairAnoMes(cp.data);
        const dia = Math.min(ultimoDiaMes, Math.max(1, dOrig.dia || 1));
        alocarEmSemana(new Date(ano, mesIndex, dia, 12), "faturaCartao", Number(proj.valor) || 0);
      }
    }
  }

  const itens = semanas.map((s) => {
    s.item.totalDespesas = s.item.gastosFixos + s.item.gastosVariaveis + s.item.faturaCartao;
    s.item.saldo = s.item.receitas - s.item.totalDespesas;
    return s.item;
  });

  const totalReceitas = itens.reduce((a, i) => a + i.receitas, 0);
  const totalGastosFixos = itens.reduce((a, i) => a + i.gastosFixos, 0);
  const totalGastosVariaveis = itens.reduce((a, i) => a + i.gastosVariaveis, 0);
  const totalFaturaCartao = itens.reduce((a, i) => a + i.faturaCartao, 0);
  const totalDespesas = itens.reduce((a, i) => a + i.totalDespesas, 0);
  const saldoAcumulado = totalReceitas - totalDespesas;
  const qtd = Math.max(1, itens.length);

  return {
    meses: itens,
    totalReceitas,
    totalGastosFixos,
    totalGastosVariaveis,
    totalFaturaCartao,
    totalDespesas,
    saldoAcumulado,
    mediaReceitas: totalReceitas / qtd,
    mediaDespesas: totalDespesas / qtd,
    taxaPoupancaPct: totalReceitas > 0 ? Math.round((saldoAcumulado / totalReceitas) * 100) : 0,
  };
}

/**
 * Calcula a evolução financeira mês a mês entre duas datas (mês/ano início até mês/ano fim),
 * usada no Relatório de Evolução Mensal (tanto para o Cliente quanto para o Administrador Geral).
 */
export function calcularEvolucaoMensalPorPeriodo(params: {
  recebimentos: RecebimentoItem[];
  gastosFixos: GastoFixoItem[];
  gastosVariaveis: GastoVariavelItem[];
  comprasCartao?: CompraCartaoItem[];
  cartoes?: CartaoItem[];
  inicio: { ano: number; mesIndex: number };
  fim: { ano: number; mesIndex: number };
  tipoConta?: "pessoal" | "empresa" | "todos";
}): RelatorioEvolucaoPeriodo {
  const {
    recebimentos,
    gastosFixos,
    gastosVariaveis,
    comprasCartao = [],
    cartoes = [],
    tipoConta = "todos",
  } = params;

  let startTotal = params.inicio.ano * 12 + params.inicio.mesIndex;
  let endTotal = params.fim.ano * 12 + params.fim.mesIndex;
  if (endTotal < startTotal) {
    const tmp = startTotal;
    startTotal = endTotal;
    endTotal = tmp;
  }
  // Limite de segurança de até 60 meses (5 anos) por consulta
  if (endTotal - startTotal > 59) {
    startTotal = endTotal - 59;
  }

  const filtroConta = tipoConta === "todos" ? undefined : tipoConta;
  const fechamentoPorCartao: Record<string, number> = {};
  for (const c of cartoes) {
    if (c.id && typeof c.diaFechamento === "number") {
      fechamentoPorCartao[c.id] = c.diaFechamento;
    }
  }

  const recConta = filtroConta
    ? recebimentos.filter((r) => (r.tipoConta || "pessoal") === filtroConta)
    : recebimentos;
  const fixosAtivos = (
    filtroConta
      ? gastosFixos.filter((g) => (g.tipoConta || "pessoal") === filtroConta)
      : gastosFixos
  ).filter((g) => g.ativo && !(g.formaPagamento === "Cartão de Crédito" && g.compraCartaoId));
  const varConta = filtroConta
    ? gastosVariaveis.filter((v) => (v.tipoConta || "pessoal") === filtroConta)
    : gastosVariaveis;
  const cartaoConta = filtroConta
    ? comprasCartao.filter((c) => (c.tipoConta || "pessoal") === filtroConta)
    : comprasCartao;

  const comprasCartaoIds = new Set(cartaoConta.map((c) => c.id));

  const meses: EvolucaoMensalItem[] = [];
  for (let t = startTotal; t <= endTotal; t++) {
    const ano = Math.floor(t / 12);
    const mesIndex = t % 12;

    const receitas = recConta
      .filter((r) => {
        const d = extrairAnoMes(r.data);
        return d.ano === ano && d.mesIndex === mesIndex;
      })
      .reduce((acc, r) => acc + (Number(r.valor) || 0), 0);

    const fixos = fixosAtivos
      .filter((g) => gastoFixoVigenteNoMes(g, ano, mesIndex))
      .reduce((acc, g) => acc + obterValorGastoFixoNoMes(g, ano, mesIndex), 0);

    const variaveis = varConta
      .filter((v) => {
        if (v.formaPagamento === "Cartão de Crédito") {
          if (v.compraCartaoId && comprasCartaoIds.has(v.compraCartaoId)) return false;
          if (cartaoConta.some((c) => c.gastoOrigemId === v.id)) return false;
        }
        const d = extrairAnoMes(v.data);
        return d.ano === ano && d.mesIndex === mesIndex;
      })
      .reduce((acc, v) => acc + (Number(v.valor) || 0), 0);

    const faturaCartao = cartaoConta.reduce((acc, cp) => {
      const proj = projetarCompraParaMes(cp, mesIndex, ano, fechamentoPorCartao[cp.cartaoId]);
      return acc + (proj ? Number(proj.valor) || 0 : 0);
    }, 0);

    const totalDespesas = fixos + variaveis + faturaCartao;
    const saldo = receitas - totalDespesas;

    meses.push({
      chave: chaveMesAno(ano, mesIndex),
      mesIndex,
      ano,
      rotulo: `${MESES_ROTULOS[mesIndex]}/${String(ano).slice(-2)}`,
      rotuloCompleto: `${NOMES_MESES[mesIndex]} de ${ano}`,
      receitas,
      gastosFixos: fixos,
      gastosVariaveis: variaveis,
      faturaCartao,
      totalDespesas,
      saldo,
    });
  }

  const totalReceitas = meses.reduce((a, m) => a + m.receitas, 0);
  const totalGastosFixos = meses.reduce((a, m) => a + m.gastosFixos, 0);
  const totalGastosVariaveis = meses.reduce((a, m) => a + m.gastosVariaveis, 0);
  const totalFaturaCartao = meses.reduce((a, m) => a + m.faturaCartao, 0);
  const totalDespesas = meses.reduce((a, m) => a + m.totalDespesas, 0);
  const saldoAcumulado = totalReceitas - totalDespesas;
  const qtd = Math.max(1, meses.length);

  return {
    meses,
    totalReceitas,
    totalGastosFixos,
    totalGastosVariaveis,
    totalFaturaCartao,
    totalDespesas,
    saldoAcumulado,
    mediaReceitas: totalReceitas / qtd,
    mediaDespesas: totalDespesas / qtd,
    taxaPoupancaPct: totalReceitas > 0 ? Math.round((saldoAcumulado / totalReceitas) * 100) : 0,
  };
}

export async function sincronizarResumoNoSupabase(userId: string, resumo: ResumoFinanceiro) {
  try {
    await supabase.from("user_financial_summaries").upsert({
      user_id: userId,
      saldo_total: resumo.saldoDisponivel,
      total_receitas: resumo.totalReceitas,
      total_gastos_fixos: resumo.gastosFixosTotal,
      total_gastos_variaveis: resumo.gastosVariaveisTotal,
      total_investido: resumo.totalInvestido,
      total_cofrinhos: resumo.totalCofrinhos,
      cartao_fatura_atual: 0,
      reserva_emergencia_atual: resumo.totalCofrinhos,
      reserva_emergencia_meta: resumo.gastosFixosTotal * 6,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Erro ao sincronizar resumo no Supabase:", err);
  }
}

export function notificarAtualizacaoFinanceira() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("organizai_finance_sync"));
  }
}

// Obtém dados do cache local imediatamente para renderização instantânea (0ms)
export function obterDadosFinanceirosCache(userId: string) {
  if (typeof window === "undefined" || !userId) return null;
  const cacheKey = `organizai_finance_data_${userId}`;
  const cached = localStorage.getItem(cacheKey);
  if (!cached) return null;
  try {
    return JSON.parse(cached);
  } catch {
    return null;
  }
}

// Carregador centralizado para todas as seções do usuário
export async function carregarDadosFinanceirosUsuario(userId: string) {
  const cacheKey = `organizai_finance_data_${userId}`;

  try {
    const queriesPromise = Promise.all([
      supabase.from("recebimentos").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("gastos_fixos").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("gastos_variaveis").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("bancos_contas").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("investimentos").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("cofrinhos").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("cartoes_credito").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("compras_cartao").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    ]);

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Timeout carregamento financeiro")), 5000)
    );

    const [
      { data: recData },
      { data: fixData },
      { data: varData },
      { data: banData },
      { data: invData },
      { data: cofData },
      { data: cartData },
      { data: compData },
    ] = await Promise.race([queriesPromise, timeoutPromise]);

    const recebimentos: RecebimentoItem[] = (recData || []).map((r: any) => ({
      id: r.id,
      user_id: r.user_id,
      descricao: r.descricao,
      valor: Number(r.valor) || 0,
      data: r.data,
      categoria: r.categoria,
      banco: r.banco,
      tipoConta: (r.tipo_conta as "pessoal" | "empresa") || "pessoal",
      created_at: r.created_at,
    }));

    const gastosFixos: GastoFixoItem[] = (fixData || []).map((f: any) => {
      const parsedObs = parseObservacaoGastoFixo(f.observacao);
      return {
        id: f.id,
        user_id: f.user_id,
        nome: f.nome,
        valor: Number(f.valor) || 0,
        diaVenc: Number(f.dia_venc) || 5,
        status: f.status || "Pendente",
        categoria: f.categoria || "Moradia",
        formaPagamento: f.forma_pagamento || "Boleto",
        ativo: f.ativo ?? true,
        tipoConta: (f.tipo_conta as "pessoal" | "empresa") || "pessoal",
        observacao: parsedObs.observacaoLimpa || undefined,
        valorVariavel: parsedObs.valorVariavel,
        valoresMensais: parsedObs.valoresMensais,
        pagamentosMensais: parsedObs.pagamentosMensais,
        cartaoId: f.cartao_id || undefined,
        compraCartaoId: f.compra_cartao_id || undefined,
        created_at: f.created_at,
      };
    });

    const gastosVariaveis: GastoVariavelItem[] = (varData || []).map((v: any) => ({
      id: v.id,
      user_id: v.user_id,
      descricao: v.descricao,
      valor: Number(v.valor) || 0,
      data: v.data,
      status: v.status || "Pago",
      categoria: v.categoria || "Outros",
      formaPagamento: v.forma_pagamento || "PIX",
      tipoConta: (v.tipo_conta as "pessoal" | "empresa") || "pessoal",
      cartaoId: v.cartao_id || undefined,
      compraCartaoId: v.compra_cartao_id || undefined,
      parcelasTotal: v.parcelas_total || 1,
      created_at: v.created_at,
    }));

    const bancos: ContaBancariaItem[] = (banData || []).map((b: any) => ({
      id: b.id,
      user_id: b.user_id,
      banco: b.banco,
      tipo: b.tipo,
      saldo: Number(b.saldo) || 0,
      agencia: b.agencia,
      conta: b.conta,
      tipoConta: (b.tipo_conta as "pessoal" | "empresa") || "pessoal",
      created_at: b.created_at,
    }));

    const investimentos: InvestimentoItem[] = (invData || []).map((i: any) => ({
      id: i.id,
      user_id: i.user_id,
      titulo: i.titulo,
      tipo: i.tipo,
      valorAplicado: Number(i.valor_aplicado) || 0,
      saldoAtual: Number(i.saldo_atual) || 0,
      instituicao: i.instituicao,
      rendimentoPct: Number(i.rendimento_pct) || 0,
      aporteMensal: Number(i.aporte_mensal) || 0,
      prazoMeses: Number(i.prazo_meses) || 60,
      dataInicio: i.data_inicio,
      tipoConta: (i.tipo_conta as "pessoal" | "empresa") || "pessoal",
      created_at: i.created_at,
    }));

    const cofrinhos: CofrinhoItem[] = (cofData || []).map((c: any) => ({
      id: c.id,
      user_id: c.user_id,
      titulo: c.titulo,
      metaValor: Number(c.meta_valor) || 0,
      valorAtual: Number(c.valor_atual) || 0,
      prazo: c.prazo,
      categoria: c.categoria,
      tipoConta: (c.tipo_conta as "pessoal" | "empresa") || "pessoal",
      created_at: c.created_at,
    }));

    const cartoes: CartaoItem[] = (cartData || []).map((c: any) => ({
      id: c.id,
      user_id: c.user_id,
      nome: c.nome,
      ultimosDigitos: c.ultimos_digitos || "0000",
      limiteTotal: Number(c.limite_total) || 0,
      faturaAtual: Number(c.fatura_atual) || 0,
      diaFechamento: Number(c.dia_fechamento) || 3,
      diaVencimento: Number(c.dia_vencimento) || 10,
      cor: c.cor || "black",
      tipoConta: (c.tipo_conta as "pessoal" | "empresa") || "pessoal",
      created_at: c.created_at,
    }));

    const comprasCartao: CompraCartaoItem[] = (compData || []).map((cp: any) => ({
      id: cp.id,
      cartaoId: cp.cartao_id,
      descricao: cp.descricao,
      categoria: cp.categoria,
      valor: Number(cp.valor) || 0,
      data: cp.data,
      parcelaAtual: cp.parcela_atual || 1,
      parcelasTotal: cp.parcelas_total || 1,
      tipoConta: (cp.tipo_conta as "pessoal" | "empresa") || "pessoal",
      gastoOrigemId: cp.gasto_origem_id || undefined,
      origemTipo: cp.origem_tipo || undefined,
      created_at: cp.created_at,
    }));

    const payload = {
      recebimentos,
      gastosFixos,
      gastosVariaveis,
      bancos,
      investimentos,
      cofrinhos,
      cartoes,
      comprasCartao,
    };

    if (typeof window !== "undefined") {
      localStorage.setItem(cacheKey, JSON.stringify(payload));
    }

    const resumo = calcularResumoFinanceiro(
      recebimentos,
      gastosFixos,
      gastosVariaveis,
      bancos,
      investimentos,
      cofrinhos,
      undefined,
      undefined,
      comprasCartao,
      cartoes
    );

    // Atualiza resumo no Supabase para o Admin
    sincronizarResumoNoSupabase(userId, resumo);

    return { ...payload, resumo };
  } catch (err) {
    console.warn("Erro ao carregar dados do Supabase, usando cache local:", err);
    if (typeof window !== "undefined") {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          const resumo = calcularResumoFinanceiro(
            parsed.recebimentos || [],
            parsed.gastosFixos || [],
            parsed.gastosVariaveis || [],
            parsed.bancos || [],
            parsed.investimentos || [],
            parsed.cofrinhos || [],
            undefined,
            undefined,
            parsed.comprasCartao || [],
            parsed.cartoes || []
          );
          return { ...parsed, resumo };
        } catch {}
      }
    }

    const vazio = {
      recebimentos: [],
      gastosFixos: [],
      gastosVariaveis: [],
      bancos: [],
      investimentos: [],
      cofrinhos: [],
      cartoes: [],
      comprasCartao: [],
      resumo: calcularResumoFinanceiro([], [], [], []),
    };
    return vazio;
  }
}

export interface CategoriaItem {
  id: string;
  user_id?: string;
  nome: string;
  tipo: "despesa" | "receita";
  tipoConta?: "pessoal" | "empresa";
  icone: string;
  corFundo?: string;
  corTexto?: string;
  uso?: string;
  created_at?: string;
}

export const CATEGORIAS_PADRAO_DESPESA_PESSOAL: CategoriaItem[] = [
  { id: "def-moradia", nome: "Moradia", tipo: "despesa", tipoConta: "pessoal", icone: "Home", corFundo: "bg-amber-500/10", corTexto: "text-amber-500" },
  { id: "def-transporte", nome: "Transporte", tipo: "despesa", tipoConta: "pessoal", icone: "Car", corFundo: "bg-blue-500/10", corTexto: "text-blue-400" },
  { id: "def-alimentacao", nome: "Alimentação", tipo: "despesa", tipoConta: "pessoal", icone: "Utensils", corFundo: "bg-amber-700/20", corTexto: "text-amber-500" },
  { id: "def-saude", nome: "Saúde", tipo: "despesa", tipoConta: "pessoal", icone: "HeartPulse", corFundo: "bg-red-500/10", corTexto: "text-red-400" },
  { id: "def-educacao", nome: "Educação", tipo: "despesa", tipoConta: "pessoal", icone: "GraduationCap", corFundo: "bg-purple-500/10", corTexto: "text-purple-400" },
  { id: "def-lazer", nome: "Lazer", tipo: "despesa", tipoConta: "pessoal", icone: "Gamepad2", corFundo: "bg-indigo-500/10", corTexto: "text-indigo-400" },
  { id: "def-servicos", nome: "Serviços", tipo: "despesa", tipoConta: "pessoal", icone: "Wrench", corFundo: "bg-sky-500/10", corTexto: "text-sky-400" },
  { id: "def-assinaturas", nome: "Assinaturas", tipo: "despesa", tipoConta: "pessoal", icone: "Sparkles", corFundo: "bg-orange-500/10", corTexto: "text-orange-400" },
  { id: "def-vestuario", nome: "Vestuário", tipo: "despesa", tipoConta: "pessoal", icone: "ShoppingBag", corFundo: "bg-pink-500/10", corTexto: "text-pink-400" },
  { id: "def-outros-desp", nome: "Outros", tipo: "despesa", tipoConta: "pessoal", icone: "Tag", corFundo: "bg-stone-500/10", corTexto: "text-stone-400" },
];

export const CATEGORIAS_PADRAO_RECEITA_PESSOAL: CategoriaItem[] = [
  { id: "def-salario", nome: "Salário", tipo: "receita", tipoConta: "pessoal", icone: "Briefcase", corFundo: "bg-emerald-500/10", corTexto: "text-emerald-400" },
  { id: "def-freelance", nome: "Freelance", tipo: "receita", tipoConta: "pessoal", icone: "Laptop", corFundo: "bg-blue-500/10", corTexto: "text-blue-400" },
  { id: "def-investimentos", nome: "Investimentos", tipo: "receita", tipoConta: "pessoal", icone: "TrendingUp", corFundo: "bg-purple-500/10", corTexto: "text-purple-400" },
  { id: "def-prolabore", nome: "Pró-labore", tipo: "receita", tipoConta: "pessoal", icone: "Building", corFundo: "bg-amber-500/10", corTexto: "text-amber-400" },
  { id: "def-vendas", nome: "Vendas", tipo: "receita", tipoConta: "pessoal", icone: "ShoppingBag", corFundo: "bg-orange-500/10", corTexto: "text-orange-400" },
  { id: "def-restituicao", nome: "Restituição IR", tipo: "receita", tipoConta: "pessoal", icone: "Sparkles", corFundo: "bg-teal-500/10", corTexto: "text-teal-400" },
  { id: "def-presente", nome: "Presente / Bônus", tipo: "receita", tipoConta: "pessoal", icone: "Sparkles", corFundo: "bg-yellow-500/10", corTexto: "text-yellow-400" },
  { id: "def-outros-rec", nome: "Outros", tipo: "receita", tipoConta: "pessoal", icone: "Tag", corFundo: "bg-stone-500/10", corTexto: "text-stone-400" },
];

export const CATEGORIAS_PADRAO_DESPESA_EMPRESA: CategoriaItem[] = [
  { id: "def-emp-folha", nome: "Folha / Pró-labore", tipo: "despesa", tipoConta: "empresa", icone: "Briefcase", corFundo: "bg-emerald-500/10", corTexto: "text-emerald-400" },
  { id: "def-emp-impostos", nome: "Impostos / DAS", tipo: "despesa", tipoConta: "empresa", icone: "Building", corFundo: "bg-red-500/10", corTexto: "text-red-400" },
  { id: "def-emp-aluguel", nome: "Aluguel Comercial", tipo: "despesa", tipoConta: "empresa", icone: "Home", corFundo: "bg-amber-500/10", corTexto: "text-amber-500" },
  { id: "def-emp-sistemas", nome: "Sistemas / SaaS", tipo: "despesa", tipoConta: "empresa", icone: "Laptop", corFundo: "bg-blue-500/10", corTexto: "text-blue-400" },
  { id: "def-emp-contabil", nome: "Contabilidade", tipo: "despesa", tipoConta: "empresa", icone: "Briefcase", corFundo: "bg-indigo-500/10", corTexto: "text-indigo-400" },
  { id: "def-emp-marketing", nome: "Marketing / Anúncios", tipo: "despesa", tipoConta: "empresa", icone: "TrendingUp", corFundo: "bg-purple-500/10", corTexto: "text-purple-400" },
  { id: "def-emp-fornecedores", nome: "Fornecedores", tipo: "despesa", tipoConta: "empresa", icone: "ShoppingBag", corFundo: "bg-orange-500/10", corTexto: "text-orange-400" },
  { id: "def-emp-insumos", nome: "Insumos / Matéria-prima", tipo: "despesa", tipoConta: "empresa", icone: "Wrench", corFundo: "bg-amber-700/20", corTexto: "text-amber-500" },
  { id: "def-emp-servicos", nome: "Serviços", tipo: "despesa", tipoConta: "empresa", icone: "Wrench", corFundo: "bg-sky-500/10", corTexto: "text-sky-400" },
  { id: "def-emp-logistica", nome: "Logística / Entregas", tipo: "despesa", tipoConta: "empresa", icone: "Car", corFundo: "bg-cyan-500/10", corTexto: "text-cyan-400" },
  { id: "def-emp-outros", nome: "Outros", tipo: "despesa", tipoConta: "empresa", icone: "Tag", corFundo: "bg-stone-500/10", corTexto: "text-stone-400" },
];

export const CATEGORIAS_PADRAO_RECEITA_EMPRESA: CategoriaItem[] = [
  { id: "def-emp-vendas-prod", nome: "Vendas de Produtos", tipo: "receita", tipoConta: "empresa", icone: "ShoppingBag", corFundo: "bg-orange-500/10", corTexto: "text-orange-400" },
  { id: "def-emp-prestacao", nome: "Prestação de Serviços", tipo: "receita", tipoConta: "empresa", icone: "Wrench", corFundo: "bg-blue-500/10", corTexto: "text-blue-400" },
  { id: "def-emp-contratos", nome: "Contratos Recorrentes", tipo: "receita", tipoConta: "empresa", icone: "Sparkles", corFundo: "bg-emerald-500/10", corTexto: "text-emerald-400" },
  { id: "def-emp-comissoes", nome: "Comissões", tipo: "receita", tipoConta: "empresa", icone: "TrendingUp", corFundo: "bg-purple-500/10", corTexto: "text-purple-400" },
  { id: "def-emp-rendimentos", nome: "Rendimentos PJ", tipo: "receita", tipoConta: "empresa", icone: "TrendingUp", corFundo: "bg-teal-500/10", corTexto: "text-teal-400" },
  { id: "def-emp-aportes", nome: "Aportes", tipo: "receita", tipoConta: "empresa", icone: "Briefcase", corFundo: "bg-amber-500/10", corTexto: "text-amber-400" },
  { id: "def-emp-reembolsos", nome: "Reembolsos PJ", tipo: "receita", tipoConta: "empresa", icone: "Sparkles", corFundo: "bg-sky-500/10", corTexto: "text-sky-400" },
  { id: "def-emp-outros-rec", nome: "Outros", tipo: "receita", tipoConta: "empresa", icone: "Tag", corFundo: "bg-stone-500/10", corTexto: "text-stone-400" },
];

export function getCategoriasPadrao(
  tipoConta: "pessoal" | "empresa",
  tipo: "despesa" | "receita"
): CategoriaItem[] {
  if (tipoConta === "empresa") {
    return tipo === "despesa" ? CATEGORIAS_PADRAO_DESPESA_EMPRESA : CATEGORIAS_PADRAO_RECEITA_EMPRESA;
  }
  return tipo === "despesa" ? CATEGORIAS_PADRAO_DESPESA_PESSOAL : CATEGORIAS_PADRAO_RECEITA_PESSOAL;
}

export async function carregarCategoriasUsuario(
  userId?: string | null,
  tipoConta: "pessoal" | "empresa" = "pessoal",
  tipo?: "despesa" | "receita"
): Promise<CategoriaItem[]> {
  const padroes = tipo
    ? getCategoriasPadrao(tipoConta, tipo)
    : [...getCategoriasPadrao(tipoConta, "despesa"), ...getCategoriasPadrao(tipoConta, "receita")];

  if (!userId) return padroes;

  try {
    let query = supabase
      .from("categorias")
      .select("*")
      .eq("user_id", userId)
      .eq("tipo_conta", tipoConta);

    if (tipo) {
      query = query.eq("tipo", tipo);
    }

    const { data, error } = await query.order("created_at", { ascending: true });

    if (error || !data || data.length === 0) {
      return padroes;
    }

    const custom: CategoriaItem[] = data.map((c: any) => ({
      id: c.id,
      user_id: c.user_id,
      nome: c.nome,
      tipo: c.tipo as "despesa" | "receita",
      tipoConta: (c.tipo_conta as "pessoal" | "empresa") || tipoConta,
      icone: c.icone || "Tag",
      corFundo: c.cor_fundo || "bg-orange-500/10",
      corTexto: c.cor_texto || "text-[#F97316]",
      created_at: c.created_at,
    }));

    // Merge: custom categories take precedence or are added, ensuring unique names
    const nomesCustom = new Set(custom.map((c) => c.nome.trim().toLowerCase()));
    const padroesNaoSobrescritos = padroes.filter(
      (p) => !nomesCustom.has(p.nome.trim().toLowerCase())
    );

    return [...custom, ...padroesNaoSobrescritos];
  } catch (err) {
    console.error("Erro ao carregar categorias do usuário:", err);
    return padroes;
  }
}

export function notificarAtualizacaoCategorias(
  tipoConta?: "pessoal" | "empresa",
  tipo?: "despesa" | "receita"
) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("organizai_categorias_sync", { detail: { tipoConta, tipo } })
    );
    window.dispatchEvent(new Event("organizai_finance_sync"));
  }
}


import { useState, useMemo } from "react";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/mock-data";
import { NOMES_MESES } from "@/lib/periodo";
import {
  calcularEvolucaoPorPeriodo,
  type GranularidadeEvolucao,
  type RecebimentoItem,
  type GastoFixoItem,
  type GastoVariavelItem,
  type CompraCartaoItem,
  type CartaoItem,
} from "@/lib/financial-service";
import {
  BarChart3,
  Calendar,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Download,
} from "lucide-react";

interface RelatorioEvolucaoMensalProps {
  recebimentos: RecebimentoItem[];
  gastosFixos: GastoFixoItem[];
  gastosVariaveis: GastoVariavelItem[];
  comprasCartao?: CompraCartaoItem[];
  cartoes?: CartaoItem[];
  tipoConta?: "pessoal" | "empresa" | "todos";
  titulo?: string;
  subtitulo?: string;
  compacto?: boolean;
}

function getMesesAtras(mesesAtras: number): { ano: number; mesIndex: number } {
  const agora = new Date();
  const total = agora.getFullYear() * 12 + agora.getMonth() - mesesAtras;
  return {
    ano: Math.floor(total / 12),
    mesIndex: ((total % 12) + 12) % 12,
  };
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function RelatorioEvolucaoMensal({
  recebimentos,
  gastosFixos,
  gastosVariaveis,
  comprasCartao = [],
  cartoes = [],
  tipoConta = "todos",
  titulo = "Relatório de Evolução",
  subtitulo = "Acompanhe a evolução semanal, mensal ou anual de receitas, despesas fixas e variáveis.",
  compacto = false,
}: RelatorioEvolucaoMensalProps) {
  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth();

  const [granularidade, setGranularidade] = useState<GranularidadeEvolucao>("mensal");

  // Semanal (datas exatas)
  const [dataInicioSemanal, setDataInicioSemanal] = useState<string>(() => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 27);
    return toISODate(d);
  });
  const [dataFimSemanal, setDataFimSemanal] = useState<string>(() => toISODate(hoje));

  // Mensal (mês/ano início e fim)
  const [inicioMes, setInicioMes] = useState<number>(() => getMesesAtras(5).mesIndex);
  const [inicioAno, setInicioAno] = useState<number>(() => getMesesAtras(5).ano);
  const [fimMes, setFimMes] = useState<number>(mesAtual);
  const [fimAno, setFimAno] = useState<number>(anoAtual);

  // Anual (ano início e fim)
  const [anoIniAnual, setAnoIniAnual] = useState<number>(anoAtual - 1);
  const [anoFimAnual, setAnoFimAnual] = useState<number>(anoAtual);

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const anosDisponiveis = useMemo(() => {
    const anos = new Set<number>();
    for (let y = anoAtual - 4; y <= anoAtual + 2; y++) anos.add(y);
    return Array.from(anos).sort((a, b) => a - b);
  }, [anoAtual]);

  const { dataInicioISO, dataFimISO } = useMemo(() => {
    if (granularidade === "semanal") {
      return {
        dataInicioISO: dataInicioSemanal,
        dataFimISO: dataFimSemanal,
      };
    }
    if (granularidade === "anual") {
      return {
        dataInicioISO: `${anoIniAnual}-01-01`,
        dataFimISO: `${anoFimAnual}-12-31`,
      };
    }
    const ultimoDiaFim = new Date(fimAno, fimMes + 1, 0).getDate();
    return {
      dataInicioISO: `${inicioAno}-${String(inicioMes + 1).padStart(2, "0")}-01`,
      dataFimISO: `${fimAno}-${String(fimMes + 1).padStart(2, "0")}-${String(ultimoDiaFim).padStart(2, "0")}`,
    };
  }, [
    granularidade,
    dataInicioSemanal,
    dataFimSemanal,
    inicioAno,
    inicioMes,
    fimAno,
    fimMes,
    anoIniAnual,
    anoFimAnual,
  ]);

  const relatorio = useMemo(() => {
    return calcularEvolucaoPorPeriodo({
      recebimentos,
      gastosFixos,
      gastosVariaveis,
      comprasCartao,
      cartoes,
      granularidade,
      dataInicio: dataInicioISO,
      dataFim: dataFimISO,
      tipoConta,
    });
  }, [
    recebimentos,
    gastosFixos,
    gastosVariaveis,
    comprasCartao,
    cartoes,
    granularidade,
    dataInicioISO,
    dataFimISO,
    tipoConta,
  ]);

  const maxValorGrafico = useMemo(() => {
    const max = Math.max(
      10,
      ...relatorio.meses.map((m) => Math.max(m.receitas, m.totalDespesas))
    );
    return Math.ceil(max * 1.15);
  }, [relatorio.meses]);

  const rotuloUnidade =
    granularidade === "semanal"
      ? relatorio.meses.length === 1
        ? "semana"
        : "semanas"
      : granularidade === "anual"
        ? relatorio.meses.length === 1
          ? "ano"
          : "anos"
        : relatorio.meses.length === 1
          ? "mês"
          : "meses";

  const rotuloColunaPeriodo =
    granularidade === "semanal"
      ? "Semana"
      : granularidade === "anual"
        ? "Ano"
        : "Mês / Ano";

  const rotuloMedia =
    granularidade === "semanal"
      ? "Média semanal"
      : granularidade === "anual"
        ? "Média anual"
        : "Média mensal";

  const exportarCSV = () => {
    const header = [
      rotuloColunaPeriodo,
      "Receitas",
      "Despesas Fixas",
      "Despesas Variaveis",
      "Cartao de Credito",
      "Total Despesas",
      "Saldo",
    ].join(";");
    const linhas = relatorio.meses.map((m) =>
      [
        m.rotuloCompleto,
        m.receitas.toFixed(2).replace(".", ","),
        m.gastosFixos.toFixed(2).replace(".", ","),
        m.gastosVariaveis.toFixed(2).replace(".", ","),
        m.faturaCartao.toFixed(2).replace(".", ","),
        m.totalDespesas.toFixed(2).replace(".", ","),
        m.saldo.toFixed(2).replace(".", ","),
      ].join(";")
    );
    const csv = "\uFEFF" + [header, ...linhas].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-evolucao-${granularidade}-${dataInicioISO}_a_${dataFimISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={cn(
        "rounded-2xl border border-white/[0.08] bg-[#151515] shadow-sm",
        compacto ? "p-4 space-y-4" : "p-5 sm:p-6 space-y-5"
      )}
    >
      {/* Cabeçalho */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 border border-orange-500/30 text-[#F97316]">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
              {titulo}
            </h3>
            <p className="text-xs text-stone-400 mt-0.5">{subtitulo}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Granularidade: Semanal | Mensal | Anual */}
          <div className="inline-flex items-center rounded-xl bg-[#1e1e1e] p-1 border border-white/[0.08] text-[11px]">
            {(
              [
                { id: "semanal", label: "Semanal" },
                { id: "mensal", label: "Mensal" },
                { id: "anual", label: "Anual" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGranularidade(opt.id);
                  setHoverIdx(null);
                }}
                className={cn(
                  "px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer",
                  granularidade === opt.id
                    ? "bg-[#F97316] text-white shadow-sm"
                    : "text-stone-400 hover:text-white"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={exportarCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 px-3 py-1.5 text-xs font-semibold text-stone-200 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#F97316]" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Filtros de Período conforme a granularidade */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#1a1a1c] p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-stone-300 mr-1">
            <Calendar className="h-3.5 w-3.5 text-[#F97316]" />
            Período:
          </span>

          {granularidade === "semanal" && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-500">De</span>
                <input
                  type="date"
                  value={dataInicioSemanal}
                  onChange={(e) => setDataInicioSemanal(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-500">Até</span>
                <input
                  type="date"
                  value={dataFimSemanal}
                  onChange={(e) => setDataFimSemanal(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </>
          )}

          {granularidade === "mensal" && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-500">De</span>
                <select
                  value={inicioMes}
                  onChange={(e) => setInicioMes(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  {NOMES_MESES.map((m, idx) => (
                    <option key={m} value={idx} className="bg-[#121214]">
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={inicioAno}
                  onChange={(e) => setInicioAno(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  {anosDisponiveis.map((y) => (
                    <option key={y} value={y} className="bg-[#121214]">
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-500">Até</span>
                <select
                  value={fimMes}
                  onChange={(e) => setFimMes(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  {NOMES_MESES.map((m, idx) => (
                    <option key={m} value={idx} className="bg-[#121214]">
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={fimAno}
                  onChange={(e) => setFimAno(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  {anosDisponiveis.map((y) => (
                    <option key={y} value={y} className="bg-[#121214]">
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {granularidade === "anual" && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-500">De</span>
                <select
                  value={anoIniAnual}
                  onChange={(e) => setAnoIniAnual(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  {anosDisponiveis.map((y) => (
                    <option key={y} value={y} className="bg-[#121214]">
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-500">Até</span>
                <select
                  value={anoFimAnual}
                  onChange={(e) => setAnoFimAnual(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-[#121214] px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  {anosDisponiveis.map((y) => (
                    <option key={y} value={y} className="bg-[#121214]">
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Cards KPI do Período */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <span>Receitas no Período</span>
            <TrendingUp className="h-3.5 w-3.5" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-white">
            {brl(relatorio.totalReceitas)}
          </p>
          <p className="mt-1 text-[11px] text-stone-400">
            {rotuloMedia}: {brl(relatorio.mediaReceitas)}
          </p>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-400">
            <span>Despesas Fixas</span>
            <ArrowDownRight className="h-3.5 w-3.5" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-white">
            {brl(relatorio.totalGastosFixos)}
          </p>
          <p className="mt-1 text-[11px] text-stone-400">
            {relatorio.meses.length} {rotuloUnidade} analisados
          </p>
        </div>

        <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.05] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-rose-400">
            <span>Variáveis + Cartão</span>
            <TrendingDown className="h-3.5 w-3.5" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-white">
            {brl(relatorio.totalGastosVariaveis + relatorio.totalFaturaCartao)}
          </p>
          <p className="mt-1 text-[11px] text-stone-400">
            Var {brl(relatorio.totalGastosVariaveis)} • Cartão {brl(relatorio.totalFaturaCartao)}
          </p>
        </div>

        <div
          className={cn(
            "rounded-xl border p-3.5",
            relatorio.saldoAcumulado >= 0
              ? "border-blue-500/25 bg-blue-500/[0.06]"
              : "border-rose-500/30 bg-rose-500/[0.08]"
          )}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-stone-300">
            <span>Resultado Líquido</span>
            {relatorio.saldoAcumulado >= 0 ? (
              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5 text-rose-400" />
            )}
          </div>
          <p
            className={cn(
              "mt-2 font-display text-xl font-bold",
              relatorio.saldoAcumulado >= 0 ? "text-emerald-400" : "text-rose-400"
            )}
          >
            {brl(relatorio.saldoAcumulado)}
          </p>
          <p className="mt-1 text-[11px] text-stone-400">
            Taxa de sobra: {relatorio.taxaPoupancaPct}%
          </p>
        </div>
      </div>

      {/* Gráfico de Evolução */}
      <div className="rounded-xl border border-white/[0.06] bg-[#121214] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <span className="text-xs font-semibold text-stone-300">
            Evolução {granularidade === "semanal" ? "Semanal" : granularidade === "anual" ? "Anual" : "Mensal"} ({relatorio.meses.length} {rotuloUnidade})
          </span>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Receitas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Fixas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Variáveis + Cartão
            </span>
          </div>
        </div>

        <div className="relative h-48 w-full overflow-x-auto">
          <div className="flex items-end justify-between gap-1.5 h-full min-w-[360px] px-1 pb-6 relative">
            {relatorio.meses.map((item, idx) => {
              const hRec = (item.receitas / maxValorGrafico) * 100;
              const hFix = (item.gastosFixos / maxValorGrafico) * 100;
              const varMaisCartao = item.gastosVariaveis + item.faturaCartao;
              const hVar = (varMaisCartao / maxValorGrafico) * 100;

              return (
                <div
                  key={item.chave}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className={cn(
                    "relative flex-1 flex flex-col items-center justify-end h-full rounded-lg px-0.5 transition-colors cursor-pointer",
                    hoverIdx === idx && "bg-white/[0.05]"
                  )}
                >
                  <div className="w-full flex items-end justify-center gap-0.5 h-full pt-2">
                    <div
                      title={`Receitas: ${brl(item.receitas)}`}
                      style={{ height: `${Math.min(100, Math.max(item.receitas > 0 ? 4 : 0, hRec))}%` }}
                      className="w-full max-w-[14px] bg-emerald-500 rounded-t-sm transition-all duration-300"
                    />
                    <div
                      title={`Fixas: ${brl(item.gastosFixos)}`}
                      style={{ height: `${Math.min(100, Math.max(item.gastosFixos > 0 ? 4 : 0, hFix))}%` }}
                      className="w-full max-w-[14px] bg-amber-500 rounded-t-sm transition-all duration-300"
                    />
                    <div
                      title={`Variáveis + Cartão: ${brl(varMaisCartao)}`}
                      style={{ height: `${Math.min(100, Math.max(varMaisCartao > 0 ? 4 : 0, hVar))}%` }}
                      className="w-full max-w-[14px] bg-rose-500 rounded-t-sm transition-all duration-300"
                    />
                  </div>
                  <span className="absolute -bottom-5 text-[10px] text-stone-400 whitespace-nowrap">
                    {item.rotulo}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Detalhe em hover */}
        {hoverIdx !== null && relatorio.meses[hoverIdx] && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#1a1a1d] px-3 py-2 text-xs">
            <span className="font-bold text-white">
              {relatorio.meses[hoverIdx].rotuloCompleto}
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span className="text-emerald-400">
                Receitas: {brl(relatorio.meses[hoverIdx].receitas)}
              </span>
              <span className="text-amber-400">
                Fixas: {brl(relatorio.meses[hoverIdx].gastosFixos)}
              </span>
              <span className="text-rose-400">
                Variáveis: {brl(relatorio.meses[hoverIdx].gastosVariaveis)}
              </span>
              {relatorio.meses[hoverIdx].faturaCartao > 0 && (
                <span className="text-orange-400">
                  Cartão: {brl(relatorio.meses[hoverIdx].faturaCartao)}
                </span>
              )}
              <span
                className={cn(
                  "font-bold",
                  relatorio.meses[hoverIdx].saldo >= 0 ? "text-emerald-300" : "text-rose-300"
                )}
              >
                Saldo: {brl(relatorio.meses[hoverIdx].saldo)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Tabela Detalhada */}
      <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
        <table className="w-full text-left text-xs">
          <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wider text-stone-400">
            <tr>
              <th className="px-3.5 py-2.5 font-semibold">{rotuloColunaPeriodo}</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Receitas</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Desp. Fixas</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Desp. Variáveis</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Cartão</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Total Despesas</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Saldo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] bg-[#121214]">
            {relatorio.meses.map((m) => (
              <tr key={m.chave} className="hover:bg-white/[0.02] transition-colors">
                <td className="px-3.5 py-2.5 font-medium text-white whitespace-nowrap">
                  {m.rotuloCompleto}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono text-emerald-400 whitespace-nowrap">
                  {brl(m.receitas)}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono text-amber-300 whitespace-nowrap">
                  {brl(m.gastosFixos)}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono text-rose-300 whitespace-nowrap">
                  {brl(m.gastosVariaveis)}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono text-orange-300 whitespace-nowrap">
                  {brl(m.faturaCartao)}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono text-stone-200 font-semibold whitespace-nowrap">
                  {brl(m.totalDespesas)}
                </td>
                <td
                  className={cn(
                    "px-3.5 py-2.5 text-right font-mono font-bold whitespace-nowrap",
                    m.saldo >= 0 ? "text-emerald-400" : "text-rose-400"
                  )}
                >
                  {brl(m.saldo)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-white/[0.04] font-bold text-white border-t border-white/10">
            <tr>
              <td className="px-3.5 py-2.5">TOTAL DO PERÍODO</td>
              <td className="px-3.5 py-2.5 text-right font-mono text-emerald-400">
                {brl(relatorio.totalReceitas)}
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono text-amber-300">
                {brl(relatorio.totalGastosFixos)}
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono text-rose-300">
                {brl(relatorio.totalGastosVariaveis)}
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono text-orange-300">
                {brl(relatorio.totalFaturaCartao)}
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono text-white">
                {brl(relatorio.totalDespesas)}
              </td>
              <td
                className={cn(
                  "px-3.5 py-2.5 text-right font-mono",
                  relatorio.saldoAcumulado >= 0 ? "text-emerald-400" : "text-rose-400"
                )}
              >
                {brl(relatorio.saldoAcumulado)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

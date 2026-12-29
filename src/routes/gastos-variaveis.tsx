import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useCallback } from "react";
import { AppShell } from "@/components/app/AppShell";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/mock-data";
import { usePeriodoAtivo, extrairAnoMes } from "@/lib/periodo";
import {
  ChevronDown,
  Plus,
  Calendar,
  Trash2,
  Edit2,
  X,
  Search,
  CheckCircle2,
  Clock,
  Building2,
  User,
  CreditCard as CreditCardIcon,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import {
  notificarAtualizacaoFinanceira,
  carregarCategoriasUsuario,
  type GastoVariavelItem,
  type CartaoItem,
} from "@/lib/financial-service";
import { toast } from "sonner";

export const Route = createFileRoute("/gastos-variaveis")({
  head: () => ({
    meta: [
      { title: "Gastos variáveis — Organiz.AI" },
      { name: "description", content: "Compras e despesas avulsas · Pessoal e Empresa." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: GastosVariaveis,
});

const CATEGORIAS_PADRAO_PESSOAL = [
  "Alimentação",
  "Transporte",
  "Moradia",
  "Lazer",
  "Saúde",
  "Educação",
  "Vestuário",
  "Serviços",
  "Outros",
];

const CATEGORIAS_PADRAO_EMPRESA = [
  "Insumos / Matéria-prima",
  "Combustível / Viagem",
  "Alimentação / Refeições",
  "Material de Escritório",
  "Software / Ferramentas",
  "Logística / Entregas",
  "Marketing / Anúncios",
  "Manutenção",
  "Serviços",
  "Outros",
];

function parseDataParaISO(dataStr: string): string {
  if (!dataStr) return new Date().toISOString().split("T")[0];
  const limpo = dataStr.trim();
  if (limpo.includes("/")) {
    const parts = limpo.split("/");
    if (parts.length === 3) {
      const d = parts[0].padStart(2, "0");
      const m = parts[1].padStart(2, "0");
      const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      return `${y}-${m}-${d}`;
    }
  }
  if (limpo.includes("-")) {
    const parts = limpo.split("-");
    if (parts.length === 3 && parts[0].length === 4) {
      return limpo;
    }
    if (parts.length === 3 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
  }
  return new Date().toISOString().split("T")[0];
}

function formatarDataExibicao(dataStr: string): string {
  if (!dataStr) return "";
  const limpo = dataStr.trim();
  if (limpo.includes("-")) {
    const parts = limpo.split("-");
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2].slice(0, 2)}/${parts[1]}/${parts[0]}`;
    }
  }
  return limpo;
}

function GastosVariaveis() {
  const { user, loading: authLoading } = useAuth();
  const periodo = usePeriodoAtivo();
  const [gastos, setGastos] = useState<GastoVariavelItem[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("organizai_cached_gastos_variaveis");
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [carregando, setCarregando] = useState(() => {
    if (typeof window !== "undefined") {
      return !localStorage.getItem("organizai_cached_gastos_variaveis");
    }
    return true;
  });
  const [filtroPeriodo, setFiltroPeriodo] = useState<"mes" | "ano" | "todos">("mes");

  // Modo da Conta: "pessoal" ou "empresa"
  const [tipoConta, setTipoConta] = useState<"pessoal" | "empresa">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("organizai_tipo_conta") as "pessoal" | "empresa") || "pessoal";
    }
    return "pessoal";
  });

  // Alterna o tipo de conta (sincroniza com AppShell e localStorage)
  const alternarTipoConta = (novo: "pessoal" | "empresa") => {
    setTipoConta(novo);
    if (typeof window !== "undefined") {
      localStorage.setItem("organizai_tipo_conta", novo);
      window.dispatchEvent(new CustomEvent("organizai_tipo_conta_sync", { detail: novo }));
    }
  };

  // Ouve alterações feitas pelo AppShell (toggle no topo da página)
  useEffect(() => {
    const handler = (e: any) => {
      if (e.detail) {
        setTipoConta(e.detail);
      } else if (typeof window !== "undefined") {
        const stored = localStorage.getItem("organizai_tipo_conta") as "pessoal" | "empresa";
        if (stored) setTipoConta(stored);
      }
    };
    window.addEventListener("organizai_tipo_conta_sync", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("organizai_tipo_conta_sync", handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  // Form states para NOVO Gasto
  const hoje = new Date().toLocaleDateString("pt-BR");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hoje);
  const [statusGasto, setStatusGasto] = useState<"Pago" | "Pendente">("Pago");
  const [categoria, setCategoria] = useState("Alimentação");
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [cartaoId, setCartaoId] = useState("");
  const [parcelasTotal, setParcelasTotal] = useState("1");

  // Modal de EDIÇÃO
  const [gastoEditando, setGastoEditando] = useState<GastoVariavelItem | null>(null);
  const [editDescricao, setEditDescricao] = useState("");
  const [editValor, setEditValor] = useState("");
  const [editData, setEditData] = useState("");
  const [editStatus, setEditStatus] = useState<"Pago" | "Pendente">("Pago");
  const [editCategoria, setEditCategoria] = useState("");
  const [editFormaPagamento, setEditFormaPagamento] = useState("PIX");
  const [editCartaoId, setEditCartaoId] = useState("");
  const [editParcelasTotal, setEditParcelasTotal] = useState("1");

  // Modal de confirmação de pagamento (ao mudar Pendente -> Pago na lista)
  const [gastoConfirmandoPagamento, setGastoConfirmandoPagamento] = useState<GastoVariavelItem | null>(null);
  const [formaPagamentoConfirmar, setFormaPagamentoConfirmar] = useState("PIX");
  const [cartaoConfirmarId, setCartaoConfirmarId] = useState("");
  const [parcelasConfirmar, setParcelasConfirmar] = useState("1");

  // Cartões de crédito do usuário
  const [cartoes, setCartoes] = useState<CartaoItem[]>([]);

  // Filtros na lista
  const [filtroStatus, setFiltroStatus] = useState<"todos" | "pendentes" | "pagos">("todos");
  const [busca, setBusca] = useState("");

  // Categorias separadas por Pessoal / Empresa
  const [categoriasPessoal, setCategoriasPessoal] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("organizai_cat_var_pessoal");
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {}
      }
    }
    return CATEGORIAS_PADRAO_PESSOAL;
  });

  const [categoriasEmpresa, setCategoriasEmpresa] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("organizai_cat_var_empresa");
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {}
      }
    }
    return CATEGORIAS_PADRAO_EMPRESA;
  });

  const categoriasAtuais = tipoConta === "pessoal" ? categoriasPessoal : categoriasEmpresa;

  // Carregar e sincronizar categorias em tempo real com /categorias
  const recarregarCategorias = useCallback(async () => {
    try {
      const [catsP, catsE] = await Promise.all([
        carregarCategoriasUsuario(user?.id, "pessoal", "despesa"),
        carregarCategoriasUsuario(user?.id, "empresa", "despesa"),
      ]);
      setCategoriasPessoal(catsP.map((c) => c.nome));
      setCategoriasEmpresa(catsE.map((c) => c.nome));
    } catch (err) {
      console.error("Erro ao sincronizar categorias em gastos-variaveis:", err);
    }
  }, [user?.id]);

  useEffect(() => {
    recarregarCategorias();
    const handler = () => recarregarCategorias();
    window.addEventListener("organizai_categorias_sync", handler);
    return () => window.removeEventListener("organizai_categorias_sync", handler);
  }, [recarregarCategorias]);

  // Carregar cartões de crédito do usuário no Supabase
  const recarregarCartoes = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data: cartData, error } = await supabase
        .from("cartoes_credito")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (!error && cartData) {
        setCartoes(
          cartData.map((c: any) => ({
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
          }))
        );
      }
    } catch (err) {
      console.error("Erro ao carregar cartões em gastos-variaveis:", err);
    }
  }, [user?.id]);

  useEffect(() => {
    recarregarCartoes();
    const handler = () => recarregarCartoes();
    window.addEventListener("organizai_finance_sync", handler);
    return () => window.removeEventListener("organizai_finance_sync", handler);
  }, [recarregarCartoes]);

  // Cartões disponíveis para o tipo de conta ativo (Pessoal / Empresa)
  const cartoesDisponiveis = useMemo(() => {
    return cartoes.filter((c) => (c.tipoConta || "pessoal") === tipoConta);
  }, [cartoes, tipoConta]);

  // Auto-seleciona o primeiro cartão disponível quando mudar ou quando não houver um selecionado
  useEffect(() => {
    if (cartoesDisponiveis.length > 0) {
      if (!cartaoId || !cartoesDisponiveis.some((c) => c.id === cartaoId)) {
        setCartaoId(cartoesDisponiveis[0].id);
      }
    } else {
      setCartaoId("");
    }
  }, [cartoesDisponiveis, cartaoId]);

  // Mapa rápido de cartões por id
  const cartaoMap = useMemo(() => {
    return cartoes.reduce((acc, c) => {
      acc[c.id] = c;
      return acc;
    }, {} as Record<string, CartaoItem>);
  }, [cartoes]);

  // Ajusta categoria padrão ao trocar de conta
  useEffect(() => {
    if (tipoConta === "pessoal") {
      setCategoria(categoriasPessoal[0] || "Alimentação");
    } else {
      setCategoria(categoriasEmpresa[0] || "Insumos / Matéria-prima");
    }
  }, [tipoConta, categoriasPessoal, categoriasEmpresa]);

  // Carregar gastos variáveis do usuário no Supabase com proteção de timeout
  const carregarGastosVariaveis = useCallback(async () => {
    if (!user?.id) {
      if (!authLoading) setCarregando(false);
      return;
    }
    try {
      setCarregando(true);
      const queryPromise = supabase
        .from("gastos_variaveis")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
        setTimeout(() => resolve({ data: null, error: new Error("Timeout ao carregar") }), 6000)
      );

      const { data: varData, error } = await Promise.race([queryPromise, timeoutPromise]);

      if (!error && varData) {
        const mapeados = varData.map((v: any) => ({
          id: v.id,
          user_id: v.user_id,
          descricao: v.descricao || "Sem descrição",
          valor: Number(v.valor) || 0,
          data: v.data || hoje,
          status: v.status || "Pago",
          categoria: v.categoria || (v.tipo_conta === "empresa" ? "Serviços" : "Outros"),
          formaPagamento: v.forma_pagamento || "PIX",
          tipoConta: (v.tipo_conta as "pessoal" | "empresa") || "pessoal",
          cartaoId: v.cartao_id || undefined,
          parcelasTotal: v.parcelas_total || 1,
          compraCartaoId: v.compra_cartao_id || undefined,
          created_at: v.created_at,
        }));
        setGastos(mapeados);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("organizai_cached_gastos_variaveis", JSON.stringify(mapeados));
          } catch {}
        }
      }
    } catch (err) {
      console.error("Erro ao carregar gastos variáveis:", err);
    } finally {
      setCarregando(false);
    }
  }, [user?.id, authLoading, hoje]);

  useEffect(() => {
    carregarGastosVariaveis();
    const handler = () => carregarGastosVariaveis();
    window.addEventListener("organizai_finance_sync", handler);
    return () => window.removeEventListener("organizai_finance_sync", handler);
  }, [carregarGastosVariaveis]);

  // Gastos específicos do tipo de conta selecionado (Pessoal ou Empresa)
  const gastosFiltradosPorConta = useMemo(() => {
    return gastos.filter((g) => (g.tipoConta || "pessoal") === tipoConta);
  }, [gastos, tipoConta]);

  // Gastos filtrados pelo período ativo (Mês, Ano ou Todos)
  const gastosFiltradosPorPeriodo = useMemo(() => {
    return gastosFiltradosPorConta.filter((g) => {
      if (filtroPeriodo === "todos") return true;
      const { ano, mesIndex } = extrairAnoMes(g.data);
      if (filtroPeriodo === "ano") {
        return ano === periodo.ano;
      }
      if (filtroPeriodo === "mes") {
        return ano === periodo.ano && mesIndex === periodo.mesIndex;
      }
      return true;
    });
  }, [gastosFiltradosPorConta, filtroPeriodo, periodo.mesIndex, periodo.ano]);

  // Cálculos dos Top Cards baseados no período selecionado e tipo de conta ativo
  const totalMes = gastosFiltradosPorPeriodo.reduce((acc, curr) => acc + curr.valor, 0);
  const totalPagos = gastosFiltradosPorPeriodo.filter((g) => g.status === "Pago").length;

  // Categoria líder do período ativo
  const categoriaTotais = useMemo(() => {
    return gastosFiltradosPorPeriodo.reduce((acc, g) => {
      acc[g.categoria] = (acc[g.categoria] || 0) + g.valor;
      return acc;
    }, {} as Record<string, number>);
  }, [gastosFiltradosPorPeriodo]);

  const liderEntry = Object.entries(categoriaTotais).sort((a, b) => b[1] - a[1])[0];
  const categoriaLider = liderEntry ? { nome: liderEntry[0], total: liderEntry[1] } : null;

  // Lista visível com busca e filtro de status
  const listaVisivel = useMemo(() => {
    return gastosFiltradosPorPeriodo.filter((g) => {
      if (filtroStatus === "pagos" && g.status !== "Pago") return false;
      if (filtroStatus === "pendentes" && g.status !== "Pendente") return false;
      if (busca.trim()) {
        const termo = busca.toLowerCase();
        return (
          (g.descricao || "").toLowerCase().includes(termo) ||
          (g.categoria || "").toLowerCase().includes(termo) ||
          (g.formaPagamento || "").toLowerCase().includes(termo)
        );
      }
      return true;
    });
  }, [gastosFiltradosPorPeriodo, filtroStatus, busca]);

  // Criar Novo Gasto Variável
  const handleSalvarGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!descricao.trim()) {
      toast.error("Informe a descrição do gasto variável.");
      return;
    }

    const parsedValor = parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0;
    if (parsedValor <= 0) {
      toast.error("Informe um valor válido maior que zero.");
      return;
    }

    const usaCartao = statusGasto === "Pago" && formaPagamento === "Cartão de Crédito";
    const formaPagamentoFinal = statusGasto === "Pago" ? formaPagamento : "A definir";

    if (usaCartao) {
      if (cartoesDisponiveis.length === 0) {
        toast.error("Cadastre um cartão de crédito na aba Cartões de Crédito antes de vincular.");
        return;
      }
      if (!cartaoId) {
        toast.error("Selecione qual cartão foi utilizado nesta compra.");
        return;
      }
    }

    const parcelasNum = usaCartao ? Math.max(1, parseInt(parcelasTotal) || 1) : 1;
    const valorParcela = Number((parsedValor / parcelasNum).toFixed(2));
    const dataFinal = parseDataParaISO(data.trim() || hoje);

    const novoGastoTemp: GastoVariavelItem = {
      id: "temp-" + Date.now(),
      user_id: user?.id,
      descricao: descricao.trim(),
      valor: parsedValor,
      data: dataFinal,
      status: statusGasto,
      categoria,
      formaPagamento: formaPagamentoFinal,
      tipoConta,
      cartaoId: usaCartao ? cartaoId : undefined,
      parcelasTotal: parcelasNum,
    };

    setGastos((prev) => [novoGastoTemp, ...prev]);
    setDescricao("");
    setValor("");
    setParcelasTotal("1");

    try {
      if (user?.id) {
        let compraCartaoIdGerada: string | null = null;

        // Se for pago no cartão de crédito, insere primeiro em compras_cartao
        if (usaCartao && cartaoId) {
          const { data: compraInserida, error: errCompra } = await supabase
            .from("compras_cartao")
            .insert({
              user_id: user.id,
              cartao_id: cartaoId,
              descricao: novoGastoTemp.descricao,
              categoria: novoGastoTemp.categoria,
              valor: valorParcela,
              data: novoGastoTemp.data,
              parcela_atual: 1,
              parcelas_total: parcelasNum,
              tipo_conta: tipoConta,
              origem_tipo: "gasto_variavel",
            })
            .select()
            .single();

          if (!errCompra && compraInserida) {
            compraCartaoIdGerada = compraInserida.id;

            // Atualiza a fatura do cartão
            const cartaoAlvo = cartoes.find((c) => c.id === cartaoId);
            if (cartaoAlvo && !cartaoAlvo.id.startsWith("temp-")) {
              const novaFatura = Number(cartaoAlvo.faturaAtual) + valorParcela;
              await supabase
                .from("cartoes_credito")
                .update({ fatura_atual: novaFatura })
                .eq("id", cartaoId)
                .eq("user_id", user.id);
            }
          }
        }

        // Insere em gastos_variaveis
        const { data: inserted, error } = await supabase
          .from("gastos_variaveis")
          .insert({
            user_id: user.id,
            descricao: novoGastoTemp.descricao,
            valor: novoGastoTemp.valor,
            data: novoGastoTemp.data,
            status: novoGastoTemp.status,
            categoria: novoGastoTemp.categoria,
            forma_pagamento: novoGastoTemp.formaPagamento,
            tipo_conta: tipoConta,
            cartao_id: usaCartao ? cartaoId : null,
            parcelas_total: parcelasNum,
            compra_cartao_id: compraCartaoIdGerada,
          })
          .select()
          .single();

        if (!error && inserted) {
          // Se gerou compra, vincula o gasto_origem_id
          if (compraCartaoIdGerada) {
            await supabase
              .from("compras_cartao")
              .update({ gasto_origem_id: inserted.id })
              .eq("id", compraCartaoIdGerada);
          }

          setGastos((prev) =>
            prev.map((item) =>
              item.id === novoGastoTemp.id
                ? {
                    id: inserted.id,
                    user_id: inserted.user_id,
                    descricao: inserted.descricao,
                    valor: Number(inserted.valor) || 0,
                    data: inserted.data,
                    status: inserted.status || "Pago",
                    categoria: inserted.categoria,
                    formaPagamento: inserted.forma_pagamento,
                    tipoConta: (inserted.tipo_conta as "pessoal" | "empresa") || "pessoal",
                    cartaoId: inserted.cartao_id || undefined,
                    parcelasTotal: inserted.parcelas_total || 1,
                    compraCartaoId: inserted.compra_cartao_id || undefined,
                    created_at: inserted.created_at,
                  }
                : item
            )
          );
        }
      }
      notificarAtualizacaoFinanceira();
      if (formaPagamento === "Cartão de Crédito" && parcelasNum > 1) {
        toast.success(
          `Gasto lançado em ${parcelasNum}x de ${brl(valorParcela)} e vinculado ao cartão com sucesso!`
        );
      } else if (formaPagamento === "Cartão de Crédito") {
        toast.success(`Gasto no cartão lançado e vinculado à fatura com sucesso!`);
      } else {
        toast.success(
          `Gasto variável (${tipoConta === "empresa" ? "Empresa" : "Pessoal"}) lançado com sucesso!`
        );
      }
    } catch {
      toast.error("Erro ao salvar no banco de dados.");
    }
  };

  // Alternar Status (Pago / Pendente) — ao mudar Pendente -> Pago solicita forma de pagamento
  const alternarStatus = async (id: string) => {
    const itemAtual = gastos.find((g) => g.id === id);
    if (!itemAtual) return;

    if (itemAtual.status === "Pendente") {
      setGastoConfirmandoPagamento(itemAtual);
      const formaInicial =
        itemAtual.formaPagamento && itemAtual.formaPagamento !== "A definir"
          ? itemAtual.formaPagamento
          : "PIX";
      setFormaPagamentoConfirmar(formaInicial);
      setCartaoConfirmarId(itemAtual.cartaoId || cartoesDisponiveis[0]?.id || "");
      setParcelasConfirmar(String(itemAtual.parcelasTotal || 1));
      return;
    }

    const novoStatus: "Pago" | "Pendente" = "Pendente";

    setGastos((prev) =>
      prev.map((g) => (g.id === id ? { ...g, status: novoStatus } : g))
    );

    try {
      if (user?.id && !id.startsWith("temp-")) {
        await supabase
          .from("gastos_variaveis")
          .update({ status: novoStatus })
          .eq("id", id)
          .eq("user_id", user.id);
      }
      notificarAtualizacaoFinanceira();
      toast.success(`Gasto alterado para ${novoStatus}!`);
    } catch {
      toast.error("Erro ao atualizar status.");
    }
  };

  // Confirmar pagamento escolhendo a forma de pagamento
  const confirmarPagamentoGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gastoConfirmandoPagamento) return;
    const item = gastoConfirmandoPagamento;
    const usaCartao = formaPagamentoConfirmar === "Cartão de Crédito";

    if (usaCartao && !cartaoConfirmarId) {
      toast.error("Selecione o cartão utilizado para o pagamento.");
      return;
    }

    const parcelasNum = usaCartao ? Math.max(1, parseInt(parcelasConfirmar) || 1) : 1;
    const valorParcela = Number((item.valor / parcelasNum).toFixed(2));

    setGastos((prev) =>
      prev.map((g) =>
        g.id === item.id
          ? {
              ...g,
              status: "Pago",
              formaPagamento: formaPagamentoConfirmar,
              cartaoId: usaCartao ? cartaoConfirmarId : undefined,
              parcelasTotal: parcelasNum,
            }
          : g
      )
    );
    setGastoConfirmandoPagamento(null);

    try {
      if (user?.id && !item.id.startsWith("temp-")) {
        let compraIdFinal = item.compraCartaoId;
        if (usaCartao && cartaoConfirmarId && !compraIdFinal) {
          const { data: novaComp } = await supabase
            .from("compras_cartao")
            .insert({
              user_id: user.id,
              cartao_id: cartaoConfirmarId,
              descricao: item.descricao,
              categoria: item.categoria,
              valor: valorParcela,
              data: item.data,
              parcela_atual: 1,
              parcelas_total: parcelasNum,
              tipo_conta: tipoConta,
              gasto_origem_id: item.id,
              origem_tipo: "gasto_variavel",
            })
            .select()
            .single();
          if (novaComp) compraIdFinal = novaComp.id;
        }

        await supabase
          .from("gastos_variaveis")
          .update({
            status: "Pago",
            forma_pagamento: formaPagamentoConfirmar,
            cartao_id: usaCartao ? cartaoConfirmarId : null,
            parcelas_total: parcelasNum,
            compra_cartao_id: compraIdFinal || null,
          })
          .eq("id", item.id)
          .eq("user_id", user.id);
      }
      notificarAtualizacaoFinanceira();
      toast.success(`Gasto pago via ${formaPagamentoConfirmar}!`);
    } catch {
      toast.error("Erro ao confirmar pagamento.");
    }
  };

  // Abrir Modal de Edição
  const abrirEdicao = (g: GastoVariavelItem) => {
    setGastoEditando(g);
    setEditDescricao(g.descricao);
    setEditValor(g.valor.toFixed(2).replace(".", ","));
    setEditData(formatarDataExibicao(g.data));
    setEditStatus(g.status);
    setEditCategoria(g.categoria);
    setEditFormaPagamento(g.formaPagamento);
    setEditCartaoId(g.cartaoId || (cartoesDisponiveis[0]?.id || ""));
    setEditParcelasTotal(String(g.parcelasTotal || 1));
  };

  // Salvar Edição
  const handleSalvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gastoEditando) return;
    if (!editDescricao.trim()) {
      toast.error("Informe a descrição.");
      return;
    }

    const valNum = parseFloat(editValor.replace(/\./g, "").replace(",", ".")) || 0;
    if (valNum <= 0) {
      toast.error("Informe um valor válido.");
      return;
    }

    const editUsaCartao = editStatus === "Pago" && editFormaPagamento === "Cartão de Crédito";
    const editFormaFinal = editStatus === "Pago" ? editFormaPagamento : "A definir";

    if (editUsaCartao) {
      if (cartoesDisponiveis.length === 0) {
        toast.error("Cadastre um cartão de crédito primeiro.");
        return;
      }
      if (!editCartaoId) {
        toast.error("Selecione qual cartão foi utilizado.");
        return;
      }
    }

    const editParcelasNum = editUsaCartao ? Math.max(1, parseInt(editParcelasTotal) || 1) : 1;
    const editValorParcela = Number((valNum / editParcelasNum).toFixed(2));

    const atualizado: GastoVariavelItem = {
      ...gastoEditando,
      descricao: editDescricao.trim(),
      valor: valNum,
      data: parseDataParaISO(editData.trim() || hoje),
      status: editStatus,
      categoria: editCategoria,
      formaPagamento: editFormaFinal,
      cartaoId: editUsaCartao ? editCartaoId : undefined,
      parcelasTotal: editParcelasNum,
    };

    setGastos((prev) =>
      prev.map((g) => (g.id === gastoEditando.id ? atualizado : g))
    );
    setGastoEditando(null);

    try {
      if (user?.id && !gastoEditando.id.startsWith("temp-")) {
        let compraIdFinal = gastoEditando.compraCartaoId;

        // Se a forma agora é cartão de crédito e status é Pago
        if (editUsaCartao && editCartaoId) {
          if (compraIdFinal) {
            // Atualiza registro existente em compras_cartao
            await supabase
              .from("compras_cartao")
              .update({
                cartao_id: editCartaoId,
                descricao: atualizado.descricao,
                categoria: atualizado.categoria,
                valor: editValorParcela,
                data: atualizado.data,
                parcelas_total: editParcelasNum,
              })
              .eq("id", compraIdFinal)
              .eq("user_id", user.id);
          } else {
            // Cria novo registro em compras_cartao
            const { data: novaComp } = await supabase
              .from("compras_cartao")
              .insert({
                user_id: user.id,
                cartao_id: editCartaoId,
                descricao: atualizado.descricao,
                categoria: atualizado.categoria,
                valor: editValorParcela,
                data: atualizado.data,
                parcela_atual: 1,
                parcelas_total: editParcelasNum,
                tipo_conta: tipoConta,
                gasto_origem_id: gastoEditando.id,
                origem_tipo: "gasto_variavel",
              })
              .select()
              .single();

            if (novaComp) {
              compraIdFinal = novaComp.id;
            }
          }
        } else if (compraIdFinal) {
          // Mudou de Cartão de Crédito para outra forma (ex.: PIX) -> remove compra vinculada
          await supabase
            .from("compras_cartao")
            .delete()
            .eq("id", compraIdFinal)
            .eq("user_id", user.id);
          compraIdFinal = undefined;
        }

        await supabase
          .from("gastos_variaveis")
          .update({
            descricao: atualizado.descricao,
            valor: atualizado.valor,
            data: atualizado.data,
            status: atualizado.status,
            categoria: atualizado.categoria,
            forma_pagamento: atualizado.formaPagamento,
            cartao_id: editUsaCartao ? editCartaoId : null,
            parcelas_total: editParcelasNum,
            compra_cartao_id: compraIdFinal || null,
          })
          .eq("id", gastoEditando.id)
          .eq("user_id", user.id);

        // Recalcula fatura do cartão
        if (editCartaoId || gastoEditando.cartaoId) {
          const idsParaRecalcular = new Set([editCartaoId, gastoEditando.cartaoId].filter(Boolean));
          for (const cId of idsParaRecalcular) {
            const { data: compRest } = await supabase
              .from("compras_cartao")
              .select("valor")
              .eq("cartao_id", cId)
              .eq("user_id", user.id);
            const soma = (compRest || []).reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
            await supabase
              .from("cartoes_credito")
              .update({ fatura_atual: soma })
              .eq("id", cId)
              .eq("user_id", user.id);
          }
        }
      }
      notificarAtualizacaoFinanceira();
      toast.success("Gasto variável atualizado com sucesso!");
    } catch {
      toast.error("Erro ao atualizar no banco.");
    }
  };

  // Excluir Gasto
  const removerGasto = async (id: string) => {
    const itemAlvo = gastos.find((g) => g.id === id);
    setGastos((prev) => prev.filter((g) => g.id !== id));
    try {
      if (user?.id && !id.startsWith("temp-")) {
        await supabase.from("gastos_variaveis").delete().eq("id", id).eq("user_id", user.id);

        if (itemAlvo?.compraCartaoId) {
          await supabase
            .from("compras_cartao")
            .delete()
            .eq("id", itemAlvo.compraCartaoId)
            .eq("user_id", user.id);
        } else {
          await supabase
            .from("compras_cartao")
            .delete()
            .eq("gasto_origem_id", id)
            .eq("user_id", user.id);
        }

        // Recalcula fatura do cartão
        if (itemAlvo?.cartaoId) {
          const { data: compRestantes } = await supabase
            .from("compras_cartao")
            .select("valor")
            .eq("cartao_id", itemAlvo.cartaoId)
            .eq("user_id", user.id);
          const novaFatura = (compRestantes || []).reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
          await supabase
            .from("cartoes_credito")
            .update({ fatura_atual: novaFatura })
            .eq("id", itemAlvo.cartaoId)
            .eq("user_id", user.id);
        }
      }
      notificarAtualizacaoFinanceira();
      toast.info("Gasto variável removido.");
    } catch {
      toast.error("Erro ao remover gasto.");
    }
  };


  return (
    <AppShell>
      {/* Modal de Confirmação de Pagamento (Pendente -> Pago) */}
      {gastoConfirmandoPagamento && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-sm rounded-3xl border border-white/10 bg-[#161616] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Confirmar Pagamento</h3>
                <p className="text-[11px] text-stone-400 truncate max-w-[240px]">
                  {gastoConfirmandoPagamento.descricao}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGastoConfirmandoPagamento(null)}
                className="rounded-lg p-1 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={confirmarPagamentoGasto} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                  Forma de pagamento
                </label>
                <select
                  value={formaPagamentoConfirmar}
                  onChange={(e) => setFormaPagamentoConfirmar(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 text-xs text-white outline-none cursor-pointer"
                >
                  <option value="PIX">PIX</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Cartão de Débito">Cartão de Débito</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Boleto">Boleto</option>
                </select>
              </div>

              {formaPagamentoConfirmar === "Cartão de Crédito" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                      Qual cartão?
                    </label>
                    {cartoesDisponiveis.length === 0 ? (
                      <p className="text-[11px] text-amber-300">Sem cartão cadastrado.</p>
                    ) : (
                      <select
                        value={cartaoConfirmarId}
                        onChange={(e) => setCartaoConfirmarId(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3 py-2 text-xs text-white outline-none cursor-pointer"
                      >
                        {cartoesDisponiveis.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome} {c.ultimosDigitos ? `•••• ${c.ultimosDigitos}` : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                      Parcelas
                    </label>
                    <select
                      value={parcelasConfirmar}
                      onChange={(e) => setParcelasConfirmar(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3 py-2 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="1">1x à vista</option>
                      {Array.from({ length: 17 }, (_, i) => i + 2).map((n) => (
                        <option key={n} value={String(n)}>
                          {n}x
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setGastoConfirmandoPagamento(null)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-stone-400 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Confirmar Pago
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edição de Gasto Variável */}
      {gastoEditando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#161616] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-orange-500/15 text-[#F97316] flex items-center justify-center">
                  <Edit2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Editar Gasto Variável</h3>
                  <p className="text-[11px] text-stone-400">
                    {tipoConta === "empresa" ? "Conta Empresarial / PJ" : "Conta Pessoal"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setGastoEditando(null)}
                className="rounded-lg p-1 text-stone-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarEdicao} className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1 block">Descrição</label>
                <input
                  type="text"
                  value={editDescricao}
                  onChange={(e) => setEditDescricao(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1 block">Valor (R$)</label>
                  <input
                    type="text"
                    value={editValor}
                    onChange={(e) => setEditValor(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1 block">Data</label>
                  <input
                    type="text"
                    value={editData}
                    onChange={(e) => setEditData(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                  />
                </div>
              </div>

              <div className={editStatus === "Pago" ? "grid grid-cols-2 gap-3" : ""}>
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1 block">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "Pago" | "Pendente")}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="Pago">Pago</option>
                    <option value="Pendente">Pendente</option>
                  </select>
                </div>
                {editStatus === "Pago" && (
                  <div>
                    <label className="text-xs font-medium text-stone-300 mb-1 block">Forma Pagamento</label>
                    <select
                      value={editFormaPagamento === "A definir" ? "PIX" : editFormaPagamento}
                      onChange={(e) => setEditFormaPagamento(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3 py-2 text-xs text-white outline-none"
                    >
                      <option value="PIX">PIX</option>
                      <option value="Cartão de Crédito">Cartão de Crédito</option>
                      <option value="Cartão de Débito">Cartão de Débito</option>
                      <option value="Dinheiro">Dinheiro</option>
                      <option value="Boleto">Boleto</option>
                    </select>
                  </div>
                )}
              </div>

              {editStatus === "Pago" && editFormaPagamento === "Cartão de Crédito" && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-[#1c1c1c] border border-orange-500/20">
                  <div>
                    <label className="text-xs font-medium text-stone-300 mb-1 block">
                      Qual cartão? <span className="text-orange-400">*</span>
                    </label>
                    {cartoesDisponiveis.length === 0 ? (
                      <p className="text-[11px] text-amber-300">Sem cartão cadastrado</p>
                    ) : (
                      <select
                        value={editCartaoId}
                        onChange={(e) => setEditCartaoId(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                      >
                        {cartoesDisponiveis.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome} {c.ultimosDigitos ? `•••• ${c.ultimosDigitos}` : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-medium text-stone-300 mb-1 block">
                      Parcelas
                    </label>
                    <select
                      value={editParcelasTotal}
                      onChange={(e) => setEditParcelasTotal(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#242424] px-3 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                    >
                      <option value="1">1x à vista</option>
                      {Array.from({ length: 17 }, (_, i) => i + 2).map((n) => (
                        <option key={n} value={String(n)}>
                          {n}x
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-stone-300 mb-1 block">Categoria</label>
                <select
                  value={editCategoria}
                  onChange={(e) => setEditCategoria(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none"
                >
                  {categoriasAtuais.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setGastoEditando(null)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-stone-400 hover:text-white transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-[#F97316] to-[#EA580C] px-5 py-2 text-xs font-bold text-white shadow-md shadow-orange-950/40 hover:brightness-110 transition-all cursor-pointer"
                >
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1. Cabeçalho da Página com Toggle Pessoal / Empresa Integrado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.5)] bg-[#1e1e1e] border border-white/10">
            <img
              src="/icons/kpi/gastos@2x.png"
              alt="Gastos variáveis"
              className="h-full w-full object-cover select-none pointer-events-none"
            />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white leading-tight">
              Gastos variáveis
            </h1>
            <p className="text-xs text-stone-400 mt-0.5">
              Compras avulsas —{" "}
              <span className="font-semibold text-stone-200">
                {tipoConta === "pessoal" ? "Pessoal" : "Empresarial"}
              </span>
              .
            </p>
          </div>
        </div>
      </div>

      {/* 2. Top 3 Cards de Resumo (TOTAL DO MÊS, LANÇAMENTOS, CATEGORIA LÍDER) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 mt-6">
        {/* TOTAL DO MÊS */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider text-stone-400 uppercase">
            <span className="h-2 w-2 rounded-full bg-[#FF6B6B] shadow-[0_0_8px_rgba(255,107,107,0.6)]" />
            TOTAL DE {filtroPeriodo === "mes" ? periodo.mesTexto.toUpperCase() : filtroPeriodo === "ano" ? String(periodo.ano) : "TODOS"} ({tipoConta.toUpperCase()})
          </div>
          <span className="font-display text-2xl font-bold text-[#FF6B6B] mt-3 block leading-none font-mono">
            {brl(totalMes)}
          </span>
          <p className="text-xs text-stone-500 mt-2">
            {gastosFiltradosPorPeriodo.length === 0
              ? "Sem compras registradas neste período"
              : `${gastosFiltradosPorPeriodo.length} ${
                  gastosFiltradosPorPeriodo.length === 1 ? "compra registrada" : "compras registradas"
                }`}
          </p>
        </div>

        {/* LANÇAMENTOS */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider text-stone-400 uppercase">
            <span className="h-2 w-2 rounded-full bg-[#3b82f6] shadow-[0_0_8px_rgba(59,130,246,0.6)]" />
            LANÇAMENTOS ({tipoConta.toUpperCase()})
          </div>
          <span className="font-display text-2xl font-bold text-[#3b82f6] mt-3 block leading-none font-mono">
            {gastosFiltradosPorPeriodo.length}
          </span>
          {gastosFiltradosPorPeriodo.length > 0 && (
            <p className="text-xs text-stone-500 mt-2">
              {totalPagos} pagos • {gastosFiltradosPorPeriodo.length - totalPagos} pendentes
            </p>
          )}
        </div>

        {/* CATEGORIA LÍDER */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider text-stone-400 uppercase">
            <span className="h-2 w-2 rounded-full bg-[#c084fc] shadow-[0_0_8px_rgba(192,132,252,0.6)]" />
            CATEGORIA LÍDER ({tipoConta.toUpperCase()})
          </div>
          <div className="mt-3">
            {categoriaLider ? (
              <div>
                <span className="font-display text-xl font-bold text-[#c084fc] block leading-none truncate">
                  {categoriaLider.nome}
                </span>
                <p className="text-xs text-stone-400 mt-2 font-mono">
                  {brl(categoriaLider.total)}
                </p>
              </div>
            ) : (
              <div className="h-1 w-6 rounded-full bg-[#c084fc] mt-4" />
            )}
          </div>
        </div>
      </div>

      {/* 3. Grid Principal em 2 Colunas: Formulário na Esquerda e Painel na Direita */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] mt-4 items-start">
        {/* Coluna da Esquerda: NOVO GASTO VARIÁVEL */}
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
            <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 h-16 w-3/4 rounded-full bg-amber-500/10 blur-xl" />

            <div className="flex items-center justify-between mb-4">
              <span className="text-[11px] font-bold tracking-wider text-stone-400 uppercase block">
                NOVO GASTO VARIÁVEL
              </span>
              <span
                className={cn(
                  "px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                  tipoConta === "pessoal"
                    ? "bg-blue-500/10 border-blue-500/30 text-blue-400"
                    : "bg-purple-500/10 border-purple-500/30 text-purple-400"
                )}
              >
                {tipoConta}
              </span>
            </div>

            <form onSubmit={handleSalvarGasto} className="space-y-3.5">
              {/* Descrição */}
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                  Descrição
                </label>
                <input
                  type="text"
                  placeholder={
                    tipoConta === "pessoal"
                      ? "Ex.: Supermercado, Farmácia..."
                      : "Ex.: Fornecedor, Material escritório..."
                  }
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 text-xs text-white placeholder:text-stone-500 outline-none focus:border-orange-500/60 transition-colors"
                />
              </div>

              {/* Valor */}
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                  Valor
                </label>
                <div className="relative flex items-center rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 text-xs focus-within:border-orange-500/60 transition-colors">
                  <span className="text-stone-400 font-medium mr-1.5 select-none">R$</span>
                  <input
                    type="text"
                    placeholder="0,00"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    className="w-full bg-transparent text-white font-medium outline-none placeholder:text-stone-500"
                  />
                </div>
              </div>

              {/* Linha 2 Colunas: Data e Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Data
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={data}
                      onChange={(e) => setData(e.target.value)}
                      placeholder={hoje}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white placeholder:text-stone-500 outline-none focus:border-orange-500/60 transition-colors"
                    />
                    <Calendar className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Status
                  </label>
                  <div className="relative">
                    <select
                      value={statusGasto}
                      onChange={(e) => setStatusGasto(e.target.value as "Pago" | "Pendente")}
                      className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="Pago" className="bg-[#1e1e1e]">Pago</option>
                      <option value="Pendente" className="bg-[#1e1e1e]">Pendente</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  </div>
                </div>
              </div>

              {/* Categoria */}
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                  Categoria ({tipoConta === "pessoal" ? "Pessoal" : "Empresarial"})
                </label>
                <div className="relative">
                  <select
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer"
                  >
                    {categoriasAtuais.map((cat) => (
                      <option key={cat} value={cat} className="bg-[#1e1e1e]">
                        {cat}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                </div>
              </div>

              {/* Forma de pagamento — só aparece quando o status estiver como Pago */}
              {statusGasto === "Pago" && (
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Forma de pagamento
                  </label>
                  <div className="relative">
                    <select
                      value={formaPagamento}
                      onChange={(e) => setFormaPagamento(e.target.value)}
                      className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="PIX" className="bg-[#1e1e1e]">PIX</option>
                      <option value="Cartão de Crédito" className="bg-[#1e1e1e]">Cartão de Crédito</option>
                      <option value="Cartão de Débito" className="bg-[#1e1e1e]">Cartão de Débito</option>
                      <option value="Dinheiro" className="bg-[#1e1e1e]">Dinheiro</option>
                      <option value="Boleto" className="bg-[#1e1e1e]">Boleto</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  </div>
                </div>
              )}

              {/* Opções de Cartão e Parcelamento quando Pago via Cartão de Crédito */}
              {statusGasto === "Pago" && formaPagamento === "Cartão de Crédito" && (
                <div className="space-y-3 p-3.5 rounded-2xl bg-[#1a1a1a] border border-orange-500/20 animate-in fade-in duration-200">
                  {/* Seleção do Cartão */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-stone-300 block">
                        Qual cartão? <span className="text-orange-400">*</span>
                      </label>
                      <Link
                        to="/cartao-de-credito"
                        className="text-[10px] text-orange-400 hover:text-orange-300 transition-colors"
                      >
                        Gerenciar cartões →
                      </Link>
                    </div>
                    {cartoesDisponiveis.length === 0 ? (
                      <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-2.5 text-xs text-amber-300 flex items-start gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                        <div>
                          <span className="font-semibold block">Nenhum cartão cadastrado</span>
                          <span className="text-[11px] text-amber-200/80">
                            Cadastre um cartão em{" "}
                            <Link
                              to="/cartao-de-credito"
                              className="underline font-bold text-amber-200 hover:text-white"
                            >
                              Cartões de Crédito
                            </Link>{" "}
                            para vincular despesas.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="relative">
                        <select
                          value={cartaoId}
                          onChange={(e) => setCartaoId(e.target.value)}
                          className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#222222] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer focus:border-orange-500/60"
                        >
                          {cartoesDisponiveis.map((c) => (
                            <option key={c.id} value={c.id} className="bg-[#1e1e1e]">
                              {c.nome} {c.ultimosDigitos ? `•••• ${c.ultimosDigitos}` : ""}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                      </div>
                    )}
                  </div>

                  {/* Seleção de Parcelas (1x até 18x) */}
                  <div>
                    <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                      Número de parcelas
                    </label>
                    <div className="relative">
                      <select
                        value={parcelasTotal}
                        onChange={(e) => setParcelasTotal(e.target.value)}
                        className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#222222] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer focus:border-orange-500/60"
                      >
                        <option value="1" className="bg-[#1e1e1e]">
                          1x à vista {parseFloat(valor.replace(/\./g, "").replace(",", ".")) > 0 ? `(${brl(parseFloat(valor.replace(/\./g, "").replace(",", ".")))})` : ""}
                        </option>
                        {Array.from({ length: 17 }, (_, i) => i + 2).map((n) => {
                          const valNum = parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0;
                          return (
                            <option key={n} value={String(n)} className="bg-[#1e1e1e]">
                              {n}x {valNum > 0 ? `de ${brl(valNum / n)}` : ""}
                            </option>
                          );
                        })}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                    </div>
                  </div>

                  {/* Resumo do Parcelamento */}
                  {parseFloat(valor.replace(/\./g, "").replace(",", ".")) > 0 && (
                    <div className="rounded-xl border border-orange-500/20 bg-orange-500/10 px-3 py-2 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <CreditCardIcon className="h-3.5 w-3.5 text-[#F97316]" />
                        <span className="text-[11px] text-orange-200">
                          {Number(parcelasTotal) > 1
                            ? `${parcelasTotal}x de ${brl((parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0) / Number(parcelasTotal))}`
                            : "À vista no cartão"}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-white font-mono">
                        {brl(parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Botão + Lançar gasto */}
              <button
                type="submit"
                className="w-full rounded-2xl bg-gradient-to-r from-[#F97316] to-[#EA580C] hover:brightness-110 py-3 text-xs font-bold text-white shadow-lg shadow-orange-950/40 flex items-center justify-center gap-1.5 transition-all cursor-pointer mt-2"
              >
                <Plus className="h-4 w-4" /> Lançar gasto ({tipoConta})
              </button>
            </form>
          </div>


        </div>

        {/* Coluna da Direita: Gastos lançados */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 sm:p-6 shadow-sm min-h-[580px] flex flex-col justify-between">
          <div>
            {/* Cabeçalho da Lista + Filtros */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/[0.06] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Gastos lançados</h3>
                  <span
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border",
                      tipoConta === "pessoal"
                        ? "bg-blue-500/10 border-blue-500/30 text-blue-400"
                        : "bg-purple-500/10 border-purple-500/30 text-purple-400"
                    )}
                  >
                    {tipoConta}
                  </span>
                </div>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Toque no status pra alternar pago/pendente instantaneamente
                </p>
              </div>

              {/* Pílulas de Filtro de Período e Status */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Período */}
                <div className="flex items-center gap-1 bg-[#1e1e1e] p-1 rounded-xl border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setFiltroPeriodo("mes")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      filtroPeriodo === "mes"
                        ? "bg-[#F97316] text-white font-bold shadow-sm"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Mês ({periodo.mesTexto})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroPeriodo("ano")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      filtroPeriodo === "ano"
                        ? "bg-[#F97316] text-white font-bold shadow-sm"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Ano ({periodo.ano})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroPeriodo("todos")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      filtroPeriodo === "todos"
                        ? "bg-[#F97316] text-white font-bold shadow-sm"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Todos
                  </button>
                </div>

                {/* Status */}
                <div className="flex items-center gap-1.5 bg-[#1e1e1e] p-1 rounded-xl border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setFiltroStatus("todos")}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      filtroStatus === "todos"
                        ? "bg-white/10 text-white font-bold"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Todos ({gastosFiltradosPorPeriodo.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroStatus("pendentes")}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      filtroStatus === "pendentes"
                        ? "bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Pendentes
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroStatus("pagos")}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      filtroStatus === "pagos"
                        ? "bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Pagos
                  </button>
                </div>
              </div>
            </div>

            {/* Barra de busca rápida */}
            {gastosFiltradosPorConta.length > 0 && (
              <div className="mt-3 relative">
                <Search className="h-3.5 w-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrar por descrição, categoria ou forma de pagamento..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.06] bg-[#1c1c1c] pl-9 pr-4 py-2 text-xs text-white placeholder:text-stone-500 outline-none focus:border-orange-500/60"
                />
              </div>
            )}

            {/* Lista de gastos se houver itens */}
            {listaVisivel.length > 0 && (
              <div className="divide-y divide-white/[0.06] mt-3 max-h-[500px] overflow-y-auto pr-1">
                {listaVisivel.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between py-3.5 hover:bg-white/[0.02] px-2 rounded-xl transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Avatar Categoria */}
                      <div className="h-10 w-10 shrink-0 rounded-xl bg-orange-500/10 text-[#F97316] flex items-center justify-center font-bold text-xs shadow-sm border border-orange-500/20">
                        {g.categoria.slice(0, 2).toUpperCase()}
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white leading-tight truncate">
                          {g.descricao}
                        </p>
                        <p className="text-[11px] text-stone-400 mt-0.5 truncate flex items-center flex-wrap gap-1.5">
                          <span>{g.categoria}</span>
                          {g.status === "Pago" && g.formaPagamento && g.formaPagamento !== "A definir" && (
                            <>
                              <span>•</span>
                              {g.formaPagamento === "Cartão de Crédito" ? (
                                <span className="inline-flex items-center gap-1 text-orange-300 font-medium bg-orange-500/10 px-1.5 py-0.5 rounded-md border border-orange-500/20 text-[10px]">
                                  <CreditCardIcon className="h-3 w-3 text-[#F97316]" />
                                  {cartaoMap[g.cartaoId || ""]
                                    ? `${cartaoMap[g.cartaoId || ""].nome}${cartaoMap[g.cartaoId || ""].ultimosDigitos ? ` •••• ${cartaoMap[g.cartaoId || ""].ultimosDigitos}` : ""}`
                                    : "Cartão"}
                                  {(g.parcelasTotal || 1) > 1 ? ` (${g.parcelasTotal}x)` : " (à vista)"}
                                </span>
                              ) : (
                                <span>{g.formaPagamento}</span>
                              )}
                            </>
                          )}
                          <span>•</span>
                          <span>{formatarDataExibicao(g.data)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span className="font-display text-xs sm:text-sm font-bold text-[#FF6B6B] font-mono">
                        {brl(g.valor)}
                      </span>

                      {/* Botão de Alternar Status Pago / Pendente */}
                      <button
                        type="button"
                        onClick={() => alternarStatus(g.id)}
                        title="Toque para alternar entre Pago e Pendente"
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 shadow-sm",
                          g.status === "Pago"
                            ? "bg-emerald-950/50 border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/60"
                            : "bg-orange-950/50 border-orange-800/60 text-orange-300 hover:bg-orange-900/60"
                        )}
                      >
                        {g.status === "Pago" ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Clock className="h-3 w-3 text-orange-400" />
                        )}
                        <span>{g.status}</span>
                      </button>

                      {/* Botão Editar Gasto */}
                      <button
                        type="button"
                        onClick={() => abrirEdicao(g)}
                        title="Editar gasto variável"
                        className="rounded-lg p-1.5 text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>

                      {/* Botão Excluir Gasto */}
                      <button
                        type="button"
                        onClick={() => removerGasto(g.id)}
                        className="rounded-lg p-1.5 text-stone-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Excluir gasto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Estado Vazio */}
          {gastosFiltradosPorConta.length === 0 && (
            <div className="my-auto py-16 flex flex-col items-center justify-center text-center">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl overflow-hidden shadow-xl shadow-black/80 border border-white/[0.08] bg-[#1a1a1a]">
                <img
                  src="/empty-search-icon@2x.png"
                  alt="Nenhum gasto lançado"
                  className="h-full w-full object-cover select-none pointer-events-none"
                />
              </div>
              <h4 className="mt-4 text-sm font-bold text-white">
                Nenhum gasto lançado para {tipoConta === "pessoal" ? "Pessoal" : "Empresarial"}
              </h4>
              <p className="mt-1.5 text-xs text-stone-400 max-w-sm text-center leading-relaxed">
                {tipoConta === "pessoal"
                  ? "Registre a primeira compra pessoal ao lado — supermercado, farmácia, lazer, etc."
                  : "Registre a primeira despesa da empresa ao lado — fornecedor, matéria-prima, viagens, etc."}
              </p>
            </div>
          )}

          {/* Busca sem resultados */}
          {gastosFiltradosPorConta.length > 0 && listaVisivel.length === 0 && (
            <div className="my-auto py-12 text-center text-xs text-stone-400">
              Nenhum gasto variável encontrado com o filtro aplicado.
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

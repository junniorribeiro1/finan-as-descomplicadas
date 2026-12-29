import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useCallback } from "react";
import { AppShell } from "@/components/app/AppShell";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/mock-data";
import { usePeriodoAtivo, NOMES_MESES } from "@/lib/periodo";
import {
  ChevronDown,
  Plus,
  Trash2,
  Edit2,
  X,
  Search,
  Check,
  Building2,
  User,
  CheckCircle2,
  Clock,
  Power,
  CreditCard as CreditCardIcon,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import {
  notificarAtualizacaoFinanceira,
  carregarCategoriasUsuario,
  parseObservacaoGastoFixo,
  serializeObservacaoGastoFixo,
  obterValorGastoFixoNoMes,
  obterStatusGastoFixoNoMes,
  obterFormaPagamentoGastoFixoNoMes,
  obterCartaoIdGastoFixoNoMes,
  gastoFixoTemValorDefinidoNoMes,
  gastoFixoVigenteNoMes,
  chaveMesAno,
  type GastoFixoItem,
  type PagamentoMensalGastoFixo,
  type CartaoItem,
} from "@/lib/financial-service";
import { toast } from "sonner";

export const Route = createFileRoute("/gastos-fixos")({
  head: () => ({
    meta: [
      { title: "Gastos fixos — Organiz.AI" },
      { name: "description", content: "Contas recorrentes - Pessoal e Empresa." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: GastosFixos,
});

const CATEGORIAS_PADRAO_PESSOAL = [
  "Moradia",
  "Serviços",
  "Saúde",
  "Lazer",
  "Alimentação",
  "Transporte",
  "Educação",
  "Outros",
];

const CATEGORIAS_PADRAO_EMPRESA = [
  "Folha / Pró-labore",
  "Impostos / DAS",
  "Aluguel Comercial",
  "Sistemas / SaaS",
  "Contabilidade",
  "Marketing",
  "Fornecedores",
  "Serviços",
  "Outros",
];

function GastosFixos() {
  const { user, loading: authLoading } = useAuth();
  const periodo = usePeriodoAtivo();
  const [gastos, setGastos] = useState<GastoFixoItem[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("organizai_cached_gastos_fixos");
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [carregando, setCarregando] = useState(() => {
    if (typeof window !== "undefined") {
      return !localStorage.getItem("organizai_cached_gastos_fixos");
    }
    return true;
  });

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
  const [nome, setNome] = useState("");
  const [valor, setValor] = useState("");
  const [mesInicioNovo, setMesInicioNovo] = useState<number>(periodo.mesIndex);
  const [anoInicioNovo, setAnoInicioNovo] = useState<number>(periodo.ano);
  const [diaVenc, setDiaVenc] = useState("5");
  const [statusGasto, setStatusGasto] = useState<"Pendente" | "Pago">("Pendente");
  const [categoria, setCategoria] = useState("Moradia");
  const [formaPagamento, setFormaPagamento] = useState("Boleto");
  const [cartaoId, setCartaoId] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [valorVariavel, setValorVariavel] = useState(false);
  const [observacao, setObservacao] = useState("");

  // Sincroniza o mês/ano de início do formulário quando o período ativo muda
  useEffect(() => {
    setMesInicioNovo(periodo.mesIndex);
    setAnoInicioNovo(periodo.ano);
  }, [periodo.mesIndex, periodo.ano]);

  // Modal de EDIÇÃO
  const [gastoEditando, setGastoEditando] = useState<GastoFixoItem | null>(null);
  const [editNome, setEditNome] = useState("");
  const [editValor, setEditValor] = useState("");
  const [editDiaVenc, setEditDiaVenc] = useState("5");
  const [editStatus, setEditStatus] = useState<"Pendente" | "Pago">("Pendente");
  const [editCategoria, setEditCategoria] = useState("");
  const [editFormaPagamento, setEditFormaPagamento] = useState("Boleto");
  const [editCartaoId, setEditCartaoId] = useState("");
  const [editAtivo, setEditAtivo] = useState(true);
  const [editValorVariavel, setEditValorVariavel] = useState(false);
  const [editValorMesAtual, setEditValorMesAtual] = useState("");
  const [editValoresMensais, setEditValoresMensais] = useState<Record<string, number>>({});
  const [editObservacao, setEditObservacao] = useState("");

  // Edição inline rápida do valor mensal (para gastos fixos com valor variável)
  const [editandoValorRapidoId, setEditandoValorRapidoId] = useState<string | null>(null);
  const [valorRapidoInput, setValorRapidoInput] = useState("");

  // Modal de confirmação de pagamento (ao mudar Pendente -> Pago na lista)
  const [gastoConfirmandoPagamento, setGastoConfirmandoPagamento] = useState<GastoFixoItem | null>(null);
  const [formaPagamentoConfirmar, setFormaPagamentoConfirmar] = useState("PIX");
  const [cartaoConfirmarId, setCartaoConfirmarId] = useState("");

  // Cartões de crédito do usuário
  const [cartoes, setCartoes] = useState<CartaoItem[]>([]);

  // Filtros na lista
  const [filtroStatus, setFiltroStatus] = useState<"todos" | "pendentes" | "pagos">("todos");
  const [busca, setBusca] = useState("");

  // Categorias separadas por Pessoal / Empresa
  const [categoriasPessoal, setCategoriasPessoal] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("organizai_cat_pessoal");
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
      const stored = localStorage.getItem("organizai_cat_empresa");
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
  const recarregarCategorias = async () => {
    try {
      const [catsP, catsE] = await Promise.all([
        carregarCategoriasUsuario(user?.id, "pessoal", "despesa"),
        carregarCategoriasUsuario(user?.id, "empresa", "despesa"),
      ]);
      setCategoriasPessoal(catsP.map((c) => c.nome));
      setCategoriasEmpresa(catsE.map((c) => c.nome));
    } catch (err) {
      console.error("Erro ao sincronizar categorias em gastos-fixos:", err);
    }
  };

  useEffect(() => {
    recarregarCategorias();
    const handler = () => recarregarCategorias();
    window.addEventListener("organizai_categorias_sync", handler);
    return () => window.removeEventListener("organizai_categorias_sync", handler);
  }, [user?.id]);

  // Carregar cartões de crédito do usuário no Supabase
  const recarregarCartoes = async () => {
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
      console.error("Erro ao carregar cartões em gastos-fixos:", err);
    }
  };

  useEffect(() => {
    recarregarCartoes();
    const handler = () => recarregarCartoes();
    window.addEventListener("organizai_finance_sync", handler);
    return () => window.removeEventListener("organizai_finance_sync", handler);
  }, [user?.id]);

  // Cartões disponíveis para o tipo de conta ativo (Pessoal / Empresa)
  const cartoesDisponiveis = useMemo(() => {
    return cartoes.filter((c) => (c.tipoConta || "pessoal") === tipoConta);
  }, [cartoes, tipoConta]);

  // Auto-seleciona o primeiro cartão disponível quando mudar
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
      setCategoria(categoriasPessoal[0] || "Moradia");
    } else {
      setCategoria(categoriasEmpresa[0] || "Folha / Pró-labore");
    }
  }, [tipoConta, categoriasPessoal, categoriasEmpresa]);

  // Carregar gastos fixos do usuário no Supabase com proteção de timeout e sincronização
  const carregarGastosFixos = useCallback(async () => {
    if (!user?.id) {
      if (!authLoading) setCarregando(false);
      return;
    }
    try {
      setCarregando(true);
      const queryPromise = supabase
        .from("gastos_fixos")
        .select("*")
        .eq("user_id", user.id)
        .order("dia_venc", { ascending: true });

      const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
        setTimeout(() => resolve({ data: null, error: new Error("Timeout ao carregar") }), 6000)
      );

      const { data: fixData, error } = await Promise.race([queryPromise, timeoutPromise]);

      if (!error && fixData) {
        const mapeados: GastoFixoItem[] = fixData.map((f: any) => {
          const parsedObs = parseObservacaoGastoFixo(f.observacao);
          return {
            id: f.id,
            user_id: f.user_id,
            nome: f.nome || "Sem nome",
            valor: Number(f.valor) || 0,
            diaVenc: Number(f.dia_venc) || 5,
            status: f.status || "Pendente",
            categoria: f.categoria || (f.tipo_conta === "empresa" ? "Serviços" : "Moradia"),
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
        setGastos(mapeados);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("organizai_cached_gastos_fixos", JSON.stringify(mapeados));
          } catch {}
        }
      }
    } catch (err) {
      console.error("Erro ao carregar gastos fixos:", err);
    } finally {
      setCarregando(false);
    }
  }, [user?.id, authLoading]);

  useEffect(() => {
    carregarGastosFixos();
    const handler = () => carregarGastosFixos();
    window.addEventListener("organizai_finance_sync", handler);
    return () => window.removeEventListener("organizai_finance_sync", handler);
  }, [carregarGastosFixos]);

  // Gastos específicos do tipo de conta selecionado (Pessoal ou Empresa)
  const gastosFiltradosPorConta = useMemo(() => {
    return gastos.filter((g) => (g.tipoConta || "pessoal") === tipoConta);
  }, [gastos, tipoConta]);

  const chavePeriodoAtivo = chaveMesAno(periodo.ano, periodo.mesIndex);

  // Cálculos dos Top Cards baseados na conta ativa e somente nos gastos fixos vigentes no mês selecionado
  const gastosAtivosConta = gastosFiltradosPorConta.filter(
    (g) => g.ativo && gastoFixoVigenteNoMes(g, periodo.ano, periodo.mesIndex)
  );
  const totalMes = gastosAtivosConta.reduce(
    (acc, curr) => acc + obterValorGastoFixoNoMes(curr, periodo.ano, periodo.mesIndex),
    0
  );
  const totalPagos = gastosAtivosConta
    .filter((g) => obterStatusGastoFixoNoMes(g, periodo.ano, periodo.mesIndex) === "Pago")
    .reduce((acc, curr) => acc + obterValorGastoFixoNoMes(curr, periodo.ano, periodo.mesIndex), 0);
  const totalPendentes = Math.max(0, totalMes - totalPagos);
  const pctPago = totalMes > 0 ? Math.round((totalPagos / totalMes) * 100) : 0;
  const pctPendente = totalMes > 0 ? 100 - pctPago : 0;

  // Lista final visível aplicando busca segura e filtro de status (por mês)
  const listaVisivel = useMemo(() => {
    return gastosFiltradosPorConta.filter((g) => {
      const statusMes = obterStatusGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
      const formaMes = obterFormaPagamentoGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
      if (filtroStatus === "pagos" && statusMes !== "Pago") return false;
      if (filtroStatus === "pendentes" && statusMes !== "Pendente") return false;
      if (busca.trim()) {
        const termo = busca.toLowerCase();
        return (
          (g.nome || "").toLowerCase().includes(termo) ||
          (g.categoria || "").toLowerCase().includes(termo) ||
          (formaMes || "").toLowerCase().includes(termo)
        );
      }
      return true;
    });
  }, [gastosFiltradosPorConta, filtroStatus, busca, periodo.ano, periodo.mesIndex]);

  // Criar Novo Gasto Fixo
  const handleSalvarGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      toast.error("Informe o nome do gasto fixo.");
      return;
    }

    const parsedValor = parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0;
    if (parsedValor <= 0) {
      toast.error("Informe um valor válido maior que zero.");
      return;
    }

    if (statusGasto === "Pago" && formaPagamento === "Cartão de Crédito") {
      if (cartoesDisponiveis.length === 0) {
        toast.error("Cadastre um cartão de crédito na aba Cartões de Crédito antes de vincular.");
        return;
      }
      if (!cartaoId) {
        toast.error("Selecione qual cartão foi utilizado para este gasto fixo.");
        return;
      }
    }

    const formaPagamentoFinal = statusGasto === "Pago" ? formaPagamento : "A definir";
    const usaCartao = statusGasto === "Pago" && formaPagamento === "Cartão de Crédito";

    const diaParsed = Math.min(31, Math.max(1, parseInt(diaVenc) || 5));
    const chaveInicioNovo = chaveMesAno(anoInicioNovo, mesInicioNovo);
    const dataInicioISO = new Date(anoInicioNovo, mesInicioNovo, 1, 12, 0, 0).toISOString();
    const valoresMensaisIniciais: Record<string, number> = valorVariavel
      ? { [chaveInicioNovo]: parsedValor }
      : {};
    const pagamentosMensaisIniciais: Record<string, PagamentoMensalGastoFixo> =
      valorVariavel && statusGasto === "Pago"
        ? {
            [chaveInicioNovo]: {
              status: "Pago",
              formaPagamento: formaPagamentoFinal,
              ...(usaCartao && cartaoId ? { cartaoId } : {}),
            },
          }
        : {};
    const observacaoSerializada = serializeObservacaoGastoFixo(
      observacao.trim(),
      valorVariavel,
      valoresMensaisIniciais,
      pagamentosMensaisIniciais
    );
    const novoGastoTemp: GastoFixoItem = {
      id: "temp-" + Date.now(),
      user_id: user?.id,
      nome: nome.trim(),
      valor: parsedValor,
      diaVenc: diaParsed,
      status: valorVariavel ? "Pendente" : statusGasto,
      categoria,
      formaPagamento: valorVariavel ? "A definir" : formaPagamentoFinal,
      ativo,
      tipoConta,
      observacao: observacao.trim() || undefined,
      valorVariavel,
      valoresMensais: valoresMensaisIniciais,
      pagamentosMensais: pagamentosMensaisIniciais,
      cartaoId: usaCartao ? cartaoId : undefined,
      created_at: dataInicioISO,
    };

    setGastos((prev) => [...prev, novoGastoTemp].sort((a, b) => a.diaVenc - b.diaVenc));
    setNome("");
    setValor("");
    setValorVariavel(false);
    setObservacao("");

    try {
      if (user?.id) {
        let compraCartaoIdGerada: string | null = null;

        // Se for pago no cartão de crédito, insere em compras_cartao
        if (usaCartao && cartaoId) {
          const hojeISO = new Date().toISOString().split("T")[0];
          const { data: compraInserida, error: errCompra } = await supabase
            .from("compras_cartao")
            .insert({
              user_id: user.id,
              cartao_id: cartaoId,
              descricao: novoGastoTemp.nome,
              categoria: novoGastoTemp.categoria,
              valor: novoGastoTemp.valor,
              data: hojeISO,
              parcela_atual: 1,
              parcelas_total: 1,
              tipo_conta: tipoConta,
              origem_tipo: "gasto_fixo",
            })
            .select()
            .single();

          if (!errCompra && compraInserida) {
            compraCartaoIdGerada = compraInserida.id;

            // Atualiza a fatura do cartão
            const cartaoAlvo = cartoes.find((c) => c.id === cartaoId);
            if (cartaoAlvo && !cartaoAlvo.id.startsWith("temp-")) {
              const novaFatura = Number(cartaoAlvo.faturaAtual) + novoGastoTemp.valor;
              await supabase
                .from("cartoes_credito")
                .update({ fatura_atual: novaFatura })
                .eq("id", cartaoId)
                .eq("user_id", user.id);
            }
          }
        }

        const { data: inserted, error } = await supabase
          .from("gastos_fixos")
          .insert({
            user_id: user.id,
            nome: novoGastoTemp.nome,
            valor: novoGastoTemp.valor,
            dia_venc: novoGastoTemp.diaVenc,
            status: novoGastoTemp.status,
            categoria: novoGastoTemp.categoria,
            forma_pagamento: novoGastoTemp.formaPagamento,
            ativo: novoGastoTemp.ativo,
            tipo_conta: tipoConta,
            observacao: observacaoSerializada,
            cartao_id: usaCartao ? cartaoId : null,
            compra_cartao_id: compraCartaoIdGerada,
            created_at: dataInicioISO,
          })
          .select()
          .single();

        if (!error && inserted) {
          if (compraCartaoIdGerada) {
            await supabase
              .from("compras_cartao")
              .update({ gasto_origem_id: inserted.id })
              .eq("id", compraCartaoIdGerada);
          }

          const parsedIns = parseObservacaoGastoFixo(inserted.observacao);
          setGastos((prev) =>
            prev.map((item) =>
              item.id === novoGastoTemp.id
                ? {
                    id: inserted.id,
                    user_id: inserted.user_id,
                    nome: inserted.nome,
                    valor: Number(inserted.valor) || 0,
                    diaVenc: Number(inserted.dia_venc) || 5,
                    status: inserted.status || "Pendente",
                    categoria: inserted.categoria,
                    formaPagamento: inserted.forma_pagamento,
                    ativo: inserted.ativo ?? true,
                    tipoConta: (inserted.tipo_conta as "pessoal" | "empresa") || "pessoal",
                    observacao: parsedIns.observacaoLimpa || undefined,
                    valorVariavel: parsedIns.valorVariavel,
                    valoresMensais: parsedIns.valoresMensais,
                    pagamentosMensais: parsedIns.pagamentosMensais,
                    cartaoId: inserted.cartao_id || undefined,
                    compraCartaoId: inserted.compra_cartao_id || undefined,
                    created_at: inserted.created_at,
                  }
                : item
            )
          );
        }
      }
      notificarAtualizacaoFinanceira();
      if (formaPagamento === "Cartão de Crédito") {
        toast.success("Gasto fixo salvo e vinculado à fatura do cartão com sucesso!");
      } else {
        toast.success(
          `Gasto fixo (${tipoConta === "empresa" ? "Empresa" : "Pessoal"}) salvo com sucesso!`
        );
      }
    } catch {
      toast.error("Erro ao salvar no banco de dados.");
    }
  };

  // Salvar valor rápido exclusivamente para o mês selecionado (sem alterar outros meses)
  const salvarValorMensalRapido = async (g: GastoFixoItem) => {
    const parsed = parseFloat(valorRapidoInput.replace(/\./g, "").replace(",", "."));
    if (Number.isNaN(parsed) || parsed < 0) {
      toast.error("Informe um valor válido.");
      return;
    }

    const novosValoresMensais: Record<string, number> = {
      ...(g.valoresMensais || {}),
      [chavePeriodoAtivo]: parsed,
    };
    const obsSerializada = serializeObservacaoGastoFixo(
      g.observacao || "",
      true,
      novosValoresMensais,
      g.pagamentosMensais
    );

    setGastos((prev) =>
      prev.map((item) =>
        item.id === g.id
          ? { ...item, valorVariavel: true, valoresMensais: novosValoresMensais }
          : item
      )
    );
    setEditandoValorRapidoId(null);
    setValorRapidoInput("");

    try {
      if (user?.id && !g.id.startsWith("temp-")) {
        await supabase
          .from("gastos_fixos")
          .update({ observacao: obsSerializada })
          .eq("id", g.id)
          .eq("user_id", user.id);
      }
      notificarAtualizacaoFinanceira();
      toast.success(`Valor de ${periodo.rotuloExibicao} salvo: ${brl(parsed)}!`);
    } catch {
      toast.error("Erro ao salvar valor do mês.");
    }
  };

  // Alternar Status (Pago / Pendente) — ao mudar Pendente -> Pago solicita forma de pagamento
  // Para gastos com regra de valor variável, o pagamento vale EXCLUSIVAMENTE para o mês selecionado.
  const alternarStatus = async (id: string) => {
    const itemAtual = gastos.find((g) => g.id === id);
    if (!itemAtual) return;

    const statusAtualMes = obterStatusGastoFixoNoMes(itemAtual, periodo.ano, periodo.mesIndex);
    const formaAtualMes = obterFormaPagamentoGastoFixoNoMes(itemAtual, periodo.ano, periodo.mesIndex);
    const cartaoAtualMes = obterCartaoIdGastoFixoNoMes(itemAtual, periodo.ano, periodo.mesIndex);

    if (statusAtualMes === "Pendente") {
      setGastoConfirmandoPagamento(itemAtual);
      const formaInicial = formaAtualMes && formaAtualMes !== "A definir" ? formaAtualMes : "PIX";
      setFormaPagamentoConfirmar(formaInicial);
      setCartaoConfirmarId(cartaoAtualMes || cartoesDisponiveis[0]?.id || "");
      return;
    }

    const novoStatus: "Pendente" | "Pago" = "Pendente";

    if (itemAtual.valorVariavel) {
      const novosPagamentos: Record<string, PagamentoMensalGastoFixo> = {
        ...(itemAtual.pagamentosMensais || {}),
      };
      delete novosPagamentos[chavePeriodoAtivo];
      const obsSerializada = serializeObservacaoGastoFixo(
        itemAtual.observacao || "",
        true,
        itemAtual.valoresMensais,
        novosPagamentos
      );

      setGastos((prev) =>
        prev.map((g) => (g.id === id ? { ...g, pagamentosMensais: novosPagamentos } : g))
      );

      try {
        if (user?.id && !id.startsWith("temp-")) {
          await supabase
            .from("gastos_fixos")
            .update({ observacao: obsSerializada })
            .eq("id", id)
            .eq("user_id", user.id);
        }
        notificarAtualizacaoFinanceira();
        toast.success(`Conta marcada como Pendente em ${periodo.rotuloExibicao}!`);
      } catch {
        toast.error("Erro ao atualizar status.");
      }
      return;
    }

    setGastos((prev) =>
      prev.map((g) => (g.id === id ? { ...g, status: novoStatus } : g))
    );

    try {
      if (user?.id && !id.startsWith("temp-")) {
        await supabase
          .from("gastos_fixos")
          .update({ status: novoStatus })
          .eq("id", id)
          .eq("user_id", user.id);
      }
      notificarAtualizacaoFinanceira();
      toast.success(`Conta alterada para ${novoStatus}!`);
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

    const valorNoMes = obterValorGastoFixoNoMes(item, periodo.ano, periodo.mesIndex);

    // Se for despesa fixa com valor variável, registra o pagamento SOMENTE para o mês selecionado
    if (item.valorVariavel) {
      const novosPagamentos: Record<string, PagamentoMensalGastoFixo> = {
        ...(item.pagamentosMensais || {}),
        [chavePeriodoAtivo]: {
          status: "Pago",
          formaPagamento: formaPagamentoConfirmar,
          ...(usaCartao && cartaoConfirmarId ? { cartaoId: cartaoConfirmarId } : {}),
        },
      };
      const obsSerializada = serializeObservacaoGastoFixo(
        item.observacao || "",
        true,
        item.valoresMensais,
        novosPagamentos
      );

      setGastos((prev) =>
        prev.map((g) => (g.id === item.id ? { ...g, pagamentosMensais: novosPagamentos } : g))
      );
      setGastoConfirmandoPagamento(null);

      try {
        if (user?.id && !item.id.startsWith("temp-")) {
          if (usaCartao && cartaoConfirmarId && valorNoMes > 0) {
            const diaMes = String(Math.min(28, Math.max(1, item.diaVenc || 5))).padStart(2, "0");
            const dataCompraMes = `${periodo.ano}-${String(periodo.mesIndex + 1).padStart(2, "0")}-${diaMes}`;
            await supabase.from("compras_cartao").insert({
              user_id: user.id,
              cartao_id: cartaoConfirmarId,
              descricao: `${item.nome} (${periodo.mesTexto}/${periodo.ano})`,
              categoria: item.categoria,
              valor: valorNoMes,
              data: dataCompraMes,
              parcela_atual: 1,
              parcelas_total: 1,
              tipo_conta: tipoConta,
              gasto_origem_id: item.id,
              origem_tipo: "gasto_fixo",
            });
          }

          await supabase
            .from("gastos_fixos")
            .update({ observacao: obsSerializada })
            .eq("id", item.id)
            .eq("user_id", user.id);
        }
        notificarAtualizacaoFinanceira();
        toast.success(`Pago em ${periodo.rotuloExibicao} via ${formaPagamentoConfirmar}!`);
      } catch {
        toast.error("Erro ao confirmar pagamento.");
      }
      return;
    }

    setGastos((prev) =>
      prev.map((g) =>
        g.id === item.id
          ? {
              ...g,
              status: "Pago",
              formaPagamento: formaPagamentoConfirmar,
              cartaoId: usaCartao ? cartaoConfirmarId : undefined,
            }
          : g
      )
    );
    setGastoConfirmandoPagamento(null);

    try {
      if (user?.id && !item.id.startsWith("temp-")) {
        let compraIdFinal = item.compraCartaoId;
        if (usaCartao && cartaoConfirmarId && !compraIdFinal) {
          const hojeISO = new Date().toISOString().split("T")[0];
          const { data: novaComp } = await supabase
            .from("compras_cartao")
            .insert({
              user_id: user.id,
              cartao_id: cartaoConfirmarId,
              descricao: item.nome,
              categoria: item.categoria,
              valor: valorNoMes > 0 ? valorNoMes : item.valor,
              data: hojeISO,
              parcela_atual: 1,
              parcelas_total: 1,
              tipo_conta: tipoConta,
              gasto_origem_id: item.id,
              origem_tipo: "gasto_fixo",
            })
            .select()
            .single();
          if (novaComp) compraIdFinal = novaComp.id;
        }

        await supabase
          .from("gastos_fixos")
          .update({
            status: "Pago",
            forma_pagamento: formaPagamentoConfirmar,
            cartao_id: usaCartao ? cartaoConfirmarId : null,
            compra_cartao_id: compraIdFinal || null,
          })
          .eq("id", item.id)
          .eq("user_id", user.id);
      }
      notificarAtualizacaoFinanceira();
      toast.success(`Conta paga via ${formaPagamentoConfirmar}!`);
    } catch {
      toast.error("Erro ao confirmar pagamento.");
    }
  };

  // Alternar Ativo / Inativo na lista
  const alternarAtivoNaLista = async (id: string) => {
    const itemAtual = gastos.find((g) => g.id === id);
    if (!itemAtual) return;
    const novoAtivo = !itemAtual.ativo;

    setGastos((prev) =>
      prev.map((g) => (g.id === id ? { ...g, ativo: novoAtivo } : g))
    );

    try {
      if (user?.id && !id.startsWith("temp-")) {
        await supabase
          .from("gastos_fixos")
          .update({ ativo: novoAtivo })
          .eq("id", id)
          .eq("user_id", user.id);
      }
      notificarAtualizacaoFinanceira();
      toast.info(novoAtivo ? "Gasto fixo reativado." : "Gasto fixo pausado.");
    } catch {
      toast.error("Erro ao atualizar.");
    }
  };

  // Abrir Modal de Edição
  const abrirEdicao = (g: GastoFixoItem) => {
    setGastoEditando(g);
    setEditNome(g.nome);
    const ehVar = Boolean(g.valorVariavel) || Object.keys(g.valoresMensais || {}).length > 0;
    const valorDoMes = obterValorGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
    setEditValor(
      ehVar
        ? valorDoMes.toFixed(2).replace(".", ",")
        : g.valor.toFixed(2).replace(".", ",")
    );
    setEditDiaVenc(String(g.diaVenc));
    setEditStatus(obterStatusGastoFixoNoMes(g, periodo.ano, periodo.mesIndex));
    setEditCategoria(g.categoria);
    const formaMes = obterFormaPagamentoGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
    setEditFormaPagamento(formaMes && formaMes !== "A definir" ? formaMes : "PIX");
    setEditCartaoId(obterCartaoIdGastoFixoNoMes(g, periodo.ano, periodo.mesIndex) || (cartoesDisponiveis[0]?.id || ""));
    setEditAtivo(g.ativo);
    const mapaMensal = { ...(g.valoresMensais || {}) };
    setEditValoresMensais(mapaMensal);
    setEditValorVariavel(ehVar);
    setEditValorMesAtual(valorDoMes.toFixed(2).replace(".", ","));
    setEditObservacao(g.observacao || "");
  };

  // Salvar Edição
  const handleSalvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gastoEditando) return;
    if (!editNome.trim()) {
      toast.error("Informe o nome do gasto.");
      return;
    }

    const valNum = parseFloat(editValor.replace(/\./g, "").replace(",", "."));
    if (Number.isNaN(valNum) || valNum < 0 || (!editValorVariavel && valNum <= 0)) {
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

    const diaParsed = Math.min(31, Math.max(1, parseInt(editDiaVenc) || 5));
    const novosValoresMensais: Record<string, number> = { ...editValoresMensais };
    if (editValorVariavel) {
      novosValoresMensais[chavePeriodoAtivo] = valNum;
    }

    const ehVariavelFinal = editValorVariavel;
    const novosPagamentosMensais: Record<string, PagamentoMensalGastoFixo> = {
      ...(gastoEditando.pagamentosMensais || {}),
    };
    if (ehVariavelFinal) {
      if (editStatus === "Pago") {
        novosPagamentosMensais[chavePeriodoAtivo] = {
          status: "Pago",
          formaPagamento: editFormaFinal,
          ...(editUsaCartao && editCartaoId ? { cartaoId: editCartaoId } : {}),
        };
      } else {
        delete novosPagamentosMensais[chavePeriodoAtivo];
      }
    }

    const obsSerializada = serializeObservacaoGastoFixo(
      editObservacao.trim(),
      ehVariavelFinal,
      ehVariavelFinal ? novosValoresMensais : undefined,
      ehVariavelFinal ? novosPagamentosMensais : undefined
    );

    const atualizado: GastoFixoItem = {
      ...gastoEditando,
      nome: editNome.trim(),
      valor: ehVariavelFinal ? gastoEditando.valor : valNum,
      diaVenc: diaParsed,
      status: ehVariavelFinal ? "Pendente" : editStatus,
      categoria: editCategoria,
      formaPagamento: ehVariavelFinal ? "A definir" : editFormaFinal,
      cartaoId: !ehVariavelFinal && editUsaCartao ? editCartaoId : undefined,
      ativo: editAtivo,
      observacao: editObservacao.trim() || undefined,
      valorVariavel: ehVariavelFinal,
      valoresMensais: ehVariavelFinal ? novosValoresMensais : {},
      pagamentosMensais: ehVariavelFinal ? novosPagamentosMensais : {},
    };

    setGastos((prev) =>
      prev
        .map((g) => (g.id === gastoEditando.id ? atualizado : g))
        .sort((a, b) => a.diaVenc - b.diaVenc)
    );
    setGastoEditando(null);

    try {
      if (user?.id && !gastoEditando.id.startsWith("temp-")) {
        let compraIdFinal = gastoEditando.compraCartaoId;

        if (editUsaCartao && editCartaoId) {
          if (compraIdFinal) {
            await supabase
              .from("compras_cartao")
              .update({
                cartao_id: editCartaoId,
                descricao: atualizado.nome,
                categoria: atualizado.categoria,
                valor: atualizado.valor,
              })
              .eq("id", compraIdFinal)
              .eq("user_id", user.id);
          } else {
            const hojeISO = new Date().toISOString().split("T")[0];
            const { data: novaComp } = await supabase
              .from("compras_cartao")
              .insert({
                user_id: user.id,
                cartao_id: editCartaoId,
                descricao: atualizado.nome,
                categoria: atualizado.categoria,
                valor: atualizado.valor,
                data: hojeISO,
                parcela_atual: 1,
                parcelas_total: 1,
                tipo_conta: tipoConta,
                gasto_origem_id: gastoEditando.id,
                origem_tipo: "gasto_fixo",
              })
              .select()
              .single();

            if (novaComp) {
              compraIdFinal = novaComp.id;
            }
          }
        } else if (compraIdFinal) {
          await supabase
            .from("compras_cartao")
            .delete()
            .eq("id", compraIdFinal)
            .eq("user_id", user.id);
          compraIdFinal = undefined;
        }

        await supabase
          .from("gastos_fixos")
          .update({
            nome: atualizado.nome,
            valor: atualizado.valor,
            dia_venc: atualizado.diaVenc,
            status: atualizado.status,
            categoria: atualizado.categoria,
            forma_pagamento: atualizado.formaPagamento,
            ativo: atualizado.ativo,
            observacao: obsSerializada,
            cartao_id: editUsaCartao ? editCartaoId : null,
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
      toast.success("Gasto fixo atualizado com sucesso!");
    } catch {
      toast.error("Erro ao atualizar gasto no banco.");
    }
  };

  // Excluir Gasto
  const removerGasto = async (id: string) => {
    const itemAlvo = gastos.find((g) => g.id === id);
    setGastos((prev) => prev.filter((g) => g.id !== id));
    try {
      if (user?.id && !id.startsWith("temp-")) {
        await supabase.from("gastos_fixos").delete().eq("id", id).eq("user_id", user.id);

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

        if (itemAlvo?.cartaoId) {
          const { data: compRest } = await supabase
            .from("compras_cartao")
            .select("valor")
            .eq("cartao_id", itemAlvo.cartaoId)
            .eq("user_id", user.id);
          const soma = (compRest || []).reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
          await supabase
            .from("cartoes_credito")
            .update({ fatura_atual: soma })
            .eq("id", itemAlvo.cartaoId)
            .eq("user_id", user.id);
        }
      }
      notificarAtualizacaoFinanceira();
      toast.info("Gasto fixo removido.");
    } catch {
      toast.error("Erro ao excluir gasto fixo.");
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
                  {gastoConfirmandoPagamento.nome}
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
                  <option value="Boleto">Boleto</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Débito Automático">Débito Automático</option>
                  <option value="Dinheiro">Dinheiro</option>
                </select>
              </div>

              {formaPagamentoConfirmar === "Cartão de Crédito" && (
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Qual cartão?
                  </label>
                  {cartoesDisponiveis.length === 0 ? (
                    <p className="text-[11px] text-amber-300">Nenhum cartão cadastrado neste perfil.</p>
                  ) : (
                    <select
                      value={cartaoConfirmarId}
                      onChange={(e) => setCartaoConfirmarId(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 text-xs text-white outline-none cursor-pointer"
                    >
                      {cartoesDisponiveis.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome} {c.ultimosDigitos ? `•••• ${c.ultimosDigitos}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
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

      {/* Modal de Edição de Gasto Fixo */}
      {gastoEditando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#161616] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-orange-500/15 text-[#F97316] flex items-center justify-center">
                  <Edit2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Editar Gasto Fixo</h3>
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
                <label className="text-xs font-medium text-stone-300 mb-1 block">Nome</label>
                <input
                  type="text"
                  value={editNome}
                  onChange={(e) => setEditNome(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1 block">
                    {editValorVariavel ? `Valor em ${periodo.mesTexto} (R$)` : "Valor (R$)"}
                  </label>
                  <input
                    type="text"
                    value={editValor}
                    onChange={(e) => setEditValor(e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1 block">Dia vencimento</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={editDiaVenc}
                    onChange={(e) => setEditDiaVenc(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2 text-xs text-white outline-none focus:border-orange-500/60"
                  />
                </div>
              </div>

              <div className={editStatus === "Pago" ? "grid grid-cols-2 gap-3" : ""}>
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1 block">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "Pendente" | "Pago")}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="Pendente">Pendente</option>
                    <option value="Pago">Pago</option>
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
                      <option value="Boleto">Boleto</option>
                      <option value="Cartão de Crédito">Cartão de Crédito</option>
                      <option value="Débito Automático">Débito Automático</option>
                      <option value="PIX">PIX</option>
                      <option value="Dinheiro">Dinheiro</option>
                    </select>
                  </div>
                )}
              </div>

              {editStatus === "Pago" && editFormaPagamento === "Cartão de Crédito" && (
                <div className="p-3 rounded-2xl bg-[#1c1c1c] border border-orange-500/20">
                  <label className="text-xs font-medium text-stone-300 mb-1 block">
                    Qual cartão? <span className="text-orange-400">*</span>
                  </label>
                  {cartoesDisponiveis.length === 0 ? (
                    <p className="text-[11px] text-amber-300">Nenhum cartão cadastrado neste perfil</p>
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

              <div className="flex items-center justify-between py-1">
                <span className="text-xs text-stone-300">Gasto ativo no mês</span>
                <button
                  type="button"
                  onClick={() => setEditAtivo(!editAtivo)}
                  className={cn(
                    "relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer",
                    editAtivo ? "bg-[#F97316]" : "bg-stone-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 rounded-full bg-white transition-transform shadow-sm",
                      editAtivo ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>

              {/* Toggle simples: Valor variável entre meses */}
              <div className="flex items-center justify-between py-1">
                <div>
                  <span className="text-xs text-stone-300 block">Valor variável entre meses</span>
                  <span className="text-[10px] text-stone-500 block">
                    Próximos meses iniciam em R$ 0,00 para preenchimento mensal
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditValorVariavel(!editValorVariavel)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer",
                    editValorVariavel ? "bg-amber-500" : "bg-stone-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 rounded-full bg-white transition-transform shadow-sm",
                      editValorVariavel ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>

              <div>
                <label className="text-xs font-medium text-stone-300 mb-1 block">Observação</label>
                <textarea
                  value={editObservacao}
                  onChange={(e) => setEditObservacao(e.target.value)}
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] p-2.5 text-xs text-white outline-none resize-none min-h-[50px]"
                />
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
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.5)] bg-[#1e1e1e] border border-white/10">
            <img
              src="/icons/kpi/gastos@2x.png"
              alt="Gastos fixos"
              className="h-full w-full object-cover select-none pointer-events-none"
            />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white leading-tight">
              Gastos fixos
            </h1>
            <p className="text-xs text-stone-400 mt-0.5">
              Contas recorrentes —{" "}
              <span className="font-semibold text-stone-200">
                {tipoConta === "pessoal" ? "Pessoal" : "Empresarial"}
              </span>
              .
            </p>
          </div>
        </div>
      </div>

      {/* 2. Top 3 Cards de Resumo (TOTAL DO MÊS, PAGOS, PENDENTES) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 mt-6">
        {/* TOTAL DO MÊS */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-stone-400 uppercase">
            <span className="h-2 w-2 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]" />
            TOTAL DE {periodo.mesTexto.toUpperCase()} ({tipoConta.toUpperCase()})
          </div>
          <span className="font-display text-2xl font-bold text-white mt-3 block leading-none">
            {brl(totalMes)}
          </span>
          <p className="text-xs text-stone-400 mt-2">
            {gastosAtivosConta.length}{" "}
            {gastosAtivosConta.length === 1 ? "lançamento ativo" : "lançamentos ativos"}
          </p>
        </div>

        {/* PAGOS */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-stone-400 uppercase">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
            PAGOS ({periodo.mesTexto.toUpperCase()})
          </div>
          <span className="font-display text-2xl font-bold text-[#34d399] mt-3 block leading-none">
            {brl(totalPagos)}
          </span>
          <div className="mt-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950/40 border border-emerald-800/40 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {pctPago}% pago
            </span>
          </div>
        </div>

        {/* PENDENTES */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-stone-400 uppercase">
            <span className="h-2 w-2 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.6)]" />
            PENDENTES ({periodo.mesTexto.toUpperCase()})
          </div>
          <span className="font-display text-2xl font-bold text-[#fb923c] mt-3 block leading-none">
            {brl(totalPendentes)}
          </span>
          <div className="mt-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-950/40 border border-orange-800/40 px-2.5 py-0.5 text-[11px] font-medium text-orange-400">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
              {pctPendente}% em aberto
            </span>
          </div>
        </div>
      </div>

      {/* 3. Barra Horizontal: PAGO VS TOTAL DO MÊS */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-4 px-5 shadow-sm mt-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-stone-400 uppercase">
            PAGO VS TOTAL DE {periodo.mesTexto.toUpperCase()} ({tipoConta.toUpperCase()})
          </span>
          <span className="text-xs font-bold text-stone-200 font-mono">
            {brl(totalPagos)} / {brl(totalMes)}
          </span>
        </div>
        <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#F97316] transition-all duration-300"
            style={{ width: `${pctPago}%` }}
          />
        </div>
      </div>

      {/* 4. Grid Principal em 2 Colunas: Formulário na Esquerda e Lista na Direita */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] mt-4 items-start">
        {/* Coluna da Esquerda: Formulários */}
        <div className="space-y-3">
          {/* Card: NOVO GASTO FIXO */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#151515] p-5 shadow-sm">
            <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 h-16 w-3/4 rounded-full bg-amber-500/10 blur-xl" />

            <div className="flex items-center justify-between mb-4">
              <span className="text-[11px] font-bold tracking-wider text-stone-400 uppercase block">
                NOVO GASTO FIXO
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
              {/* Nome */}
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                  Nome
                </label>
                <input
                  type="text"
                  placeholder={
                    tipoConta === "pessoal" ? "Ex.: Aluguel, Internet..." : "Ex.: DAS, Pró-labore, Contador..."
                  }
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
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

              {/* Mês e Ano de início do custo fixo */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Mês
                  </label>
                  <div className="relative">
                    <select
                      value={mesInicioNovo}
                      onChange={(e) => setMesInicioNovo(Number(e.target.value))}
                      className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer"
                    >
                      {NOMES_MESES.map((m, idx) => (
                        <option key={m} value={idx} className="bg-[#1e1e1e]">
                          {m}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Ano
                  </label>
                  <div className="relative">
                    <select
                      value={anoInicioNovo}
                      onChange={(e) => setAnoInicioNovo(Number(e.target.value))}
                      className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer"
                    >
                      {[2024, 2025, 2026, 2027, 2028].map((y) => (
                        <option key={y} value={y} className="bg-[#1e1e1e]">
                          {y}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  </div>
                </div>
              </div>

              {/* Linha 2 Colunas: Dia venc. e Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Dia venc.
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={diaVenc}
                    onChange={(e) => setDiaVenc(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 text-xs text-white outline-none focus:border-orange-500/60 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                    Status
                  </label>
                  <div className="relative">
                    <select
                      value={statusGasto}
                      onChange={(e) => setStatusGasto(e.target.value as "Pendente" | "Pago")}
                      className="w-full appearance-none rounded-xl border border-white/[0.08] bg-[#1e1e1e] px-3.5 py-2.5 pr-8 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="Pendente" className="bg-[#1e1e1e]">Pendente</option>
                      <option value="Pago" className="bg-[#1e1e1e]">Pago</option>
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
                      <option value="Boleto" className="bg-[#1e1e1e]">Boleto</option>
                      <option value="Cartão de Crédito" className="bg-[#1e1e1e]">Cartão de Crédito</option>
                      <option value="Débito Automático" className="bg-[#1e1e1e]">Débito Automático</option>
                      <option value="PIX" className="bg-[#1e1e1e]">PIX</option>
                      <option value="Dinheiro" className="bg-[#1e1e1e]">Dinheiro</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  </div>
                </div>
              )}

              {/* Seleção de Cartão de Crédito */}
              {statusGasto === "Pago" && formaPagamento === "Cartão de Crédito" && (
                <div className="space-y-2 p-3.5 rounded-2xl bg-[#1a1a1a] border border-orange-500/20 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between mb-1">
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
                          para vincular gastos fixos.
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
              )}

              {/* Toggle Valor Variável entre Meses */}
              <div className="flex items-center justify-between py-1">
                <div>
                  <span className="text-xs font-semibold text-stone-200 block leading-tight">
                    Valor variável entre meses
                  </span>
                  <span className="text-[11px] text-stone-400 block">
                    Ex.: luz, água, gás — permite ajustar o valor final de cada mês
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setValorVariavel(!valorVariavel)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer",
                    valorVariavel ? "bg-amber-500" : "bg-stone-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 rounded-full bg-white transition-transform shadow-sm",
                      valorVariavel ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>

              {/* Toggle Ativo */}
              <div className="flex items-center justify-between py-1">
                <div>
                  <span className="text-xs font-semibold text-stone-200 block leading-tight">
                    Ativo
                  </span>
                  <span className="text-[11px] text-stone-400 block">
                    Aparece nos relatórios do mês
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAtivo(!ativo)}
                  className={cn(
                    "relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer",
                    ativo ? "bg-[#F97316]" : "bg-stone-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 rounded-full bg-white transition-transform shadow-sm",
                      ativo ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>

              {/* Observação */}
              <div>
                <label className="text-xs font-medium text-stone-300 mb-1.5 block">
                  Observação
                </label>
                <textarea
                  placeholder="Opcional"
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#1e1e1e] p-3 text-xs text-white placeholder:text-stone-500 outline-none resize-none min-h-[60px] focus:border-orange-500/60 transition-colors"
                />
              </div>

              {/* Botão Salvar Gasto Fixo */}
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-[#F97316] to-[#EA580C] hover:brightness-110 py-3 text-xs font-bold text-white shadow-lg shadow-orange-950/40 flex items-center justify-center gap-1.5 transition-all cursor-pointer mt-2"
              >
                <Plus className="h-3.5 w-3.5" /> Salvar gasto fixo ({tipoConta})
              </button>
            </form>
          </div>


        </div>

        {/* Coluna da Direita: Lista de Gastos Fixos */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#151515] p-5 sm:p-6 shadow-sm min-h-[580px] flex flex-col justify-between">
          <div>
            {/* Cabeçalho da Lista + Filtros */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/[0.06] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Lista de gastos fixos</h3>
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

              {/* Pílulas de Filtro de Status */}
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
                  Todos ({gastosFiltradosPorConta.length})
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

            {/* Barra de busca rápida */}
            {gastosFiltradosPorConta.length > 0 && (
              <div className="mt-3 relative">
                <Search className="h-3.5 w-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrar por nome, categoria ou pagamento..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.06] bg-[#1c1c1c] pl-9 pr-4 py-2 text-xs text-white placeholder:text-stone-500 outline-none focus:border-orange-500/60"
                />
              </div>
            )}

            {/* Lista com Itens */}
            {listaVisivel.length > 0 && (
              <div className="divide-y divide-white/[0.06] mt-3 max-h-[500px] overflow-y-auto pr-1">
                {listaVisivel.map((g) => {
                  const statusItemMes = obterStatusGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
                  const formaItemMes = obterFormaPagamentoGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
                  const cartaoItemMes = obterCartaoIdGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
                  return (
                  <div
                    key={g.id}
                    className={cn(
                      "flex items-center justify-between py-3.5 hover:bg-white/[0.02] px-2 rounded-xl transition-all",
                      !g.ativo && "opacity-50"
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Vencimento Badge */}
                      <div
                        title={`Vence todo dia ${g.diaVenc}`}
                        className={cn(
                          "h-10 w-10 shrink-0 rounded-xl flex flex-col items-center justify-center font-bold text-xs shadow-sm",
                          statusItemMes === "Pago"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : "bg-orange-500/10 text-[#F97316] border border-orange-500/20"
                        )}
                      >
                        <span className="text-[9px] text-stone-400 leading-none font-normal">Dia</span>
                        <span className="leading-tight">{g.diaVenc}</span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-bold text-white leading-tight truncate">
                            {g.nome}
                          </p>
                          {(g.valorVariavel || (g.valoresMensais && Object.keys(g.valoresMensais).length > 0)) && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300">
                              {g.valoresMensais && Object.prototype.hasOwnProperty.call(g.valoresMensais, chavePeriodoAtivo)
                                ? `Ajustado (${periodo.mesTexto})`
                                : "Valor variável"}
                            </span>
                          )}
                          {!g.ativo && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-stone-800 text-stone-400">
                              Pausado
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-400 mt-0.5 truncate flex items-center flex-wrap gap-1.5">
                          <span>Vence dia {g.diaVenc} de {periodo.mesTexto}</span>
                          <span>•</span>
                          <span>{g.categoria}</span>
                          {statusItemMes === "Pago" && formaItemMes && formaItemMes !== "A definir" && (
                            <>
                              <span>•</span>
                              {formaItemMes === "Cartão de Crédito" ? (
                                <span className="inline-flex items-center gap-1 text-orange-300 font-medium bg-orange-500/10 px-1.5 py-0.5 rounded-md border border-orange-500/20 text-[10px]">
                                  <CreditCardIcon className="h-3 w-3 text-[#F97316]" />
                                  {cartaoMap[cartaoItemMes || ""]
                                    ? `${cartaoMap[cartaoItemMes || ""].nome}${cartaoMap[cartaoItemMes || ""].ultimosDigitos ? ` •••• ${cartaoMap[cartaoItemMes || ""].ultimosDigitos}` : ""}`
                                    : "Cartão"}
                                </span>
                              ) : (
                                <span>{formaItemMes}</span>
                              )}
                            </>
                          )}
                          {g.observacao && (
                            <>
                              <span>—</span>
                              <span>{g.observacao}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      {editandoValorRapidoId === g.id ? (
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center rounded-lg border border-amber-500/50 bg-[#1e1e1e] px-2 py-1 text-xs">
                            <span className="text-stone-400 mr-1">R$</span>
                            <input
                              type="text"
                              autoFocus
                              value={valorRapidoInput}
                              onChange={(e) => setValorRapidoInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  salvarValorMensalRapido(g);
                                } else if (e.key === "Escape") {
                                  setEditandoValorRapidoId(null);
                                }
                              }}
                              placeholder="0,00"
                              className="w-20 bg-transparent text-white font-mono outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => salvarValorMensalRapido(g)}
                            className="rounded-lg bg-amber-500 hover:bg-amber-400 text-black p-1.5 cursor-pointer"
                            title={`Salvar valor de ${periodo.mesTexto}`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditandoValorRapidoId(null)}
                            className="rounded-lg bg-white/10 hover:bg-white/20 text-stone-300 p-1.5 cursor-pointer"
                            title="Cancelar"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : g.valorVariavel ? (
                        <button
                          type="button"
                          onClick={() => {
                            const vMes = obterValorGastoFixoNoMes(g, periodo.ano, periodo.mesIndex);
                            setEditandoValorRapidoId(g.id);
                            setValorRapidoInput(vMes > 0 ? vMes.toFixed(2).replace(".", ",") : "");
                          }}
                          title={`Clique para informar ou editar o valor de ${periodo.rotuloExibicao}`}
                          className="group/val text-right cursor-pointer"
                        >
                          <span
                            className={cn(
                              "font-display text-xs sm:text-sm font-bold font-mono block underline decoration-dotted underline-offset-4",
                              gastoFixoTemValorDefinidoNoMes(g, periodo.ano, periodo.mesIndex) &&
                                obterValorGastoFixoNoMes(g, periodo.ano, periodo.mesIndex) > 0
                                ? "text-amber-300 group-hover/val:text-amber-200"
                                : "text-stone-400 group-hover/val:text-amber-300"
                            )}
                          >
                            {brl(obterValorGastoFixoNoMes(g, periodo.ano, periodo.mesIndex))}
                          </span>
                        </button>
                      ) : (
                        <div className="text-right">
                          <span className="font-display text-xs sm:text-sm font-bold text-white font-mono block">
                            {brl(obterValorGastoFixoNoMes(g, periodo.ano, periodo.mesIndex))}
                          </span>
                        </div>
                      )}

                      {/* Botão de Alternar Status Pago / Pendente */}
                      <button
                        type="button"
                        onClick={() => alternarStatus(g.id)}
                        title="Toque para alternar entre Pago e Pendente"
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 shadow-sm",
                          statusItemMes === "Pago"
                            ? "bg-emerald-950/50 border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/60"
                            : "bg-orange-950/50 border-orange-800/60 text-orange-300 hover:bg-orange-900/60"
                        )}
                      >
                        {statusItemMes === "Pago" ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Clock className="h-3 w-3 text-orange-400" />
                        )}
                        <span>{statusItemMes}</span>
                      </button>

                      {/* Botão Editar Gasto */}
                      <button
                        type="button"
                        onClick={() => abrirEdicao(g)}
                        title="Editar gasto fixo"
                        className="rounded-lg p-1.5 text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>

                      {/* Botão Excluir Gasto */}
                      <button
                        type="button"
                        onClick={() => removerGasto(g.id)}
                        title="Excluir gasto fixo"
                        className="rounded-lg p-1.5 text-stone-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Estado Vazio */}
          {gastosFiltradosPorConta.length === 0 && (
            <div className="my-auto py-16 flex flex-col items-center justify-center text-center">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl overflow-hidden shadow-xl shadow-black/80 border border-white/[0.08] bg-[#1a1a1a]">
                <img
                  src="/cofrinho-icon.png"
                  alt="Nenhum gasto fixo"
                  className="h-full w-full object-cover select-none pointer-events-none"
                />
              </div>
              <h4 className="mt-4 text-sm font-bold text-white">
                Nenhum gasto fixo para {tipoConta === "pessoal" ? "Pessoal" : "Empresarial"}
              </h4>
              <p className="mt-1.5 text-xs text-stone-400 max-w-sm text-center leading-relaxed">
                {tipoConta === "pessoal"
                  ? "Cadastre o primeiro no formulário ao lado — aluguel, internet, luz, streaming, etc."
                  : "Cadastre as contas recorrentes da sua empresa — Pró-labore, DAS, Contador, Sistemas, etc."}
              </p>
            </div>
          )}

          {/* Busca sem resultados */}
          {gastosFiltradosPorConta.length > 0 && listaVisivel.length === 0 && (
            <div className="my-auto py-12 text-center text-xs text-stone-400">
              Nenhum gasto fixo encontrado com o filtro aplicado.
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

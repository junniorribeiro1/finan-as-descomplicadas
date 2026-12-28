import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth, type UserProfile } from "@/lib/auth-context";
import {
  ShieldCheck,
  Users,
  UserCheck,
  UserX,
  Clock,
  Search,
  ArrowLeft,
  ChevronRight,
  TrendingUp,
  DollarSign,
  PiggyBank,
  CreditCard,
  Receipt,
  ShoppingBag,
  FileText,
  Save,
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogOut,
  RefreshCw,
  Eye,
  Phone,
  X,
  Filter,
  Trophy,
  Award,
  Sparkles,
  RotateCcw,
  Lock,
  Building2,
  Layers,
  User,
  Gift,
  Calendar,
  CalendarPlus,
  ShieldAlert,
  Scale,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { brl } from "@/lib/mock-data";
import { PATENTES, EscudoPatente, getPatentePorNivel } from "@/lib/patentes";
import { cn } from "@/lib/utils";
import {
  getPlanByCode,
  normalizeAccountType,
  getAccountTypeLabel,
  calculatePlanExpiration,
  type CanonicalPlanCode,
} from "@/lib/plans";
import { RelatorioEvolucaoMensal } from "@/components/app/RelatorioEvolucaoMensal";
import {
  parseObservacaoGastoFixo,
  type RecebimentoItem,
  type GastoFixoItem,
  type GastoVariavelItem,
  type CompraCartaoItem,
  type CartaoItem,
} from "@/lib/financial-service";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Painel Administrativo — Organiz.AI" },
      {
        name: "description",
        content: "Gestão de alunos, autorizações, bloqueios e relatórios da mentoria.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

interface AlunoFinanceiro {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role: "user" | "admin";
  status: "ativo" | "pendente" | "bloqueado";
  plan?: string;
  account_type?: string;
  created_at: string;
  last_active_at?: string;
  mentor_notes?: string | null;
  patente_nivel?: number | null;
  patente_atualizada_em?: string | null;
  conquistas_desbloqueadas?: string[] | null;
  access_expires_at?: string | null;
  bonus_days_added?: number | null;
  plan_renovado?: boolean | null;
  // Métricas do Raio-X
  saldo_total: number;
  total_receitas: number;
  total_gastos_fixos: number;
  total_gastos_variaveis: number;
  total_investido: number;
  total_cofrinhos: number;
  cartao_fatura_atual: number;
  reserva_emergencia_atual: number;
  reserva_emergencia_meta: number;
}


function AdminPage() {
  const { user, session, isAdmin, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();

  const [alunos, setAlunos] = useState<AlunoFinanceiro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<
    "todos" | "ativo" | "com_bonus" | "expirado" | "pendente" | "bloqueado"
  >("todos");

  // Estado do Modal de Raio-X Financeiro
  const [alunoSelecionado, setAlunoSelecionado] = useState<AlunoFinanceiro | null>(null);
  const [carregandoEvolucaoAluno, setCarregandoEvolucaoAluno] = useState(false);
  const [dadosEvolucaoAluno, setDadosEvolucaoAluno] = useState<{
    recebimentos: RecebimentoItem[];
    gastosFixos: GastoFixoItem[];
    gastosVariaveis: GastoVariavelItem[];
    comprasCartao: CompraCartaoItem[];
    cartoes: CartaoItem[];
  }>({
    recebimentos: [],
    gastosFixos: [],
    gastosVariaveis: [],
    comprasCartao: [],
    cartoes: [],
  });

  // Carrega histórico detalhado do aluno selecionado para o Relatório de Evolução Mensal
  useEffect(() => {
    const alunoId = alunoSelecionado?.id;
    if (!alunoId || alunoId.startsWith("exemplo-")) {
      setDadosEvolucaoAluno({
        recebimentos: [],
        gastosFixos: [],
        gastosVariaveis: [],
        comprasCartao: [],
        cartoes: [],
      });
      return;
    }

    let cancelado = false;
    setCarregandoEvolucaoAluno(true);

    Promise.all([
      supabase.from("recebimentos").select("*").eq("user_id", alunoId),
      supabase.from("gastos_fixos").select("*").eq("user_id", alunoId),
      supabase.from("gastos_variaveis").select("*").eq("user_id", alunoId),
      supabase.from("compras_cartao").select("*").eq("user_id", alunoId),
      supabase.from("cartoes_credito").select("*").eq("user_id", alunoId),
    ])
      .then(([recRes, fixRes, varRes, compRes, cartRes]) => {
        if (cancelado) return;
        const recebimentos: RecebimentoItem[] = (recRes.data || []).map((r: any) => ({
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
        const gastosFixos: GastoFixoItem[] = (fixRes.data || []).map((f: any) => {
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
            cartaoId: f.cartao_id || undefined,
            compraCartaoId: f.compra_cartao_id || undefined,
            created_at: f.created_at,
          };
        });
        const gastosVariaveis: GastoVariavelItem[] = (varRes.data || []).map((v: any) => ({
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
        const comprasCartao: CompraCartaoItem[] = (compRes.data || []).map((cp: any) => ({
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
        const cartoes: CartaoItem[] = (cartRes.data || []).map((c: any) => ({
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
        setDadosEvolucaoAluno({
          recebimentos,
          gastosFixos,
          gastosVariaveis,
          comprasCartao,
          cartoes,
        });
      })
      .catch((err) => {
        console.error("Erro ao carregar evolução mensal do aluno:", err);
      })
      .finally(() => {
        if (!cancelado) setCarregandoEvolucaoAluno(false);
      });

    return () => {
      cancelado = true;
    };
  }, [alunoSelecionado?.id]);
  // Estado do Modal Dedicado de Gestão e Liberação de Patentes
  const [alunoGerenciandoPatente, setAlunoGerenciandoPatente] = useState<AlunoFinanceiro | null>(null);
  // Estado do Modal Dedicado de Gestão de Dias Gratuitos / Bônus
  const [alunoGerenciandoBonus, setAlunoGerenciandoBonus] = useState<AlunoFinanceiro | null>(null);
  const [diasBonusInput, setDiasBonusInput] = useState<number>(7);
  const [modoCalculoBonus, setModoCalculoBonus] = useState<"estender" | "hoje">("estender");
  const [marcarRenovado, setMarcarRenovado] = useState<boolean>(false);
  const [salvandoBonus, setSalvandoBonus] = useState<boolean>(false);

  const [notasEdicao, setNotasEdicao] = useState("");
  const [salvandoNotas, setSalvandoNotas] = useState(false);

  // Gestão de Direitos Autorais (Notice & Takedown)
  const [secaoAtiva, setSecaoAtiva] = useState<"alunos" | "copyright">("alunos");
  const [denunciasCopyright, setDenunciasCopyright] = useState<any[]>([]);
  const [carregandoDenuncias, setCarregandoDenuncias] = useState(false);

  const carregarDenunciasCopyright = async () => {
    setCarregandoDenuncias(true);
    try {
      const { data, error } = await supabase
        .from("copyright_reports")
        .select("*")
        .order("created_at", { ascending: false });
      if (!error && data) {
        setDenunciasCopyright(data);
      }
    } catch (err) {
      console.warn("Erro ao carregar denúncias de copyright:", err);
    } finally {
      setCarregandoDenuncias(false);
    }
  };

  const atualizarStatusDenuncia = async (
    id: string,
    novoStatus: "em_analise" | "removido" | "rejeitado",
    actionDesc?: string
  ) => {
    try {
      const { error } = await supabase
        .from("copyright_reports")
        .update({
          status: novoStatus,
          action_taken: actionDesc || `Ação executada: ${novoStatus}`,
          resolved_at: novoStatus === "removido" || novoStatus === "rejeitado" ? new Date().toISOString() : null,
        })
        .eq("id", id);

      if (error) throw error;
      toast.success(`Notificação atualizada para ${novoStatus.toUpperCase()}`);
      carregarDenunciasCopyright();
    } catch (err: any) {
      toast.error("Erro ao atualizar notificação: " + err.message);
    }
  };

  useEffect(() => {
    carregarDenunciasCopyright();
  }, []);

  // Redireciona se não for admin
  useEffect(() => {
    if (!authLoading) {
      if (!session) {
        navigate({ to: "/login", search: { redirect: "/admin" } });
      }
    }
  }, [authLoading, session, navigate]);

  // Carrega lista de alunos do Supabase calculando métricas vivas em tempo real
  const carregarAlunos = async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      // 1. Busca perfis, resumos e dados vivos de todas as tabelas em paralelo
      const [
        { data: profiles, error: pError },
        { data: summaries },
        { data: recData },
        { data: fixData },
        { data: varData },
        { data: invData },
        { data: cofData },
        { data: carData },
      ] = await Promise.all([
        supabase.from("profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("user_financial_summaries").select("*"),
        supabase.from("recebimentos").select("user_id, valor"),
        supabase.from("gastos_fixos").select("user_id, valor, ativo"),
        supabase.from("gastos_variaveis").select("user_id, valor"),
        supabase.from("investimentos").select("user_id, saldo_atual, valor_aplicado"),
        supabase.from("cofrinhos").select("user_id, valor_atual"),
        supabase.from("cartoes_credito").select("user_id, fatura_atual"),
      ]);

      if (pError) throw pError;

      // Mapas de agregação viva por usuário
      const receitasMap = new Map<string, number>();
      (recData || []).forEach((r: any) => {
        const val = Number(r.valor) || 0;
        receitasMap.set(r.user_id, (receitasMap.get(r.user_id) || 0) + val);
      });

      const gastosFixosMap = new Map<string, number>();
      (fixData || []).forEach((f: any) => {
        if (f.ativo === false) return;
        const val = Number(f.valor) || 0;
        gastosFixosMap.set(f.user_id, (gastosFixosMap.get(f.user_id) || 0) + val);
      });

      const gastosVariaveisMap = new Map<string, number>();
      (varData || []).forEach((v: any) => {
        const val = Number(v.valor) || 0;
        gastosVariaveisMap.set(v.user_id, (gastosVariaveisMap.get(v.user_id) || 0) + val);
      });

      const investimentosMap = new Map<string, number>();
      (invData || []).forEach((i: any) => {
        const val = Number(i.saldo_atual) || Number(i.valor_aplicado) || 0;
        investimentosMap.set(i.user_id, (investimentosMap.get(i.user_id) || 0) + val);
      });

      const cofrinhosMap = new Map<string, number>();
      (cofData || []).forEach((c: any) => {
        const val = Number(c.valor_atual) || 0;
        cofrinhosMap.set(c.user_id, (cofrinhosMap.get(c.user_id) || 0) + val);
      });

      const cartoesMap = new Map<string, number>();
      (carData || []).forEach((c: any) => {
        const val = Number(c.fatura_atual) || 0;
        cartoesMap.set(c.user_id, (cartoesMap.get(c.user_id) || 0) + val);
      });

      const summaryMap = new Map<string, any>();
      (summaries || []).forEach((s: any) => {
        summaryMap.set(s.user_id, s);
      });

      // Mapeia perfis reais calculando os números vivos instantâneos
      const alunosReais: AlunoFinanceiro[] = (profiles || []).map((p: any) => {
        const sum = summaryMap.get(p.id) || {};

        const totalReceitas = receitasMap.has(p.id)
          ? receitasMap.get(p.id)!
          : Number(sum.total_receitas) || 0;

        const totalGastosFixos = gastosFixosMap.has(p.id)
          ? gastosFixosMap.get(p.id)!
          : Number(sum.total_gastos_fixos) || 0;

        const totalGastosVariaveis = gastosVariaveisMap.has(p.id)
          ? gastosVariaveisMap.get(p.id)!
          : Number(sum.total_gastos_variaveis) || 0;

        const totalInvestido = investimentosMap.has(p.id)
          ? investimentosMap.get(p.id)!
          : Number(sum.total_investido) || 0;

        const totalCofrinhos = cofrinhosMap.has(p.id)
          ? cofrinhosMap.get(p.id)!
          : Number(sum.total_cofrinhos) || 0;

        const cartaoFaturaAtual = cartoesMap.has(p.id)
          ? cartoesMap.get(p.id)!
          : Number(sum.cartao_fatura_atual) || 0;

        const saldoTotal = totalReceitas - (totalGastosFixos + totalGastosVariaveis);
        const reservaMeta =
          totalGastosFixos > 0
            ? totalGastosFixos * 6
            : Number(sum.reserva_emergencia_meta) || 0;
        const reservaAtual =
          totalCofrinhos > 0
            ? totalCofrinhos
            : Number(sum.reserva_emergencia_atual) || 0;

        return {
          id: p.id,
          full_name: p.full_name || p.email?.split("@")[0] || "Aluno",
          email: p.email || "",
          phone: p.phone || "Não informado",
          role: p.role || "user",
          status: p.status || "ativo",
          plan: p.plan || "Free",
          account_type: (p.account_type === "empresa" ? "empresarial" : p.account_type) || "ambos",
          created_at: p.created_at || new Date().toISOString(),
          last_active_at: p.last_active_at || p.created_at,
          mentor_notes: p.mentor_notes || "",
          patente_nivel: p.patente_nivel ?? 0,
          patente_atualizada_em: p.patente_atualizada_em || null,
          conquistas_desbloqueadas: p.conquistas_desbloqueadas || [],
          access_expires_at: p.access_expires_at || null,
          bonus_days_added: p.bonus_days_added ?? 0,
          plan_renovado: Boolean(p.plan_renovado),
          saldo_total: saldoTotal,
          total_receitas: totalReceitas,
          total_gastos_fixos: totalGastosFixos,
          total_gastos_variaveis: totalGastosVariaveis,
          total_investido: totalInvestido,
          total_cofrinhos: totalCofrinhos,
          cartao_fatura_atual: cartaoFaturaAtual,
          reserva_emergencia_atual: reservaAtual,
          reserva_emergencia_meta: reservaMeta,
        };
      });

      setAlunos(alunosReais);

      // Sincroniza aluno selecionado no modal se estiver aberto
      setAlunoSelecionado((prev) => {
        if (!prev) return null;
        const atualizado = alunosReais.find((a) => a.id === prev.id);
        return atualizado ? { ...atualizado, mentor_notes: prev.mentor_notes } : prev;
      });
    } catch (err) {
      console.error(err);
      if (!silencioso) toast.error("Erro ao sincronizar alunos do banco de dados.");
    } finally {
      if (!silencioso) setCarregando(false);
    }
  };

  // Efeito com Carga Inicial + Realtime do Supabase + Polling de Segurança
  useEffect(() => {
    if (!session) return;

    // 1. Carga inicial
    carregarAlunos();

    // 2. Canal Realtime Global do Supabase para atualizar a qualquer inserção/edição/remoção
    const channel = supabase
      .channel("admin_realtime_metrics")
      .on(
        "postgres_changes",
        { event: "*", schema: "public" },
        () => {
          carregarAlunos(true);
        }
      )
      .subscribe();

    // 3. Ouvinte de evento local (caso o próprio admin faça alterações)
    const handleFinanceSync = () => carregarAlunos(true);
    window.addEventListener("organizai_finance_sync", handleFinanceSync);

    // 4. Polling de verificação periódica a cada 8 segundos
    const interval = setInterval(() => {
      carregarAlunos(true);
    }, 8000);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("organizai_finance_sync", handleFinanceSync);
      clearInterval(interval);
    };
  }, [session]);

  // Alterar status de um aluno (Ativar / Bloquear / Pendente)
  const alterarStatus = async (
    alunoId: string,
    novoStatus: "ativo" | "pendente" | "bloqueado"
  ) => {
    try {
      // Se for aluno real do Supabase
      if (!alunoId.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update({ status: novoStatus, updated_at: new Date().toISOString() })
          .eq("id", alunoId);

        if (error) {
          toast.error("Erro ao atualizar status no banco.");
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) => (a.id === alunoId ? { ...a, status: novoStatus } : a))
      );

      if (alunoSelecionado?.id === alunoId) {
        setAlunoSelecionado((prev) =>
          prev ? { ...prev, status: novoStatus } : null
        );
      }

      const mensagem =
        novoStatus === "ativo"
          ? "Acesso aprovado e ativado com sucesso!"
          : novoStatus === "bloqueado"
          ? "Acesso do aluno suspenso/bloqueado."
          : "Aluno colocado em pendência.";

      toast.success(mensagem);
    } catch {
      toast.error("Erro ao alterar status.");
    }
  };

  // Alterar modalidade de controle do aluno (compatível com pf, pj, pfj, pessoal, empresarial, ambos)
  const alterarTipoConta = async (
    alunoId: string,
    novoTipo: "pessoal" | "empresarial" | "ambos" | "pf" | "pj" | "pfj"
  ) => {
    try {
      if (!alunoId.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update({
            account_type: novoTipo,
            updated_at: new Date().toISOString(),
          })
          .eq("id", alunoId);

        if (error) {
          toast.error("Erro ao atualizar modalidade: " + error.message);
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) => (a.id === alunoId ? { ...a, account_type: novoTipo } : a))
      );

      if (alunoSelecionado?.id === alunoId) {
        setAlunoSelecionado((prev) =>
          prev ? { ...prev, account_type: novoTipo } : null
        );
      }

      const rotulo = getAccountTypeLabel(novoTipo);
      toast.success(`Modalidade alterada para: ${rotulo}!`);
    } catch {
      toast.error("Erro ao alterar modalidade de controle.");
    }
  };

  // Alterar Plano do Aluno (com suporte a planos canônicos e plano Vitalício)
  const alterarPlanoAluno = async (
    aluno: AlunoFinanceiro,
    novoPlanoCodigo: CanonicalPlanCode
  ) => {
    if (!isAdmin) {
      toast.error("Apenas administradores podem gerenciar planos.");
      return;
    }

    try {
      const planMeta = getPlanByCode(novoPlanoCodigo);
      const isMudandoParaVitalicio = novoPlanoCodigo === "vitalicio";
      const isMudandoParaFree = novoPlanoCodigo === "free";

      let novoAccessExpiresAt: string | null = null;
      let novoStatus: "ativo" | "pendente" | "bloqueado" = "ativo";
      let novoAccountType = aluno.account_type;

      if (isMudandoParaVitalicio) {
        // Vitalício: acesso permanente, status ativo, SEM expiração (NULL)
        novoAccessExpiresAt = null;
        novoStatus = "ativo";
        novoAccountType = aluno.account_type || "ambos";
      } else if (isMudandoParaFree) {
        // Free: restaura comportamento normal do free (NULL)
        novoAccessExpiresAt = null;
        novoStatus = "ativo";
      } else {
        // Plano comercial pago: calcula nova data de expiração com base na duração do plano
        novoAccessExpiresAt = calculatePlanExpiration(novoPlanoCodigo);
        novoStatus = "ativo";
        if (planMeta.accountType) {
          novoAccountType = planMeta.accountType;
        }
      }

      const updatePayload: Record<string, any> = {
        plan: novoPlanoCodigo,
        status: novoStatus,
        access_expires_at: novoAccessExpiresAt,
        account_type: novoAccountType,
        updated_at: new Date().toISOString(),
      };

      if (!aluno.id.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update(updatePayload)
          .eq("id", aluno.id);

        if (error) {
          toast.error("Erro ao atualizar plano no Supabase: " + error.message);
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) =>
          a.id === aluno.id
            ? {
                ...a,
                plan: novoPlanoCodigo,
                status: novoStatus,
                access_expires_at: novoAccessExpiresAt,
                account_type: novoAccountType,
              }
            : a
        )
      );

      if (alunoSelecionado?.id === aluno.id) {
        setAlunoSelecionado((prev) =>
          prev
            ? {
                ...prev,
                plan: novoPlanoCodigo,
                status: novoStatus,
                access_expires_at: novoAccessExpiresAt,
                account_type: novoAccountType,
              }
            : null
        );
      }

      if (isMudandoParaVitalicio) {
        toast.success(
          `Plano Vitalício concedido para ${aluno.full_name}! Acesso permanente ativado.`
        );
      } else {
        toast.success(
          `Plano de ${aluno.full_name} alterado para: ${planMeta.name}!`
        );
      }

      window.dispatchEvent(new CustomEvent("organizai_finance_sync"));
    } catch {
      toast.error("Erro ao alterar plano do aluno.");
    }
  };

  // Salvar notas da mentoria
  const salvarNotas = async () => {
    if (!alunoSelecionado) return;
    setSalvandoNotas(true);
    try {
      if (!alunoSelecionado.id.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update({
            mentor_notes: notasEdicao,
            updated_at: new Date().toISOString(),
          })
          .eq("id", alunoSelecionado.id);

        if (error) {
          toast.error("Erro ao salvar anotações no Supabase.");
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) =>
          a.id === alunoSelecionado.id ? { ...a, mentor_notes: notasEdicao } : a
        )
      );

      setAlunoSelecionado((prev) =>
        prev ? { ...prev, mentor_notes: notasEdicao } : null
      );

      toast.success("Anotações da mentoria salvas com sucesso!");
    } catch {
      toast.error("Erro ao salvar anotações.");
    } finally {
      setSalvandoNotas(false);
    }
  };

  // Alterar ou regredir a patente do aluno
  const alterarPatente = async (alunoId: string, novoNivel: number) => {
    try {
      if (!alunoId.startsWith("exemplo-")) {
        const infoPatente = getPatentePorNivel(novoNivel);
        const conquistas = infoPatente ? infoPatente.conquistas.map((c) => c.id) : [];

        const { error } = await supabase
          .from("profiles")
          .update({
            patente_nivel: novoNivel,
            patente_atualizada_em: new Date().toISOString(),
            conquistas_desbloqueadas: conquistas,
            updated_at: new Date().toISOString(),
          })
          .eq("id", alunoId);

        if (error) {
          toast.error("Erro ao atualizar patente no Supabase: " + error.message);
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) => (a.id === alunoId ? { ...a, patente_nivel: novoNivel } : a))
      );

      if (alunoSelecionado?.id === alunoId) {
        setAlunoSelecionado((prev) =>
          prev ? { ...prev, patente_nivel: novoNivel } : null
        );
      }

      if (alunoGerenciandoPatente?.id === alunoId) {
        setAlunoGerenciandoPatente((prev) =>
          prev ? { ...prev, patente_nivel: novoNivel } : null
        );
      }

      const info = getPatentePorNivel(novoNivel);
      if (info) {
        toast.success(`Patente atualizada para: ${info.titulo}!`);
      } else {
        toast.info("Patente redefinida para Iniciante (Nível 0).");
      }
    } catch {
      toast.error("Erro ao alterar patente.");
    }
  };

  // Abrir Raio-X do Aluno
  const abrirRaioX = (aluno: AlunoFinanceiro) => {
    setAlunoSelecionado(aluno);
    setNotasEdicao(aluno.mentor_notes || "");
  };

  // Helper de cálculo de validade e expiração do aluno
  const getInfoAcesso = (aluno: AlunoFinanceiro) => {
    const isVitalicio = aluno.plan?.toLowerCase() === "vitalicio";
    if (isVitalicio) {
      return {
        isExpirado: false,
        isRenovado: true,
        temBonusAtivo: false,
        isVitalicio: true,
        diasRestantes: null,
        dataExpiracaoFormatada: null,
      };
    }

    const agora = Date.now();
    const expiresMs = aluno.access_expires_at ? new Date(aluno.access_expires_at).getTime() : null;
    const isExpirado = Boolean(
      (expiresMs && expiresMs <= agora && !aluno.plan_renovado) || aluno.status === "bloqueado"
    );
    const isRenovado = Boolean(aluno.plan_renovado);

    let diasRestantes: number | null = null;
    if (expiresMs) {
      const diffMs = expiresMs - agora;
      diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    }

    const dataExpiracaoFormatada = aluno.access_expires_at
      ? new Date(aluno.access_expires_at).toLocaleDateString("pt-BR")
      : null;

    const temBonusAtivo = Boolean(expiresMs && expiresMs > agora && !isRenovado);

    return {
      isExpirado,
      isRenovado,
      temBonusAtivo,
      isVitalicio: false,
      diasRestantes,
      dataExpiracaoFormatada,
    };
  };

  // Abrir Modal de Gestão de Dias Gratuitos / Bônus
  const abrirModalBonus = (aluno: AlunoFinanceiro) => {
    setAlunoGerenciandoBonus(aluno);
    setDiasBonusInput(7);
    setModoCalculoBonus("estender");
    setMarcarRenovado(Boolean(aluno.plan_renovado));
  };

  // Salvar Bônus de Dias Gratuitos
  const salvarBonusDias = async () => {
    if (!alunoGerenciandoBonus) return;
    const dias = Number(diasBonusInput);
    if (isNaN(dias) || dias <= 0) {
      toast.error("Informe um número válido de dias (mínimo 1 dia).");
      return;
    }

    setSalvandoBonus(true);
    try {
      const agora = new Date();
      const temPrazoValido =
        alunoGerenciandoBonus.access_expires_at &&
        new Date(alunoGerenciandoBonus.access_expires_at) > agora;

      const dataBase =
        modoCalculoBonus === "estender" && temPrazoValido
          ? new Date(alunoGerenciandoBonus.access_expires_at!)
          : agora;

      const novaData = new Date(dataBase.getTime() + dias * 24 * 60 * 60 * 1000);
      const totalBonus = (alunoGerenciandoBonus.bonus_days_added || 0) + dias;

      const updatePayload = {
        access_expires_at: novaData.toISOString(),
        bonus_days_added: totalBonus,
        plan_renovado: marcarRenovado,
        status: "ativo" as const,
        updated_at: new Date().toISOString(),
      };

      if (!alunoGerenciandoBonus.id.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update(updatePayload)
          .eq("id", alunoGerenciandoBonus.id);

        if (error) {
          toast.error("Erro ao salvar bônus no Supabase: " + error.message);
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) =>
          a.id === alunoGerenciandoBonus.id ? { ...a, ...updatePayload } : a
        )
      );

      if (alunoSelecionado?.id === alunoGerenciandoBonus.id) {
        setAlunoSelecionado((prev) =>
          prev ? { ...prev, ...updatePayload } : null
        );
      }

      setAlunoGerenciandoBonus((prev) =>
        prev ? { ...prev, ...updatePayload } : null
      );

      toast.success(
        `Bônus de ${dias} dias concedido para ${alunoGerenciandoBonus.full_name}! Acesso liberado até ${novaData.toLocaleDateString("pt-BR")}.`
      );

      window.dispatchEvent(new CustomEvent("organizai_finance_sync"));
    } catch (err: any) {
      toast.error("Erro ao conceder bônus: " + (err?.message || ""));
    } finally {
      setSalvandoBonus(false);
    }
  };

  // Revogar Acesso ou Bloquear Imediatamente
  const revogarAcessoOuBloquear = async (aluno: AlunoFinanceiro) => {
    try {
      const updatePayload = {
        status: "bloqueado" as const,
        plan_renovado: false,
        updated_at: new Date().toISOString(),
      };

      if (!aluno.id.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update(updatePayload)
          .eq("id", aluno.id);

        if (error) {
          toast.error("Erro ao atualizar status: " + error.message);
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) => (a.id === aluno.id ? { ...a, ...updatePayload } : a))
      );

      if (alunoSelecionado?.id === aluno.id) {
        setAlunoSelecionado((prev) =>
          prev ? { ...prev, ...updatePayload } : null
        );
      }

      if (alunoGerenciandoBonus?.id === aluno.id) {
        setAlunoGerenciandoBonus((prev) =>
          prev ? { ...prev, ...updatePayload } : null
        );
      }

      toast.success(`Acesso de ${aluno.full_name} bloqueado/suspenso.`);
      window.dispatchEvent(new CustomEvent("organizai_finance_sync"));
    } catch {
      toast.error("Erro ao bloquear acesso.");
    }
  };

  // Alternar Renovação Formal do Plano
  const alternarRenovacaoPlano = async (
    aluno: AlunoFinanceiro,
    novoValor: boolean
  ) => {
    try {
      const updatePayload = {
        plan_renovado: novoValor,
        status: novoValor ? ("ativo" as const) : aluno.status,
        updated_at: new Date().toISOString(),
      };

      if (!aluno.id.startsWith("exemplo-")) {
        const { error } = await supabase
          .from("profiles")
          .update(updatePayload)
          .eq("id", aluno.id);

        if (error) {
          toast.error("Erro ao atualizar renovação: " + error.message);
          return;
        }
      }

      setAlunos((prev) =>
        prev.map((a) => (a.id === aluno.id ? { ...a, ...updatePayload } : a))
      );

      if (alunoSelecionado?.id === aluno.id) {
        setAlunoSelecionado((prev) =>
          prev ? { ...prev, ...updatePayload } : null
        );
      }

      if (alunoGerenciandoBonus?.id === aluno.id) {
        setAlunoGerenciandoBonus((prev) =>
          prev ? { ...prev, ...updatePayload } : null
        );
      }

      toast.success(
        novoValor
          ? "Plano marcado como Renovado (acesso livre sem bloqueio por prazo)!"
          : "Plano desmarcado de renovado. Ficará sujeito à validade de bônus."
      );
      window.dispatchEvent(new CustomEvent("organizai_finance_sync"));
    } catch {
      toast.error("Erro ao atualizar renovação.");
    }
  };

  // Métricas calculadas
  const metricas = useMemo(() => {
    const total = alunos.length;
    const ativos = alunos.filter((a) => a.status === "ativo").length;
    const pendentes = alunos.filter((a) => a.status === "pendente").length;
    const comBonus = alunos.filter((a) => {
      const info = getInfoAcesso(a);
      return info.temBonusAtivo;
    }).length;
    const expiradosOuBloqueados = alunos.filter((a) => {
      const info = getInfoAcesso(a);
      return info.isExpirado || a.status === "bloqueado";
    }).length;
    const volumeTotal = alunos.reduce(
      (acc, a) => acc + (a.saldo_total + a.total_investido),
      0
    );

    return {
      total,
      ativos,
      pendentes,
      comBonus,
      expiradosOuBloqueados,
      volumeTotal,
    };
  }, [alunos]);

  // Alunos filtrados por busca e status
  const alunosFiltrados = useMemo(() => {
    return alunos.filter((aluno) => {
      const matchBusca =
        aluno.full_name.toLowerCase().includes(busca.toLowerCase()) ||
        aluno.email.toLowerCase().includes(busca.toLowerCase());

      if (!matchBusca) return false;

      if (filtroStatus === "todos") return true;
      if (filtroStatus === "ativo") return aluno.status === "ativo";
      if (filtroStatus === "pendente") return aluno.status === "pendente";
      if (filtroStatus === "bloqueado") return aluno.status === "bloqueado";
      if (filtroStatus === "com_bonus") {
        const info = getInfoAcesso(aluno);
        return info.temBonusAtivo;
      }
      if (filtroStatus === "expirado") {
        const info = getInfoAcesso(aluno);
        return info.isExpirado;
      }

      return true;
    });
  }, [alunos, busca, filtroStatus]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center text-white">
        <div className="h-12 w-12 border-2 border-[#F97316] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs text-stone-400">Verificando credenciais de administrador...</p>
      </div>
    );
  }

  // Se não for admin
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center p-6 text-center text-white">
        <div className="max-w-md w-full rounded-3xl border border-rose-500/25 bg-[#141214] p-8 sm:p-10 shadow-2xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 mb-6">
            <XCircle className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Acesso Não Autorizado
          </h2>
          <p className="mt-2 text-xs text-stone-400 leading-relaxed">
            Esta área é de uso exclusivo da coordenação e administradores do Organiz.AI.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <Link
              to="/dashboard"
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#F97316] hover:bg-[#ea580c] py-2.5 text-xs font-bold text-white transition-colors"
            >
              Voltar ao Meu Organiz.AI (Dashboard)
            </Link>
            <button
              onClick={() => signOut()}
              className="w-full rounded-xl border border-white/10 hover:bg-white/5 py-2.5 text-xs font-semibold text-stone-300 transition-colors"
            >
              Encerrar Sessão
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-white font-sans selection:bg-[#F97316]/30">
      {/* Topo Administrativo */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0d0d10]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1650px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          {/* Logo e Badge Admin */}
          <div className="flex items-center gap-3">
            <Link to="/dashboard" className="flex items-center gap-2.5 group">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center transition-transform group-hover:scale-105">
                <img
                  src="/logo.png"
                  alt="Organiz.AI"
                  className="h-9 w-9 object-contain drop-shadow-[0_2px_8px_rgba(249,115,22,0.3)]"
                />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="font-display text-base font-bold tracking-tight text-white">
                  Organiz<span className="text-[#F97316] font-black">.AI</span>
                </span>
                <span className="text-[10px] text-stone-400">
                  Gestão & Mentoria
                </span>
              </div>
            </Link>

            <div className="h-5 w-px bg-white/10 mx-1 hidden sm:block" />

            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 border border-orange-500/30 px-3 py-1 text-[11px] font-bold text-[#F97316]">
              <ShieldCheck className="h-3.5 w-3.5" />
              PAINEL ADMINISTRADOR
            </span>
          </div>

          {/* Ações Topo: Alternar para /app e Usuário Logado */}
          <div className="flex items-center gap-3">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-all shadow-sm"
              title="Acessar visão de aluno no aplicativo"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ir para o Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
            </Link>

            <button
              onClick={carregarAlunos}
              disabled={carregando}
              title="Atualizar dados agora"
              className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-stone-400 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${carregando ? "animate-spin" : ""}`} />
            </button>

            <div className="h-6 w-px bg-white/10 hidden sm:block" />

            {/* Administrador logado */}
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-orange-500/50 bg-[#1c120c] text-xs font-bold text-orange-400">
                {user?.email?.[0]?.toUpperCase() || "A"}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="text-xs font-medium text-stone-200 max-w-[150px] truncate">
                  {(user?.user_metadata?.["full_name"] as string | undefined) || user?.email?.split("@")[0]}
                </span>
                <span className="text-[10px] text-stone-500 truncate max-w-[150px]">
                  {user?.email}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate({ to: "/login" });
                }}
                title="Sair"
                className="grid h-8 w-8 place-items-center rounded-lg text-stone-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors ml-1"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="mx-auto max-w-[1650px] px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        {/* Banner de Boas-Vindas */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-3xl border border-white/[0.08] bg-gradient-to-r from-[#171318] via-[#141217] to-[#121214] p-6 sm:p-8 shadow-xl">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F97316] uppercase tracking-wider mb-1">
              <ShieldCheck className="h-4 w-4" />
              Centro de Controle da Mentoria
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Painel de Gestão de Alunos & Finanças
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-stone-400 max-w-2xl">
              Monitore os novos cadastros, aprove acessos, bloqueie quando necessário e consulte o Raio-X financeiro minucioso de cada aluno.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-400 shadow-sm shadow-emerald-950/20">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              Tempo Real Conectado
            </span>
          </div>
        </div>

        {/* Alternador de Abas Principais: Alunos vs Direitos Autorais */}
        <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#141417] border border-white/[0.08] w-fit">
          <button
            type="button"
            onClick={() => setSecaoAtiva("alunos")}
            className={cn(
              "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer",
              secaoAtiva === "alunos"
                ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-950/40"
                : "text-stone-400 hover:text-white"
            )}
          >
            <Users className="h-4 w-4" />
            <span>Gestão de Alunos & Finanças ({metricas.total})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSecaoAtiva("copyright");
              carregarDenunciasCopyright();
            }}
            className={cn(
              "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer",
              secaoAtiva === "copyright"
                ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-950/40"
                : "text-stone-400 hover:text-white"
            )}
          >
            <Scale className="h-4 w-4" />
            <span>Direitos Autorais (Notice & Takedown)</span>
            {denunciasCopyright.filter((d) => d.status === "pendente").length > 0 && (
              <span className="rounded-full bg-rose-500 text-white text-[10px] px-2 py-0.5 font-black">
                {denunciasCopyright.filter((d) => d.status === "pendente").length}
              </span>
            )}
          </button>
        </div>

        {/* SEÇÃO 1: ALUNOS & FINANÇAS */}
        {secaoAtiva === "alunos" && (
          <div className="space-y-8">
        {/* Grade de KPIs Globais */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          {/* Total Alunos */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#141417] p-5">
            <div className="flex items-center justify-between text-stone-400">
              <span className="text-xs font-medium">Total de Alunos</span>
              <Users className="h-4 w-4 text-stone-500" />
            </div>
            <p className="text-2xl font-bold text-white mt-2">{metricas.total}</p>
            <span className="text-[11px] text-stone-500 mt-1 block">cadastrados no app</span>
          </div>

          {/* Alunos Ativos */}
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/10 p-5">
            <div className="flex items-center justify-between text-emerald-400">
              <span className="text-xs font-semibold">Alunos Ativos</span>
              <UserCheck className="h-4 w-4" />
            </div>
            <p className="text-2xl font-bold text-emerald-300 mt-2">{metricas.ativos}</p>
            <span className="text-[11px] text-emerald-400/80 mt-1 block">com acesso 100% liberado</span>
          </div>

          {/* Alunos com Bônus Ativo */}
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
            <div className="flex items-center justify-between text-amber-300">
              <span className="text-xs font-semibold">Com Bônus Ativo</span>
              <Gift className="h-4 w-4 text-amber-400" />
            </div>
            <p className="text-2xl font-bold text-amber-300 mt-2">{metricas.comBonus}</p>
            <span className="text-[11px] text-amber-300/80 mt-1 block">dias gratuitos em vigência</span>
          </div>

          {/* Alunos Pendentes */}
          <div className="rounded-2xl border border-yellow-500/20 bg-yellow-950/10 p-5">
            <div className="flex items-center justify-between text-yellow-400">
              <span className="text-xs font-semibold">Pendentes</span>
              <Clock className="h-4 w-4" />
            </div>
            <p className="text-2xl font-bold text-yellow-300 mt-2">{metricas.pendentes}</p>
            <span className="text-[11px] text-yellow-400/80 mt-1 block">aguardando aprovação</span>
          </div>

          {/* Alunos Expirados / Bloqueados */}
          <div className="rounded-2xl border border-rose-500/20 bg-rose-950/10 p-5">
            <div className="flex items-center justify-between text-rose-400">
              <span className="text-xs font-semibold">Expirados / Bloq.</span>
              <UserX className="h-4 w-4" />
            </div>
            <p className="text-2xl font-bold text-rose-300 mt-2">{metricas.expiradosOuBloqueados}</p>
            <span className="text-[11px] text-rose-400/80 mt-1 block">bônus findo ou suspenso</span>
          </div>

          {/* Volume Total Gerido */}
          <div className="rounded-2xl border border-orange-500/20 bg-orange-950/10 p-5">
            <div className="flex items-center justify-between text-[#F97316]">
              <span className="text-xs font-semibold">Patrimônio Gerido</span>
              <TrendingUp className="h-4 w-4" />
            </div>
            <p className="text-2xl font-bold text-orange-200 mt-2">
              {brl(metricas.volumeTotal)}
            </p>
            <span className="text-[11px] text-orange-300/80 mt-1 block">soma dos alunos</span>
          </div>
        </div>

        {/* Alerta de Cadastros Aguardando Aprovação Manual */}
        {metricas.pendentes > 0 && (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-950/40 via-amber-900/20 to-transparent p-4 sm:p-5 shadow-lg">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
                <Clock className="h-5 w-5 animate-pulse" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">
                  {metricas.pendentes} {metricas.pendentes === 1 ? "aluno aguardando aprovação" : "alunos aguardando aprovação"}
                </h4>
                <p className="text-xs text-stone-300">
                  Novos cadastros entram como pendentes. Clique em "Aprovar Acesso" na tabela abaixo para liberar o Organiz.AI.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFiltroStatus("pendente")}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-bold text-black transition-colors cursor-pointer"
            >
              Ver Pendentes
            </button>
          </div>
        )}

        {/* Tabela de Gestão de Alunos com Busca e Filtros */}
        <div className="rounded-3xl border border-white/[0.08] bg-[#121215] p-6 sm:p-7 shadow-xl">
          {/* Barra de Ações: Busca + Filtros de Status */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-6 border-b border-white/[0.06]">
            {/* Campo de Busca */}
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-500" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome ou e-mail..."
                className="w-full rounded-xl bg-[#19191d] border border-white/10 pl-10 pr-4 py-2 text-xs text-white placeholder-stone-500 outline-none focus:border-[#F97316] transition-colors"
              />
            </div>

            {/* Pílulas de Filtro de Status */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#18181c] border border-white/[0.06] w-full sm:w-auto overflow-x-auto">
              <button
                type="button"
                onClick={() => setFiltroStatus("todos")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  filtroStatus === "todos"
                    ? "bg-[#F97316] text-white shadow-md shadow-orange-950/40"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                Todos ({metricas.total})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus("ativo")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  filtroStatus === "ativo"
                    ? "bg-emerald-600 text-white shadow-md"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                Ativos ({metricas.ativos})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus("com_bonus")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  filtroStatus === "com_bonus"
                    ? "bg-amber-500 text-black font-bold shadow-md shadow-amber-950/40"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                Com Bônus ({metricas.comBonus})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus("pendente")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  filtroStatus === "pendente"
                    ? "bg-amber-600 text-white shadow-md"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                Pendentes ({metricas.pendentes})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus("expirado")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  filtroStatus === "expirado"
                    ? "bg-rose-600 text-white shadow-md"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                Expirados / Bloq. ({metricas.expiradosOuBloqueados})
              </button>
            </div>
          </div>

          {/* Tabela de Alunos */}
          <div className="overflow-x-auto mt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-stone-400 font-medium">
                  <th className="py-3.5 px-3">Aluno</th>
                  <th className="py-3.5 px-3">Modalidade / Plano</th>
                  <th className="py-3.5 px-3">Validade &amp; Bônus</th>
                  <th className="py-3.5 px-3">Patente Atual</th>
                  <th className="py-3.5 px-3">Cadastro</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-3">Patrimônio Declarado</th>
                  <th className="py-3.5 px-3 text-right">Ações &amp; Raio-X</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {alunosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-12 text-stone-500">
                      Nenhum aluno encontrado para este filtro.
                    </td>
                  </tr>
                ) : (
                  alunosFiltrados.map((aluno) => {
                    const inicial = (aluno.full_name?.[0] || aluno.email?.[0] || "A").toUpperCase();
                    const dataCadastro = new Date(aluno.created_at).toLocaleDateString("pt-BR");

                    return (
                      <tr
                        key={aluno.id}
                        className="hover:bg-white/[0.02] transition-colors group"
                      >
                        {/* Aluno (Avatar + Nome + E-mail) */}
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-orange-500/30 bg-[#1c120c] font-bold text-orange-400 text-xs">
                              {inicial}
                            </div>
                            <div>
                              <p className="font-semibold text-white group-hover:text-[#F97316] transition-colors">
                                {aluno.full_name}
                              </p>
                              <p className="text-[11px] text-stone-400">{aluno.email}</p>
                              {aluno.phone && aluno.phone !== "Não informado" && (
                                <a
                                  href={`https://wa.me/55${aluno.phone.replace(/\D/g, "")}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:text-emerald-300 font-medium transition-colors mt-0.5"
                                  title="Conversar no WhatsApp"
                                >
                                  <Phone className="h-2.5 w-2.5" />
                                  {aluno.phone}
                                </a>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Modalidade / Plano */}
                        <td className="py-3.5 px-3 min-w-[170px]">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-1.5">
                              {aluno.plan === "vitalicio" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/20 border border-purple-500/40 px-2 py-0.5 text-[10px] font-bold text-purple-300 shadow-sm">
                                  <Sparkles className="h-2.5 w-2.5 text-amber-400" />
                                  Vitalício
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-stone-300">
                                  {getPlanByCode(aluno.plan).name}
                                </span>
                              )}
                            </div>
                            <select
                              value={normalizeAccountType(aluno.account_type)}
                              onChange={(e) => alterarTipoConta(aluno.id, e.target.value as any)}
                              className="rounded-lg border border-white/10 bg-[#16151a] px-2 py-1 text-[11px] font-medium text-stone-200 outline-none hover:border-[#F97316] focus:border-[#F97316] transition-colors cursor-pointer w-full max-w-[160px]"
                              title="Alterar modalidade de controle do aluno"
                            >
                              <option value="pf" className="bg-[#141417] text-cyan-400">Pessoa Física (PF)</option>
                              <option value="pj" className="bg-[#141417] text-purple-400">Pessoa Jurídica (PJ)</option>
                              <option value="pfj" className="bg-[#141417] text-orange-400">Combo PF + PJ</option>
                            </select>
                          </div>
                        </td>

                        {/* Validade & Bônus */}
                        <td className="py-3.5 px-3 min-w-[170px]">
                          {(() => {
                            const info = getInfoAcesso(aluno);
                            if (info.isVitalicio) {
                              return (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/20 border border-purple-500/40 px-2.5 py-0.5 text-[10px] font-bold text-purple-300 shadow-sm">
                                  <Sparkles className="h-3 w-3 text-amber-400" />
                                  Acesso Permanente
                                </span>
                              );
                            }
                            if (info.isRenovado) {
                              return (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                                  <Sparkles className="h-3 w-3" />
                                  Plano Renovado
                                </span>
                              );
                            }
                            if (info.isExpirado) {
                              return (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold text-rose-400">
                                  <Clock className="h-3 w-3" />
                                  Expirado ({info.dataExpiracaoFormatada || "Bloqueado"})
                                </span>
                              );
                            }
                            if (info.temBonusAtivo) {
                              return (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  <Gift className="h-3 w-3 text-amber-400" />
                                  Bônus: {info.diasRestantes}d (até {info.dataExpiracaoFormatada})
                                </span>
                              );
                            }
                            return (
                              <span className="text-[11px] text-stone-400">
                                Sem validade definida
                              </span>
                            );
                          })()}
                        </td>

                        {/* Patente Atual & Controle Direto */}
                        <td className="py-3.5 px-3 min-w-[210px]">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setAlunoGerenciandoPatente(aluno)}
                                title="Clique para abrir a tela de metas e patentes deste aluno"
                                className="shrink-0 transition-transform hover:scale-110 cursor-pointer"
                              >
                                <EscudoPatente
                                  nivel={aluno.patente_nivel && aluno.patente_nivel > 0 ? aluno.patente_nivel : 1}
                                  bloqueado={!aluno.patente_nivel || aluno.patente_nivel === 0}
                                  tamanho="sm"
                                />
                              </button>

                              <div className="min-w-0 flex-1">
                                <span className="font-semibold text-white block text-[11px] truncate">
                                  {aluno.patente_nivel && aluno.patente_nivel > 0
                                    ? getPatentePorNivel(aluno.patente_nivel)?.titulo
                                    : "Nível 0 • Sem Patente"}
                                </span>
                                <span className="text-[10px] text-stone-400 block">
                                  {aluno.patente_nivel && aluno.patente_nivel > 0
                                    ? `Nível ${aluno.patente_nivel} de 5`
                                    : "Iniciante (Auto no Passo a Passo)"}
                                </span>
                              </div>
                            </div>

                            {/* Seletor Rápido de Patente e Botão de Liberar Próxima */}
                            <div className="flex items-center gap-1.5">
                              <select
                                value={aluno.patente_nivel ?? 0}
                                onChange={(e) => alterarPatente(aluno.id, Number(e.target.value))}
                                className="rounded-lg border border-white/10 bg-[#16151a] px-2 py-1 text-[11px] font-medium text-stone-300 outline-none hover:border-amber-400 focus:border-amber-400 transition-colors cursor-pointer w-full max-w-[155px]"
                                title="Selecione para alterar ou regredir a patente diretamente"
                              >
                                <option value={0} className="bg-[#141417] text-stone-400">Nível 0: Sem Patente</option>
                                <option value={1} className="bg-[#141417] text-amber-400">Nível 1: Org. Aprendiz (Auto)</option>
                                <option value={2} className="bg-[#141417] text-cyan-400">Nível 2: Guardião Orçamento</option>
                                <option value={3} className="bg-[#141417] text-yellow-400">Nível 3: Mestre Reserva</option>
                                <option value={4} className="bg-[#141417] text-emerald-400">Nível 4: Investidor Consciente</option>
                                <option value={5} className="bg-[#141417] text-purple-400">Nível 5: Liberdade Financeira</option>
                              </select>

                              {(aluno.patente_nivel || 0) < 5 && (
                                <button
                                  type="button"
                                  onClick={() => alterarPatente(aluno.id, (aluno.patente_nivel || 0) + 1)}
                                  title={`Liberar imediatamente a próxima patente (Nível ${(aluno.patente_nivel || 0) + 1})`}
                                  className="inline-flex items-center gap-0.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 px-2 py-1 text-[10px] font-bold text-white shadow-sm hover:scale-105 active:scale-95 transition-all shrink-0 cursor-pointer"
                                >
                                  <Sparkles className="h-2.5 w-2.5" />
                                  <span>+Nível {(aluno.patente_nivel || 0) + 1}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Data */}
                        <td className="py-3.5 px-3 text-stone-400">
                          {dataCadastro}
                        </td>

                        {/* Status Badge */}
                        <td className="py-3.5 px-3">
                          {aluno.status === "ativo" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Ativo
                            </span>
                          )}
                          {aluno.status === "pendente" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                              Pendente
                            </span>
                          )}
                          {aluno.status === "bloqueado" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold text-rose-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                              Bloqueado
                            </span>
                          )}
                        </td>

                        {/* Patrimônio Declarado */}
                        <td className="py-3.5 px-3 font-semibold text-stone-200">
                          {brl(aluno.saldo_total + aluno.total_investido)}
                        </td>

                        {/* Ações */}
                        <td className="py-3.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Botão Dedicado de Dias Gratuitos / Bônus */}
                            <button
                              type="button"
                              onClick={() => abrirModalBonus(aluno)}
                              title="Adicionar dias gratuitos ou gerenciar validade de acesso"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1.5 text-xs font-bold text-amber-300 transition-all shadow-sm cursor-pointer hover:scale-105"
                            >
                              <Gift className="h-3.5 w-3.5 text-amber-400" />
                              <span>+Bônus</span>
                            </button>

                            {/* Botão Dedicado de Liberar Patente */}
                            <button
                              type="button"
                              onClick={() => setAlunoGerenciandoPatente(aluno)}
                              title="Liberar ou alterar patente deste aluno"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-bold text-amber-300 transition-all shadow-sm cursor-pointer hover:scale-105"
                            >
                              <Trophy className="h-3.5 w-3.5 text-amber-400" />
                              <span>Liberar Patente</span>
                            </button>

                            {/* Botão de Raio-X */}
                            <button
                              type="button"
                              onClick={() => abrirRaioX(aluno)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3 py-1.5 text-xs font-bold text-[#F97316] hover:bg-orange-500/20 transition-all shadow-sm cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Raio-X
                            </button>

                            {/* Botões de Ação Dinâmicos */}
                            {aluno.status === "pendente" && (
                              <button
                                type="button"
                                onClick={() => alterarStatus(aluno.id, "ativo")}
                                title="Aprovar Cadastro do Aluno"
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-emerald-950/40 transition-all hover:scale-105"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Aprovar Acesso
                              </button>
                            )}

                            {aluno.status === "bloqueado" && (
                              <button
                                type="button"
                                onClick={() => alterarStatus(aluno.id, "ativo")}
                                title="Desbloquear Acesso"
                                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                              >
                                Desbloquear
                              </button>
                            )}

                            {aluno.status === "ativo" && (
                              <button
                                type="button"
                                onClick={() => alterarStatus(aluno.id, "bloqueado")}
                                title="Suspender Acesso"
                                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold text-rose-400 hover:bg-rose-500/20 transition-colors"
                              >
                                Bloquear
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

        {/* SEÇÃO 2: DIREITOS AUTORAIS & TAKEDOWN */}
        {secaoAtiva === "copyright" && (
          <div className="rounded-3xl border border-white/[0.08] bg-[#121215] p-6 sm:p-8 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-orange-400 uppercase tracking-wider mb-1">
                  <Scale className="h-4 w-4" />
                  Marco Civil da Internet & Lei nº 9.610/98
                </div>
                <h2 className="text-xl font-bold text-white">
                  Notificações de Violação de Direitos Autorais (Notice & Takedown)
                </h2>
                <p className="text-xs text-stone-400 mt-1 max-w-2xl">
                  Canal de recebimento e gestão de notificações de infração. Execute a remoção cautelar ou encerre os procedimentos conforme o contraditório legal.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <a
                  href="/denuncia-direitos-autorais"
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-stone-300 hover:text-white hover:bg-white/[0.08]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Ver Canal Público</span>
                </a>

                <button
                  type="button"
                  onClick={carregarDenunciasCopyright}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${carregandoDenuncias ? "animate-spin" : ""}`} />
                  <span>Atualizar</span>
                </button>
              </div>
            </div>

            {/* Tabela de Notificações */}
            {denunciasCopyright.length === 0 ? (
              <div className="text-center py-12 rounded-2xl border border-white/[0.06] bg-black/20">
                <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-white">Nenhuma notificação de copyright pendente</h3>
                <p className="text-xs text-stone-400 mt-1">
                  Não há relatórios de infração de direitos autorais registrados no momento.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-stone-300">
                  <thead className="border-b border-white/[0.08] text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    <tr>
                      <th className="py-3 px-3">Protocolo / Data</th>
                      <th className="py-3 px-3">Notificante</th>
                      <th className="py-3 px-3">Obra Protegida</th>
                      <th className="py-3 px-3">Conteúdo Denunciado</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Ações de Remoção</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {denunciasCopyright.map((denuncia) => {
                      const proto = `CR-${(denuncia.id || "").slice(0, 8).toUpperCase()}`;
                      const dataFormatada = new Date(denuncia.created_at).toLocaleDateString("pt-BR");

                      return (
                        <tr key={denuncia.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-3">
                            <span className="font-mono font-bold text-white block">{proto}</span>
                            <span className="text-[10px] text-stone-500">{dataFormatada}</span>
                          </td>

                          <td className="py-3 px-3">
                            <span className="font-semibold text-white block">{denuncia.notifier_name}</span>
                            <span className="text-[11px] text-stone-400 block">{denuncia.notifier_email}</span>
                            {denuncia.notifier_document && (
                              <span className="text-[10px] text-stone-500 block">Doc: {denuncia.notifier_document}</span>
                            )}
                          </td>

                          <td className="py-3 px-3 max-w-[220px]">
                            <p className="truncate text-stone-300" title={denuncia.original_work_description}>
                              {denuncia.original_work_description}
                            </p>
                            {denuncia.proof_url && (
                              <a
                                href={denuncia.proof_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] text-orange-400 hover:underline inline-flex items-center gap-1 mt-0.5"
                              >
                                <span>Ver Prova de Titularidade</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </td>

                          <td className="py-3 px-3 max-w-[220px]">
                            <p className="truncate text-stone-300" title={denuncia.infringing_url_or_content}>
                              {denuncia.infringing_url_or_content}
                            </p>
                          </td>

                          <td className="py-3 px-3">
                            {denuncia.status === "pendente" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                                Pendente
                              </span>
                            )}
                            {denuncia.status === "em_analise" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-400">
                                Em Análise
                              </span>
                            )}
                            {denuncia.status === "removido" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                                Conteúdo Removido
                              </span>
                            )}
                            {denuncia.status === "rejeitado" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                                Rejeitado
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {denuncia.status === "pendente" && (
                                <button
                                  type="button"
                                  onClick={() => atualizarStatusDenuncia(denuncia.id, "em_analise", "Iniciada apuração jurídica")}
                                  className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
                                >
                                  Analisar
                                </button>
                              )}

                              {denuncia.status !== "removido" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    atualizarStatusDenuncia(
                                      denuncia.id,
                                      "removido",
                                      "Takedown executado: conteúdo cautelarmente desativado e partes notificadas"
                                    )
                                  }
                                  className="rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm cursor-pointer"
                                >
                                  Remover Conteúdo (Takedown)
                                </button>
                              )}

                              {denuncia.status !== "rejeitado" && denuncia.status !== "removido" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    atualizarStatusDenuncia(
                                      denuncia.id,
                                      "rejeitado",
                                      "Rejeitado por ausência de comprovação de titularidade ou verossimilhança"
                                    )
                                  }
                                  className="rounded-lg border border-white/10 hover:bg-white/5 px-2 py-1 text-[11px] text-stone-400 hover:text-white cursor-pointer"
                                >
                                  Rejeitar
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal / Gaveta do Raio-X Financeiro do Aluno */}
      {alunoSelecionado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/85 backdrop-blur-sm transition-opacity"
            onClick={() => setAlunoSelecionado(null)}
          />

          {/* Conteúdo do Modal */}
          <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-[#141418] p-4 sm:p-8 shadow-2xl shadow-black z-10">
            {/* Header do Modal */}
            <div className="flex items-start justify-between gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-white/[0.08]">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="flex h-11 w-11 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl border border-orange-500/40 bg-[#1c120c] font-display text-lg sm:text-xl font-bold text-orange-400">
                  {(alunoSelecionado.full_name?.[0] || "A").toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg sm:text-xl font-bold text-white truncate">
                      {alunoSelecionado.full_name}
                    </h2>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        alunoSelecionado.status === "ativo"
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : alunoSelecionado.status === "pendente"
                          ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                          : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                      }`}
                    >
                      {alunoSelecionado.status.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-1 flex items-center gap-2 flex-wrap">
                    <span>{alunoSelecionado.email}</span>
                    <span>•</span>
                    {alunoSelecionado.phone && alunoSelecionado.phone !== "Não informado" ? (
                      <a
                        href={`https://wa.me/55${alunoSelecionado.phone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-400 hover:underline font-semibold"
                        title="Conversar no WhatsApp"
                      >
                        <Phone className="h-3 w-3" />
                        {alunoSelecionado.phone} (WhatsApp)
                      </a>
                    ) : (
                      <span>Sem telefone</span>
                    )}
                    <span>•</span>
                    {alunoSelecionado.plan === "vitalicio" ? (
                      <span className="inline-flex items-center gap-1 text-purple-300 font-bold">
                        <Sparkles className="h-3 w-3 text-amber-400" />
                        Plano Vitalício (Acesso Permanente)
                      </span>
                    ) : (
                      <span className="text-stone-300">
                        Plano {getPlanByCode(alunoSelecionado.plan).name}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAlunoSelecionado(null)}
                className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 text-stone-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Corpo do Raio-X: Métricas Financeiras do Aluno */}
            <div className="mt-6 space-y-6">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#F97316] mb-3">
                  Raio-X Financeiro do Aluno
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                    <span className="text-[11px] text-stone-400">Saldo em Contas</span>
                    <p className="text-base font-bold text-white mt-1">
                      {brl(alunoSelecionado.saldo_total)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/10 p-3.5">
                    <span className="text-[11px] text-emerald-400">Entradas / Mês</span>
                    <p className="text-base font-bold text-emerald-300 mt-1">
                      {brl(alunoSelecionado.total_receitas)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                    <span className="text-[11px] text-stone-400">Gastos Fixos</span>
                    <p className="text-base font-bold text-stone-200 mt-1">
                      {brl(alunoSelecionado.total_gastos_fixos)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                    <span className="text-[11px] text-stone-400">Gastos Variáveis</span>
                    <p className="text-base font-bold text-stone-200 mt-1">
                      {brl(alunoSelecionado.total_gastos_variaveis)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-orange-500/20 bg-orange-950/10 p-3.5">
                    <span className="text-[11px] text-orange-400">Cartão / Fatura</span>
                    <p className="text-base font-bold text-orange-200 mt-1">
                      {brl(alunoSelecionado.cartao_fatura_atual)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-purple-500/20 bg-purple-950/10 p-3.5">
                    <span className="text-[11px] text-purple-400">Investimentos</span>
                    <p className="text-base font-bold text-purple-200 mt-1">
                      {brl(alunoSelecionado.total_investido)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Barra de Reserva de Emergência do Aluno */}
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <PiggyBank className="h-4 w-4 text-[#F97316]" />
                    Reserva de Emergência
                  </span>
                  <span className="text-stone-400">
                    {brl(alunoSelecionado.reserva_emergencia_atual)} de {brl(alunoSelecionado.reserva_emergencia_meta)}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full"
                    style={{
                      width: `${Math.min(
                        100,
                        (alunoSelecionado.reserva_emergencia_atual /
                          (alunoSelecionado.reserva_emergencia_meta || 1)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {/* RELATÓRIO DE EVOLUÇÃO MENSAL DO CLIENTE (ADMIN) */}
              <div className="space-y-2">
                {carregandoEvolucaoAluno ? (
                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 text-center text-xs text-stone-400">
                    Carregando histórico mensal do cliente...
                  </div>
                ) : (
                  <RelatorioEvolucaoMensal
                    recebimentos={dadosEvolucaoAluno.recebimentos}
                    gastosFixos={dadosEvolucaoAluno.gastosFixos}
                    gastosVariaveis={dadosEvolucaoAluno.gastosVariaveis}
                    comprasCartao={dadosEvolucaoAluno.comprasCartao}
                    cartoes={dadosEvolucaoAluno.cartoes}
                    tipoContaInicial="todos"
                    permitirFiltroTipoConta={true}
                    compacto={true}
                    titulo={`Relatório de Evolução — ${alunoSelecionado.full_name}`}
                    subtitulo="Analise a evolução de receitas, despesas fixas e variáveis do cliente no período selecionado."
                  />
                )}
              </div>

              {/* GESTÃO DE PLANO & ASSINATURA (EXCLUSIVO ADMINISTRADOR) */}
              <div className="rounded-2xl border border-purple-500/30 bg-purple-950/[0.08] p-4 sm:p-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                      Gestão de Plano & Assinatura do Aluno
                    </h3>
                  </div>
                  <span className="text-[10px] text-stone-400">Exclusivo Coordenação</span>
                </div>

                <p className="text-xs text-stone-300 leading-relaxed mb-3.5">
                  Altere ou conceda assinaturas para o aluno. Planos pagos calculam a expiração automaticamente. O plano Vitalício concede liberação permanente irrestrita.
                </p>

                {/* Plano Atual em Destaque */}
                <div className="mb-4 flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/[0.08]">
                  <span className="text-xs text-stone-300">Plano Atual:</span>
                  <div className="flex items-center gap-2">
                    {alunoSelecionado.plan === "vitalicio" ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/20 border border-purple-500/50 px-3 py-1 text-xs font-bold text-purple-200 shadow-sm">
                        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                        Vitalício — Acesso Permanente
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-300">
                        {getPlanByCode(alunoSelecionado.plan).name}
                      </span>
                    )}
                  </div>
                </div>

                {/* OPÇÃO DE DESTAQUE: PLANO VITALÍCIO */}
                <div className="mb-4">
                  <button
                    type="button"
                    onClick={() => alterarPlanoAluno(alunoSelecionado, "vitalicio")}
                    className={cn(
                      "w-full flex items-center justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer relative overflow-hidden",
                      alunoSelecionado.plan === "vitalicio"
                        ? "border-amber-400/80 bg-gradient-to-r from-purple-900/60 via-purple-950/70 to-amber-950/40 shadow-lg shadow-purple-950/50 ring-2 ring-amber-400/30 text-white"
                        : "border-purple-500/30 bg-purple-950/20 hover:border-amber-400/50 hover:bg-purple-950/40 text-stone-200"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                        <Sparkles className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-black text-amber-300 tracking-wide">
                            Vitalício — acesso permanente
                          </span>
                          <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[9px] font-bold text-amber-200 border border-amber-400/30 uppercase">
                            Admin Only
                          </span>
                        </div>
                        <span className="text-[11px] text-stone-300 block mt-0.5">
                          Sem data de expiração (access_expires_at = NULL). Nunca expira ou bloqueia por prazo.
                        </span>
                      </div>
                    </div>
                    {alunoSelecionado.plan === "vitalicio" && (
                      <CheckCircle2 className="h-5 w-5 text-amber-400 shrink-0" />
                    )}
                  </button>
                </div>

                {/* CATEGORIAS COMERCIAIS */}
                <div className="space-y-3">
                  {/* PF */}
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400 block mb-1.5">
                      Pessoa Física (PF)
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(["mensal_pf", "trimestral_pf", "semestral_pf", "anual_pf"] as CanonicalPlanCode[]).map((code) => {
                        const meta = getPlanByCode(code);
                        const isAtivo = alunoSelecionado.plan === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => alterarPlanoAluno(alunoSelecionado, code)}
                            className={cn(
                              "p-2.5 rounded-xl border text-left transition-all cursor-pointer",
                              isAtivo
                                ? "border-cyan-400 bg-cyan-950/40 ring-1 ring-cyan-400/40 text-white shadow-sm"
                                : "border-white/[0.06] bg-black/30 hover:border-white/20 text-stone-300"
                            )}
                          >
                            <span className="text-xs font-bold block">{meta.shortName}</span>
                            <span className="text-[10px] text-stone-400 block mt-0.5">{meta.formattedPrice}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* PJ */}
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-400 block mb-1.5">
                      Pessoa Jurídica (PJ)
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(["mensal_pj", "trimestral_pj", "semestral_pj", "anual_pj"] as CanonicalPlanCode[]).map((code) => {
                        const meta = getPlanByCode(code);
                        const isAtivo = alunoSelecionado.plan === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => alterarPlanoAluno(alunoSelecionado, code)}
                            className={cn(
                              "p-2.5 rounded-xl border text-left transition-all cursor-pointer",
                              isAtivo
                                ? "border-purple-400 bg-purple-950/40 ring-1 ring-purple-400/40 text-white shadow-sm"
                                : "border-white/[0.06] bg-black/30 hover:border-white/20 text-stone-300"
                            )}
                          >
                            <span className="text-xs font-bold block">{meta.shortName}</span>
                            <span className="text-[10px] text-stone-400 block mt-0.5">{meta.formattedPrice}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* COMBO PF + PJ */}
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#F97316] block mb-1.5">
                      Combo PF + PJ
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(["mensal_pfj", "trimestral_pfj", "semestral_pfj", "anual_pfj"] as CanonicalPlanCode[]).map((code) => {
                        const meta = getPlanByCode(code);
                        const isAtivo = alunoSelecionado.plan === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => alterarPlanoAluno(alunoSelecionado, code)}
                            className={cn(
                              "p-2.5 rounded-xl border text-left transition-all cursor-pointer",
                              isAtivo
                                ? "border-[#F97316] bg-orange-950/40 ring-1 ring-[#F97316]/40 text-white shadow-sm"
                                : "border-white/[0.06] bg-black/30 hover:border-white/20 text-stone-300"
                            )}
                          >
                            <span className="text-xs font-bold block">{meta.shortName}</span>
                            <span className="text-[10px] text-stone-400 block mt-0.5">{meta.formattedPrice}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* FREE */}
                  <div className="pt-1 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => alterarPlanoAluno(alunoSelecionado, "free")}
                      className={cn(
                        "px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer",
                        alunoSelecionado.plan === "free"
                          ? "border-stone-500 bg-stone-800 text-white shadow-sm"
                          : "border-white/10 bg-white/5 text-stone-400 hover:text-white"
                      )}
                    >
                      Restaurar para Plano Gratuito (Free)
                    </button>
                  </div>
                </div>
              </div>

              {/* Modalidade de Controle do Usuário */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#1a1a1f] p-4 sm:p-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#F97316]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                      Modalidade de Controle do Usuário
                    </h3>
                  </div>
                  <span className="text-[10px] text-stone-400">Configuração de Acesso</span>
                </div>

                <p className="text-xs text-stone-300 leading-relaxed mb-3.5">
                  Defina se este usuário terá acesso ao controle financeiro Pessoal, Empresarial ou Ambos integrados na mesma conta.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Pessoal */}
                  <button
                    type="button"
                    onClick={() => alterarTipoConta(alunoSelecionado.id, "pf")}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer",
                      normalizeAccountType(alunoSelecionado.account_type) === "pf"
                        ? "border-[#F97316] bg-[#F97316]/15 ring-2 ring-[#F97316]/40 shadow-md text-white"
                        : "border-white/[0.06] bg-black/30 hover:border-white/20 text-stone-400 hover:text-stone-200"
                    )}
                  >
                    <div className="h-8 w-8 rounded-lg bg-orange-500/20 flex items-center justify-center text-orange-400 shrink-0">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold block truncate">Controle Pessoal</span>
                      <span className="text-[10px] opacity-80 block truncate">Individual / Familiar (PF)</span>
                    </div>
                  </button>

                  {/* Empresarial */}
                  <button
                    type="button"
                    onClick={() => alterarTipoConta(alunoSelecionado.id, "pj")}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer",
                      normalizeAccountType(alunoSelecionado.account_type) === "pj"
                        ? "border-[#F97316] bg-[#F97316]/15 ring-2 ring-[#F97316]/40 shadow-md text-white"
                        : "border-white/[0.06] bg-black/30 hover:border-white/20 text-stone-400 hover:text-stone-200"
                    )}
                  >
                    <div className="h-8 w-8 rounded-lg bg-orange-500/20 flex items-center justify-center text-orange-400 shrink-0">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold block truncate">Controle Empresarial</span>
                      <span className="text-[10px] opacity-80 block truncate">Empresa / MEI / PJ</span>
                    </div>
                  </button>

                  {/* Ambos */}
                  <button
                    type="button"
                    onClick={() => alterarTipoConta(alunoSelecionado.id, "pfj")}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer",
                      normalizeAccountType(alunoSelecionado.account_type) === "pfj"
                        ? "border-[#F97316] bg-[#F97316]/15 ring-2 ring-[#F97316]/40 shadow-md text-white"
                        : "border-white/[0.06] bg-black/30 hover:border-white/20 text-stone-400 hover:text-stone-200"
                    )}
                  >
                    <div className="h-8 w-8 rounded-lg bg-orange-500/20 flex items-center justify-center text-orange-400 shrink-0">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold block truncate">Os Dois (Combo)</span>
                      <span className="text-[10px] opacity-80 block truncate">Pessoal + Empresarial (PFJ)</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Gestão de Patente & Metas da Mentoria (Apenas Administrador) */}
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-4 sm:p-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-amber-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                      Gestão de Patente & Metas do Aluno
                    </h3>
                  </div>
                  <span className="text-[10px] text-stone-400">Exclusivo Coordenação</span>
                </div>

                <p className="text-xs text-stone-300 leading-relaxed mb-4">
                  Selecione a patente atual do aluno conforme os resultados alcançados na mentoria. Você pode promover ou regredir a patente a qualquer momento.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {/* Opção Nível 0 */}
                  <button
                    type="button"
                    onClick={() => alterarPatente(alunoSelecionado.id, 0)}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer",
                      (alunoSelecionado.patente_nivel || 0) === 0
                        ? "border-white/50 bg-white/10 ring-2 ring-white/20 shadow-md"
                        : "border-white/[0.06] bg-black/30 hover:border-white/20 opacity-70 hover:opacity-100"
                    )}
                  >
                    <div className="h-8 w-8 rounded-lg bg-stone-800 flex items-center justify-center text-xs font-bold text-stone-400 shrink-0">
                      0
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        Sem Patente
                      </span>
                      <span className="text-[10px] text-stone-400 block truncate">
                        Iniciante (Onboarding)
                      </span>
                    </div>
                  </button>

                  {/* Opções Níveis 1 a 5 */}
                  {PATENTES.map((patente) => {
                    const isAtual = (alunoSelecionado.patente_nivel || 0) === patente.nivel;
                    return (
                      <button
                        key={patente.id}
                        type="button"
                        onClick={() => alterarPatente(alunoSelecionado.id, patente.nivel)}
                        className={cn(
                          "flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer",
                          isAtual
                            ? `border-amber-400/80 bg-gradient-to-r ${patente.corGradiente} ring-2 ring-amber-400/50 shadow-lg`
                            : "border-white/[0.06] bg-black/30 hover:border-white/20 opacity-80 hover:opacity-100"
                        )}
                      >
                        <div className="shrink-0">
                          <EscudoPatente nivel={patente.nivel} tamanho="sm" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-white block truncate">
                              {patente.titulo}
                            </span>
                          </div>
                          <span className="text-[10px] text-stone-300 block truncate">
                            Nível {patente.nivel} • {patente.subtitulo}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gestão de Dias Gratuitos & Validade do Plano */}
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-4 sm:p-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Gift className="h-4 w-4 text-amber-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                      Gestão de Dias Gratuitos &amp; Validade de Acesso
                    </h3>
                  </div>
                  <span className="text-[10px] text-stone-400">Bônus &amp; Renovação</span>
                </div>

                <p className="text-xs text-stone-300 leading-relaxed mb-4">
                  Conceda bônus de dias extras ou gratuitos para este cliente. Caso o prazo expire sem renovação do plano, ele entrará automaticamente no bloqueio padrão com aviso para contato com suporte.
                </p>

                {/* Status Atual do Acesso */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                  <div className="p-3 rounded-xl bg-black/40 border border-white/10">
                    <span className="text-[10px] text-stone-400 block">Situação Atual da Validade</span>
                    <p className="text-xs font-bold text-white mt-1 flex items-center gap-1.5">
                      {(() => {
                        const info = getInfoAcesso(alunoSelecionado);
                        if (info.isRenovado) {
                          return (
                            <span className="text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Plano Renovado (Acesso Livre)
                            </span>
                          );
                        }
                        if (info.isExpirado) {
                          return (
                            <span className="text-rose-400 flex items-center gap-1">
                              <AlertCircle className="h-3.5 w-3.5" /> Bônus Expirado ({info.dataExpiracaoFormatada || "Bloqueado"})
                            </span>
                          );
                        }
                        if (info.temBonusAtivo) {
                          return (
                            <span className="text-amber-300 flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" /> Bônus ativo: restam {info.diasRestantes} dias (até {info.dataExpiracaoFormatada})
                            </span>
                          );
                        }
                        return <span className="text-stone-300">Sem prazo de expiração definido</span>;
                      })()}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-stone-400 block">Total de Dias de Bônus Dados</span>
                      <p className="text-xs font-bold text-amber-300 mt-1">
                        {alunoSelecionado.bonus_days_added || 0} dias concedidos
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => abrirModalBonus(alunoSelecionado)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 shadow-md cursor-pointer transition-all hover:scale-105"
                    >
                      <Gift className="h-3.5 w-3.5" />
                      <span>Adicionar Dias</span>
                    </button>
                  </div>
                </div>

                {/* Toggle Rápido de Plano Renovado */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <div>
                      <p className="text-xs font-semibold text-white">Plano Oficialmente Renovado</p>
                      <p className="text-[10px] text-stone-400">
                        Quando ativado, isenta o aluno de bloqueio automático por prazo expirado.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => alternarRenovacaoPlano(alunoSelecionado, !alunoSelecionado.plan_renovado)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      alunoSelecionado.plan_renovado
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-950/40"
                        : "border border-white/15 bg-white/5 text-stone-400 hover:text-white"
                    }`}
                  >
                    {alunoSelecionado.plan_renovado ? "Sim (Renovado)" : "Não (Sujeito a Bônus)"}
                  </button>
                </div>
              </div>

              {/* Anotações Confidenciais da Mentoria */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#1a1a1f] p-4 sm:p-5">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-white flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-[#F97316]" />
                    Anotações da Mentoria (Apenas você visualiza)
                  </label>
                  <span className="text-[10px] text-stone-500">Salvo no Supabase</span>
                </div>
                <textarea
                  rows={4}
                  value={notasEdicao}
                  onChange={(e) => setNotasEdicao(e.target.value)}
                  placeholder="Registre o diagnóstico financeiro do aluno, metas combinadas e pontos de atenção para a próxima sessão..."
                  className="w-full rounded-xl bg-[#121215] border border-white/10 p-3 text-xs text-white placeholder-stone-500 outline-none focus:border-[#F97316] transition-colors resize-none leading-relaxed"
                />
                <div className="mt-3 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={salvarNotas}
                    disabled={salvandoNotas}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F97316] to-[#ea580c] px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-950/40 hover:brightness-110 disabled:opacity-60 transition-all"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {salvandoNotas ? "Salvando..." : "Salvar Anotações"}
                  </button>
                </div>
              </div>

              {/* Controle de Status no Modal */}
              <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between">
                <span className="text-xs text-stone-400">Alterar acesso do aluno:</span>
                <div className="flex items-center gap-2">
                  {alunoSelecionado.status !== "ativo" && (
                    <button
                      type="button"
                      onClick={() => alterarStatus(alunoSelecionado.id, "ativo")}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white transition-colors"
                    >
                      Aprovar & Ativar Acesso
                    </button>
                  )}
                  {alunoSelecionado.status !== "bloqueado" && (
                    <button
                      type="button"
                      onClick={() => alterarStatus(alunoSelecionado.id, "bloqueado")}
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-400 transition-colors"
                    >
                      Bloquear Aluno
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Dedicado de Gestão e Liberação de Patentes */}
      {alunoGerenciandoPatente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/85 backdrop-blur-md transition-opacity"
            onClick={() => setAlunoGerenciandoPatente(null)}
          />

          {/* Conteúdo do Modal */}
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl border border-amber-500/30 bg-[#131217] p-4 sm:p-8 shadow-2xl shadow-black z-10">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-white/[0.08]">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="flex h-11 w-11 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-400 shadow-lg">
                  <Trophy className="h-5 w-5 sm:h-7 sm:w-7" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg sm:text-2xl font-bold text-white tracking-tight truncate">
                      Liberar & Gerenciar Patentes
                    </h2>
                    <span className="rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider">
                      Mentoria
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-stone-300 mt-1 truncate">
                    Aluno(a): <strong className="text-white">{alunoGerenciandoPatente.full_name}</strong> •{" "}
                    <span className="text-stone-400">{alunoGerenciandoPatente.email}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAlunoGerenciandoPatente(null)}
                className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-stone-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Aviso Explicativo da Regra das Patentes */}
            <div className="mt-6 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 sm:p-5 flex items-start gap-3.5">
              <Sparkles className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-stone-200 leading-relaxed">
                <p className="font-bold text-amber-300 mb-1">
                  Como funciona a evolução de patentes:
                </p>
                <p>
                  • <strong>Nível 1 (Organizador Aprendiz)</strong>: É concedida automaticamente pelo sistema quando o aluno conclui os 7 passos do onboarding no aplicativo.
                </p>
                <p className="mt-1">
                  • <strong>Níveis 2 a 5</strong>: São liberadas <strong>exclusivamente por você</strong>, conforme o aluno atinge as metas financeiras estabelecidas na mentoria.
                </p>
                <p className="mt-1">
                  • <strong>Regressão</strong>: Se o aluno descuidar do orçamento ou perder disciplina, você pode <strong>regredir o nível a qualquer momento</strong> clicando no botão correspondente.
                </p>
              </div>
            </div>

            {/* Banner da Patente Atual e Ação Rápida de Avanço */}
            <div className="mt-6 rounded-2xl border border-white/10 bg-gradient-to-r from-[#1b1722] via-[#16141a] to-[#121215] p-5 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="shrink-0">
                  <EscudoPatente
                    nivel={
                      alunoGerenciandoPatente.patente_nivel && alunoGerenciandoPatente.patente_nivel > 0
                        ? alunoGerenciandoPatente.patente_nivel
                        : 1
                    }
                    bloqueado={!alunoGerenciandoPatente.patente_nivel || alunoGerenciandoPatente.patente_nivel === 0}
                    tamanho="md"
                  />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Situação Atual do Aluno
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    {alunoGerenciandoPatente.patente_nivel && alunoGerenciandoPatente.patente_nivel > 0
                      ? `Nível ${alunoGerenciandoPatente.patente_nivel}: ${getPatentePorNivel(alunoGerenciandoPatente.patente_nivel)?.titulo}`
                      : "Nível 0: Sem Patente (Iniciante)"}
                  </h3>
                  <p className="text-xs text-stone-400 mt-0.5">
                    {alunoGerenciandoPatente.patente_nivel && alunoGerenciandoPatente.patente_nivel > 0
                      ? getPatentePorNivel(alunoGerenciandoPatente.patente_nivel)?.descricao
                      : "Aluno ainda não concluiu o checklist passo a passo ou teve a patente removida."}
                  </p>
                </div>
              </div>

              {/* Botão de Avanço Imediato para a Próxima Patente */}
              {(alunoGerenciandoPatente.patente_nivel || 0) < 5 && (
                <button
                  type="button"
                  onClick={() =>
                    alterarPatente(
                      alunoGerenciandoPatente.id,
                      (alunoGerenciandoPatente.patente_nivel || 0) + 1
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:brightness-110 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-orange-950/40 hover:scale-105 active:scale-95 transition-all shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    Liberar Próxima Patente (Nível {(alunoGerenciandoPatente.patente_nivel || 0) + 1})
                  </span>
                </button>
              )}
            </div>

            {/* Grade com Todas as 5 Patentes + Nível 0 para Liberação Direta */}
            <div className="mt-6 space-y-3.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                Selecione a patente desejada para o aluno:
              </h4>

              {/* Nível 0: Sem Patente */}
              <div
                className={cn(
                  "rounded-2xl p-4 border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4",
                  (alunoGerenciandoPatente.patente_nivel || 0) === 0
                    ? "border-white/40 bg-white/[0.06] shadow-md"
                    : "border-white/[0.06] bg-white/[0.02] opacity-75 hover:opacity-100"
                )}
              >
                <div className="flex items-center gap-4">
                  <div className="h-12 w-12 rounded-xl bg-stone-800/80 border border-white/10 flex items-center justify-center text-sm font-bold text-stone-400 shrink-0">
                    0
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h5 className="text-sm font-bold text-white">Nível 0 — Sem Patente (Iniciante)</h5>
                      {(alunoGerenciandoPatente.patente_nivel || 0) === 0 && (
                        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                          ATUAL
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-400 mt-0.5">
                      Fase de entrada. Aluno ainda não concluiu o onboarding inicial.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={(alunoGerenciandoPatente.patente_nivel || 0) === 0}
                  onClick={() => alterarPatente(alunoGerenciandoPatente.id, 0)}
                  className="rounded-xl border border-white/10 hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-stone-300 disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer self-start sm:self-auto shrink-0"
                >
                  {(alunoGerenciandoPatente.patente_nivel || 0) === 0 ? "Patente Atual" : "Definir como Nível 0"}
                </button>
              </div>

              {/* Níveis 1 a 5 */}
              {PATENTES.map((patente) => {
                const nivelAtual = alunoGerenciandoPatente.patente_nivel || 0;
                const isAtual = nivelAtual === patente.nivel;
                const isAlcancada = nivelAtual >= patente.nivel;
                const isProxima = nivelAtual + 1 === patente.nivel;

                return (
                  <div
                    key={patente.id}
                    className={cn(
                      "rounded-2xl p-4 sm:p-5 border transition-all flex flex-col md:flex-row md:items-center justify-between gap-5",
                      isAtual
                        ? `border-amber-400/80 bg-gradient-to-r ${patente.corGradiente} ring-2 ring-amber-400/40 shadow-xl`
                        : isAlcancada
                        ? "border-emerald-500/30 bg-emerald-500/[0.04]"
                        : isProxima
                        ? "border-amber-500/30 bg-amber-500/[0.03]"
                        : "border-white/[0.05] bg-white/[0.01] opacity-70 hover:opacity-95"
                    )}
                  >
                    <div className="flex items-start sm:items-center gap-4">
                      <div className="shrink-0 transition-transform hover:scale-105 duration-200">
                        <EscudoPatente
                          nivel={patente.nivel}
                          bloqueado={!isAlcancada}
                          tamanho="md"
                        />
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">Nível {patente.nivel}</span>
                          <span className="text-stone-500">•</span>
                          <h5 className="text-sm sm:text-base font-bold text-white">
                            {patente.titulo}
                          </h5>

                          {isAtual ? (
                            <span className="rounded-full bg-amber-400 text-black px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-sm">
                              ⭐ PATENTE ATUAL
                            </span>
                          ) : isAlcancada ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              CONQUISTADA
                            </span>
                          ) : isProxima ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300 animate-pulse">
                              <Sparkles className="h-3 w-3" />
                              PRÓXIMA META
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] border border-white/10 px-2 py-0.5 text-[10px] font-medium text-stone-400">
                              <Lock className="h-3 w-3" />
                              BLOQUEADA
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-stone-300 mt-1 max-w-xl">
                          {patente.descricao}
                        </p>

                        <div className="mt-2.5 flex items-center gap-2 flex-wrap text-xs">
                          <span className="font-semibold text-stone-300">Meta:</span>
                          <span className="text-stone-400">{patente.criterio}</span>
                        </div>
                      </div>
                    </div>

                    {/* Botões de Ação para cada Patente */}
                    <div className="self-end md:self-center shrink-0">
                      {isAtual ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/20 px-4 py-2 text-xs font-bold text-white shadow-inner">
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          Patente Ativa
                        </span>
                      ) : isAlcancada ? (
                        <button
                          type="button"
                          onClick={() => alterarPatente(alunoGerenciandoPatente.id, patente.nivel)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-4 py-2 text-xs font-bold text-amber-300 transition-all cursor-pointer hover:scale-105"
                          title="Regredir ou reposicionar aluno nesta patente"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Regredir para Nível {patente.nivel}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => alterarPatente(alunoGerenciandoPatente.id, patente.nivel)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-950/40 transition-all cursor-pointer hover:scale-105"
                          title={`Liberar patente Nível ${patente.nivel} para este aluno`}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Liberar Nível {patente.nivel}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Rodapé do Modal */}
            <div className="mt-6 pt-5 border-t border-white/[0.08] flex items-center justify-end">
              <button
                type="button"
                onClick={() => setAlunoGerenciandoPatente(null)}
                className="rounded-xl border border-white/10 hover:bg-white/5 px-5 py-2.5 text-xs font-semibold text-stone-300 hover:text-white transition-colors cursor-pointer"
              >
                Concluir &amp; Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dedicado de Adicionar Dias Gratuitos / Bônus */}
      {alunoGerenciandoBonus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/85 backdrop-blur-md transition-opacity"
            onClick={() => setAlunoGerenciandoBonus(null)}
          />

          {/* Conteúdo do Modal */}
          <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-amber-500/30 bg-[#141318] p-5 sm:p-7 shadow-2xl shadow-black z-10">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-400 shadow-lg">
                  <Gift className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                    Adicionar Dias Gratuitos
                  </h2>
                  <p className="text-xs text-stone-300 truncate">
                    Aluno(a): <strong className="text-white">{alunoGerenciandoBonus.full_name}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAlunoGerenciandoBonus(null)}
                className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              {/* Status Atual do Aluno */}
              <div className="rounded-2xl bg-black/40 border border-white/[0.08] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-400">E-mail:</span>
                  <span className="text-white font-medium truncate max-w-[240px]">
                    {alunoGerenciandoBonus.email}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-400">Plano Atual:</span>
                  <span className="font-bold">
                    {alunoGerenciandoBonus.plan === "vitalicio" ? (
                      <span className="inline-flex items-center gap-1 text-purple-300 font-bold">
                        <Sparkles className="h-3 w-3 text-amber-400" />
                        Vitalício — Acesso Permanente
                      </span>
                    ) : (
                      <span className="text-orange-400">
                        {getPlanByCode(alunoGerenciandoBonus.plan).name}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-400">Validade Atual:</span>
                  <span className="font-semibold text-white">
                    {(() => {
                      const info = getInfoAcesso(alunoGerenciandoBonus);
                      if (info.isVitalicio)
                        return (
                          <span className="text-purple-300 font-bold flex items-center gap-1">
                            <Sparkles className="h-3 w-3 text-amber-400" />
                            Acesso Vitalício (Permanente)
                          </span>
                        );
                      if (info.isRenovado)
                        return <span className="text-emerald-400">Plano Renovado (Livre)</span>;
                      if (info.isExpirado)
                        return (
                          <span className="text-rose-400">
                            Expirado em {info.dataExpiracaoFormatada || "Data Indisponível"}
                          </span>
                        );
                      if (info.temBonusAtivo)
                        return (
                          <span className="text-amber-300">
                            Até {info.dataExpiracaoFormatada} ({info.diasRestantes}d restantes)
                          </span>
                        );
                      return <span className="text-stone-400">Sem prazo definido</span>;
                    })()}
                  </span>
                </div>
              </div>

              {/* Escolha Rápida de Dias (Presets) */}
              <div>
                <label className="text-xs font-bold text-white block mb-2">
                  Escolha Rápida de Bônus:
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "+3 dias", dias: 3 },
                    { label: "+7 dias (1 sem)", dias: 7 },
                    { label: "+15 dias", dias: 15 },
                    { label: "+30 dias (1 mês)", dias: 30 },
                    { label: "+60 dias (2 meses)", dias: 60 },
                    { label: "+90 dias (3 meses)", dias: 90 },
                  ].map((preset) => (
                    <button
                      key={preset.dias}
                      type="button"
                      onClick={() => setDiasBonusInput(preset.dias)}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        diasBonusInput === preset.dias
                          ? "bg-amber-500 text-black border-amber-400 shadow-md shadow-amber-950/40 scale-[1.02]"
                          : "border-white/10 bg-white/[0.04] text-stone-300 hover:bg-white/[0.08] hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Input Customizado de Dias */}
              <div>
                <label className="text-xs font-bold text-white block mb-1.5">
                  Ou digite a quantidade exata de dias:
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="1"
                    max="3650"
                    value={diasBonusInput}
                    onChange={(e) =>
                      setDiasBonusInput(Math.max(1, parseInt(e.target.value) || 1))
                    }
                    className="w-full rounded-xl bg-black/50 border border-white/15 px-4 py-2.5 text-sm text-white font-bold outline-none focus:border-amber-400 transition-colors"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-stone-400 font-semibold pointer-events-none">
                    dias bônus
                  </span>
                </div>
              </div>

              {/* Modo de Cálculo: Estender ou A partir de hoje */}
              {alunoGerenciandoBonus.access_expires_at &&
                new Date(alunoGerenciandoBonus.access_expires_at) > new Date() && (
                  <div>
                    <label className="text-xs font-bold text-white block mb-1.5">
                      Como aplicar estes dias:
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setModoCalculoBonus("estender")}
                        className={`p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer text-left ${
                          modoCalculoBonus === "estender"
                            ? "border-amber-400 bg-amber-500/20 text-white"
                            : "border-white/10 bg-white/[0.02] text-stone-400 hover:text-white"
                        }`}
                      >
                        <span className="block font-bold">Estender Vencimento</span>
                        <span className="text-[10px] text-stone-400">
                          Soma aos dias que ele já possui
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoCalculoBonus("hoje")}
                        className={`p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer text-left ${
                          modoCalculoBonus === "hoje"
                            ? "border-amber-400 bg-amber-500/20 text-white"
                            : "border-white/10 bg-white/[0.02] text-stone-400 hover:text-white"
                        }`}
                      >
                        <span className="block font-bold">A partir de Hoje</span>
                        <span className="text-[10px] text-stone-400">
                          Hoje + {diasBonusInput} dias
                        </span>
                      </button>
                    </div>
                  </div>
                )}

              {/* Pré-visualização do Novo Término */}
              <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-500/30 p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block mb-1">
                  Pré-visualização do Acesso Liberado
                </span>
                <p className="text-xs sm:text-sm font-semibold text-white flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>
                    Acesso garantido até{" "}
                    <strong className="text-amber-300">
                      {(() => {
                        const agora = new Date();
                        const temPrazo =
                          alunoGerenciandoBonus.access_expires_at &&
                          new Date(alunoGerenciandoBonus.access_expires_at) > agora;
                        const base =
                          modoCalculoBonus === "estender" && temPrazo
                            ? new Date(alunoGerenciandoBonus.access_expires_at!)
                            : agora;
                        const nova = new Date(
                          base.getTime() + diasBonusInput * 24 * 60 * 60 * 1000
                        );
                        return nova.toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "long",
                          year: "numeric",
                        });
                      })()}
                    </strong>
                  </span>
                </p>
                <p className="text-[11px] text-stone-300 mt-1.5 leading-snug">
                  O status do aluno será ativado imediatamente. Caso não renove o plano até essa data, ele será bloqueado automaticamente com a mensagem padrão de suporte para renovação.
                </p>
              </div>

              {/* Checkbox: Marcar como Plano Renovado */}
              <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-black/40 border border-white/[0.08] cursor-pointer hover:border-white/20 transition-colors">
                <input
                  type="checkbox"
                  checked={marcarRenovado}
                  onChange={(e) => setMarcarRenovado(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-600 text-emerald-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                />
                <div>
                  <span className="text-xs font-bold text-white block">
                    Marcar como Plano Renovado
                  </span>
                  <span className="text-[11px] text-stone-400 block leading-tight mt-0.5">
                    Marque se o cliente realizou pagamento ou renovação formal, isentando-o de bloqueio automático por prazo de bônus.
                  </span>
                </div>
              </label>

              {/* Botões de Ação */}
              <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => revogarAcessoOuBloquear(alunoGerenciandoBonus)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold text-xs transition-colors cursor-pointer"
                >
                  Bloquear Acesso Agora
                </button>

                <div className="w-full sm:w-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAlunoGerenciandoBonus(null)}
                    className="w-1/2 sm:w-auto px-4 py-2.5 rounded-xl border border-white/10 hover:bg-white/5 text-stone-300 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={salvandoBonus}
                    onClick={salvarBonusDias}
                    className="w-1/2 sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400 text-black font-black text-xs hover:brightness-110 shadow-lg shadow-orange-950/50 disabled:opacity-60 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Gift className="h-4 w-4" />
                    <span>
                      {salvandoBonus ? "Salvando..." : `Conceder +${diasBonusInput} Dias`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

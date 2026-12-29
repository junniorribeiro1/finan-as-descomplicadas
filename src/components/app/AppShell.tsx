import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  LayoutGrid,
  Receipt,
  ShoppingBag,
  CreditCard,
  CircleArrowDown,
  PiggyBank,
  Landmark,
  TrendingUp,
  Tag,
  Users,
  CircleHelp,
  Upload,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Menu,
  X,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Clock,
  User,
  KeyRound,
  Building2,
  Crown,
  ArrowUpRight,
} from "lucide-react";
import { useState, useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { PassoAPassoWidget } from "@/components/app/PassoAPassoWidget";
import { PlanosRenovacaoModal } from "@/components/app/PlanosRenovacaoModal";
import { usePeriodoAtivo, setPeriodoAtivo } from "@/lib/periodo";
import { normalizeAccountType, getPlanByCode, checkUserAccess } from "@/lib/plans";

export const menuItens = [
  { rotulo: "Dashboard", to: "/dashboard", icone: LayoutGrid },
  { rotulo: "Gastos Fixos", to: "/gastos-fixos", icone: Receipt },
  { rotulo: "Gastos Variáveis", to: "/gastos-variaveis", icone: ShoppingBag },
  { rotulo: "Cartões de Crédito", to: "/cartao-de-credito", icone: CreditCard },
  { rotulo: "Entradas", to: "/recebimentos", icone: CircleArrowDown },
  { rotulo: "Cofrinhos", to: "/cofrinhos", icone: PiggyBank },
  { rotulo: "Investimentos", to: "/investimentos", icone: TrendingUp },
  { rotulo: "Bancos", to: "/bancos", icone: Landmark },
  { rotulo: "Categorias", to: "/categorias", icone: Tag },
  { rotulo: "Ajuda", to: "/ajuda", icone: CircleHelp },
] as const;

function Marca() {
  return (
    <Link to="/dashboard" className="flex items-center gap-3 px-1 py-1 group">
      {/* Moeda Dourada IA / Ícone da marca OrganizAI */}
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center transition-transform duration-200 group-hover:scale-105">
        <picture>
          <source srcSet="/logo.webp" type="image/webp" />
          <img
            src="/logo.png"
            alt="Organiz.AI"
            width={40}
            height={40}
            decoding="async"
            className="h-10 w-10 object-contain drop-shadow-[0_2px_10px_rgba(249,115,22,0.25)]"
          />
        </picture>
      </div>
      <div className="flex flex-col leading-tight">
        <span className="font-display text-[1.12rem] font-bold tracking-tight text-white">
          Organiz<span className="text-[#F97316] font-black">.AI</span>
        </span>
        <span className="text-[0.7rem] text-stone-400 font-normal tracking-normal">
          Sua vida financeira
        </span>
      </div>
    </Link>
  );
}

function NavItem({
  to,
  rotulo,
  Icone,
  onClick,
}: {
  to: string;
  rotulo: string;
  Icone: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  onClick?: (() => void) | undefined;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      activeOptions={{ exact: to === "/dashboard" }}
      className="group flex items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-[0.875rem] font-medium text-stone-200 transition-all hover:bg-white/[0.06] hover:text-white data-[status=active]:bg-[#2c170d] data-[status=active]:text-[#f97316] data-[status=active]:font-semibold"
    >
      <Icone
        className="h-5 w-5 shrink-0 text-stone-300 transition-colors group-hover:text-white group-data-[status=active]:text-[#f97316]"
        strokeWidth={1.85}
      />
      <span className="truncate">{rotulo}</span>
    </Link>
  );
}

function SamyAjudaCard({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="mt-4 pt-3 border-t border-white/[0.06]">
      <div className="relative overflow-hidden rounded-2xl border border-purple-500/20 bg-gradient-to-b from-[#1f122c]/90 via-[#160c20]/95 to-[#0f0717] p-3.5 shadow-lg shadow-purple-950/20">
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-purple-500/40">
            <img
              src="/vera-avatar.jpg"
              alt="Samy"
              className="h-full w-full object-cover"
              onError={(e) => {
                // Fallback caso a imagem não carregue
                (e.target as HTMLElement).style.display = "none";
              }}
            />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-white leading-tight">Precisa de ajuda?</h4>
            <p className="text-[0.68rem] text-purple-300/80">Fale com a Samy</p>
          </div>
        </div>
        <p className="mt-2 text-[0.7rem] text-stone-300 leading-snug">
          Sua assistente financeira com IA.
        </p>
        <Link
          to="/vera-gerente"
          onClick={onNavigate}
          className="mt-2.5 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 py-1.5 px-3 text-[0.75rem] font-semibold text-white shadow-md shadow-purple-900/30 transition-all hover:brightness-110"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Falar com a Samy
        </Link>
      </div>
    </div>
  );
}

export function AppShell({
  titulo,
  descricao,
  children,
}: {
  titulo?: string;
  descricao?: string;
  children: ReactNode;
}) {
  const {
    user,
    session,
    profile,
    loading,
    isAdmin,
    isPending,
    isBlocked,
    isAccessExpired,
    isPermanentAccess,
    signOut,
  } = useAuth();
  const navigate = useNavigate();

  const [aberto, setAberto] = useState(false);
  const [menuUsuarioAberto, setMenuUsuarioAberto] = useState(false);
  const [menuUsuarioMobileAberto, setMenuUsuarioMobileAberto] = useState(false);
  const [modalPlanosAberto, setModalPlanosAberto] = useState(false);

  const planoAtual = getPlanByCode(profile?.plan);
  const infoAcesso = checkUserAccess(profile, isAdmin);

  // Escuta requisição global para abrir o modal de planos de qualquer parte do app
  useEffect(() => {
    const handleAbrirPlanos = () => setModalPlanosAberto(true);
    window.addEventListener("organizai_abrir_planos", handleAbrirPlanos);
    return () => window.removeEventListener("organizai_abrir_planos", handleAbrirPlanos);
  }, []);

  const [tipoConta, setTipoConta] = useState<"pessoal" | "empresa">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("organizai_tipo_conta") as "pessoal" | "empresa") || "pessoal";
    }
    return "pessoal";
  });

  const mudarTipoConta = (novo: "pessoal" | "empresa") => {
    setTipoConta(novo);
    if (typeof window !== "undefined") {
      localStorage.setItem("organizai_tipo_conta", novo);
      window.dispatchEvent(new CustomEvent("organizai_tipo_conta_sync", { detail: novo }));
    }
  };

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

  const modalidadeUsuario = normalizeAccountType(profile?.account_type);

  // Se o usuário possui apenas controle pessoal (pf) ou apenas empresarial (pj), sincroniza tipoConta
  useEffect(() => {
    if (modalidadeUsuario === "pf" && tipoConta !== "pessoal") {
      mudarTipoConta("pessoal");
    } else if (modalidadeUsuario === "pj" && tipoConta !== "empresa") {
      mudarTipoConta("empresa");
    }
  }, [modalidadeUsuario, tipoConta]);

  const periodo = usePeriodoAtivo();
  const mes = periodo.mesTexto;
  const ano = String(periodo.ano);
  const [tema, setTema] = useState<"dark" | "light">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("organizai_theme") as "dark" | "light") || "dark";
    }
    return "dark";
  });

  const alternarTema = () => {
    const novoTema = tema === "dark" ? "light" : "dark";
    setTema(novoTema);
    if (typeof window !== "undefined") {
      localStorage.setItem("organizai_theme", novoTema);
    }
  };

  // Fecha o menu de opções do usuário se clicar fora
  useEffect(() => {
    const handleClickFora = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".user-menu-container")) {
        setMenuUsuarioAberto(false);
        setMenuUsuarioMobileAberto(false);
      }
    };
    window.addEventListener("click", handleClickFora);
    return () => window.removeEventListener("click", handleClickFora);
  }, []);

  // Proteção de rota: Redireciona para /login se não estiver autenticado
  useEffect(() => {
    if (!loading && !session) {
      const currentPath =
        typeof window !== "undefined"
          ? window.location.pathname === "/app"
            ? "/dashboard"
            : window.location.pathname
          : "/dashboard";
      navigate({ to: "/login", search: { redirect: currentPath } });
    }
  }, [loading, session, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0d0d0d] flex flex-col items-center justify-center">
        <div className="relative flex h-14 w-14 items-center justify-center animate-pulse">
          <img
            src="/logo.png"
            alt="Organiz.AI"
            className="h-14 w-14 object-contain drop-shadow-[0_0_25px_rgba(249,115,22,0.4)]"
          />
        </div>
        <p className="mt-4 text-xs text-stone-400 font-medium">
          Carregando Organiz<span className="text-[#F97316] font-bold">.AI</span>...
        </p>
      </div>
    );
  }

  if (!session) {
    return null;
  }

  // Se o aluno estiver com cadastro pendente de aprovação pela administradora
  if (isPending) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center p-6 text-center text-white selection:bg-amber-500/30">
        <div className="max-w-md w-full rounded-3xl border border-amber-500/25 bg-[#141311] p-8 sm:p-10 shadow-2xl shadow-amber-950/20">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 mb-6 shadow-lg shadow-amber-950/40">
            <Clock className="h-8 w-8 animate-pulse" />
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Cadastro em Análise
          </h2>
          <p className="mt-3 text-xs text-stone-300 leading-relaxed">
            Olá, <strong className="text-white">{user?.email}</strong>! Sua conta no Organiz.AI foi criada com sucesso e está aguardando a liberação da mentoria.
          </p>
          <div className="mt-4 rounded-xl bg-white/[0.04] border border-white/[0.06] p-3 text-left">
            <span className="text-[11px] text-[#F97316] font-bold block mb-1">
              Status do seu acesso:
            </span>
            <p className="text-[11px] text-stone-400 leading-snug">
              A aprovação é feita manualmente pela equipe da Natália Rodolfo para garantir o acompanhamento individualizado. Assim que liberado no painel, seu acesso será ativado.
            </p>
          </div>
          <div className="mt-6 flex flex-col gap-3">
            <a
              href="https://wa.me/5577981381477?text=Ol%C3%A1!%20Acabei%20de%20me%20cadastrar%20no%20Organiz.AI%20e%20gostaria%20de%20solicitar%20a%20aprova%C3%A7%C3%A3o%20do%20meu%20acesso."
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 text-xs font-bold text-white shadow-lg shadow-emerald-950/40 transition-colors"
            >
              Avisar a Mentoria no WhatsApp
            </a>
            <div className="text-center py-0.5">
              <span className="text-[11px] text-stone-400">
                Ou solicite por e-mail:{" "}
                <a
                  href="mailto:suporte@nataliarodolfo.com.br"
                  className="text-amber-400 hover:underline font-semibold"
                >
                  suporte@nataliarodolfo.com.br
                </a>
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate({ to: "/login" });
              }}
              className="w-full rounded-xl border border-white/10 hover:bg-white/5 py-2.5 text-xs font-semibold text-stone-300 transition-colors"
            >
              Encerrar Sessão
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Se o aluno estiver com status bloqueado pela coordenação ou com prazo de bônus expirado
  if (isBlocked) {
    const isExpired = Boolean(
      isAccessExpired && profile?.plan !== "vitalicio"
    );

    const dataExpiracao = profile?.access_expires_at
      ? new Date(profile.access_expires_at).toLocaleDateString("pt-BR")
      : null;

    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center p-6 text-center text-white selection:bg-rose-500/30">
        <div className="max-w-md w-full rounded-3xl border border-rose-500/25 bg-[#141214] p-8 sm:p-10 shadow-2xl shadow-rose-950/30">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 mb-6 shadow-lg shadow-rose-950/40">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            {isExpired ? "Período de Acesso Expirado" : "Acesso em Análise ou Suspenso"}
          </h2>
          <p className="mt-3 text-xs text-stone-400 leading-relaxed">
            {isExpired ? (
              <>
                Olá, <strong className="text-white">{user?.email}</strong>. O seu período de bônus ou dias gratuitos no Organiz.AI encerrou{dataExpiracao ? ` em ${dataExpiracao}` : ""} e seu plano ainda não foi renovado. Para continuar aproveitando todas as ferramentas e métricas, entre em contato com nosso suporte para renovar seu plano.
              </>
            ) : (
              <>
                Olá, <strong className="text-white">{user?.email}</strong>. Seu acesso aos módulos do Organiz.AI está temporariamente bloqueado ou aguardando aprovação da mentoria.
              </>
            )}
          </p>
          <div className="mt-8 flex flex-col gap-3">
            {isExpired && (
              <button
                type="button"
                onClick={() => setModalPlanosAberto(true)}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 py-3 text-xs font-bold text-white shadow-lg shadow-orange-950/40 transition-all cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>Ver Planos Disponíveis para Renovar</span>
              </button>
            )}
            <a
              href={`https://wa.me/5577981381477?text=${encodeURIComponent(
                isExpired
                  ? "Olá! Meu período de dias gratuitos/bônus no Organiz.AI encerrou e gostaria de falar com o suporte para renovar meu plano e continuar utilizando o app."
                  : "Olá! Sou aluno(a) do Organiz.AI e gostaria de verificar a liberação do meu acesso."
              )}`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 text-xs font-bold text-white shadow-lg shadow-emerald-950/40 transition-colors"
            >
              {isExpired ? "Falar no WhatsApp para Renovar Plano" : "Falar no WhatsApp da Mentoria"}
            </a>
            <div className="text-center py-0.5">
              <span className="text-[11px] text-stone-400">
                Ou fale com o suporte:{" "}
                <a
                  href="mailto:suporte@nataliarodolfo.com.br"
                  className="text-rose-400 hover:underline font-semibold"
                >
                  suporte@nataliarodolfo.com.br
                </a>
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate({ to: "/login" });
              }}
              className="w-full rounded-xl border border-white/10 hover:bg-white/5 py-2.5 text-xs font-semibold text-stone-300 transition-colors"
            >
              Encerrar Sessão
            </button>
          </div>
        </div>
      </div>
    );
  }

  const inicial = (
    profile?.full_name?.[0] ||
    user?.user_metadata?.full_name?.[0] ||
    user?.email?.[0] ||
    "U"
  ).toUpperCase();
  const nomeUsuario =
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Usuário";

  return (
    <div
      className={cn(
        "min-h-[100dvh] font-sans transition-colors duration-200",
        tema === "light"
          ? "organizai-theme-light bg-[#f8f9fc] text-slate-900"
          : "organizai-theme-dark bg-[#0d0d0d] text-foreground"
      )}
    >
      {/* Sidebar Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17rem] flex-col border-r border-white/[0.06] bg-[#0d0d0d] px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] lg:flex">
        <Marca />

        {/* Botão de Destaque para o Painel Admin (somente Administrador) */}
        {isAdmin && (
          <Link
            to="/admin"
            className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-amber-500/15 via-[#F97316]/15 to-transparent border border-[#F97316]/30 px-3 py-2 text-xs font-bold text-[#F97316] hover:brightness-125 transition-all shadow-sm shadow-orange-950/30"
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" />
              Painel Admin
            </span>
            <span className="text-[10px] bg-[#F97316] text-black px-1.5 py-0.5 rounded-md font-black tracking-wider">
              GESTOR
            </span>
          </Link>
        )}
        <div className="mt-6 flex-1 overflow-y-auto pr-1">
          <nav className="space-y-1">
            {menuItens.map((i) => (
              <NavItem key={i.to} to={i.to} rotulo={i.rotulo} Icone={i.icone} />
            ))}
          </nav>
        </div>
        <SamyAjudaCard />

        {/* Seção do Usuário no Rodapé da Sidebar */}
        <div className="user-menu-container relative mt-3 pt-3 border-t border-white/[0.06]">
          {/* Menu Popup do Usuário */}
          {menuUsuarioAberto && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl border border-white/10 bg-[#161618] p-1.5 shadow-2xl backdrop-blur-md z-40 animate-in fade-in slide-in-from-bottom-2">
              <Link
                to="/perfil"
                onClick={() => setMenuUsuarioAberto(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <User className="h-4 w-4 text-orange-400" />
                <span>Meu Perfil</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuUsuarioAberto(false);
                  setModalPlanosAberto(true);
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/10 transition-colors cursor-pointer text-left"
              >
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>Planos & Renovação</span>
              </button>
              <Link
                to="/segundo-usuario"
                onClick={() => setMenuUsuarioAberto(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <Users className="h-4 w-4 text-purple-400" />
                <span>Compartilhamento</span>
              </Link>
              <Link
                to="/perfil"
                search={{ acao: "alterar-senha" }}
                onClick={() => setMenuUsuarioAberto(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <KeyRound className="h-4 w-4 text-amber-400" />
                <span>Alterar Senha</span>
              </Link>
              <div className="my-1 border-t border-white/[0.06]" />
              <button
                type="button"
                onClick={async () => {
                  setMenuUsuarioAberto(false);
                  await signOut();
                  navigate({ to: "/login" });
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sair da Conta</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuUsuarioAberto((prev) => !prev);
              }}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left hover:opacity-90 transition-opacity group cursor-pointer"
              title="Opções do usuário"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-orange-500/50 bg-[#1c120c] text-xs font-bold text-orange-400">
                {inicial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-stone-200 truncate max-w-[105px]">
                  {nomeUsuario}
                </p>
                <p className="text-[10px] text-stone-500 truncate max-w-[105px]">
                  {user?.email}
                </p>
                <p className="text-[10px] text-amber-400 font-semibold truncate max-w-[105px] leading-tight mt-0.5">
                  {planoAtual.shortName} • {infoAcesso.dataExpiracaoFormatada || (isPermanentAccess ? "Vitalício" : "Ativo")}
                </p>
              </div>
              <ChevronUp
                className={cn(
                  "h-3.5 w-3.5 text-stone-400 transition-transform duration-200 shrink-0 mr-1",
                  menuUsuarioAberto ? "rotate-180" : ""
                )}
              />
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate({ to: "/login" });
              }}
              title="Sair da conta"
              className="grid h-8 w-8 place-items-center rounded-lg text-stone-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {aberto && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Fechar menu"
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setAberto(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-[17.5rem] flex-col border-r border-white/10 bg-[#0d0d0d] px-4 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl">
            <div className="flex items-center justify-between">
              <Marca />
              <button
                onClick={() => setAberto(false)}
                className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-stone-400 hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => setAberto(false)}
                className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-amber-500/15 via-[#F97316]/15 to-transparent border border-[#F97316]/30 px-3 py-2 text-xs font-bold text-[#F97316]"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  Painel Admin
                </span>
                <span className="text-[10px] bg-[#F97316] text-black px-1.5 py-0.5 rounded-md font-black tracking-wider">
                  GESTOR
                </span>
              </Link>
            )}
            <div className="mt-6 flex-1 overflow-y-auto pr-1">
              <nav className="space-y-1">
                {menuItens.map((i) => (
                  <NavItem
                    key={i.to}
                    to={i.to}
                    rotulo={i.rotulo}
                    Icone={i.icone}
                    onClick={() => setAberto(false)}
                  />
                ))}
              </nav>
            </div>
            <SamyAjudaCard onNavigate={() => setAberto(false)} />

            {/* Seção do Usuário Mobile */}
            <div className="user-menu-container relative mt-3 pt-3 border-t border-white/[0.06]">
              {menuUsuarioMobileAberto && (
                <div className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl border border-white/10 bg-[#161618] p-1.5 shadow-2xl backdrop-blur-md z-40 animate-in fade-in slide-in-from-bottom-2">
                  <Link
                    to="/perfil"
                    onClick={() => {
                      setMenuUsuarioMobileAberto(false);
                      setAberto(false);
                    }}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors"
                  >
                    <User className="h-4 w-4 text-orange-400" />
                    <span>Meu Perfil</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuUsuarioMobileAberto(false);
                      setAberto(false);
                      setModalPlanosAberto(true);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/10 transition-colors cursor-pointer text-left"
                  >
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    <span>Planos & Renovação</span>
                  </button>
                  <Link
                    to="/segundo-usuario"
                    onClick={() => {
                      setMenuUsuarioMobileAberto(false);
                      setAberto(false);
                    }}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors"
                  >
                    <Users className="h-4 w-4 text-purple-400" />
                    <span>Compartilhamento</span>
                  </Link>
                  <Link
                    to="/perfil"
                    search={{ acao: "alterar-senha" }}
                    onClick={() => {
                      setMenuUsuarioMobileAberto(false);
                      setAberto(false);
                    }}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors"
                  >
                    <KeyRound className="h-4 w-4 text-amber-400" />
                    <span>Alterar Senha</span>
                  </Link>
                  <div className="my-1 border-t border-white/[0.06]" />
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuUsuarioMobileAberto(false);
                      setAberto(false);
                      await signOut();
                      navigate({ to: "/login" });
                    }}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sair da Conta</span>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuUsuarioMobileAberto((prev) => !prev);
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left hover:opacity-90 transition-opacity group cursor-pointer"
                  title="Opções do usuário"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-orange-500/50 bg-[#1c120c] text-xs font-bold text-orange-400">
                    {inicial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-stone-200 truncate max-w-[105px]">
                      {nomeUsuario}
                    </p>
                    <p className="text-[10px] text-stone-500 truncate max-w-[105px]">
                      {user?.email}
                    </p>
                    <p className="text-[10px] text-amber-400 font-semibold truncate max-w-[105px] leading-tight mt-0.5">
                      {planoAtual.shortName} • {infoAcesso.dataExpiracaoFormatada || (isPermanentAccess ? "Vitalício" : "Ativo")}
                    </p>
                  </div>
                  <ChevronUp
                    className={cn(
                      "h-3.5 w-3.5 text-stone-400 transition-transform duration-200 shrink-0 mr-1",
                      menuUsuarioMobileAberto ? "rotate-180" : ""
                    )}
                  />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setAberto(false);
                    await signOut();
                    navigate({ to: "/login" });
                  }}
                  title="Sair da conta"
                  className="grid h-8 w-8 place-items-center rounded-lg text-stone-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Container */}
      <div className="lg:pl-[17rem]">
        {/* Top Navbar conforme o padrão da imagem */}
        <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#0d0d0d]/95 backdrop-blur-md pt-[env(safe-area-inset-top,0px)]">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
            {/* Lado Esquerdo: Filtros */}
            <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
              {/* Botão Menu Mobile */}
              <button
                onClick={() => setAberto(true)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 text-stone-400 hover:text-white lg:hidden"
                aria-label="Abrir menu"
              >
                <Menu className="h-4 w-4" />
              </button>

              {/* Seletor ou Indicador Pessoal / Empresarial */}
              {modalidadeUsuario === "pf" ? (
                <div className="flex items-center gap-1.5 rounded-full bg-[#181818] px-3 sm:px-4 py-1 sm:py-1.5 border border-white/[0.08] text-[11px] sm:text-xs font-semibold text-white shadow-sm shrink-0">
                  <User className="h-3.5 w-3.5 text-[#F97316]" />
                  <span>Pessoal</span>
                </div>
              ) : modalidadeUsuario === "pj" ? (
                <div className="flex items-center gap-1.5 rounded-full bg-[#181818] px-3 sm:px-4 py-1 sm:py-1.5 border border-white/[0.08] text-[11px] sm:text-xs font-semibold text-white shadow-sm shrink-0">
                  <Building2 className="h-3.5 w-3.5 text-[#F97316]" />
                  <span>Empresarial</span>
                </div>
              ) : (
                <div className="flex items-center rounded-full bg-[#181818] p-0.5 sm:p-1 border border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    onClick={() => mudarTipoConta("pessoal")}
                    className={cn(
                      "rounded-full px-2.5 sm:px-4 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition-all cursor-pointer",
                      tipoConta === "pessoal"
                        ? "bg-[#F97316] text-white shadow-md shadow-orange-950/40"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Pessoal
                  </button>
                  <button
                    type="button"
                    onClick={() => mudarTipoConta("empresa")}
                    className={cn(
                      "rounded-full px-2.5 sm:px-4 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium transition-all cursor-pointer",
                      tipoConta === "empresa"
                        ? "bg-[#F97316] text-white shadow-md shadow-orange-950/40"
                        : "text-stone-400 hover:text-stone-200"
                    )}
                  >
                    Empresarial
                  </button>
                </div>
              )}

              {/* Dropdown Este mês (Desktop/Tablet >= md) */}
              <div className="relative shrink-0 hidden md:block">
                <select
                  value={mes}
                  onChange={(e) => setPeriodoAtivo(e.target.value, ano)}
                  className="appearance-none rounded-full bg-[#181818] border border-white/[0.08] px-3 sm:px-4 py-1 sm:py-1.5 pr-7 sm:pr-8 text-xs font-medium text-white outline-none cursor-pointer hover:border-white/20 transition-colors"
                >
                  <option value="Este mês" className="bg-[#181818]">Este mês</option>
                  <option value="Janeiro" className="bg-[#181818]">Janeiro</option>
                  <option value="Fevereiro" className="bg-[#181818]">Fevereiro</option>
                  <option value="Março" className="bg-[#181818]">Março</option>
                  <option value="Abril" className="bg-[#181818]">Abril</option>
                  <option value="Maio" className="bg-[#181818]">Maio</option>
                  <option value="Junho" className="bg-[#181818]">Junho</option>
                  <option value="Julho" className="bg-[#181818]">Julho</option>
                  <option value="Agosto" className="bg-[#181818]">Agosto</option>
                  <option value="Setembro" className="bg-[#181818]">Setembro</option>
                  <option value="Outubro" className="bg-[#181818]">Outubro</option>
                  <option value="Novembro" className="bg-[#181818]">Novembro</option>
                  <option value="Dezembro" className="bg-[#181818]">Dezembro</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              </div>

              {/* Dropdown 2026 */}
              <div className="relative shrink-0 hidden md:block">
                <select
                  value={ano}
                  onChange={(e) => setPeriodoAtivo(mes, e.target.value)}
                  className="appearance-none rounded-full bg-[#181818] border border-white/[0.08] px-3.5 py-1.5 pr-7 text-xs font-medium text-white outline-none cursor-pointer hover:border-white/20 transition-colors"
                >
                  <option value="2028" className="bg-[#181818]">2028</option>
                  <option value="2027" className="bg-[#181818]">2027</option>
                  <option value="2026" className="bg-[#181818]">2026</option>
                  <option value="2025" className="bg-[#181818]">2025</option>
                  <option value="2024" className="bg-[#181818]">2024</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              </div>
            </div>

            {/* Lado Direito: Ações e Perfil */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Botão Atalho Painel Admin no Navbar */}
              {isAdmin && (
                <Link
                  to="/admin"
                  className="hidden sm:flex items-center gap-1.5 rounded-full bg-orange-500/15 border border-orange-500/30 px-3 py-1.5 text-xs font-bold text-[#F97316] hover:bg-orange-500/25 transition-colors"
                  title="Acessar Gestão da Mentoria"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Painel Admin</span>
                </Link>
              )}

              {/* Modo Claro/Escuro */}
              <button
                type="button"
                onClick={alternarTema}
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-full transition-all",
                  tema === "dark"
                    ? "text-stone-400 hover:text-white hover:bg-white/5"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                )}
                title={tema === "dark" ? "Mudar para Modo Claro" : "Mudar para Modo Escuro"}
                aria-label="Alternar tema"
              >
                {tema === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400 hover:rotate-45 transition-transform" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-600 hover:-rotate-12 transition-transform" />
                )}
              </button>

              {/* Botão Atalho Planos & Renovação no Header */}
              <button
                type="button"
                onClick={() => setModalPlanosAberto(true)}
                className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-gradient-to-r from-orange-500/15 via-amber-500/10 to-transparent hover:from-orange-500/25 hover:to-amber-500/20 px-3 py-1.5 text-xs font-bold text-orange-400 hover:text-orange-300 transition-all cursor-pointer shadow-sm shadow-orange-950/20"
                title="Ver planos e validade da assinatura"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>{planoAtual.shortName}</span>
                <span className="text-[10px] bg-orange-500/25 px-1.5 py-0.5 rounded font-semibold text-orange-300">
                  Renovar
                </span>
              </button>

              {/* Avatar do Usuário */}
              <Link
                to="/perfil"
                className="flex items-center gap-2 pl-1.5 py-1 text-stone-300 hover:text-white transition-colors"
                title="Meu perfil"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full border border-orange-500 bg-[#1c120c] text-xs font-bold text-orange-400 shadow-sm shadow-orange-950/50">
                  {inicial}
                </div>
                <span className="hidden sm:inline text-xs font-medium text-stone-300 truncate max-w-[100px]">
                  {nomeUsuario}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
              </Link>
            </div>
          </div>

          {/* Barra Mobile/Telas Menores: Seletor de Mês e Ano para visualizar entradas e saídas */}
          <div className="flex md:hidden items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2 bg-[#0d0d0d]/95">
            <span className="text-[11px] font-semibold text-stone-400 shrink-0">Período:</span>
            <div className="flex items-center gap-2 flex-1 justify-end">
              <div className="relative flex-1 max-w-[165px]">
                <select
                  aria-label="Selecionar mês"
                  value={mes}
                  onChange={(e) => setPeriodoAtivo(e.target.value, ano)}
                  className="w-full appearance-none rounded-full bg-[#181818] border border-white/[0.1] px-3 py-1.5 pr-7 text-xs font-medium text-white outline-none cursor-pointer"
                >
                  <option value="Este mês" className="bg-[#181818]">Este mês</option>
                  <option value="Janeiro" className="bg-[#181818]">Janeiro</option>
                  <option value="Fevereiro" className="bg-[#181818]">Fevereiro</option>
                  <option value="Março" className="bg-[#181818]">Março</option>
                  <option value="Abril" className="bg-[#181818]">Abril</option>
                  <option value="Maio" className="bg-[#181818]">Maio</option>
                  <option value="Junho" className="bg-[#181818]">Junho</option>
                  <option value="Julho" className="bg-[#181818]">Julho</option>
                  <option value="Agosto" className="bg-[#181818]">Agosto</option>
                  <option value="Setembro" className="bg-[#181818]">Setembro</option>
                  <option value="Outubro" className="bg-[#181818]">Outubro</option>
                  <option value="Novembro" className="bg-[#181818]">Novembro</option>
                  <option value="Dezembro" className="bg-[#181818]">Dezembro</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              </div>

              <div className="relative w-[92px] shrink-0">
                <select
                  aria-label="Selecionar ano"
                  value={ano}
                  onChange={(e) => setPeriodoAtivo(mes, e.target.value)}
                  className="w-full appearance-none rounded-full bg-[#181818] border border-white/[0.1] px-3 py-1.5 pr-7 text-xs font-medium text-white outline-none cursor-pointer"
                >
                  <option value="2028" className="bg-[#181818]">2028</option>
                  <option value="2027" className="bg-[#181818]">2027</option>
                  <option value="2026" className="bg-[#181818]">2026</option>
                  <option value="2025" className="bg-[#181818]">2025</option>
                  <option value="2024" className="bg-[#181818]">2024</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              </div>
            </div>
          </div>
        </header>

        {/* Conteúdo Principal */}
        <main className="mx-auto max-w-[1600px] px-4 pt-6 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8">
          {/* Aviso Prévio Obrigatório de Renovação (CDC Art. 6º, III e Art. 39) */}
          {infoAcesso.diasRestantes !== null && infoAcesso.diasRestantes <= 15 && infoAcesso.diasRestantes > 0 && (
            <div className="mb-6 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg shadow-orange-950/20 animate-in fade-in slide-in-from-top-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                    <span>Aviso Prévio de Renovação de Assinatura</span>
                    <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] text-amber-300 font-semibold">
                      Conforme CDC
                    </span>
                  </h4>
                  <p className="text-xs text-stone-300 mt-0.5 leading-snug">
                    Seu plano <strong>{planoAtual.name}</strong> encerra em <strong>{infoAcesso.diasRestantes} {infoAcesso.diasRestantes === 1 ? "dia" : "dias"}</strong> ({infoAcesso.dataExpiracaoFormatada}). Se não houver renovação paga contratada, seu acesso será finalizado sem cobranças automáticas indesejadas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalPlanosAberto(true)}
                className="shrink-0 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 transition-all cursor-pointer"
              >
                Ver Planos para Renovar
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Widget Flutuante Passo a Passo com Pop-up e Celebração */}
      <PassoAPassoWidget />

      {/* Modal Interativo de Planos & Renovação */}
      <PlanosRenovacaoModal
        aberto={modalPlanosAberto}
        onFechar={() => setModalPlanosAberto(false)}
        planoAtualCodigo={profile?.plan}
        accessExpiresAt={profile?.access_expires_at}
        accountType={profile?.account_type}
        isPermanentAccess={isPermanentAccess}
      />
    </div>
  );
}


import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Layout as BackofficeLayout } from "../pages/backoffice/Layout/base";
import { SignIn as BackofficeSignIn } from "../pages/backoffice/SignIn";
import { BackofficeForgotPassword } from "../pages/backoffice/SignIn/ForgotPassword";
import { SessionExpiredBackoffice } from "../pages/backoffice/SessionExpiredBackoffice";
import { useAuthBackoffice } from "../hooks/authBackoffice";
import { Logout } from "../pages/backoffice/Logout";
import GuardedRoute from "./GuardedRoute";
import { JSX, useEffect } from "react";
import Dashboard from "../pages/dashboard";
import AvisosPage from "../pages/backoffice/Avisos/AvisosPage";
import AvisosCliente from "../pages/client/AvisosCliente";
import AvisoCelular from "../pages/client/AvisoCelular";
import Team from "../pages/team";
import Contacts from "../pages/contacts";
import Invoices from "../pages/invoices";
import FormGroup from "../pages/form-group";
import FormRoom from "../pages/form-room";
import FormUser from "../pages/form-user";
import { CambioPage } from "../pages/cambiobackoffice/CambioPage";
import InvocesManagement from "../pages/gestao-invoices/InvocesManagement";
import TokensManagement from "../pages/tokens-management/TokensManagement";
import OperatorsManagement from "../pages/form-operators/OperatorsManagement";
import TrocarSenhaOperador from "../pages/backoffice/TrocarSenhaOperador";
import OperatorManager2 from "../pages/form-operators-two/OperatorsManagement2";
import OperatorManager from "../pages/form-operators/OperatorsManagement";
import OperatorsManagementPerfilEdit from "../pages/form-operators-perfil-edit/OperatorsManagementPerfilEdit";
import AdmManagementPerfilEdit from "../pages/form-adm-perfil-edit/AdmManagementPerfilEdit";
import { clienteSoCompras, useClientAuth } from "../hooks/clientAuth";
import PdvShell, { PdvLoading } from "../pages/client/dashboard/PdvShell";
// import { GestorVixHome } from "../pages/home/GestorVixHome"; // /home desativado
import ClientLogin from "../pages/client/Login";
import ClientSso from "../pages/client/ClientSso";
import ClientRegister from "../pages/client/Register";
import ClientForgotPassword from "../pages/client/ForgotPassword";
import ClientDashboard from "../pages/client/Dashboard";
import FerramentaLoja from "../pages/client/dashboard/FerramentaLoja";
import UpgradePublico from "../pages/client/dashboard/UpgradePublico";
import TrocarCaixa from "../pages/client/TrocarCaixa";
import ClientPdv from "../pages/client/Pdv";
import LojistaPedidos from "../pages/client/vendas/LojistaPedidos";
import CadastrarMinhaLoja from "../pages/client/loja/CadastrarMinhaLoja";
import ClientLoja from "../pages/client/Loja";
import ClientesList from "../pages/client/cadastros/clientes/ClientesList";
import ClienteForm from "../pages/client/cadastros/clientes/ClienteForm";
import CadastrarFormStub from "../pages/client/cadastros/clientes/CadastrarFormStub";
import ClienteArea from "../pages/client/cadastros/clientes/ClienteArea";
import ClassificacaoClientes from "../pages/client/cadastros/clientes/ClassificacaoClientes";
import CarteiraClientes from "../pages/client/cadastros/clientes/CarteiraClientes";
import FornecedoresList from "../pages/client/cadastros/fornecedores/FornecedoresList";
import CadastrarFornecedor from "../pages/client/cadastros/fornecedores/CadastrarFornecedor";
import CompraAcessorio from "../pages/client/cadastros/fornecedores/CompraAcessorio";
import RelatorioAtividades from "../pages/client/cadastros/atividades/RelatorioAtividades";
import ListarProdutos from "../pages/client/cadastros/produtos/ListarProdutos";
import TabelaPrecosPage from "../pages/client/cadastros/TabelaPrecos";
import ImportarEstoquePlanilha from "../pages/client/cadastros/ImportarEstoquePlanilha";
import CadastrarProduto from "../pages/client/cadastros/produtos/CadastrarProduto";
import AlterarEstoque from "../pages/client/cadastros/produtos/AlterarEstoque";
import ListarCategorias from "../pages/client/cadastros/produtos/ListarCategorias";
import CadastrarCategoria from "../pages/client/cadastros/produtos/CadastrarCategoria";
import ReajusteCategoria from "../pages/client/cadastros/produtos/ReajusteCategoria";
import { ApoioForm, ApoioList } from "../pages/client/cadastros/produtos/ApoioCadastro";
import {
  EditorEtiquetasPage,
  LocalizacaoPage,
  LotePage,
  NcmList,
  PromocaoList,
  TabelaPrecoForm,
  TabelaPrecoList,
  TrayDownloadPage,
} from "../pages/client/cadastros/produtos/ProdutosExtras";
import PdvConfig from "../pages/backoffice/PdvConfig";
import { PdvModuleRoutes } from "../pages/client/PdvModuleRoutes";
import { aquecerCompras } from "../pages/client/movimentacoes/LojaCompras";
import { BuscarImei, BuscarImeiVenda } from "../pages/client/movimentacoes/BuscarImei";
import CreateStore from "../pages/stores/CreateStore";
import StoresList from "../pages/stores/StoresList";
import StoreDetail from "../pages/stores/StoreDetail";
import StoreLoja from "../pages/stores/StoreLoja";
import StoreParamStubPage from "../pages/stores/StoreParamStubPage";
import StockOverview from "../pages/stores/StockOverview";
import GestorCadastroProdutos from "../pages/stores/GestorCadastroProdutos";
import GestorCadastroFornecedores from "../pages/gestor/GestorCadastroFornecedores";
import GestorCadastroFreteiros from "../pages/gestor/GestorCadastroFreteiros";
import GestorCadastroLojistas from "../pages/gestor/GestorCadastroLojistas";
import TabelasPreco from "../pages/gestor/TabelasPreco";
import GestorCadastroPlanos from "../pages/gestor/GestorCadastroPlanos";
import GestorEstoqueAtacado from "../pages/gestor/GestorEstoqueAtacado";
import GestorVendasConcluidas from "../pages/gestor/GestorVendasConcluidas";
import GestorEtiquetasEntrada from "../pages/gestor/GestorEtiquetasEntrada";
import DreGerencial from "../pages/gestor/DreGerencial";
import RelatorioDespesaMensal from "../pages/client/relatorios/RelatorioDespesaMensal";
import GestaoEstoqueTransferencias from "../pages/gestor/GestaoEstoqueTransferencias";
import ItensVendas from "../pages/gestor/ItensVendas";
import BuscarImeiGestao from "../pages/gestor/BuscarImei";
import { AuditoriaEstoque, RelatorioEstoque } from "../pages/client/relatorios/RelatorioScreen";
import { RelatorioEtiquetas } from "../pages/client/relatorios/RelatorioEtiquetas";
import FormaPagamentoForm from "../pages/client/cadastros/financeiro/FormaPagamentoForm";
import CaixaPage, { PlanoContaForm } from "../pages/client/cadastros/financeiro/CaixaPage";
import { PayList, PlanList } from "../pages/client/cadastros/catalogLists";
import {
  BoletosPage,
  CadastrarDespesa,
  ContasPagar,
  ContasReceber,
  FluxoCaixa,
  ListarDespesas,
  PainelEntregas,
  PreVendas,
  PrevisaoFluxo,
  RelatorioCaixaClientes,
  VendasAbertas,
  VendasConcluidas,
  VendasEstornadas,
  VendasTodas,
} from "../pages/client/movimentacoes/MovPages";
import TrocarSenhaCliente from "../pages/client/TrocarSenha";
import CreateCommercialClient from "../pages/commercial-clients/CreateCommercialClient";
import CommercialClientsList from "../pages/commercial-clients/CommercialClientsList";
import CommercialClientDetail from "../pages/commercial-clients/CommercialClientDetail";
const BACKOFFICE_ROUTE = "/backoffice";
const LOGIN_ROUTE = "/signin/backoffice";

function RequireAuthBackoffice({ children }: { children: JSX.Element }) {
  const { user } = useAuthBackoffice();
  const location = useLocation();
  useEffect(() => {
    if (!sessionStorage.getItem("registerbackoffice")) {
      sessionStorage.setItem("registerbackoffice", "2");
    }
  }, []);

  if (user?.mustChangePassword && location.pathname !== "/backoffice/trocar-senha") {
    return <Navigate to="/backoffice/trocar-senha" replace />;
  }

  return children;
}

function ClientArea() {
  const { isClientAuthenticated, client, loadingClient } = useClientAuth();
  const location = useLocation();
  useEffect(() => {
    if (isClientAuthenticated) aquecerCompras()
  }, [isClientAuthenticated])
  if (loadingClient) return <PdvLoading />;
  if (!isClientAuthenticated) return <Navigate to="/signin/lojista" replace />;
  if (client?.mustChangePassword && location.pathname !== "/client/trocar-senha") {
    return <Navigate to="/client/trocar-senha" replace />;
  }
  if (location.pathname === "/client/trocar-senha") return <Outlet />;
  const emPedidos = location.pathname === "/client/pedidos" || location.pathname.startsWith("/client/pedidos/");
  const emCadastroLoja = location.pathname === "/client/minha-loja";
  if (clienteSoCompras(client) && !emPedidos && !emCadastroLoja) {
    return <Navigate to="/client/pedidos" replace />;
  }
  const menuAt = (location.state as { menuAt?: number } | null)?.menuAt ?? 0;
  const variant = location.pathname === "/client/dashboard" ? "board" : "form";
  return (
    <>
      <PdvShell variant={variant}>
        <Outlet key={menuAt} />
      </PdvShell>
      <AvisosCliente />
      <AvisoCelular />
    </>
  );
}

function LojistaAlias() {
  const { pathname } = useLocation();
  const next = pathname.replace(/^\/(?:vitrine\/)?lojista/, "/client/pedidos");
  return <Navigate to={next === pathname ? "/client/pedidos" : next} replace />;
}

export function Router() {
  const { isAuthenticated } = useAuthBackoffice();
  const { isClientAuthenticated } = useClientAuth();

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/signin/lojista" replace />} />
      <Route path="/adm" element={<Navigate to="/signin/backoffice" replace />} />
      <Route path="/signin/backoffice/adm" element={<Navigate to="/signin/backoffice" replace />} />

      {/* Funil público GestorVix — desativado (pedido: não expor /home)
      <Route path="home" element={<GestorVixHome />} />
      */}

      {/* Rota pública: sessão expirada (sem proteção de auth) */}
      <Route path="session-expired/backoffice" element={<SessionExpiredBackoffice />} />
      <Route path="client/sso" element={<ClientSso />} />
      {/* Link público de simulação da troca: cliente simula sem login. */}
      <Route path="troca/:token" element={<UpgradePublico />} />

      <Route
        element={
          <GuardedRoute
            isRouteAccessible={!isClientAuthenticated}
            redirectRoute="/client/dashboard"
          />
        }
      >
        <Route path="signin/lojista" element={<ClientLogin />} />
        {/* Compat: URL antiga do login do lojista */}
        <Route path="signin/client" element={<Navigate to="/signin/lojista" replace />} />
        <Route path="signup/client" element={<ClientRegister />} />
        <Route path="forgot-password" element={<ClientForgotPassword />} />
      </Route>

      <Route element={<ClientArea />}>
        <Route path="client/dashboard" element={<ClientDashboard />} />
        <Route path="client/ferramentas/:id" element={<FerramentaLoja />} />
        <Route path="client/pedidos" element={<LojistaPedidos />} />
        <Route path="client/pedidos/*" element={<LojistaPedidos />} />
        <Route path="client/minha-loja" element={<CadastrarMinhaLoja />} />
        <Route path="vitrine/lojista" element={<LojistaAlias />} />
        <Route path="vitrine/lojista/*" element={<LojistaAlias />} />
        <Route path="lojista" element={<LojistaAlias />} />
        <Route path="lojista/*" element={<LojistaAlias />} />
        <Route path="client/trocar-senha" element={<TrocarSenhaCliente />} />
        <Route path="client/caixa" element={<TrocarCaixa />} />
        <Route path="client/pdv" element={<ClientPdv />} />
        <Route path="client/loja" element={<ClientLoja />} />
        <Route path="client/clientes" element={<ClientesList />} />
        <Route path="client/clientes/inativos" element={<ClientesList inactive />} />
        <Route path="client/clientes/cadastrar" element={<ClienteForm criar />} />
        <Route path="client/clientes/cadastrar/form" element={<ClienteForm criar />} />
        <Route path="client/atividades" element={<RelatorioAtividades />} />
        <Route path="client/clientes/atividade" element={<RelatorioAtividades />} />
        <Route path="client/clientes/classificacao" element={<ClassificacaoClientes />} />
        <Route path="client/clientes/carteira/:code" element={<CadastrarFormStub />} />
        <Route path="client/clientes/carteira" element={<CarteiraClientes />} />
        <Route path="client/clientes/:code/atualizar" element={<ClienteForm />} />
        <Route path="client/clientes/:id/:action" element={<ClienteArea />} />
        <Route path="client/fornecedores" element={<FornecedoresList />} />
        <Route path="client/fornecedores/inativos" element={<FornecedoresList inactive />} />
        <Route path="client/fornecedores/cadastrar" element={<CadastrarFornecedor />} />
        <Route path="client/fornecedores/:code/atualizar" element={<CadastrarFornecedor />} />
        <Route path="client/fornecedores/atividade" element={<RelatorioAtividades />} />
        <Route path="client/fornecedores/:id/compra" element={<CompraAcessorio />} />
        <Route path="client/fornecedores/:id/:action" element={<CadastrarFormStub entity="fornecedor" />} />
        <Route path="client/tabela-precos" element={<TabelaPrecosPage />} />
        <Route path="client/importar-estoque" element={<ImportarEstoquePlanilha />} />
        <Route path="client/produtos" element={<ListarProdutos />} />
        <Route path="client/produtos/pesquisa-preco" element={<ListarProdutos />} />
        <Route path="client/produtos/cadastrar" element={<CadastrarProduto />} />
        <Route path="client/produtos/estoque/:categoryId" element={<AlterarEstoque />} />
        <Route path="client/produtos/estoque" element={<AlterarEstoque />} />
        <Route path="client/produtos/categorias/inativas" element={<ListarCategorias inactive />} />
        <Route path="client/produtos/categorias/cadastrar" element={<CadastrarCategoria />} />
        <Route path="client/produtos/categorias/reajuste" element={<ReajusteCategoria />} />
        <Route path="client/produtos/categorias" element={<ListarCategorias />} />
        <Route path="client/produtos/variacoes/tamanho/inativas" element={<ApoioList kind="tamanho" inactive />} />
        <Route path="client/produtos/variacoes/tamanho/cadastrar" element={<ApoioForm kind="tamanho" />} />
        <Route path="client/produtos/variacoes/tamanho" element={<ApoioList kind="tamanho" />} />
        <Route path="client/produtos/variacoes/cor/inativas" element={<ApoioList kind="cor" inactive />} />
        <Route path="client/produtos/variacoes/cor/cadastrar" element={<ApoioForm kind="cor" />} />
        <Route path="client/produtos/variacoes/cor" element={<ApoioList kind="cor" />} />
        <Route path="client/produtos/ncm/desatualizados" element={<NcmList outdated />} />
        <Route path="client/produtos/ncm" element={<NcmList />} />
        <Route path="client/produtos/marcas/inativas" element={<ApoioList kind="marca" inactive />} />
        <Route path="client/produtos/marcas/cadastrar" element={<ApoioForm kind="marca" />} />
        <Route path="client/produtos/marcas" element={<ApoioList kind="marca" />} />
        <Route path="client/produtos/promocoes/cadastrar" element={<PromocaoList mode="cadastrar" />} />
        <Route path="client/produtos/promocoes/aplicar" element={<PromocaoList mode="aplicar" />} />
        <Route path="client/produtos/promocoes/produtos" element={<PromocaoList mode="produtos" />} />
        <Route path="client/produtos/promocoes/finalizadas" element={<PromocaoList mode="finalizadas" />} />
        <Route path="client/produtos/promocoes" element={<PromocaoList />} />
        <Route path="client/produtos/localizacao/produtos" element={<LocalizacaoPage variant="produto" />} />
        <Route path="client/produtos/localizacao/setores" element={<LocalizacaoPage variant="setor" />} />
        <Route path="client/produtos/localizacao" element={<LocalizacaoPage />} />
        <Route path="client/produtos/colecoes/inativas" element={<ApoioList kind="colecao" inactive />} />
        <Route path="client/produtos/colecoes/cadastrar" element={<ApoioForm kind="colecao" />} />
        <Route path="client/produtos/colecoes" element={<ApoioList kind="colecao" />} />
        <Route path="client/produtos/generos/inativos" element={<ApoioList kind="genero" inactive />} />
        <Route path="client/produtos/generos/cadastrar" element={<ApoioForm kind="genero" />} />
        <Route path="client/produtos/generos" element={<ApoioList kind="genero" />} />
        <Route path="client/produtos/tabela-preco/cadastrar" element={<TabelaPrecoForm />} />
        <Route path="client/produtos/tabela-preco/inativas" element={<TabelaPrecoList inactive />} />
        <Route path="client/produtos/tabela-preco/lote" element={<TabelaPrecoList />} />
        <Route path="client/produtos/tabela-preco" element={<TabelaPrecoList />} />
        <Route path="client/produtos/unidades/cadastrar" element={<ApoioForm kind="unidade" />} />
        <Route path="client/produtos/unidades" element={<ApoioList kind="unidade" />} />
        <Route path="client/produtos/lotes" element={<LotePage />} />
        <Route path="client/produtos/tray" element={<TrayDownloadPage />} />
        <Route path="client/produtos/etiquetas" element={<EditorEtiquetasPage />} />
        <Route path="client/relatorios/imei" element={<BuscarImei escopo="tudo" />} />
        <Route path="client/movimentacoes/vendas/imei" element={<BuscarImeiVenda />} />
        {PdvModuleRoutes()}
        <Route path="client/*" element={<Navigate to="/client/dashboard" replace />} />
      </Route>

      <Route
        element={
          <GuardedRoute
            isRouteAccessible={!isAuthenticated}
            redirectRoute={BACKOFFICE_ROUTE}
          />
        }
      >
        <Route path="signin/backoffice" element={<BackofficeSignIn />} />
        <Route path="signin/backoffice/recuperar" element={<BackofficeForgotPassword />} />
      </Route>

      <Route
        element={
          <GuardedRoute
            isRouteAccessible={isAuthenticated}
            redirectRoute={LOGIN_ROUTE}
          />
        }
      >
        <Route
          path="/*"
          element={
            <RequireAuthBackoffice>
              <BackofficeLayout />
            </RequireAuthBackoffice>
          }
        >
          <Route path="backoffice/trocar-senha" element={<TrocarSenhaOperador />} />
          <Route path="backoffice/minha-senha" element={<TrocarSenhaOperador voluntaria />} />
          <Route path="backoffice" element={<Dashboard />} />
          <Route path="backoffice/avisos" element={<AvisosPage />} />
          <Route path="cadastro-lojistas" element={<GestorCadastroLojistas />} />
          <Route path="cadastro-planos" element={<GestorCadastroPlanos />} />
          <Route path="cadastro-produtos" element={<GestorCadastroProdutos />} />
          <Route path="cadastro-fornecedores" element={<GestorCadastroFornecedores />} />
          <Route path="cadastro-freteiros" element={<GestorCadastroFreteiros />} />
          <Route path="estoque-atacado" element={<GestorEstoqueAtacado />} />
          <Route path="gerenciar-lojistas" element={<StoresList />} />
          <Route path="pdv-config" element={<PdvConfig />} />
          <Route path="clientes-comerciais/cadastrar" element={<CreateCommercialClient />} />
          <Route path="clientes-comerciais" element={<CommercialClientsList />} />
          <Route path="clientes-comerciais/:id" element={<CommercialClientDetail />} />
          <Route path="lojas/cadastrar" element={<CreateStore />} />
          <Route path="lojas" element={<StoresList />} />
          <Route path="lojas/:id/estoque" element={<StoreDetail />} />
          <Route path="lojas/:id/grupos-de-loja" element={<StoreParamStubPage kind="grupos" />} />
          <Route path="lojas/:id/estoque-compartilhado" element={<StoreParamStubPage kind="estoque" />} />
          <Route path="lojas/:id/plano" element={<StoreParamStubPage kind="plano" />} />
          <Route path="lojas/:id" element={<StoreLoja />} />
          <Route path="estoque" element={<StockOverview />} />
          <Route path="team" element={<Team />} />
          <Route path="users" element={<Contacts />} />
          <Route path="operators-management" element={<OperatorManager />} />
          {/* <Route path="operators-management2" element={<OperatorManager2 />} /> */}
          <Route path="invoices" element={<Invoices />} />
          <Route path="create-form-group" element={<FormGroup />} />
          <Route path="create-form-room" element={<FormRoom />} />
          <Route path="create-form-user" element={<FormUser />} />
          <Route path="cambioPage" element={<CambioPage />} />
          <Route path="gestao/cadastro/tabelas-preco" element={<TabelasPreco />} />
          <Route path="gestao/cadastro" element={<InvocesManagement area="cadastro" />} />
          <Route path="gestao/cadastro/categorias/inativas" element={<ListarCategorias inactive />} />
          <Route path="gestao/cadastro/categorias/cadastrar" element={<CadastrarCategoria />} />
          <Route path="gestao/cadastro/categorias/reajuste" element={<ReajusteCategoria />} />
          <Route path="gestao/cadastro/categorias" element={<ListarCategorias />} />
          <Route path="gestao/cadastro/produtos/lotes" element={<LotePage />} />
          <Route path="gestao/cadastro/financeiro/formas-pagamento/cadastrar" element={<FormaPagamentoForm />} />
          <Route path="gestao/cadastro/financeiro/formas-pagamento/inativos" element={<PayList inactive />} />
          <Route path="gestao/cadastro/financeiro/formas-pagamento" element={<PayList />} />
          <Route path="gestao/cadastro/financeiro/plano-conta/cadastrar" element={<PlanoContaForm />} />
          <Route path="gestao/cadastro/financeiro/plano-conta/inativos" element={<PlanList inactive />} />
          <Route path="gestao/cadastro/financeiro/plano-conta" element={<PlanList />} />
          <Route path="gestao/cadastro/financeiro/caixa" element={<CaixaPage />} />
          <Route path="gestao/compras" element={<InvocesManagement area="compras" />} />
          <Route path="gestao/movimentacoes/vendas/pre" element={<PreVendas />} />
          <Route path="gestao/movimentacoes/vendas/entregas" element={<PainelEntregas />} />
          <Route path="gestao/movimentacoes/vendas/todas" element={<VendasTodas />} />
          <Route path="gestao/movimentacoes/vendas/abertas" element={<VendasAbertas />} />
          <Route path="gestao/movimentacoes/vendas/concluidas" element={<VendasConcluidas />} />
          <Route path="gestao/movimentacoes/vendas/estornadas" element={<VendasEstornadas />} />
          <Route path="gestao/movimentacoes/financeiro/receber" element={<ContasReceber />} />
          <Route path="gestao/movimentacoes/financeiro/pagar" element={<ContasPagar />} />
          <Route path="gestao/movimentacoes/financeiro/fluxo" element={<FluxoCaixa />} />
          <Route path="gestao/movimentacoes/financeiro/previsao" element={<PrevisaoFluxo />} />
          <Route path="gestao/movimentacoes/financeiro/despesas/cadastrar" element={<CadastrarDespesa />} />
          <Route path="gestao/movimentacoes/financeiro/receitas/cadastrar" element={<CadastrarDespesa receita />} />
          <Route path="gestao/movimentacoes/financeiro/despesas" element={<ListarDespesas />} />
          <Route path="gestao/movimentacoes/financeiro/caixa-clientes" element={<RelatorioCaixaClientes />} />
          <Route path="gestao/movimentacoes/financeiro/boletos/recorrentes" element={<BoletosPage title="BOLETOS RECORRENTES" />} />
          <Route path="gestao/movimentacoes/financeiro/boletos/contas" element={<BoletosPage title="CONTAS BANCÁRIAS" />} />
          <Route path="gestao/movimentacoes/financeiro/boletos/gerenciar" element={<BoletosPage title="GERENCIAR BOLETOS" />} />
          <Route path="gestao/movimentacoes/financeiro/boletos/arquivos" element={<BoletosPage title="GERENCIAR ARQUIVOS" />} />
          <Route path="gestao/movimentacoes/transferencias/estoques" element={<GestaoEstoqueTransferencias />} />
          <Route path="gestao/movimentacoes/transferencias/enviar" element={<GestaoEstoqueTransferencias />} />
          <Route path="gestao/movimentacoes/transferencias/enviadas/:faixa" element={<GestaoEstoqueTransferencias />} />
          <Route path="gestao/movimentacoes/transferencias/recebidas/:faixa" element={<GestaoEstoqueTransferencias />} />
          <Route path="gestao/movimentacoes/transferencias/buscar" element={<GestaoEstoqueTransferencias />} />
          <Route path="gestao/caixas" element={<InvocesManagement area="caixas" />} />
          <Route path="gestao/relatorios" element={<BuscarImeiGestao />} />
          <Route path="gestao/relatorios/imei" element={<BuscarImeiGestao />} />
          <Route path="gestao/relatorios/dre" element={<DreGerencial />} />
          <Route path="gestao/relatorios/despesa" element={<RelatorioDespesaMensal scope="backoffice" />} />
          <Route path="gestao/relatorios/itens-vendas" element={<ItensVendas />} />
          <Route path="gestao/relatorios/auditoria/estoque" element={<AuditoriaEstoque />} />
          <Route path="gestao/relatorios/estoque" element={<RelatorioEstoque />} />
          <Route path="gestao/relatorios/etiquetas" element={<RelatorioEtiquetas />} />
          <Route path="invoices-management" element={<InvocesManagement area="compras" />} />
          <Route path="vendas-concluidas" element={<GestorVendasConcluidas />} />
          <Route path="etiquetas-entrada" element={<GestorEtiquetasEntrada />} />
          <Route path="tokens-management" element={<TokensManagement />} />
          <Route path="meu-perfil-operator" element={<OperatorsManagementPerfilEdit />} />
          <Route path="meu-perfil-master" element={<AdmManagementPerfilEdit />} />
          {/* <Route path="/backoffice/plans" element={<Plans />} />
            <Route path="/backoffice/transactions-pagbank" element={<TransactionsPagbank />} />
            <Route path="/backoffice/extracts-pagbank" element={<ExtractsPagbank />} />
            <Route path="/backoffice/signup-pf" element={<SignUpPfForBackoffice />} /> */}

          {/* <Route path="/backoffice/signup-pj" element={<SignUpPjForBackoffice />} /> */}

          {/* <Route path="/backoffice/forward-invoice-pagbank" element={<ForwardInvoicePagbank />} />
            <Route path="/backoffice/request-limits-users" element={<RequestLimitsWalllet />} />
            <Route path="/backoffice/transactions-pagbank/:id" element={<TransactionsPagbankDetails />} />
             */}
          {/* <Route index element={<HomeDash />} /> */}

          {/* <Route path="/backoffice/accounts" element={<Accounts />} />
            <Route path="/backoffice/get-transaction-delbank" element={<GetTrasactionsMaster />} />
            <Route path="/backoffice/accounts/wallet" element={<AccountsWallet />} />
            <Route path="/backoffice/accounts/ca" element={<AccountsCA />} />
            <Route path="/backoffice/accounts/:id" element={<Member />} />
            <Route path="/backoffice/upload/delbank/:id" element={<UploadDocumentsDelbank />} />
            <Route path="/backoffice/accounts/wallet/:id" element={<Wallet />} />
            <Route path="/backoffice/accounts/wallet/:id/extract" element={<WalletTransactions />} /> */}

          {/* <Route path="/backoffice/accounts/graphic/:id" element={<Graphic />} /> */}

          {/* <Route path="/backoffice/accounts/:id/tax" element={<AccountsDetailsTax />} />
            <Route path="/backoffice/accounts/wallet/:id/tax" element={<WalletDetailsTax />} /> */}

          {/* <Route path="/backoffice/transfers" element={<Transfers />} />

            <Route path="/backoffice/financial" element={<AccountsDetailsTransactions />} />

            <Route path="/backoffice/control-account" element={<ControlAccountsTransactions />} />
            <Route path="/backoffice/wallet/transactions" element={<TransactionsWallet />} />

            <Route path="/backoffice/accounts/:id/extract" element={<ContaAccounts />} />

            <Route path="/backoffice/config/persons" element={<ConfigPersons />} />
            <Route path="/backoffice/config/tax" element={<ConfigTax />} />
            <Route path="/backoffice/get-count-transactions" element={<CountTransactions />} />
            <Route path="/backoffice/config/tax/form" element={<FormConfigTax />} />
            <Route path="/backoffice/config/tax/form/:id" element={<FormConfigTax />} />
            <Route path="/backoffice/config/operators/form" element={<FormOperators />} />
            <Route path="/backoffice/config/operators/list" element={<ListOperators />} /> */}

          <Route path="logout" element={<Logout />} />
          {/* <Route path="/backoffice/tax" element={<TaxBackoffice />} />
            <Route path="/backoffice/support" element={<SupportBackoffice />} /> */}
        </Route>
      </Route>
      {/* <Route path="/logs/transactions/one" element={<LostTransactionsOneHour />} />
        <Route path="/logs/transactions/six" element={<LostTransactionsSixHours />} /> */}
    </Routes>
  );
}

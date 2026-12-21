import { useEffect, useState } from "react";
import ModalCaixa from "../modals/ModalCaixa";
import { api } from "../../../../services/api";
import Swal from "sweetalert2";
import { GenericSearchSelect } from "./SearchSelect";
import { ArrowDownCircle, Building2, Landmark, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { Truck, HandCoins, Handshake, CircleDollarSign, X } from "lucide-react";
import { useBalanceStore } from "../../../../store/useBalanceStore";
import { BalanceSharp } from "@mui/icons-material";
import { useNotification } from "../../../../hooks/notification";
import { formatDateIn } from "../../../tokens-management/components/format";
import { usePermissionStore } from "../../../../store/permissionsStore";
import ModalVinculoBanco from "../modals/ModalVinculoBanco";
import ModalAbatimentoBanco from "../modals/ModalAbatimentoBanco";
import {
  formatarDocumentoBanco,
  obterVinculoPorCaixa,
  type VilaVaultLinkItem,
} from "../../../../services/vilaVault";

function formatBrl(value: number, decimals = 2) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0);
}

function parseMoneyDisplay(raw: string) {
  const cleaned = raw.replace(/[^\d,.-]/g, "");
  const negative = cleaned.trim().startsWith("-");
  const digits = cleaned.replace(/-/g, "");
  let normalized = digits;
  if (digits.includes(",") && digits.includes(".")) {
    normalized = digits.replace(/\./g, "").replace(",", ".");
  } else if (digits.includes(",")) {
    normalized = digits.replace(",", ".");
  } else if ((digits.match(/\./g) || []).length > 1) {
    normalized = digits.replace(/\./g, "");
  }
  const value = parseFloat(normalized);
  if (Number.isNaN(value)) return Number.NaN;
  return negative ? -value : value;
}

interface Transaction {
  id: string;
  value: number;
  userId: string;
  date: string;
  direction: "IN" | "OUT";
  description: string;
  createdAt: string;
  updatedAt: string;
  supplierId?: string;
  carrierId?: string;
}

export interface Caixa {
  id: string;
  name: string;
  type: "parceiro";

  description: string;
  createdAt: string;
  updatedAt: string;
  input: number;
  output: number;
  balance?: number;
  transactions: Transaction[];
}

interface TransactionHistory {
  id: string;
  date: string;
  description: string;
  value: number;
  isInvoice: boolean;
  direction: "IN" | "OUT";
  loja?: string;
  lojaId?: string;
}

type LojaCaixa = { id: string; name: string; storeId?: string | null; storeLabel?: string | null; balance?: number };

function rotuloLoja(loja: LojaCaixa) {
  return loja.storeLabel || loja.name;
}

function porNome(a: { name?: string }, b: { name?: string }) {
  return String(a?.name || "").localeCompare(String(b?.name || ""), "pt-BR", { sensitivity: "base" });
}

function rotuloLojaCaixa(loja: LojaCaixa) {
  const pronto = String(loja.storeLabel || "").trim();
  if (pronto) return pronto.replace(/\s+-\s+/, " — ");
  return String(loja.name || "").trim();
}

function nomeClienteDe(item: { name?: string; clientName?: string }) {
  const direto = String(item.clientName || "").trim();
  if (direto) return direto;
  const nome = String(item.name || "").trim();
  return (nome.split(" · ")[0] || nome).trim();
}

function nomeCaixaDe(item: { name?: string; storeLabel?: string | null }) {
  const loja = String(item.storeLabel || "").trim();
  if (loja) return loja;
  const nome = String(item.name || "").trim();
  const partes = nome.split(" · ");
  return (partes.length > 1 ? partes.slice(1).join(" · ") : nome).trim();
}

function nomeVisivel(grupo: { name?: string; clientName?: string }) {
  return nomeClienteDe(grupo);
}

function contaDeDemonstracao(item?: { name?: string; clientName?: string; lojas?: LojaCaixa[] }) {
  const nomes = [nomeClienteDe(item || {}), ...(item?.lojas || []).map((loja) => `${loja.name || ""} ${loja.storeLabel || ""}`)];
  return nomes.some((nome) => {
    const texto = String(nome || "").toLocaleUpperCase("pt-BR");
    return texto.includes("SANDBOX") || texto.includes("TESTE");
  });
}

function lojasDaPessoa(item?: { lojas?: LojaCaixa[] }) {
  return (item?.lojas || []).filter((loja) => loja.storeId || String(loja.storeLabel || "").trim());
}

function lojistaApagado(item: { clientId?: string | null; clientName?: string | null }) {
  return Boolean(item.clientId) && !String(item.clientName || "").trim();
}

function agruparParceiros(items: any[]) {
  const grupos = new Map<string, any>();
  const avulsos: any[] = [];
  for (const item of items) {
    if (lojistaApagado(item)) continue;
    const cliente = nomeClienteDe(item);
    const chave = item.clientId || (String(item.name || "").includes(" · ") ? `nome:${cliente}` : "");
    if (item.typeInvoice !== "parceiro" || !chave) {
      avulsos.push(item);
      continue;
    }
    const atual = grupos.get(chave) || {
      id: item.clientId ? `cliente:${item.clientId}` : `cliente:${chave}`,
      name: cliente,
      clientName: cliente,
      typeInvoice: "parceiro",
      clientId: item.clientId || null,
      lojas: [] as LojaCaixa[],
    };
    atual.lojas.push({
      id: item.id,
      name: item.name,
      storeId: item.storeId,
      storeLabel: nomeCaixaDe(item),
      balance: Number(item.balance) || 0,
    });
    if (item.clientName) atual.clientName = item.clientName;
    atual.name = nomeVisivel(atual);
    grupos.set(chave, atual);
  }
  for (const grupo of grupos.values()) {
    grupo.lojas.sort((a: LojaCaixa, b: LojaCaixa) => porNome({ name: rotuloLojaCaixa(a) }, { name: rotuloLojaCaixa(b) }));
    grupo.name = nomeVisivel(grupo);
  }
  return [...grupos.values(), ...avulsos].sort(porNome);
}

function saldoLocal(item: any) {
  if (Array.isArray(item?.lojas) && item.lojas.length) {
    return item.lojas.reduce((sum: number, loja: LojaCaixa) => sum + (Number(loja.balance) || 0), 0);
  }
  return Number(item?.balance) || 0;
}

function idsDeCaixa(item: any) {
  if (Array.isArray(item?.lojas) && item.lojas.length) return item.lojas.map((loja: LojaCaixa) => loja.id);
  return item?.id ? [item.id] : [];
}

function caixaIdDoBanco(item: any, lojaId?: string) {
  if (lojaId && !String(lojaId).startsWith("cliente:")) return lojaId;
  if (Array.isArray(item?.lojas) && item.lojas[0]?.id) return item.lojas[0].id;
  if (item?.id && !String(item.id).startsWith("cliente:")) return item.id;
  return "";
}

export const CaixasTabBrl = () => {
  const [combinedItems, setCombinedItems] = useState<any[]>([]);
  const [caixaUser, setCaixaUser] = useState<Caixa>();
  // const [showModal, setShowModal] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<any | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<"all" | "partners" | null>(null);
  const [filteredBalances, setFilteredBalances] = useState({
    partners: 0,
    general: 0,
  });
  const [totalBalance, setTotalBalance] = useState<number>(0);

  const [transactionHistoryList, setTransactionHistoryList] = useState<TransactionHistory[]>([]);
  const [pedidoAberto, setPedidoAberto] = useState<{
    code: string;
    total: number;
    date: string;
    estornada: boolean;
    lines: Array<{ name: string; code: string; qty: number; price: number; imeis?: string[] }>;
    imeis?: string[];
  } | null>(null);
  const [pedidoSumiu, setPedidoSumiu] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedLojaId, setSelectedLojaId] = useState("");
  const [loadingFetch, setLoadingFetch] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingFetch2, setLoadingFetch2] = useState(false);
  const [loadingFetch3, setLoadingFetch3] = useState(false);
  const [loadingClearId, setLoadingClearId] = useState<string | null>(null);
  const [moverAlvo, setMoverAlvo] = useState<TransactionHistory | null>(null);
  const [moverDestinoId, setMoverDestinoId] = useState("");
  const [moverMotivo, setMoverMotivo] = useState("");
  const [movendo, setMovendo] = useState(false);
  const [erroMover, setErroMover] = useState("");
  const [formData, setFormData] = useState({
    date: new Date().toLocaleDateString("en-CA"),
    value: "",
    description: "",
  });
  const { setOpenNotification } = useNotification();

  const { getBalances, balancePartnerBRL } = useBalanceStore();

  const [valorRaw, setValorRaw] = useState("");
  const [currentPage, setCurrentPage] = useState(0);
  const itemsPerPage = 6; // ou o número que preferir
  const [filterStartDate, setFilterStartDate] = useState<string>(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0]
  );
  const [filterEndDate, setFilterEndDate] = useState<string>(new Date().toLocaleDateString("en-CA"));
  const [activeFilterStartDate, setActiveFilterStartDate] = useState<string>("");
  const [activeFilterEndDate, setActiveFilterEndDate] = useState<string>("");
  const {getPermissions, permissions,user} = usePermissionStore()
  const [bankLink, setBankLink] = useState<VilaVaultLinkItem | null>(null);
  const [loadingBankLink, setLoadingBankLink] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [abateModalMode, setAbateModalMode] = useState<"REPASSE" | "PAGAR_FORNECEDOR" | null>(null);
  const caixaBancoId = caixaIdDoBanco(selectedEntity, selectedLojaId);

  useEffect(() => {
    if (!caixaBancoId || selectedEntity?.typeInvoice !== "parceiro") {
      setBankLink(null);
      return;
    }
    let cancelled = false;
    setLoadingBankLink(true);
    obterVinculoPorCaixa(caixaBancoId)
      .then((res) => {
        if (!cancelled) setBankLink(res.link);
      })
      .catch(() => {
        if (!cancelled) setBankLink(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingBankLink(false);
      });
    return () => {
      cancelled = true;
    };
  }, [caixaBancoId, selectedEntity?.typeInvoice]);

  const aguardandoLoja = Boolean(selectedEntity?.lojas?.length > 1 && !selectedLojaId);
  const lancamentosDaLoja = aguardandoLoja
    ? []
    : selectedEntity?.lojas?.length > 1 && selectedLojaId
      ? transactionHistoryList.filter((transaction) => transaction.lojaId === selectedLojaId)
      : transactionHistoryList;

  const filterTransactionsByDate = () => {
    if (!activeFilterStartDate || !activeFilterEndDate) return lancamentosDaLoja;

    const start =  new Date(`${activeFilterStartDate}T00:00:00`) 
    const end =  new Date(`${activeFilterEndDate}T23:59:59`) 
    // end.setDate(end.getDate() + 1);

    return lancamentosDaLoja.filter((transaction) => {
       const dataTransacao = new Date(transaction.date);

    // Ajusta para o horário local sem afetar a data
    const localDataTransacao = new Date(
      dataTransacao.getFullYear(),
      dataTransacao.getMonth(),
      dataTransacao.getDate()
    );

    return (!start || localDataTransacao >= start) && (!end || localDataTransacao <= end);
    });
  };
  const filteredTransactions = filterTransactionsByDate();
  const paginatedTransactions = filteredTransactions.slice(
    currentPage * itemsPerPage,
    (currentPage + 1) * itemsPerPage
  );

  useEffect(() => {
    fetchAllData();
    getBalances();
    getPermissions();
  }, []);

  useEffect(() => {
    if (combinedItems.length > 0 && permissions && user && permissions?.GERENCIAR_INVOICES?.CAIXAS_BR_PERMITIDOS && permissions.GERENCIAR_INVOICES.CAIXAS_BR_PERMITIDOS.length > 0) {
      calculateFilteredBalances();
    }
  }, [combinedItems, permissions, user, selectedEntity, selectedFilter, selectedLojaId]);

  useEffect(() => {
    if (!pedidoAberto && !pedidoSumiu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPedidoAberto(null);
        setPedidoSumiu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pedidoAberto, pedidoSumiu]);

  console.log(selectedUserId);

  const fetchAllData = async () => {
    setLoadingFetch(true);
    setIsLoading(true);
    try {
      // Fetch only carriers and suppliers in parallel
      const [partnerRes] = await Promise.all([api.get("/invoice/partner")]);

      const partnerItems = partnerRes.data.brl.map((item: any) => ({
        ...item,
        typeInvoice: "parceiro",
      }));

      console.log("partinerItems", partnerItems);

      setCombinedItems(agruparParceiros(partnerItems));

      // Calculate total balance from all entities
      let total = 0;
      partnerItems.forEach((entity: any) => {
        if (entity.balance && entity.balance.balance) {
          total += entity.balance.balance;
        }
      });
      setTotalBalance(total);

      console.log("All data fetched:", partnerItems);
    } catch (error) {
      console.error("Erro ao buscar dados:", error);
      Swal.fire({
        icon: "error",
        title: "Erro!",
        text: "Erro ao carregar dados.",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
    } finally {
      setLoadingFetch(false);
      setIsLoading(false);
    }
  };

  const saldoDoItem = async (item: any) => {
    const partes = await Promise.all(
      idsDeCaixa(item).map(async (id: string) => {
        const balanceRes = await api.get(`/invoice/box/transaction/${id}`);
        const transactions = balanceRes.data.TransactionBoxUserInvoice || [];
        return transactions.reduce((acc: number, t: any) => acc + (t.direction === "IN" ? t.value : -t.value), 0);
      }),
    );
    return partes.reduce((sum, value) => sum + value, 0);
  };

  const fetchEntityData = async (entityId: string, lojaInicial?: string) => {
    console.log("foi?");
    try {
      setTransactionHistoryList([]);
      setLoadingFetch2(true);

      const entity = combinedItems.find((item) => item.id === entityId);
      const lojas: LojaCaixa[] = entity?.lojas?.length ? entity.lojas : [{ id: entityId, name: entity?.name || "" }];
      if (lojaInicial !== undefined) setSelectedLojaId(lojaInicial);
      else if (lojas.length === 1) setSelectedLojaId(lojas[0].id);
      const respostas = await Promise.all(
        lojas.map(async (loja) => {
          const res = await api.get(`/invoice/box/transaction/${loja.id}`);
          return (res.data.TransactionBoxUserInvoice || []).map((transactionBox: any) => ({
            id: transactionBox.id,
            date: transactionBox.date,
            description: transactionBox.description,
            value: transactionBox.value,
            isInvoice: false,
            direction: transactionBox.direction,
            loja: rotuloLoja(loja),
            lojaId: loja.id,
          }));
        }),
      );
      const transactions = respostas.flat();
      const saldoDos = (lista: typeof transactions) =>
        lista.reduce((acc, transaction) => acc + (transaction.direction === "IN" ? Number(transaction.value) || 0 : -(Number(transaction.value) || 0)), 0);
      const lojasComSaldo = lojas.map((loja) => ({
        ...loja,
        balance: saldoDos(transactions.filter((transaction) => transaction.lojaId === loja.id)),
      }));
      if (entity) {
        const atualizado = {
          ...entity,
          lojas: entity.lojas?.length ? lojasComSaldo : entity.lojas,
          balance: saldoDos(transactions),
        };
        setSelectedEntity(atualizado);
        setCombinedItems((items) => items.map((item) => (item.id === atualizado.id ? atualizado : item)));
      }

      // Busca invoices baseado no tipo da entidade
      let invoices = [];
      if (entity?.typeInvoice === "fornecedor") {
        const { data: listInvoicesBySupplier } = await api.get(`/invoice/list/supplier/${entityId}`);
        console.log("istInvoicesBySupplier", listInvoicesBySupplier);

        invoices = listInvoicesBySupplier.map((invoice: any) => ({
          id: invoice.id,
          date: invoice.date,
          description: invoice.number,
          value: invoice.subAmount,
          isInvoice: true,
          direction: "OUT", // Invoices são sempre saídas
        }));
      } else if (entity?.typeInvoice === "freteiro") {
        const { data: listInvoicesByCarrier } = await api.get(`/invoice/list/carrier/${entityId}`);
        console.log("istInvoicesByCarrier", listInvoicesByCarrier);

        invoices = listInvoicesByCarrier.map((invoice: any) => ({
          id: invoice.id,
          date: invoice.date,
          description: invoice.number,
          value: invoice.subAmount,
          isInvoice: true,
          direction: "OUT", // Invoices são sempre saídas
        }));
      } else if (entity?.typeInvoice === "parceiro") {
        // Se necessário, adicione lógica similar para parceiros
      }

      // Combina transações e invoices, ordenando por data
      setTransactionHistoryList(
        [...transactions, ...invoices].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      );
    } catch (error) {
      console.error("Erro ao buscar dados:", error);
      Swal.fire({
        icon: "error",
        title: "Erro!",
        text: "Erro ao carregar caixas.",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
    } finally {
      setLoadingFetch2(false);
    }
  };
  const getTotalBalance = () => {
    const lista = aguardandoLoja ? transactionHistoryList : lancamentosDaLoja;
    return lista.reduce((acc, transaction) => {
      // Para transações normais (não invoices)
      if (!transaction.isInvoice) {
        return acc + (transaction.direction === "IN" ? transaction.value : -transaction.value);
      }
      // Para invoices (sempre subtrai o valor)
      else {
        return acc - transaction.value;
      }
    }, 0);
  };

  const caixaLiberada = (item?: { name?: string; clientId?: string | null; lojas?: LojaCaixa[] }) => {
    if (user?.role === "MASTER" || user?.role === "ADMIN" || user?.role === "ADMIN_BAG") return true;
    const allowed = (permissions?.GERENCIAR_INVOICES?.CAIXAS_BR_PERMITIDOS || []).map((nome: string) =>
      String(nome || "").toLocaleUpperCase("pt-BR"),
    );
    if (!allowed.length) return false;
    const nomes = [item?.name, ...(item?.lojas || []).flatMap((loja) => [loja.name, loja.storeLabel])]
      .filter(Boolean)
      .map((nome) => String(nome).toLocaleUpperCase("pt-BR"));
    return nomes.some((nome) => allowed.includes(nome));
  };

  const getFilteredItems = () => {
    const lista = user?.role === "MASTER" || user?.role === "ADMIN" || user?.role === "ADMIN_BAG"
      ? combinedItems
      : !permissions?.GERENCIAR_INVOICES?.CAIXAS_BR_PERMITIDOS || permissions.GERENCIAR_INVOICES.CAIXAS_BR_PERMITIDOS.length === 0
        ? []
        : combinedItems.filter((item) => caixaLiberada(item));
    return lista.filter((item) => !contaDeDemonstracao(item)).sort(porNome);
  };

  const saldoDoCard = (item: any) => {
    const lojas: LojaCaixa[] = item?.lojas || [];
    const escolhida = item?.id === selectedEntity?.id ? lojas.find((loja) => loja.id === selectedLojaId) : undefined;
    if (escolhida && typeof escolhida.balance === "number") return escolhida.balance;
    if (typeof item?.balance === "number" || lojas.some((loja) => typeof loja.balance === "number")) return saldoLocal(item);
    return null;
  };

  const calculateFilteredBalances = async () => {
    const somar = async (items: any[]) => {
      const partes = await Promise.all(
        items.map(async (item) => {
          const local = saldoDoCard(item);
          if (local !== null) return local;
          try {
            return await saldoDoItem(item);
          } catch (error) {
            console.error(`Erro ao buscar saldo de ${item.name}:`, error);
            return 0;
          }
        }),
      );
      return partes.reduce((sum, value) => sum + value, 0);
    };

    if (selectedFilter && !selectedEntity) {
      const filteredItems = getFilteredItems();
      const itemsToProcess = selectedFilter === "all"
        ? filteredItems
        : filteredItems.filter((item) => item.typeInvoice === "parceiro" || selectedFilter !== "partners");
      const totalPartners = await somar(itemsToProcess);
      setFilteredBalances({ partners: totalPartners, general: totalPartners });
      return;
    }

    if (selectedEntity) {
      const totalPartners = await somar([selectedEntity]);
      if (selectedEntity.typeInvoice === "parceiro") {
        setFilteredBalances({ partners: totalPartners, general: totalPartners });
      }
      return;
    }

    const totalPartners = await somar(combinedItems);
    setFilteredBalances({ partners: totalPartners, general: totalPartners });
  };

  const salvarCaixa = async (nome: string, description: string) => {
    // Implemente lógica de criação de caixa com POST
  };

  const abrirMover = (t: TransactionHistory) => {
    const lojas: LojaCaixa[] = selectedEntity?.lojas || [];
    const destino = lojas.find((loja) => loja.id !== t.lojaId);
    setMoverAlvo(t);
    setMoverDestinoId(destino?.id || "");
    setMoverMotivo("");
    setErroMover("");
  };

  const confirmarMover = async () => {
    if (!moverAlvo || movendo) return;
    if (!moverDestinoId) { setErroMover("Selecione a loja de destino."); return; }
    if (!moverMotivo.trim()) { setErroMover("Informe o motivo da mudança."); return; }
    setMovendo(true);
    setErroMover("");
    const body = { movementId: moverAlvo.id, partnerIdDestino: moverDestinoId, motivo: moverMotivo.trim() };
    try {
      try {
        await api.post("/backoffice/vila-vault/lancamentos/mover-caixa", body);
      } catch (err: any) {
        // Operador sem ADMIN: tenta com o token do lojista (diretor/supervisor dono).
        const clientToken = localStorage.getItem("@client:token");
        if (err?.response?.status !== 403 || !clientToken) throw err;
        await api.post("/backoffice/vila-vault/lancamentos/mover-caixa", body, {
          headers: { Authorization: `Bearer ${clientToken}` },
        });
      }
      const destino = (selectedEntity?.lojas || []).find((loja: LojaCaixa) => loja.id === moverDestinoId);
      setMoverAlvo(null);
      setOpenNotification({
        type: "success",
        title: "Lançamento movido!",
        notification: `Agora está no caixa ${destino ? rotuloLojaCaixa(destino) : "da outra loja"}, com o histórico mantido.`,
      });
      getBalances();
      await fetchEntityData(selectedEntity.id, selectedLojaId);
    } catch (err: any) {
      setErroMover(err?.response?.data?.message || "Não foi possível mover o lançamento.");
    } finally {
      setMovendo(false);
    }
  };

  const limparHistorico = async (recolhedorId: string) => {
    // const confirm = window.confirm("Deseja realmente excluir TODO o histórico de transações deste recolhedor?");
    // if (!confirm) return;

    setLoadingClearId(recolhedorId);
    try {
      setLoadingFetch3(true);

      await api.delete(`/invoice/box/trasnsaction/user/${recolhedorId}`);
      getBalances();
      await fetchEntityData(selectedEntity.id);
      fetchDatUser();
      // Swal.fire({
      //   icon: "success",
      //   title: "Sucesso",
      //   text: "Transação deletada com sucesso",
      //   confirmButtonText: "Ok",
      //   buttonsStyling: false,
      //   customClass: {
      //     confirmButton: "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
      //   },
      // });
      setOpenNotification({
        type: "success",
        title: "Sucesso!",
        notification: "Transação deletada com sucesso!",
      });
    } catch (e: any) {
      Swal.fire({
        icon: "error",
        title: "Erro!",
        text: "Erro ao apagar registo de pagamento",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
    } finally {
      setLoadingClearId(null);
      setLoadingFetch3(false);
    }
  };

  const caixaAtual = combinedItems.find((c) => c.id === selectedUserId);
  console.log(caixaAtual);

  console.log();
  const fetchDatUser = async () => {
    try {
      if (!selectedUserId) return;
      setLoadingFetch2(true);

      // Find the selected item to determine its type
      const selectedItem = combinedItems.find((item) => item.id === selectedUserId);

      if (!selectedItem) {
        console.error("Item selecionado não encontrado");
        return;
      }

      // Use the appropriate endpoint based on the item type
      let endpoint = `/invoice/box/transaction/${selectedUserId}`;
      if (selectedItem.typeInvoice === "parceiro") {
        // Assuming the endpoint is the same for both types
        endpoint = `/invoice/box/transaction/${selectedUserId}`;
      }

      const res = await api.get(endpoint);
      console.log(res.data);
      setCaixaUser(res.data);
    } catch (error) {
      console.error("Erro ao buscar dados:", error);
      Swal.fire({
        icon: "error",
        title: "Erro!",
        text: "Erro ao carregar caixas.",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
    } finally {
      setActiveFilterStartDate(filterStartDate);
      setActiveFilterEndDate(filterEndDate);
      setCurrentPage(0);
      setLoadingFetch2(false);
    }
  };

  function isValidNumber(value: string): boolean {
    // Remove espaços e converte vírgula para ponto
    const cleanedValue = value.replace(/\s/g, "").replace(/,/g, ".");
    const number = Number(cleanedValue);
    return !isNaN(number) && isFinite(number);
  }

  console.log(caixaUser);

  useEffect(() => {
    fetchDatUser();
  }, [selectedUserId]);

  console.log("selectedEntity", selectedEntity);

  const submitPayment = async () => {
    try {
      if (!formData.date) {
        //  Swal.fire({ icon: "error", title: "Erro!", text: "Selecione uma data" });
        Swal.fire({
          icon: "error",
          title: "Erro!",
          text: "Selecione uma data",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }
      if (!isValidNumber(formData.value)) {
        //  Swal.fire({ icon: "error", title: "Erro!", text: "Valor inválido" });
        Swal.fire({
          icon: "error",
          title: "Erro!",
          text: "Valor inválido",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }
      if (!formData.description) {
        // Swal.fire({ icon: "error", title: "Erro!", text: "Informe uma descrição" });
        Swal.fire({
          icon: "error",
          title: "Erro!",
          text: "Informe uma descrição",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }
      if (!selectedEntity) {
        // Swal.fire({ icon: "error", title: "Erro!", text: "Nenhum usuário selecionado" });
        Swal.fire({
          icon: "error",
          title: "Erro!",
          text: "Nenhum usuário selecionado",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }

      const now = new Date();
      const currentTime = now.toTimeString().split(" ")[0]; // HH:MM:SS
      const fullDate = new Date(`${formData.date}T${currentTime}`);

      // Garantir que o valor seja convertido corretamente (aceita vírgula e ponto)
      const numericValue = Number.parseFloat(formData.value.replace(/,/g, "."));

      setLoadingFetch3(true);

      // Mapeia o tipo de entidade para o valor esperado pela API
      const entityTypeMap = {
        fornecedor: "SUPPLIER",
        freteiro: "CARRIER",
        parceiro: "PARTNER",
      };

      const lojas: LojaCaixa[] = selectedEntity.lojas || [];
      const entityId = lojas.length
        ? selectedLojaId || (lojas.length === 1 ? lojas[0].id : "")
        : selectedEntity.id;
      if (!entityId) {
        Swal.fire({
          icon: "error",
          title: "Erro!",
          text: "Selecione a loja deste débito",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }

      await api.post(`/invoice/box/transaction`, {
        value: Math.abs(numericValue),
        entityId,
        direction: numericValue > 0 ? "IN" : "OUT",
        date: fullDate.toISOString(),
        description: formData.description,
        entityType: entityTypeMap[selectedEntity.typeInvoice as keyof typeof entityTypeMap] || "PARTNER", // Fallback seguro
        userId: caixaUser?.id,
      });

      await fetchEntityData(selectedEntity.id, selectedLojaId);
      getBalances();
      setFormData({ date: new Date().toLocaleDateString("en-CA"), value: "", description: "" });
      // Swal.fire({
      //   icon: "success",
      //   title: "Sucesso!",
      //   text: "Transação registrada com sucesso",
      //   confirmButtonText: "Ok",
      //   buttonsStyling: false,
      //   customClass: {
      //     confirmButton: "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
      //   },
      // });
      setOpenNotification({
        type: "success",
        title: "Sucesso!",
        notification: "Transação registrada com sucesso!",
      });
      // Swal.fire({ icon: "success", title: "Sucesso!", text: "Transação registrada" });
    } catch (error) {
      console.error("Erro:", error);
      //  Swal.fire({ icon: "error", title: "Erro!", text: "Falha ao registrar transação" });
      Swal.fire({
        icon: "error",
        title: "Erro!",
        text: "Falha ao registrar transação",
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
    } finally {
      setLoadingFetch3(false);
      setValorRaw("");
    }
  };

  return (
    <div className="fade-in">
      {/* Seletor de usuário total acumulado de fornecedores, outros, fretes e total geral */}
      <h2 className="text-xl font-semibold mb-4 text-blue-700 border-b pb-2">
        <i className="fas fa-chart-line mr-2"></i> CONTROLE CENTRAL DE CAIXAS INDIVIDUAIS BRL
      </h2>
      {/* Resumo */}
      {(permissions?.GERENCIAR_INVOICES?.CAIXAS_BR_PERMITIDOS && permissions?.GERENCIAR_INVOICES?.CAIXAS_BR_PERMITIDOS.length > 0) && (
      <div className="mb-6 grid grid-cols-1 md:grid-cols-4 gap-4">
        {selectedEntity ? (
          // Quando tem item selecionado, mostrar apenas o card relevante
          <>
            <motion.div whileHover={{ scale: 1.02 }} className="bg-teal-50 p-4 rounded-2xl shadow-sm border border-teal-100 relative group">
              <div className="flex items-center gap-2 mb-2">
                <Handshake className="text-teal-600 w-5 h-5" />
                <h3 className="font-medium truncate max-w-[180px]">
                  {selectedEntity.name.toUpperCase()}
                </h3>
              </div>
              <p className="text-2xl font-bold text-teal-600 truncate" title={formatBrl(filteredBalances.partners || 0)}>
                {formatBrl(filteredBalances.partners || 0)}
              </p>
              <div className="absolute hidden group-hover:block bg-gray-800 text-white text-xs p-2 rounded z-10 bottom-full mb-2 whitespace-nowrap">
                {formatBrl(filteredBalances.partners || 0)}
              </div>
            </motion.div>
          </>
        ) : selectedFilter ? (
          // Quando tem filtro de grupo selecionado, mostrar apenas o card do grupo
          <>
            {selectedFilter === "partners" && (
              <motion.div whileHover={{ scale: 1.02 }} className="bg-teal-50 p-4 rounded-2xl shadow-sm border border-teal-100 relative group">
                <div className="flex items-center gap-2 mb-2">
                  <Handshake className="text-teal-600 w-5 h-5" />
                  <h3 className="font-medium truncate max-w-[180px]">TOTAL PARCEIROS</h3>
                </div>
                <p className="text-2xl font-bold text-teal-600 truncate" title={formatBrl(filteredBalances.partners || 0)}>
                  {formatBrl(filteredBalances.partners || 0)}
                </p>
                <div className="absolute hidden group-hover:block bg-gray-800 text-white text-xs p-2 rounded z-10 bottom-full mb-2 whitespace-nowrap">
                  {formatBrl(filteredBalances.partners || 0)}
                </div>
              </motion.div>
            )}
            {selectedFilter === "all" && (
              <>
                <motion.div whileHover={{ scale: 1.02 }} className="bg-teal-50 p-4 rounded-2xl shadow-sm border border-teal-100 relative group">
                  <div className="flex items-center gap-2 mb-2">
                    <Handshake className="text-teal-600 w-5 h-5" />
                    <h3 className="font-medium truncate max-w-[180px]">TOTAL PARCEIROS</h3>
                  </div>
                  <p className="text-2xl font-bold text-teal-600 truncate" title={formatBrl(filteredBalances.partners || 0)}>
                    {formatBrl(filteredBalances.partners || 0)}
                  </p>
                  <div className="absolute hidden group-hover:block bg-gray-800 text-white text-xs p-2 rounded z-10 bottom-full mb-2 whitespace-nowrap">
                    {formatBrl(filteredBalances.partners || 0)}
                  </div>
                </motion.div>

                <motion.div whileHover={{ scale: 1.02 }} className="bg-purple-50 p-4 rounded-2xl shadow-sm border border-purple-100 relative group">
                  <div className="flex items-center gap-2 mb-2">
                    <CircleDollarSign className="text-purple-600 w-5 h-5" />
                    <h3 className="font-medium truncate max-w-[180px]">BALANÇO GERAL</h3>
                  </div>
                  <p className="text-2xl font-bold text-purple-600 truncate" title={formatBrl(filteredBalances.general || 0)}>
                    {formatBrl(filteredBalances.general || 0)}
                  </p>
                  {formatBrl(filteredBalances.general || 0).length > 1 && (
                    <div className="absolute hidden group-hover:block bg-gray-800 text-white text-xs p-2 rounded z-10 bottom-full mb-2 whitespace-nowrap">
                      {formatBrl(filteredBalances.general || 0)}
                    </div>
                  )}
                </motion.div>
              </>
            )}
          </>
        ) : (
          // Quando não tem item selecionado, mostrar todos os totais
          <>
            <motion.div whileHover={{ scale: 1.02 }} className="bg-teal-50 p-4 rounded-2xl shadow-sm border border-teal-100 relative group">
              <div className="flex items-center gap-2 mb-2">
                <Handshake className="text-teal-600 w-5 h-5" />
                <h3 className="font-medium truncate max-w-[180px]">TOTAL PARCEIROS</h3>
              </div>
              <p className="text-2xl font-bold text-teal-600 truncate" title={formatBrl(filteredBalances.partners || 0)}>
                {formatBrl(filteredBalances.partners || 0)}
              </p>
              <div className="absolute hidden group-hover:block bg-gray-800 text-white text-xs p-2 rounded z-10 bottom-full mb-2 whitespace-nowrap">
                {formatBrl(filteredBalances.partners || 0)}
              </div>
            </motion.div>

            <motion.div whileHover={{ scale: 1.02 }} className="bg-purple-50 p-4 rounded-2xl shadow-sm border border-purple-100 relative group">
              <div className="flex items-center gap-2 mb-2">
                <CircleDollarSign className="text-purple-600 w-5 h-5" />
                <h3 className="font-medium truncate max-w-[180px]">BALANÇO GERAL</h3>
              </div>
              <p className="text-2xl font-bold text-purple-600 truncate" title={formatBrl(filteredBalances.general || 0)}>
                {formatBrl(filteredBalances.general || 0)}
              </p>
              {formatBrl(filteredBalances.general || 0).length > 1 && (
                <div className="absolute hidden group-hover:block bg-gray-800 text-white text-xs p-2 rounded z-10 bottom-full mb-2 whitespace-nowrap">
                  {formatBrl(filteredBalances.general || 0)}
                </div>
              )}
            </motion.div>
          </>
        )}
      </div>
      )}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
        <div className="flex items-center mb-4">
          <i className="fas fa-search text-blue-600 mr-2"></i>
          <h2 className="text-lg font-semibold text-blue-700">Selecionar Entidade</h2>
        </div>

        {loadingFetch ? (
          <div className="flex items-center space-x-4">
            <p className="text-sm text-gray-500">Carregando caixas...</p>
          </div>
        ) : (
          <div className="flex items-center space-x-4">
            <GenericSearchSelect
              items={[
                // { id: "filter_all", name: "TODOS", typeInvoice: "all" as any, isFilter: true },
                // { id: "filter_partners", name: "PARCEIROS", typeInvoice: "parceiro" as any, isFilter: true },
                ...getFilteredItems()
              ]}
              value={selectedFilter ? `filter_${selectedFilter}` : selectedEntity?.id || ""}
              getSearchString={(p: any) => [p.name, p.clientName, ...(p.lojas || []).flatMap((loja: LojaCaixa) => [loja.storeLabel, loja.name])].filter(Boolean).join(" ")}
              getLabel={(p: any) => {
                if (!p) return <span>Item inválido</span>;
                
                if (p.isFilter) {
                  return (
                    <span className="flex items-center font-semibold">
                      {p.typeInvoice === "parceiro" && <i className="fas fa-handshake mr-2 text-red-600"></i>}
                      {p.typeInvoice === "all" && <i className="fas fa-list mr-2 text-purple-600"></i>}
                      {String(p.name || "").toLocaleUpperCase("pt-BR")}
                    </span>
                  )
                }

                return (
                  <span className="flex items-center">
                    {p.typeInvoice === "freteiro" && <i className="fas fa-truck mr-2 text-blue-600"></i>}
                    {p.typeInvoice === "fornecedor" && <i className="fas fa-hand-holding-usd mr-2 text-green-600"></i>}
                    {p.typeInvoice === "parceiro" && <i className="fas fa-handshake mr-2 text-red-600"></i>}
                    {nomeClienteDe(p).toLocaleUpperCase("pt-BR")}
                    {" "}(
                    {p.clientId || p.lojas?.length ? "Cliente" : "Parceiro"}
                    )
                  </span>
                );
              }}
              getId={(p: any) => p?.id ?? ""}
              onChange={(id) => {
                if (!id) return;

                // Verificar se é um filtro
                if (id.startsWith("filter_")) {
                  const filterType = id.replace("filter_", "") as "all" | "partners"
                  setSelectedFilter(filterType)
                  setSelectedEntity(null)
                  return
                }
                
                // É uma entidade real
                setSelectedFilter(null)
                const entity = combinedItems?.find((item) => item?.id === id);
                if (entity) {
                  setSelectedEntity(entity);
                  const unica = entity.lojas?.length === 1 ? entity.lojas[0].id : "";
                  setSelectedLojaId(unica);
                  fetchEntityData(id, unica);
                } else {
                  setSelectedEntity(null);
                }
              }}
              label="Selecione um filtro ou entidade"
            />
          </div>
        )}
      </div>
      {/* Dados do caixa selecionado */}
      {selectedEntity && caixaLiberada(selectedEntity) && (
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
          <div className="flex justify-between items-start mb-4">
            <h2 className="text-blue-600 font-semibold text-lg flex items-center space-x-2">
              {selectedEntity.typeInvoice === "freteiro" && <i className="fas fa-truck text-blue-600"></i>}
              {selectedEntity.typeInvoice === "fornecedor" && (
                <i className="fas fa-hand-holding-usd text-green-600"></i>
              )}
              {selectedEntity.typeInvoice === "parceiro" && <i className="fas fa-handshake text-red-600"></i>}
              <span>
                {selectedEntity.clientId || selectedEntity.lojas?.length
                  ? "CLIENTE"
                  : selectedEntity.typeInvoice === "freteiro"
                  ? "TRANSPORTADORA"
                  : selectedEntity.typeInvoice === "fornecedor"
                  ? "FORNECEDOR"
                  : selectedEntity.typeInvoice === "parceiro"
                  ? "PARCEIRO"
                  : ""}{" "}
                : {nomeClienteDe(selectedEntity).toLocaleUpperCase("pt-BR")}
              </span>
            </h2>
            <div className="text-sm text-right">
              {/* Entradas:{" "}
              <span className="mr-4 font-bold text-green-600">
                {loadingFetch2 ? (
                  <Loader2 className="inline w-4 h-4 animate-spin" />
                ) : (
                  `$ ${(selectedEntity.input || 0).toLocaleString("pt-BR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                )}
              </span> */}
              {/* Saídas:{" "}
              <span className="mr-4 font-bold text-red-600">
                {loadingFetch2 ? (
                  <Loader2 className="inline w-4 h-4 animate-spin" />
                ) : (
                  `$ ${(selectedEntity.output || 0).toLocaleString("pt-BR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                )}
              </span> */}
              Saldo:{" "}
              <span className={`font-bold ${(getTotalBalance() || 0) < 0 ? "text-red-600" : "text-green-600"}`}>
                {loadingFetch2 ? (
                  <Loader2 className="inline w-4 h-4 animate-spin" />
                ) : (
                  formatBrl(getTotalBalance())
                )}
              </span>
            </div>
          </div>

          {selectedEntity.typeInvoice === "parceiro" && (
            <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Landmark className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900">Conta do Banco (Vila Vault)</span>
                    {loadingBankLink ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    ) : bankLink?.accountId ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                        Vinculado
                      </span>
                    ) : bankLink ? (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                        Sem vínculo
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                        Sem conta vinculada
                      </span>
                    )}
                    {bankLink?.accountId && bankLink.autoDebit && (
                      <span className="inline-flex items-center rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-800">
                        Repasse debita
                      </span>
                    )}
                    {bankLink?.accountId && bankLink.abaterFornecedor && (
                      <span className="inline-flex items-center rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                        Pagar fornecedor abate
                      </span>
                    )}
                  </div>
                  {bankLink?.accountId ? (
                    <p className="text-xs text-gray-600 mt-0.5 break-words">
                      {[
                        bankLink.accountName,
                        bankLink.accountDocument ? `Doc. ${formatarDocumentoBanco(bankLink.accountDocument)}` : null,
                        bankLink.accountNumber ? `Conta #${bankLink.accountNumber}` : null,
                        `ID ${bankLink.accountId.slice(0, 8)}…`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : bankLink ? (
                    <p className="text-xs text-gray-600 mt-0.5">
                      Esse documento não está no banco. Sem vínculo.
                    </p>
                  ) : (
                    <p className="text-xs text-gray-600 mt-0.5">
                      Vincule a conta do banco deste cliente para que repasses e pagamentos de fornecedor abatam automaticamente aqui.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBankModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
                  {bankLink?.accountId ? "Configurar conta" : "Vincular conta do banco"}
                </button>
                <button
                  type="button"
                  onClick={() => setAbateModalMode("REPASSE")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors"
                >
                  <ArrowDownCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Debitar repasse
                </button>
                <button
                  type="button"
                  onClick={() => setAbateModalMode("PAGAR_FORNECEDOR")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 transition-colors"
                >
                  <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Abater pag. fornecedor
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-gray-50 p-4 rounded border">
              <h3 className="font-medium mb-3 text-blue-700 border-b pb-2">
                {" "}
                <i className="fas fa-hand-holding-usd mr-2"></i> REGISTRAR TRANSAÇÃO
              </h3>
              <div className="space-y-3">
                {lojasDaPessoa(selectedEntity).length === 1 ? (
                  <p className="text-sm text-gray-700">Caixa: <strong>{rotuloLojaCaixa(lojasDaPessoa(selectedEntity)[0])}</strong></p>
                ) : null}
                {lojasDaPessoa(selectedEntity).length > 1 ? (
                  <div>
                    <label className="block text-sm font-medium text-gray-700">CAIXA</label>
                    <select
                      className="mt-1 block w-full border border-gray-300 rounded-md p-2"
                      value={selectedLojaId}
                      onChange={(e) => {
                        setSelectedLojaId(e.target.value);
                        setCurrentPage(0);
                      }}
                    >
                      <option value="">Selecione o caixa</option>
                      {lojasDaPessoa(selectedEntity).map((loja: LojaCaixa) => (
                        <option key={loja.id} value={loja.id}>{rotuloLojaCaixa(loja)}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-gray-500">Os caixas são deste cliente. Sem caixa, o saldo soma todos. No caixa escolhido, o saldo e o histórico são só dele.</p>
                  </div>
                ) : null}
                <div>
                  <label className="block text-sm font-medium text-gray-700">DATA</label>
                  <input
                    type="date"
                    className="mt-1 block w-full border border-gray-300 rounded-md p-2"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">VALOR</label>
                  <input
                    type="text"
                    className="w-full border border-gray-300 rounded-md p-2"
                    value={valorRaw}
                    onChange={(e) => {
                      // Permite números, vírgula, ponto decimal e sinal negativo
                      let cleanedValue = e.target.value.replace(/[^0-9.,-]/g, "");

                      // Converte vírgula para ponto (padrão internacional)
                      cleanedValue = cleanedValue.replace(/,/g, ".");

                      // Garante que há apenas um sinal negativo no início
                      let newValue = cleanedValue;
                      if ((cleanedValue.match(/-/g) || []).length > 1) {
                        newValue = cleanedValue.replace(/-/g, "");
                      }

                      // Garante que há apenas um ponto decimal
                      if ((cleanedValue.match(/\./g) || []).length > 1) {
                        const parts = cleanedValue.split(".");
                        newValue = parts[0] + "." + parts.slice(1).join("");
                      }

                      setValorRaw(newValue);

                      setFormData({ ...formData, value: newValue });
                    }}
                    onBlur={() => {
                      if (valorRaw) {
                        const numericValue = parseMoneyDisplay(valorRaw);
                        if (!isNaN(numericValue)) {
                          setValorRaw(formatBrl(numericValue));
                          setFormData({ ...formData, value: numericValue.toString() });
                        }
                      }
                    }}
                    onFocus={() => {
                      if (valorRaw) {
                        const numericValue = parseMoneyDisplay(valorRaw);
                        if (!isNaN(numericValue)) {
                          setValorRaw(numericValue.toString());
                        }
                      }
                    }}
                    // onChange={(e) => setFormData({ ...formData, value: e.target.value })}
                    placeholder="Use negativo para saída"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">DESCRIÇÃO</label>
                  <input
                    type="text"
                    className="mt-1 block w-full border border-gray-300 rounded-md p-2"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value.toUpperCase() })}
                  />
                </div>
                <button
                  onClick={submitPayment}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded w-full flex items-center justify-center"
                  disabled={loadingFetch3}
                >
                  {loadingFetch3 ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      Registrando...
                    </>
                  ) : (
                    "REGISTRAR TRANSAÇÃO"
                  )}
                </button>
              </div>
            </div>

            <div>
              <div className="mb-2 w-full max-w-full border-b pb-2">
                <div className="flex w-full flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="flex flex-col whitespace-nowrap">
                    <span className="text-xs font-medium text-gray-700 mb-1">
                      {activeFilterStartDate || activeFilterEndDate
                        ? `(Filtrado: ${formatDateIn(activeFilterStartDate) || "início"} a ${formatDateIn(activeFilterEndDate) || "fim"})`
                        : "(ÚLTIMOS 6)"}
                    </span>
                    <h3 className="font-medium">HISTÓRICO DE TRANSAÇÕES</h3>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex flex-col">
                      <label className="text-xs font-medium text-gray-700 mb-1">Data Inicial</label>
                      <input
                        type="date"
                        value={filterStartDate}
                        onChange={(e) => setFilterStartDate(e.target.value)}
                        className="w-24 h-6 border border-gray-300 rounded-md text-sm text-center leading-6 py-0 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>

                    <span className="text-sm font-medium">até</span>

                    <div className="flex flex-col">
                      <label className="text-xs font-medium text-gray-700 mb-1">Data Final</label>
                      <input
                        type="date"
                        value={filterEndDate}
                        onChange={(e) => setFilterEndDate(e.target.value)}
                        className="w-24 h-6 border border-gray-300 rounded-md text-sm text-center leading-6 py-0 focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>

                    <button
                      onClick={() => {
                        setActiveFilterStartDate(filterStartDate);
                        setActiveFilterEndDate(filterEndDate);
                        setCurrentPage(0);
                      }}
                      className="bg-white text-blue-600 border border-blue-600 hover:bg-blue-600 hover:text-white rounded-md text-sm font-medium h-6 px-4 mr-2 flex items-center justify-center transition-colors"
                    >
                      Filtrar
                    </button>

                    <button
                      onClick={() => {
                        setFilterStartDate("");
                        setFilterEndDate("");
                        setActiveFilterStartDate("");
                        setActiveFilterEndDate("");
                        setCurrentPage(0);
                      }}
                      className="bg-gray-200 text-gray-700 hover:bg-gray-300 rounded-md text-sm font-medium h-6 px-4 flex items-center justify-center transition-colors"
                    >
                      Limpar
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96">
                <table className="min-w-full bg-white">
                  <thead>
                    <tr className="bg-gray-200">
                      <th className="py-2 px-4 border">DATA</th>
                      {selectedEntity.lojas?.length > 1 ? <th className="py-2 px-4 border">LOJA</th> : null}
                      <th className="py-2 px-4 border">DESCRIÇÃO</th>
                      <th className="py-2 px-4 border">VALOR</th>
                      <th className="py-2 px-4 border">AÇÕES</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingFetch2 ? (
                      <tr>
                        <td colSpan={selectedEntity.lojas?.length > 1 ? 5 : 4} className="text-center py-4">
                          <Loader2 className="inline animate-spin w-4 h-4 mr-2" />
                          Carregando...
                        </td>
                      </tr>
                    ) : paginatedTransactions.length ? (
                      paginatedTransactions.map((t: TransactionHistory) => (
                        <motion.tr
                          key={t.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          transition={{ duration: 0.3 }}
                          className="odd:bg-blue-50 even:bg-green-50"
                        >
                          <td className="py-2 px-4 border text-center">
                            <i className="fas fa-clock text-green-500 mr-2"></i>
                            {new Date(t.date).toLocaleString("pt-BR", {
                              //    timeZone: "UTC",
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          {selectedEntity.lojas?.length > 1 ? (
                            <td className="py-2 px-4 border">{t.loja || "—"}</td>
                          ) : null}
                          <td className="py-2 px-4 border">
                            {/Pedido\s+[A-Za-z0-9]{4,8}/i.test(t.description) ? (
                              <button
                                type="button"
                                className="underline"
                                onClick={async () => {
                                  const code = t.description.replace(/^.*Pedido\s+/i, "").slice(0, 8)
                                  try {
                                    const { data } = await api.get(`/backoffice/vendas-concluidas/codigo/${code}`)
                                    setPedidoSumiu(null)
                                    setPedidoAberto(data.order)
                                  } catch {
                                    setPedidoAberto(null)
                                    setPedidoSumiu("Esse pedido não tem mais os aparelhos salvos.")
                                  }
                                }}
                              >
                                {t.description}
                              </button>
                            ) : (
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                {/Repasse\s+Vila\s+Vault/i.test(t.description) && (
                                  <span className="inline-flex items-center rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-800">
                                    Repasse
                                  </span>
                                )}
                                {/Pagamento\s+fornecedor/i.test(t.description) && (
                                  <span className="inline-flex items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">
                                    Fornecedor
                                  </span>
                                )}
                                <span>{t.description}</span>
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2 px-4 border text-right whitespace-nowrap ${
                              t.direction === "OUT" ? "text-red-600" : "text-green-600"
                            }`}
                          >
                            {t.direction === "OUT" ? "-" : "+"}
                            {formatBrl(Math.abs(Number(t.value) || 0))}
                          </td>
                          <td className="py-2 px-4 border text-center">
                            <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
                              {selectedEntity.lojas?.length > 1 ? (
                                <motion.button
                                  whileHover={{ scale: 1.05 }}
                                  whileTap={{ scale: 0.95 }}
                                  onClick={() => abrirMover(t)}
                                  className="bg-[#8a6d1f] hover:bg-[#755c19] text-white px-3 py-1 rounded whitespace-nowrap"
                                >
                                  Mover de caixa
                                </motion.button>
                              ) : null}
                              {/pedido/i.test(t.description) ? (
                                selectedEntity.lojas?.length > 1 ? null : <span className="text-xs text-gray-400">—</span>
                              ) : (
                                <motion.button
                                  whileHover={{ scale: 1.05 }}
                                  whileTap={{ scale: 0.95 }}
                                  onClick={() => limparHistorico(t.id)}
                                  disabled={loadingClearId === t.id}
                                  className="bg-red-500 hover:bg-red-700 text-white px-3 py-1 rounded"
                                >
                                  {loadingClearId === t.id ? <Loader2 className="w-4 h-4 animate-spin" /> : "Excluir"}
                                </motion.button>
                              )}
                            </span>
                          </td>
                        </motion.tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={selectedEntity.lojas?.length > 1 ? 5 : 4} className="text-center py-4 text-gray-500">
                          {aguardandoLoja
                            ? "Selecione a loja para ver o histórico"
                            : filterStartDate || filterEndDate
                              ? "Nenhuma transação encontrada no período"
                              : "Nenhuma transação registrada"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {filteredTransactions.length > itemsPerPage && (
                  <div className="flex justify-between items-center mt-4">
                    <button
                      onClick={() => setCurrentPage((prev) => Math.max(0, prev - 1))}
                      disabled={currentPage === 0}
                      className="px-3 py-1 bg-gray-200 text-sm rounded disabled:opacity-50"
                    >
                      Anterior
                    </button>
                    <span className="text-sm text-gray-600">
                      Página {currentPage + 1} de {Math.ceil(filteredTransactions.length / itemsPerPage)} • Mostrando{" "}
                      {filteredTransactions.length} de {transactionHistoryList.length} transações
                    </span>
                    <button
                      onClick={() =>
                        setCurrentPage((prev) =>
                          Math.min(prev + 1, Math.ceil(filteredTransactions.length / itemsPerPage) - 1)
                        )
                      }
                      disabled={(currentPage + 1) * itemsPerPage >= filteredTransactions.length}
                      className="px-3 py-1 bg-gray-200 text-sm rounded disabled:opacity-50"
                    >
                      Próxima
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {moverAlvo ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mover lançamento para caixa de outra loja"
          onClick={() => { if (!movendo) setMoverAlvo(null); }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#cfc6b8] bg-[#fffdf8] p-5 text-gray-900 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-4">
              <h3 className="text-lg font-semibold">Mover para caixa de outra loja</h3>
              <button
                type="button"
                aria-label="Fechar"
                disabled={movendo}
                onClick={() => setMoverAlvo(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-gray-300 text-gray-700"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-600">
              {moverAlvo.description} · {moverAlvo.direction === "OUT" ? "-" : "+"}{formatBrl(Math.abs(Number(moverAlvo.value) || 0))}
              {moverAlvo.loja ? <> · hoje no caixa <strong>{moverAlvo.loja}</strong></> : null}
            </p>
            <p className="mt-1 text-sm text-gray-600">O lançamento muda de caixa sem apagar o histórico, com o motivo registrado.</p>
            <label className="mt-4 block text-sm font-medium text-gray-700">
              Loja de destino
              <select
                value={moverDestinoId}
                onChange={(event) => setMoverDestinoId(event.target.value)}
                disabled={movendo}
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Selecione a loja</option>
                {(selectedEntity?.lojas || [])
                  .filter((loja: LojaCaixa) => loja.id !== moverAlvo.lojaId)
                  .map((loja: LojaCaixa) => (
                    <option key={loja.id} value={loja.id}>{rotuloLojaCaixa(loja)}</option>
                  ))}
              </select>
            </label>
            <label className="mt-3 block text-sm font-medium text-gray-700">
              Motivo
              <input
                type="text"
                value={moverMotivo}
                maxLength={240}
                onChange={(event) => setMoverMotivo(event.target.value)}
                disabled={movendo}
                placeholder="Ex.: pagamento feito pela outra loja, caiu no caixa errado"
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
              />
            </label>
            {erroMover ? <p className="mt-3 text-sm text-red-700" role="alert">{erroMover}</p> : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={movendo}
                onClick={() => setMoverAlvo(null)}
                className="rounded-full border border-gray-300 px-4 py-2 text-sm text-gray-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={movendo || !moverDestinoId || !moverMotivo.trim()}
                onClick={() => void confirmarMover()}
                className="rounded-full bg-[#8a6d1f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {movendo ? "Movendo..." : "Mover lançamento"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {pedidoAberto ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Pedido ${pedidoAberto.code}`}
          onClick={() => setPedidoAberto(null)}
        >
          <div
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 text-gray-900 shadow-2xl sm:p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.14em] text-gray-500">Pedido</p>
                <h3 className="mt-1 text-2xl font-semibold tracking-tight">
                  {pedidoAberto.code}
                  {pedidoAberto.estornada ? (
                    <span className="ml-3 align-middle text-sm font-medium text-red-700">estornado</span>
                  ) : null}
                </h3>
                <p className="mt-1 text-sm text-gray-600">
                  {new Date(pedidoAberto.date).toLocaleString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {" · "}
                  {formatBrl(pedidoAberto.total)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setPedidoAberto(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-gray-300 text-gray-700"
              >
                <X size={18} />
              </button>
            </div>
            <ul className="space-y-3">
              {pedidoAberto.lines.map((line, index) => {
                const unit = Number(line.price || 0)
                const qty = Number(line.qty || 0)
                const imeis = line.imeis || []
                return (
                  <li
                    key={`${line.code}-${index}`}
                    className="rounded-xl border border-gray-200 bg-gray-50 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium leading-snug">{line.name}</p>
                        <p className="mt-1 text-sm text-gray-600">cód. {line.code} · qtd {qty}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-lg font-semibold">{formatBrl(unit * qty)}</p>
                        <p className="text-xs text-gray-500">{formatBrl(unit)} un.</p>
                      </div>
                    </div>
                    {imeis.length ? (
                      <ul className="mt-3 space-y-1 border-t border-gray-200 pt-3 font-mono text-sm break-all text-gray-800">
                        {imeis.map((imei) => (
                          <li key={imei}>{imei}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 border-t border-gray-200 pt-3 text-sm text-gray-500">Sem IMEI neste item.</p>
                    )}
                  </li>
                )
              })}
            </ul>
            {(pedidoAberto.imeis || []).length ? (
              <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-gray-500">IMEI sem produto</p>
                <ul className="mt-2 space-y-1 font-mono text-sm break-all text-gray-800">
                  {pedidoAberto.imeis.map((imei) => (
                    <li key={imei}>{imei}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {pedidoSumiu ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPedidoSumiu(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 text-gray-900"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-base">{pedidoSumiu}</p>
            <button
              type="button"
              className="mt-4 rounded-full border border-gray-300 px-4 py-2 text-sm text-gray-800"
              onClick={() => setPedidoSumiu(null)}
            >
              Fechar
            </button>
          </div>
        </div>
      ) : null}
      {selectedEntity && selectedEntity.typeInvoice === "parceiro" && caixaBancoId ? (
        <>
          <ModalVinculoBanco
            open={bankModalOpen}
            title={`Caixa BR: ${selectedEntity.name}`}
            partnerId={caixaBancoId}
            clientId={selectedEntity.clientId || null}
            defaultName={selectedEntity.name}
            currentLink={bankLink}
            onClose={() => setBankModalOpen(false)}
            onSaved={(saved) => {
              setBankLink(saved);
              setOpenNotification({
                type: "success",
                title: saved ? "Conta vinculada!" : "Vínculo removido!",
                notification: saved
                  ? `Conta do banco vinculada ao caixa ${selectedEntity.name}.`
                  : `Conta do banco desvinculada do caixa ${selectedEntity.name}.`,
              });
            }}
          />
          <ModalAbatimentoBanco
            open={abateModalMode !== null}
            mode={abateModalMode || "REPASSE"}
            partnerId={caixaBancoId}
            partnerName={selectedEntity.name}
            onClose={() => setAbateModalMode(null)}
            onSuccess={(msg) => {
              setOpenNotification({
                type: "success",
                title: "Abatimento registrado!",
                notification: msg,
              });
              fetchEntityData(selectedEntity.id);
              getBalances();
            }}
          />
        </>
      ) : null}
      {/* Modal de adicionar caixa */}
      {/* <ModalCaixa
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSave={salvarCaixa}
        fetchDataUser={fetchAllData}
      /> */}
    </div>
  );
};

export default CaixasTabBrl;

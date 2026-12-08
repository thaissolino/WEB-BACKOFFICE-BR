import { useState, useEffect, useRef } from "react";
import { X, AlertTriangle, Package, Check, Link2, LayoutGrid, Eye, Building2, FileText } from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../../../../services/api";
import { useNotification } from "../../../../hooks/notification";
import { useActionLoading } from "../../context/ActionLoadingContext";
import { ProductSearchSelect } from "../sections/SupplierSearchSelect";
import { isValidImeiOrSerial, mergeValidatedIdentifiers, previewIdentifiersInput } from "../utils/imeiInput";
import { buildAfiProductAliasVariants } from "../utils/afiAlias";
import type { PdfData, PdfProduct } from "./ReviewPdfModal";
import type { Invoice } from "../types/invoice";

type ProductFromDb = { id: string; name: string; code?: string; priceweightAverage?: number };
const AFI_SUPPLIER_REGEX = /AFI\s+WIRELESS\s+INC/i;

function buildSummaryFromProducts(products: PdfProduct[]) {
  return {
    totalProducts: products.length,
    existingProducts: products.filter((p) => p.validation.exists).length,
    newProducts: products.filter((p) => !p.validation.exists).length,
    productsWithDivergences: products.filter(
      (p) => p.validation.divergences.some((d) => d.severity === "error")
    ).length,
  };
}

/** Converte PdfData[] (editedDataList) para Invoice[] para enviar como drafts à tela */
function pdfDataListToInvoices(
  editedDataList: PdfData[],
  defaultInvoice: MultiInvoiceReviewModalProps["defaultInvoice"]
): Invoice[] {
  return editedDataList.map((data) => {
    const products = (data.products || []).map((p) => ({
      id: p.validation?.productId ?? "",
      invoiceId: "",
      productId: p.validation?.productId ?? "",
      quantity: p.quantity,
      value: p.rate,
      price: p.rate,
      weight: 0,
      total: p.amount,
      received: false,
      receivedQuantity: 0,
      name: p.name,
      _imeis: p.imeis || [],
    }));
    const taxaSpEs =
      defaultInvoice.taxaSpEs == null || defaultInvoice.taxaSpEs === ""
        ? "0"
        : String(defaultInvoice.taxaSpEs).trim();
    
    // ✅ Sempre usar data de hoje ao enviar para a tela (não a data da nota)
    const formattedDate = new Date().toLocaleDateString("en-CA");
    
    const supplierFromPdf = data.invoiceData?.supplierId;
    // Quando vem do modal de importação em massa, sempre bloquear os 3 campos (número, data, fornecedor)
    // mesmo que não tenha vínculo de fornecedor ainda, pois os dados vieram do PDF
    const hasPdfSupplierName = !!(data.invoiceData?.pdfSupplierName?.trim());
    const hasPdfNumber = !!(data.invoiceData?.number?.trim());
    return {
      id: null,
      number: data.invoiceData?.number ?? "",
      date: formattedDate,
      supplierId: supplierFromPdf ?? defaultInvoice.supplierId ?? "",
      products,
      carrierId: defaultInvoice.carrierId ?? "",
      carrier2Id: defaultInvoice.carrier2Id ?? "",
      taxaSpEs,
      amountTaxcarrier: 0,
      amountTaxcarrier2: 0,
      amountTaxSpEs: 0,
      subAmount: 0,
      overallValue: 0,
      paid: false,
      paidDate: null,
      paidDollarRate: null,
      completed: false,
      completedDate: null,
      _isDateFromPdf: false, // Sempre data de hoje ao importar PDF
      _isNumberFromPdf: hasPdfNumber, // true quando número veio do PDF (sempre vem quando é importação em massa)
      _isSupplierFromPdf: !!supplierFromPdf || hasPdfSupplierName, // Bloquear se tem supplierId OU se tem pdfSupplierName (veio do PDF)
    };
  });
}

interface MultiInvoiceReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Lista de PDFs (cada um = uma invoice em uma aba) */
  pdfDataList: PdfData[];
  /** Campos da invoice atual para usar ao criar (fornecedor, carrier, etc.) */
  defaultInvoice: {
    supplierId: string;
    carrierId: string;
    carrier2Id: string;
    taxaSpEs: string | number;
    [key: string]: any;
  };
  /** Chamado quando todas as invoices das abas forem salvas e o usuário fechar */
  onAllSaved?: () => void;
  /** Enviar todas as invoices (revisadas) para a tela como drafts em abas, sem salvar no backend */
  onSendToScreen?: (invoices: Invoice[]) => void;
}

export function MultiInvoiceReviewModal({
  isOpen,
  onClose,
  pdfDataList,
  defaultInvoice,
  onAllSaved,
  onSendToScreen,
}: MultiInvoiceReviewModalProps) {
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [savedIndices, setSavedIndices] = useState<Set<number>>(new Set());
  const [editedDataList, setEditedDataList] = useState<PdfData[]>([]);
  const [imeiPopupIndex, setImeiPopupIndex] = useState<number | null>(null);
  const [linkPopupIndex, setLinkPopupIndex] = useState<number | null>(null);
  const [pendingLinkProductId, setPendingLinkProductId] = useState<string>("");
  const [productsFromDb, setProductsFromDb] = useState<ProductFromDb[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [numberExistsInDb, setNumberExistsInDb] = useState(false);
  const [numberExistsByIndex, setNumberExistsByIndex] = useState<Record<number, boolean>>({});
  const [numberCheckLoading, setNumberCheckLoading] = useState(false);
  const numberCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allNumbersCheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { setOpenNotification } = useNotification();
  const { executeAction } = useActionLoading();
  const [showRawDataModal, setShowRawDataModal] = useState(false);
  const [showSupplierLinkPopup, setShowSupplierLinkPopup] = useState(false);
  const [pendingSupplierId, setPendingSupplierId] = useState<string>("");
  const [afiImeiInputByRow, setAfiImeiInputByRow] = useState<Record<string, string>>({});
  const [editingImeiKey, setEditingImeiKey] = useState<string | null>(null);
  const [editingImeiValue, setEditingImeiValue] = useState("");

  const currentData = editedDataList[activeTabIndex];
  const currentSummary = currentData
    ? buildSummaryFromProducts(currentData.products)
    : null;
  const isAfiCurrentInvoice = AFI_SUPPLIER_REGEX.test(String(currentData?.invoiceData?.pdfSupplierName ?? ""));
  const getAfiRowKey = (productIndex: number) => `${activeTabIndex}-${productIndex}`;

  // Números duplicados entre as abas (mesmo que não existam no banco)
  const duplicateNumberByIndex = (() => {
    const counts: Record<string, number> = {};
    editedDataList.forEach((data) => {
      const num = String(data?.invoiceData?.number ?? "").trim().toLowerCase();
      if (num) counts[num] = (counts[num] || 0) + 1;
    });
    return editedDataList.map((data) => {
      const num = String(data?.invoiceData?.number ?? "").trim().toLowerCase();
      return !!num && (counts[num] || 0) > 1;
    });
  })();

  useEffect(() => {
    if (!isOpen) return;
    Promise.all([
      api.get("/invoice/product").then((res) => {
        const raw = res.data;
        return Array.isArray(raw) ? raw : raw?.products ?? [];
      }),
      api.get("/invoice/supplier").then((res) => res.data).catch(() => []),
    ]).then(([products, suppliersData]) => {
      setProductsFromDb(products);
      setSuppliers(
        Array.isArray(suppliersData)
          ? suppliersData.filter((s: any) => s.active !== false).map((s: any) => ({ id: s.id, name: s.name }))
          : []
      );
    }).catch(() => {
      setProductsFromDb([]);
      setSuppliers([]);
    });
  }, [isOpen]);

  // Verificar se número da invoice já existe no BD (debounced)
  useEffect(() => {
    const number = String(currentData?.invoiceData?.number ?? "").trim();
    if (!number) {
      setNumberExistsInDb(false);
      setNumberCheckLoading(false);
      return;
    }
    if (numberCheckTimerRef.current) clearTimeout(numberCheckTimerRef.current);
    setNumberCheckLoading(true);
    numberCheckTimerRef.current = setTimeout(() => {
      numberCheckTimerRef.current = null;
      api
        .get("/invoice/exists-by-number", { params: { number } })
        .then((res) => {
          const exists = Boolean(res.data?.exists);
          setNumberExistsInDb(exists);
          setNumberExistsByIndex((prev) => ({ ...prev, [activeTabIndex]: exists }));
          setNumberCheckLoading(false);
        })
        .catch(() => {
          // Fallback se o endpoint ainda não existir: usar lista completa
          api
            .get("/invoice/get")
            .then((fallbackRes) => {
              const list = Array.isArray(fallbackRes.data) ? fallbackRes.data : fallbackRes.data?.data ?? [];
              const exists = list.some(
                (inv: any) => String(inv?.number ?? "").trim().toLowerCase() === number.toLowerCase()
              );
              setNumberExistsInDb(exists);
              setNumberExistsByIndex((prev) => ({ ...prev, [activeTabIndex]: exists }));
            })
            .catch(() => {
              setNumberExistsInDb(false);
              setNumberExistsByIndex((prev) => ({ ...prev, [activeTabIndex]: false }));
            })
            .finally(() => setNumberCheckLoading(false));
        });
    }, 400);
    return () => {
      if (numberCheckTimerRef.current) clearTimeout(numberCheckTimerRef.current);
    };
  }, [currentData?.invoiceData?.number, activeTabIndex]);

  useEffect(() => {
    if (isOpen && pdfDataList.length > 0) {
      setEditedDataList(pdfDataList.map((p) => ({ ...p })));
      setSavedIndices(new Set());
      setActiveTabIndex(0);
      setNumberExistsInDb(false);
      setNumberExistsByIndex({});
    }
  }, [isOpen, pdfDataList]);

  // Verificar em tempo real, para todas as abas, se o número já existe no banco (cabeçalho vermelho)
  useEffect(() => {
    if (!isOpen || editedDataList.length === 0) return;
    if (allNumbersCheckRef.current) clearTimeout(allNumbersCheckRef.current);
    allNumbersCheckRef.current = setTimeout(() => {
      allNumbersCheckRef.current = null;
      const check = async (data: PdfData, i: number) => {
        const number = String(data?.invoiceData?.number ?? "").trim();
        if (!number) return { i, exists: false };
        try {
          const res = await api.get("/invoice/exists-by-number", { params: { number } });
          return { i, exists: Boolean(res.data?.exists) };
        } catch {
          try {
            const fallbackRes = await api.get("/invoice/get");
            const list = Array.isArray(fallbackRes.data) ? fallbackRes.data : fallbackRes.data?.data ?? [];
            const exists = list.some(
              (inv: any) => String(inv?.number ?? "").trim().toLowerCase() === number.toLowerCase()
            );
            return { i, exists };
          } catch {
            return { i, exists: false };
          }
        }
      };
      Promise.all(editedDataList.map((data, i) => check(data, i))).then((results) => {
        setNumberExistsByIndex((prev) => {
          const next = { ...prev };
          results.forEach(({ i, exists }) => {
            next[i] = exists;
          });
          return next;
        });
      });
    }, 400);
    return () => {
      if (allNumbersCheckRef.current) clearTimeout(allNumbersCheckRef.current);
    };
  }, [isOpen, editedDataList]);

  const setEditedDataAt = (index: number, data: PdfData) => {
    setEditedDataList((prev) => {
      const next = [...prev];
      next[index] = data;
      return next;
    });
  };

  // Salvar alias no backend para reconhecimento automático futuro
  const saveSupplierAlias = async (pdfSupplierName: string, supplierId: string) => {
    try {
      await api.post("/invoice/supplier/alias", {
        pdfSupplierName: pdfSupplierName.trim().toLowerCase(),
        supplierId,
      });
    } catch (err) {
      console.warn("Falha ao salvar alias de fornecedor:", err);
    }
  };

  const handleUpdateSupplierLink = async () => {
    if (!pendingSupplierId || !currentData) return;
    
    const pdfName = (currentData.invoiceData.pdfSupplierName ?? "").trim();
    if (!pdfName) {
      Swal.fire({
        icon: "warning",
        title: "Nome na nota necessário",
        text: "Preencha o nome na nota antes de vincular o fornecedor.",
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }

    setEditedDataAt(activeTabIndex, {
      ...currentData,
      invoiceData: {
        ...currentData.invoiceData,
        supplierId: pendingSupplierId,
      },
    });

    await saveSupplierAlias(pdfName, pendingSupplierId);
    setShowSupplierLinkPopup(false);
    setPendingSupplierId("");
  };

  const saveProductAlias = async (pdfProductName: string, productId: string) => {
    try {
      await api.post("/invoice/product/alias", {
        pdfProductName,
        productId,
      });
    } catch (err) {
      // Silencioso - não bloqueia o fluxo se falhar
      console.warn("Falha ao salvar alias de produto:", err);
    }
  };

  const handleLinkProduct = async (productIndex: number, productId: string) => {
    const productFromDb = productsFromDb.find((p) => p.id === productId);
    if (!productFromDb || !currentData) return;
    
    // Pegar o nome original do PDF antes de modificar (usa o salvo ou o atual)
    const current = currentData.products[productIndex];
    const originalPdfName = current.originalPdfName || current.name;
    
    const newProducts = [...currentData.products];
    
    // IMPORTANTE: Manter o preço da invoice (não sobrescrever com o preço do banco)
    // Regra atual: quando o produto FOR vinculado, exibir o nome cadastrado no
    // sistema (Product.name) na tela principal. O nome original do PDF ainda é
    // preservado em `originalPdfName` para auditoria/alias e fallback quando NÃO
    // houver vínculo.
    newProducts[productIndex] = {
      ...current,
      name: productFromDb.name, // Vincula → assume o nome cadastrado
      originalPdfName: originalPdfName,
      // Mantém o rate original da invoice (não pega do banco)
      validation: {
        ...current.validation,
        productId,
        exists: true,
        divergences: [],
      },
    };
    setEditedDataAt(activeTabIndex, { ...currentData, products: newProducts });
    
    // Salvar alias para reconhecimento automático nas próximas importações
    const aliasNames = isAfiCurrentInvoice
      ? buildAfiProductAliasVariants(originalPdfName)
      : [originalPdfName];
    await Promise.all(aliasNames.map((alias) => saveProductAlias(alias, productId)));
  };

  const applyAfiImeis = (productIndex: number) => {
    const rowKey = `${activeTabIndex}-${productIndex}`;
    const rawInput = afiImeiInputByRow[rowKey] || "";
    const currentImeis = currentData?.products?.[productIndex]?.imeis || [];
    const preview = previewIdentifiersInput(currentImeis, rawInput);
    const mergeResult = mergeValidatedIdentifiers(currentImeis, rawInput);

    if (preview.totalTokens > 0 && preview.validCount === 0) {
      Swal.fire({
        icon: "warning",
        title: "Nenhum identificador válido",
        text: "Use IMEI com 15 dígitos ou 1 serial por Watch (10–12 caracteres, pode ser só letras).",
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }

    setEditedDataList((prev) => {
      const next = [...prev];
      if (!next[activeTabIndex]) return prev;
      const products = [...next[activeTabIndex].products];
      products[productIndex] = {
        ...products[productIndex],
        imeis: mergeResult.merged,
      };
      next[activeTabIndex] = {
        ...next[activeTabIndex],
        products,
      };
      return next;
    });
    setAfiImeiInputByRow((prev) => ({ ...prev, [rowKey]: "" }));

    if (mergeResult.invalidCount > 0 || mergeResult.duplicateCount > 0) {
      Swal.fire({
        icon: "info",
        title: "Alguns itens foram ignorados",
        text: `${mergeResult.addedCount} adicionado(s), ${mergeResult.duplicateCount} duplicado(s) ignorado(s) e ${mergeResult.invalidCount} inválido(s) ignorado(s).`,
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
        },
      });
    }
  };

  const clearAfiImeis = (productIndex: number) => {
    setEditedDataList((prev) => {
      const next = [...prev];
      if (!next[activeTabIndex]) return prev;
      const products = [...next[activeTabIndex].products];
      products[productIndex] = {
        ...products[productIndex],
        imeis: [],
      };
      next[activeTabIndex] = {
        ...next[activeTabIndex],
        products,
      };
      return next;
    });
  };

  const normalizeImeiOrSerial = (value: string) =>
    /^\d{15}$/.test(value) ? value : value.toUpperCase();

  const updateCurrentProductImei = (productIndex: number, originalIndex: number, nextValue: string) => {
    setEditedDataList((prev) => {
      const next = [...prev];
      if (!next[activeTabIndex]) return prev;
      const products = [...next[activeTabIndex].products];
      const currentImeis = [...(products[productIndex]?.imeis || [])];
      currentImeis[originalIndex] = nextValue;
      products[productIndex] = { ...products[productIndex], imeis: currentImeis };
      next[activeTabIndex] = { ...next[activeTabIndex], products };
      return next;
    });
  };

  const removeCurrentProductImei = (productIndex: number, originalIndex: number) => {
    setEditedDataList((prev) => {
      const next = [...prev];
      if (!next[activeTabIndex]) return prev;
      const products = [...next[activeTabIndex].products];
      const currentImeis = [...(products[productIndex]?.imeis || [])];
      currentImeis.splice(originalIndex, 1);
      products[productIndex] = { ...products[productIndex], imeis: currentImeis };
      next[activeTabIndex] = { ...next[activeTabIndex], products };
      return next;
    });
  };

  const confirmAndRemoveCurrentProductImei = async (productIndex: number, originalIndex: number) => {
    const result = await Swal.fire({
      icon: "warning",
      title: "Remover IMEI/serial?",
      text: "Essa ação remove apenas este item da lista atual.",
      showCancelButton: true,
      confirmButtonText: "Remover",
      cancelButtonText: "Cancelar",
      buttonsStyling: false,
      customClass: {
        confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold mr-2",
        cancelButton: "bg-gray-300 text-gray-700 hover:bg-gray-400 px-4 py-2 rounded font-semibold",
      },
    });
    if (!result.isConfirmed) return;
    removeCurrentProductImei(productIndex, originalIndex);
  };

  const startImeiEdit = (productIndex: number, originalIndex: number, value: string) => {
    setEditingImeiKey(`${activeTabIndex}-${productIndex}-${originalIndex}`);
    setEditingImeiValue(value);
  };

  const saveImeiEdit = async (productIndex: number, originalIndex: number, silent = false) => {
    const normalized = normalizeImeiOrSerial(editingImeiValue.trim());
    if (!isValidImeiOrSerial(normalized)) {
      if (!silent) {
        await Swal.fire({
          icon: "warning",
          title: "Valor inválido",
          text: "Use IMEI (15 dígitos) ou 1 serial por Watch (10–12, pode ser só letras).",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
          },
        });
      }
      setEditingImeiKey(null);
      setEditingImeiValue("");
      return;
    }
    updateCurrentProductImei(productIndex, originalIndex, normalized);
    setEditingImeiKey(null);
    setEditingImeiValue("");
  };

  const handleSaveThisInvoice = async () => {
    if (!currentData) return;
    
    // ✅ Validar se o fornecedor foi vinculado
    const finalSupplierId = currentData.invoiceData?.supplierId ?? defaultInvoice.supplierId;
    if (!finalSupplierId || finalSupplierId.trim() === "") {
      Swal.fire({
        icon: "error",
        title: "Fornecedor não vinculado",
        text: "Por favor, vincule um fornecedor antes de salvar a invoice.",
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }
    
    if (numberExistsInDb) {
      Swal.fire({
        icon: "error",
        title: "Número já existe",
        text: "Já existe uma invoice com este número no banco. Altere o número para continuar.",
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }

    // Validação de produtos sem vínculo removida - backend cria produtos automaticamente quando necessário
    
    // Validar IMEIs: quando houver IMEIs preenchidos, quantidade deve bater com quantity.
    // Com imeis vazio, não há alerta (opcional).
    const imeisInvalid = currentData.products.filter((p) => {
      if (p.imeis && p.imeis.length > 0) {
        return p.imeis.length !== p.quantity;
      }
      return false;
    });
    
    if (imeisInvalid.length > 0) {
      const productsWithIssues = imeisInvalid.map(p => 
        `${p.name}: ${p.imeis?.length || 0} IMEIs para ${p.quantity} unidades`
      ).join('\n');
      
      const result = await Swal.fire({
        icon: "warning",
        title: "⚠️ Aviso: IMEIs Inconsistentes",
        html: `
          <div class="text-left">
            <p class="mb-3">Alguns produtos têm quantidade de IMEIs diferente da quantidade de unidades (esperado: 1 IMEI por unidade):</p>
            <pre class="bg-yellow-50 p-3 rounded text-xs border border-yellow-200 max-h-40 overflow-y-auto">${productsWithIssues}</pre>
            <p class="mt-3 text-sm text-gray-600">
              <strong>Deseja continuar mesmo assim?</strong><br/>
              Os IMEIs serão salvos como estão. Você pode ajustá-los depois.
            </p>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Sim, continuar",
        cancelButtonText: "Cancelar",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold mr-2",
          cancelButton: "bg-gray-300 text-gray-700 hover:bg-gray-400 px-4 py-2 rounded font-semibold",
        },
      });
      
      if (!result.isConfirmed) {
        return;
      }
    }

    await executeAction(async () => {
      const now = new Date();
      const time = now.toTimeString().split(" ")[0];
      // ✅ Sempre usar a data de hoje (data de criação) ao salvar invoice via PDF, não a data extraída do PDF
      const dateStr = now.toLocaleDateString("en-CA"); // Data de hoje, não do PDF
      const dateWithTime = new Date(`${dateStr}T${time}`);
      const dateForApi = Number.isNaN(dateWithTime.getTime()) ? now.toISOString() : dateWithTime.toISOString();

      // ✅ Incluir IMEIs diretamente no payload para salvamento automático pelo backend
      const products = currentData.products.map((p) => ({
        id: p.validation.productId,
        name: p.name,
        quantity: p.quantity,
        value: p.rate,
        weight: 0,
        total: p.amount,
        received: false,
        receivedQuantity: 0,
        // ✅ Incluir IMEIs diretamente no payload (backend salva automaticamente)
        imeis: p.imeis || [],
      }));

      // ✅ Garantir que supplierId não seja vazio (já validado acima)
      const finalSupplierId = currentData.invoiceData?.supplierId ?? defaultInvoice.supplierId;
      
      // ✅ Log para debug
      console.log(`[MultiInvoiceReviewModal] Salvando invoice ${currentData.invoiceData.number} com supplierId:`, finalSupplierId);
      
      const payload = {
        id: null,
        number: currentData.invoiceData.number,
        date: dateForApi,
        supplierId: finalSupplierId, // Já validado acima, não pode ser vazio
        carrierId: defaultInvoice.carrierId || "",
        carrier2Id: defaultInvoice.carrier2Id || "",
        taxaSpEs:
          defaultInvoice.taxaSpEs == null || defaultInvoice.taxaSpEs === ""
            ? "0"
            : String(defaultInvoice.taxaSpEs).trim(),
        products,
        paid: false,
        paidDate: null,
        paidDollarRate: null,
        completed: false,
        completedDate: null,
        amountTaxcarrier: 0,
        amountTaxcarrier2: 0,
        amountTaxSpEs: 0,
        overallValue: 0,
        subAmount: 0,
      };
      
      // ✅ Log para debug
      console.log(`[MultiInvoiceReviewModal] Salvando invoice ${currentData.invoiceData.number} com supplierId:`, finalSupplierId);

      const response = await api.post("/invoice/create", payload);
      const createdInvoice = response.data;

      // ✅ IMEIs já foram salvos automaticamente pelo backend quando a invoice foi criada
      // Não é mais necessário chamar /invoice/imeis/save separadamente
      const totalImeisCount = products.reduce((sum, p) => sum + (p.imeis?.length || 0), 0);
      if (totalImeisCount > 0) {
        console.log(`✅ ${totalImeisCount} IMEIs incluídos no payload e salvos automaticamente pelo backend`);
        setOpenNotification({
          type: "success",
          title: "Invoice salva",
          notification: `Invoice ${currentData.invoiceData.number} salva com ${totalImeisCount} IMEI${totalImeisCount !== 1 ? 's' : ''} automaticamente!`,
        });
      } else {
        setOpenNotification({
          type: "success",
          title: "Invoice salva",
          notification: `Invoice ${currentData.invoiceData.number} salva com sucesso!`,
        });
      }

      setSavedIndices((prev) => new Set(prev).add(activeTabIndex));
    }, "saveTabInvoice").catch((err: any) => {
      const data = err?.response?.data;
      let msg = data?.message || err?.message || "Erro ao salvar a invoice.";
      // Enriquecer com detalhes do backend (productId inválido, supplierId não encontrado)
      if (data?.invalidProductIds && Array.isArray(data.invalidProductIds) && data.invalidProductIds.length > 0) {
        msg += ` IDs inválidos: ${data.invalidProductIds.join(", ")}.`;
      }
      if (data?.supplierId) {
        msg += ` Fornecedor: ${data.supplierId}.`;
      }
      setOpenNotification({ type: "error", title: "Erro", notification: msg });
    });
  };

  const handleClose = () => {
    onClose();
  };

  // ✅ Salvar todas as invoices de uma vez
  const handleConfirmAndCreateAll = async () => {
    if (!currentData) return;
    
    // Validar se todas as invoices têm fornecedor vinculado
    const invoicesWithoutSupplier = editedDataList.filter((data) => {
      const finalSupplierId = data.invoiceData?.supplierId ?? defaultInvoice.supplierId;
      return !finalSupplierId || finalSupplierId.trim() === "";
    });

    if (invoicesWithoutSupplier.length > 0) {
      Swal.fire({
        icon: "error",
        title: "Fornecedor não vinculado",
        text: `Por favor, vincule um fornecedor em todas as invoices antes de confirmar. ${invoicesWithoutSupplier.length} invoice(s) ainda sem fornecedor.`,
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }

    await executeAction(async () => {
      let successCount = 0;
      let errorCount = 0;
      const errors: string[] = [];

      // Salvar cada invoice
      for (let i = 0; i < editedDataList.length; i++) {
        const data = editedDataList[i];
        
        // Validar número duplicado
        try {
          const checkResponse = await api.get("/invoice/exists-by-number", {
            params: { number: data.invoiceData.number.trim() }
          });
          if (checkResponse.data?.exists) {
            errors.push(`Invoice ${data.invoiceData.number}: número já existe`);
            errorCount++;
            continue;
          }
        } catch (checkErr) {
          // Se o endpoint não existir, continua sem validação
          console.warn("Endpoint de validação de número não disponível, continuando...");
        }

        try {
          const now = new Date();
          const time = now.toTimeString().split(" ")[0];
          const dateStr = now.toLocaleDateString("en-CA"); // Sempre data de hoje
          const dateWithTime = new Date(`${dateStr}T${time}`);
          const dateForApi = Number.isNaN(dateWithTime.getTime()) ? now.toISOString() : dateWithTime.toISOString();

          const products = data.products.map((p) => ({
            id: p.validation.productId,
            name: p.name,
            quantity: p.quantity,
            value: p.rate,
            weight: 0,
            total: p.amount,
            received: false,
            receivedQuantity: 0,
            imeis: p.imeis || [],
          }));

          const finalSupplierId = data.invoiceData?.supplierId ?? defaultInvoice.supplierId;

          const payload = {
            id: null,
            number: data.invoiceData.number,
            date: dateForApi,
            supplierId: finalSupplierId,
            carrierId: defaultInvoice.carrierId || "",
            carrier2Id: defaultInvoice.carrier2Id || "",
            taxaSpEs:
              defaultInvoice.taxaSpEs == null || defaultInvoice.taxaSpEs === ""
                ? "0"
                : String(defaultInvoice.taxaSpEs).trim(),
            products,
            paid: false,
            paidDate: null,
            paidDollarRate: null,
            completed: false,
            completedDate: null,
            amountTaxcarrier: 0,
            amountTaxcarrier2: 0,
            amountTaxSpEs: 0,
            overallValue: 0,
            subAmount: 0,
          };

          await api.post("/invoice/create", payload);
          successCount++;
        } catch (err: any) {
          const errorMsg = err?.response?.data?.message || err?.message || "Erro desconhecido";
          errors.push(`Invoice ${data.invoiceData.number}: ${errorMsg}`);
          errorCount++;
        }
      }

      // Mostrar resultado
      if (errorCount === 0) {
        setOpenNotification({
          type: "success",
          title: "Sucesso!",
          notification: `${successCount} invoice(s) criada(s) com sucesso!`,
        });
        onAllSaved?.();
        onClose();
      } else {
        Swal.fire({
          icon: "warning",
          title: "Processamento concluído",
          html: `
            <p><strong>${successCount}</strong> invoice(s) criada(s) com sucesso.</p>
            <p><strong>${errorCount}</strong> invoice(s) com erro:</p>
            <pre class="text-left text-xs bg-gray-100 p-2 rounded mt-2 max-h-40 overflow-y-auto">${errors.join('\n')}</pre>
          `,
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
          },
        });
        if (successCount > 0) {
          onAllSaved?.();
          onClose();
        }
      }
    }, "confirmAndCreateAll");
  };

  /** Envia TODAS as invoices das abas para a tela principal como drafts */
  const handleSendToScreen = async () => {
    // Validar números duplicados entre as abas
    const numbers = editedDataList
      .map((d) => String(d?.invoiceData?.number ?? "").trim().toLowerCase())
      .filter(Boolean);
    const uniqueNumbers = new Set(numbers);
    if (numbers.length > 0 && numbers.length !== uniqueNumbers.size) {
      const duplicados = numbers.filter((n, i) => numbers.indexOf(n) !== i);
      Swal.fire({
        icon: "error",
        title: "Números duplicados",
        text: `Duas ou mais abas têm o mesmo número de invoice. Corrija antes de enviar. Números duplicados: ${Array.from(new Set(duplicados)).join(", ")}`,
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }

    // Validar se todas as invoices têm fornecedor vinculado
    const invoicesWithoutSupplier = editedDataList.filter((data) => {
      const finalSupplierId = data.invoiceData?.supplierId ?? defaultInvoice.supplierId;
      return !finalSupplierId || finalSupplierId.trim() === "";
    });

    if (invoicesWithoutSupplier.length > 0) {
      Swal.fire({
        icon: "error",
        title: "Fornecedor não vinculado",
        text: `Vincule um fornecedor em todas as abas antes de enviar. ${invoicesWithoutSupplier.length} invoice(s) ainda sem fornecedor.`,
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
      return;
    }

    // 🔗 Auto-vincular produtos pendentes consultando o backend ANTES de enviar
    // para a tela principal. Isso pega vínculos por alias/nome canônico que a
    // importação inicial pode ter perdido (PDF com acento/espaço diferente,
    // alias salvo em outra invoice anterior, etc.). NÃO cria nada — só busca.
    const pendingNamesByPosition: Array<{ tabIdx: number; productIdx: number; name: string }> = [];
    editedDataList.forEach((data, tabIdx) => {
      (data.products || []).forEach((p, productIdx) => {
        const hasLink = !!p.validation?.productId && String(p.validation.productId).trim() !== "";
        const name = String(p.name || "").trim();
        if (!hasLink && name) {
          pendingNamesByPosition.push({ tabIdx, productIdx, name });
        }
      });
    });

    let listAfterAutoLink = editedDataList;
    if (pendingNamesByPosition.length > 0) {
      try {
        const namesToResolve = Array.from(new Set(pendingNamesByPosition.map((p) => p.name)));
        const { data: resolveResp } = await api.post(
          "/invoice/product/alias/resolve-many",
          { names: namesToResolve },
        );
        const matchByName = new Map<string, { productId: string | null; productName: string | null; aliasId: string | null }>();
        for (const m of resolveResp?.matches || []) {
          matchByName.set(String(m.name), {
            productId: m.productId ?? null,
            productName: m.productName ?? null,
            aliasId: m.aliasId ?? null,
          });
        }
        listAfterAutoLink = editedDataList.map((data, tabIdx) => {
          const updatedProducts = (data.products || []).map((p, productIdx) => {
            const hasLink = !!p.validation?.productId && String(p.validation.productId).trim() !== "";
            if (hasLink) return p;
            const match = matchByName.get(String(p.name || "").trim());
            if (!match || !match.productId) return p;
            return {
              ...p,
              // Adota o nome cadastrado para refletir corretamente na tela principal
              name: match.productName || p.name,
              validation: {
                ...p.validation,
                exists: true,
                productId: match.productId,
                matchedByAlias: !!match.aliasId,
                aliasId: match.aliasId,
              },
            } as PdfProduct;
          });
          return { ...data, products: updatedProducts };
        });
        setEditedDataList(listAfterAutoLink);
      } catch (resolveError) {
        console.error("⚠️  Falha ao auto-resolver vínculos de produtos:", resolveError);
        // Em caso de falha do endpoint, seguimos com a lista original e o
        // bloqueio abaixo cuida de avisar o usuário.
      }
    }

    // 🚫 Regra: NUNCA criar novos produtos automaticamente. Se sobrou algum
    // produto sem vínculo após o auto-resolve, BLOQUEAR e listar para o
    // usuário vincular manualmente (na própria aba do produto).
    type Unlinked = { invoiceNumber: string; tabIdx: number; productNames: string[] };
    const unlinkedByInvoice: Unlinked[] = [];
    listAfterAutoLink.forEach((data, tabIdx) => {
      const names = (data.products || [])
        .filter((p) => !p.validation?.productId || String(p.validation.productId).trim() === "")
        .map((p) => String(p.name || "").trim() || "(sem nome)");
      if (names.length > 0) {
        unlinkedByInvoice.push({
          invoiceNumber: String(data.invoiceData?.number ?? "").trim() || `Aba ${tabIdx + 1}`,
          tabIdx,
          productNames: names,
        });
      }
    });

    if (unlinkedByInvoice.length > 0) {
      const totalUnlinked = unlinkedByInvoice.reduce((acc, x) => acc + x.productNames.length, 0);
      const detalhes = unlinkedByInvoice
        .map(
          (u) =>
            `<div style="text-align:left;margin-top:8px;"><b>Invoice ${u.invoiceNumber}</b><br/>${u.productNames
              .slice(0, 8)
              .map((n) => `• ${n}`)
              .join("<br/>")}${u.productNames.length > 8 ? `<br/>… e mais ${u.productNames.length - 8}` : ""}</div>`,
        )
        .join("");
      // Foca a primeira aba com pendência para facilitar o trabalho
      setActiveTabIndex(unlinkedByInvoice[0].tabIdx);
      Swal.fire({
        icon: "warning",
        title: "Existem produtos sem vínculo",
        html:
          `Há <b>${totalUnlinked}</b> produto(s) sem vínculo com o cadastro. ` +
          `Vincule cada um na aba antes de enviar para a tela principal — não criamos produtos novos automaticamente.` +
          detalhes,
        confirmButtonText: "Entendi",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-yellow-600 text-white hover:bg-yellow-700 px-4 py-2 rounded font-semibold",
          popup: "max-w-xl",
        },
      });
      return;
    }

    const invoices = pdfDataListToInvoices(listAfterAutoLink, defaultInvoice);
    onSendToScreen?.(invoices);
    setOpenNotification({
      type: "success",
      title: "Enviado!",
      notification: `${invoices.length} invoice(s) enviada(s) para a tela principal. Complete os dados e salve quando estiver pronto.`,
    });
    onClose();
  };

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" }).format(value);

  // Formatar dados em Markdown para exibição
  const formatDataAsMarkdown = (data: PdfData): string => {
    const invoiceNumber = data.invoiceData.number || "N/A";
    const invoiceDate = data.invoiceData.date 
      ? new Date(data.invoiceData.date).toLocaleDateString("pt-BR")
      : "N/A";
    const supplierName = data.invoiceData.pdfSupplierName || "N/A";
    
    let markdown = `# Lista de Produtos - Invoice #${invoiceNumber}\n\n`;
    markdown += `**Data:** ${invoiceDate}\n`;
    markdown += `**Fornecedor:** ${supplierName}\n\n`;
    markdown += `---\n\n`;
    markdown += `## Produtos (em ordem do PDF)\n\n`;

    data.products.forEach((product, index) => {
      const productName = product.name;
      const rate = formatCurrency(product.rate);
      const totalQty = product.quantity;
      const amount = formatCurrency(product.amount);
      
      // Extrair cor do nome (última palavra que seja uma cor conhecida)
      const colors = ['BLACK', 'WHITE', 'PINK', 'NATURAL', 'BLUE', 'GREEN', 'ORANGE', 'SILVER', 'GOLD', 'PURPLE', 'TEAL', 'STARLIGHT', 'ULTRAMARINE', 'DESERT', 'RED', 'YELLOW', 'PINK NEW', 'BLACK NEW', 'GREEN NEW', 'ORANGE NEW', 'BLUE NEW'];
      let extractedColor = null;
      for (const color of colors) {
        const regex = new RegExp(`\\b${color.replace(/\s+/g, '\\s+')}\\b`, 'i');
        if (regex.test(productName)) {
          extractedColor = color.toUpperCase();
          break;
        }
      }
      
      // Nome base sem a cor (para produtos P2/P3 que têm cor separada)
      const baseName = extractedColor ? productName.replace(new RegExp(`\\s*${extractedColor.replace(/\s+/g, '\\s+')}\\s*$`, 'i'), '').trim() : productName;
      
      markdown += `### ${index + 1}. ${baseName}${extractedColor ? ` ${extractedColor}` : ''}\n`;
      markdown += `**Rate:** ${rate} | **Total:** ${totalQty} unidade${totalQty !== 1 ? 's' : ''} | **Amount:** ${amount}\n`;
      
      if (extractedColor) {
        markdown += `- **${extractedColor}:** ${product.quantity} unidade${product.quantity !== 1 ? 's' : ''}\n`;
      } else {
        markdown += `- **Quantidade:** ${product.quantity} unidade${product.quantity !== 1 ? 's' : ''}\n`;
      }
      
      // Adicionar IMEIs se houver
      if (product.imeis && product.imeis.length > 0) {
        markdown += `\n**IMEIs (${product.imeis.length}):**\n`;
        product.imeis.forEach((imei) => {
          markdown += `- ${imei}\n`;
        });
      }
      
      markdown += `\n`;
    });

    // Resumo
    markdown += `---\n\n`;
    markdown += `## Resumo\n\n`;
    markdown += `- **Total de linhas de produto no PDF:** ${data.products.length}\n`;
    
    const p2p3Products = data.products.filter(p => 
      p.name.match(/P2|P3/i) && !p.name.match(/NEW/i)
    ).length;
    const newProducts = data.products.filter(p => 
      p.name.match(/NEW/i)
    ).length;
    
    markdown += `- **Produtos P2/P3 (expandidos por cor):** ${p2p3Products} produtos base\n`;
    markdown += `- **Produtos NEW (cor no nome):** ${newProducts} produtos\n`;
    markdown += `- **Total de itens únicos:** ${data.products.length} itens\n\n`;
    
    markdown += `---\n\n`;
    markdown += `## Observações\n\n`;
    markdown += `- **Produtos P2/P3:** Quantidades são fracionadas por cor\n`;
    markdown += `- **Produtos NEW:** Cor já está no nome, quantidade é total daquela cor\n`;
    
    const totalImeis = data.products.reduce((sum, p) => sum + (p.imeis?.length || 0), 0);
    markdown += `- **Total de IMEIs extraídos:** ${totalImeis}\n`;

    return markdown;
  };

  if (!isOpen || pdfDataList.length === 0) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div
        className="bg-white rounded-lg shadow-xl w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center p-6 border-b">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Revisar Dados Extraídos</h2>
            <p className="text-sm text-gray-600 mt-1">
              Cada aba é uma invoice. Revise e envie todas para a tela principal.
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {/* Tabs — vermelho se número existe no banco OU se duplicado entre abas */}
        <div className="border-b bg-gray-50 px-4 pt-2 flex flex-wrap gap-1">
          {editedDataList.map((data, index) => {
            const isSaved = savedIndices.has(index);
            const numberExistsInDb = numberExistsByIndex[index] === true;
            const isDuplicateBetweenTabs = duplicateNumberByIndex[index];
            const hasNumberError = numberExistsInDb || isDuplicateBetweenTabs;
            const num = data?.invoiceData?.number ?? `#${index + 1}`;
            return (
              <button
                key={index}
                type="button"
                onClick={() => {
                  setActiveTabIndex(index);
                }}
                className={`px-4 py-2 rounded-t-lg border-b-2 font-medium transition-colors flex items-center gap-1.5 ${
                  hasNumberError
                    ? "border-red-500 bg-red-50 text-red-700 hover:bg-red-100"
                    : activeTabIndex === index
                    ? "border-blue-600 bg-white text-blue-700 -mb-px"
                    : isSaved
                    ? "border-green-500 bg-green-50 text-green-800 hover:bg-green-100"
                    : "border-transparent bg-white text-gray-600 hover:bg-gray-100"
                }`}
              >
                {hasNumberError && <AlertTriangle size={14} className="flex-shrink-0" />}
                {isSaved && !hasNumberError && <Check size={14} className="inline mr-0" />}
                Invoice {num}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!currentData ? null : (
            <>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h3 className="font-semibold text-blue-900 mb-3">Informações da Invoice</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label
                      className={`block text-sm font-medium mb-1 ${
                        numberExistsInDb || duplicateNumberByIndex[activeTabIndex]
                          ? "text-red-700"
                          : "text-gray-700"
                      }`}
                    >
                      Número
                      {numberExistsInDb && " — Já existe no banco"}
                      {duplicateNumberByIndex[activeTabIndex] && !numberExistsInDb && " — Duplicado entre abas"}
                      {numberCheckLoading && !numberExistsInDb && !duplicateNumberByIndex[activeTabIndex] && " (verificando...)"}
                    </label>
                    <input
                      type="text"
                      value={currentData.invoiceData.number}
                      onChange={(e) =>
                        setEditedDataAt(activeTabIndex, {
                          ...currentData,
                          invoiceData: { ...currentData.invoiceData, number: e.target.value },
                        })
                      }
                      className={`w-full px-3 py-2 border rounded-md ${
                        numberExistsInDb || duplicateNumberByIndex[activeTabIndex]
                          ? "border-red-500 bg-red-50 text-red-900 focus:ring-red-500 focus:border-red-500"
                          : "border-gray-300"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Data</label>
                    <input
                      type="date"
                      value={currentData.invoiceData.date}
                      onChange={(e) => {
                        let value = e.target.value;
                        // Garantir formato YYYY-MM-DD
                        if (value && !value.match(/^\d{4}-\d{2}-\d{2}$/)) {
                          const testDate = new Date(value);
                          if (!isNaN(testDate.getTime())) {
                            value = testDate.toLocaleDateString("en-CA");
                          }
                        }
                        setEditedDataAt(activeTabIndex, {
                          ...currentData,
                          invoiceData: { ...currentData.invoiceData, date: value },
                        });
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Emails</label>
                    <div className="text-sm text-gray-600">
                      {currentData.invoiceData.emails?.join(", ") || "—"}
                    </div>
                  </div>
                  <div className="md:col-span-3">
                    <label className="flex items-center gap-1 text-sm font-medium text-gray-700 mb-1">
                      <Building2 size={14} />
                      Fornecedor
                    </label>
                    {currentData.invoiceData.supplierId ? (
                      <div className="flex items-center gap-3 relative">
                        <div className="flex-1">
                          <div className="text-xs text-gray-500 mb-1">Nome na nota (extraído do PDF)</div>
                          <input
                            type="text"
                            value={currentData.invoiceData.pdfSupplierName ?? ""}
                            readOnly
                            className="w-full px-3 py-2 border border-gray-300 bg-gray-50 rounded-xl text-sm cursor-not-allowed"
                          />
                        </div>
                        <div className="flex-1 relative">
                          <div className="text-xs text-gray-500 mb-1">Fornecedor vinculado (clique para editar)</div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingSupplierId(currentData.invoiceData.supplierId || "");
                              setShowSupplierLinkPopup(true);
                            }}
                            className="w-full text-left text-sm font-medium text-green-700 bg-green-50 border-2 border-green-300 rounded-xl px-3 py-2 flex items-center gap-2 hover:bg-green-100 hover:border-green-400 transition-colors cursor-pointer shadow-sm"
                            title="Clique para editar o vínculo do fornecedor"
                          >
                            <Check size={16} className="text-green-600 flex-shrink-0" />
                            <span className="flex-1">
                              {suppliers.find((s) => s.id === currentData.invoiceData.supplierId)?.name || "Fornecedor identificado automaticamente"}
                            </span>
                            <Link2 size={16} className="text-green-600 flex-shrink-0" />
                          </button>
                          
                          {/* Popup flutuante para atualizar vínculo do fornecedor */}
                          {showSupplierLinkPopup && (
                            <>
                              <div 
                                className="fixed inset-0 z-40"
                                onClick={() => {
                                  setShowSupplierLinkPopup(false);
                                  setPendingSupplierId("");
                                }}
                              />
                              <div className="absolute right-0 top-full mt-2 z-50 w-80 bg-white border border-blue-200 rounded-lg shadow-xl p-4">
                                <div className="font-semibold text-blue-900 flex items-center gap-2 mb-3">
                                  <Building2 size={18} />
                                  Atualizar Vínculo de Fornecedor
                                </div>
                                
                                <div className="mb-3 p-2 bg-green-50 border border-green-200 rounded text-xs text-green-800 flex items-center gap-2">
                                  <Check size={14} />
                                  Vínculo atual será atualizado
                                </div>
                                
                                <p className="text-sm text-gray-600 mb-3">
                                  Selecione um fornecedor do banco:
                                </p>
                                <select
                                  value={pendingSupplierId}
                                  onChange={(e) => setPendingSupplierId(e.target.value)}
                                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-400 focus:border-blue-300 mb-3"
                                >
                                  <option value="">Selecione o fornecedor...</option>
                                  {suppliers.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={handleUpdateSupplierLink}
                                  disabled={!pendingSupplierId}
                                  className={`w-full px-3 py-1.5 rounded-md text-sm ${
                                    pendingSupplierId
                                      ? "bg-blue-600 text-white hover:bg-blue-700"
                                      : "bg-gray-200 text-gray-400 cursor-not-allowed"
                                  }`}
                                >
                                  OK
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 max-w-[200px] pt-6">
                          ✅ Já tinha vínculo; nas próximas importações continua reconhecendo automaticamente.
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-3 items-end">
                        <div className="flex-1 min-w-[160px]">
                          <span className="text-xs text-gray-500 block mb-1">Nome na nota (pode vir do PDF; digite para salvar vínculo)</span>
                          <input
                            type="text"
                            placeholder="Ex: DISTRIBUIDORA XYZ"
                            value={currentData.invoiceData.pdfSupplierName ?? ""}
                            onChange={(e) =>
                              setEditedDataAt(activeTabIndex, {
                                ...currentData,
                                invoiceData: {
                                  ...currentData.invoiceData,
                                  pdfSupplierName: e.target.value || undefined,
                                },
                              })
                            }
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-400 focus:border-blue-300"
                          />
                        </div>
                        <div className="flex-1 min-w-[180px]">
                          <span className="text-xs text-gray-500 block mb-1">Vincular a</span>
                          <select
                            value={currentData.invoiceData.supplierId ?? ""}
                            onChange={(e) => {
                              const supplierId = e.target.value;
                              setEditedDataAt(activeTabIndex, {
                                ...currentData,
                                invoiceData: {
                                  ...currentData.invoiceData,
                                  supplierId: supplierId || undefined,
                                },
                              });
                              const pdfName = (currentData.invoiceData.pdfSupplierName ?? "").trim();
                              if (supplierId && pdfName) {
                                saveSupplierAlias(pdfName, supplierId);
                              }
                            }}
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-400 focus:border-blue-300"
                          >
                            <option value="">Selecione o fornecedor...</option>
                            {suppliers.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-xs text-gray-500">Vincule uma vez; nas próximas importações o sistema identifica o fornecedor automaticamente.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-white border border-gray-200 rounded-lg p-4">
                  <div className="text-sm text-gray-600">Total de Produtos</div>
                  <div className="text-2xl font-bold text-gray-900">{currentSummary?.totalProducts ?? 0}</div>
                </div>
                <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                  <div className="text-sm text-green-700">Existentes no Banco</div>
                  <div className="text-2xl font-bold text-green-700">{currentSummary?.existingProducts ?? 0}</div>
                </div>
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                  <div className="text-sm text-yellow-700">Produtos a Vincular</div>
                  <div className="text-2xl font-bold text-yellow-700">{currentSummary?.newProducts ?? 0}</div>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <div className="text-sm text-red-700">Com Divergências</div>
                  <div className="text-2xl font-bold text-red-700">{currentSummary?.productsWithDivergences ?? 0}</div>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <Package size={20} />
                  Produtos ({currentData.products.length})
                </h3>
                <div className="space-y-3">
                  {currentData.products.map((product, productIndex) => {
                    const hasDivergences = product.validation.divergences.some(
                      (d) => d.severity === "error"
                    );
                    const isNew = !product.validation.exists;
                    const isLinkPopupOpen = linkPopupIndex === productIndex;
                    
                    return (
                      <div
                        key={productIndex}
                        className={`border rounded-lg overflow-visible relative ${
                          hasDivergences ? "border-red-300 bg-red-50" : isNew ? "border-yellow-300 bg-yellow-50" : "border-green-300 bg-green-50"
                        }`}
                      >
                        {/* Product Header */}
                        <div className="p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3 flex-1">
                              <div className="flex-shrink-0">
                                {product.validation.exists ? (
                                  <Check size={20} className="text-green-600" />
                                ) : (
                                  <AlertTriangle size={20} className="text-yellow-600" />
                                )}
                              </div>
                              <div className="flex-1">
                                <div className="font-semibold text-gray-900">{product.name}</div>
                                <div className="text-sm text-gray-600 flex items-center gap-2 flex-wrap">
                                  <span>Qtd: {product.quantity}</span>
                                  <span>|</span>
                                  <span>Valor: {formatCurrency(product.rate)}</span>
                                  <span>|</span>
                                  <span>Total: {formatCurrency(product.amount)}</span>
                                  {isAfiCurrentInvoice && (
                                    <>
                                      <span>|</span>
                                      <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-xs font-medium">
                                        IMEIs opcionais (AFI)
                                      </span>
                                    </>
                                  )}
                                  {(() => {
                                    const hasNonImei = product.imeis.some((s) => !/^\d{15}$/.test(String(s)));
                                    const isWatch = /WATCH|SMART\s*WATCH/i.test(product.name || "");
                                    const labelType = isWatch || hasNonImei ? "Seriais" : "IMEIs";
                                    const displayImeis = product.imeis.filter((s) => {
                                      const str = String(s);
                                      if (/^\d{15}$/.test(str)) return true;
                                      if (!/^[A-Z0-9]{10,15}$/i.test(str)) return false;
                                      return !/GB|SILVER|BLACK|BLUE|WHITE|PINK|GREEN|ORANGE|RED|GOLD|MIDNIGHT|STARLIGHT/i.test(str);
                                    });
                                    const displayImeiEntries = product.imeis
                                      .map((s, originalIndex) => ({ value: String(s), originalIndex }))
                                      .filter(({ value }) => {
                                        const str = String(value);
                                        if (/^\d{15}$/.test(str)) return true;
                                        if (!/^[A-Z0-9]{10,15}$/i.test(str)) return false;
                                        return !/GB|SILVER|BLACK|BLUE|WHITE|PINK|GREEN|ORANGE|RED|GOLD|MIDNIGHT|STARLIGHT/i.test(str);
                                      });
                                    const popupLabel = displayImeis.length > 0 ? `${displayImeis.length} ${labelType}` : "Adicionar IMEIs/Seriais";
                                    const livePreview = previewIdentifiersInput(
                                      product.imeis || [],
                                      afiImeiInputByRow[getAfiRowKey(productIndex)] || ""
                                    );
                                    return (
                                    <>
                                      <span>|</span>
                                      <div className="relative">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setImeiPopupIndex(imeiPopupIndex === productIndex ? null : productIndex);
                                          }}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-medium hover:bg-blue-200 transition-colors cursor-pointer"
                                        >
                                          <Eye size={12} />
                                          {popupLabel}
                                          {displayImeis.length > 0 && displayImeis.length !== product.quantity && (
                                            <AlertTriangle size={12} className="text-red-600 ml-1" />
                                          )}
                                        </button>
                                        
                                        {/* Popup flutuante – abre para cima nos últimos 3 itens */}
                                        {imeiPopupIndex === productIndex && (
                                          <>
                                            <div 
                                              className="fixed inset-0 z-40"
                                              onClick={() => setImeiPopupIndex(null)}
                                            />
                                            <div className={`absolute left-0 z-50 w-80 bg-white border border-blue-200 rounded-lg shadow-xl p-4 ${
                                              productIndex >= currentData.products.length - 3 ? "bottom-full mb-2" : "top-full mt-2"
                                            }`}>
                                              <div className="flex items-center justify-between mb-3">
                                                <div className="font-semibold text-blue-900 flex items-center gap-2">
                                                  <Eye size={18} />
                                                  {labelType} ({displayImeis.length})
                                                </div>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                navigator.clipboard.writeText(displayImeis.join("\n"));
                                              }}
                                              className="text-xs text-blue-600 hover:text-blue-800 px-2 py-1 rounded hover:bg-blue-50"
                                            >
                                              Copiar
                                            </button>
                                          </div>
                                          
                                          {isAfiCurrentInvoice && (
                                            <div className="mb-3">
                                              <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-xs font-medium">
                                                IMEIs opcionais (AFI)
                                              </span>
                                            </div>
                                          )}

                                          <div className="mb-3">
                                            <textarea
                                              rows={3}
                                              value={afiImeiInputByRow[getAfiRowKey(productIndex)] || ""}
                                              onChange={(e) =>
                                                setAfiImeiInputByRow((prev) => ({
                                                  ...prev,
                                                  [getAfiRowKey(productIndex)]: e.target.value,
                                                }))
                                              }
                                              placeholder="Cole IMEIs/seriais separados por vírgula, ponto, ;, : ou quebra de linha"
                                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs focus:ring-2 focus:ring-purple-400 focus:border-purple-400"
                                            />
                                            <div className="mt-1 text-[11px] text-gray-500">
                                              Formato aceito: IMEI com 15 dígitos, ou 1 serial por Watch (10–12, pode ser só letras).
                                            </div>
                                            {livePreview.totalTokens > 0 && (
                                              <div className="mt-1 text-[11px] text-gray-600">
                                                Previa: {livePreview.addedCount} novo(s), {livePreview.duplicateCount} duplicado(s),{" "}
                                                {livePreview.invalidCount} invalido(s).
                                              </div>
                                            )}
                                            {livePreview.invalidTokens.length > 0 && (
                                              <div className="mt-1 text-[11px] text-red-600">
                                                Invalidos: {Array.from(new Set(livePreview.invalidTokens)).slice(0, 4).join(", ")}
                                                {livePreview.invalidTokens.length > 4 ? "..." : ""}
                                              </div>
                                            )}
                                          </div>

                                          {displayImeis.length > 0 && displayImeis.length !== product.quantity && (
                                            <div className="mb-3 p-2 bg-yellow-50 border border-yellow-200 rounded text-xs text-yellow-800 flex items-center gap-2">
                                              <AlertTriangle size={14} />
                                              Quantidade diferente: {displayImeis.length} {labelType.toLowerCase()} para {product.quantity} unidades (esperado: 1 por unidade)
                                            </div>
                                          )}
                                          
                                          <div className="bg-gray-50 border border-gray-200 rounded-md p-3 max-h-48 overflow-y-auto">
                                            <div className="flex flex-wrap gap-2">
                                              {displayImeiEntries.length === 0 ? (
                                                <span className="text-xs text-gray-500">Nenhum IMEI/serial informado.</span>
                                              ) : (
                                                displayImeiEntries.map((entry) => {
                                                  const chipKey = `${activeTabIndex}-${productIndex}-${entry.originalIndex}`;
                                                  const isEditing = editingImeiKey === chipKey;
                                                  return (
                                                    <div
                                                      key={chipKey}
                                                      className="relative px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-mono border border-blue-200"
                                                      onDoubleClick={() =>
                                                        startImeiEdit(productIndex, entry.originalIndex, entry.value)
                                                      }
                                                      title="Duplo clique para editar"
                                                    >
                                                      {isEditing ? (
                                                        <input
                                                          value={editingImeiValue}
                                                          autoFocus
                                                          onChange={(e) => setEditingImeiValue(e.target.value)}
                                                          onBlur={() => saveImeiEdit(productIndex, entry.originalIndex, true)}
                                                          onKeyDown={(e) => {
                                                            if (e.key === "Enter") {
                                                              e.preventDefault();
                                                              saveImeiEdit(productIndex, entry.originalIndex);
                                                            }
                                                            if (e.key === "Escape") {
                                                              setEditingImeiKey(null);
                                                              setEditingImeiValue("");
                                                            }
                                                          }}
                                                          className="w-24 bg-white border border-blue-300 rounded px-1 text-[11px]"
                                                        />
                                                      ) : (
                                                        <span>{entry.value}</span>
                                                      )}
                                                      <button
                                                        type="button"
                                                        onClick={() => confirmAndRemoveCurrentProductImei(productIndex, entry.originalIndex)}
                                                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] leading-4 hover:bg-red-700"
                                                        title="Remover IMEI/serial"
                                                      >
                                                        ×
                                                      </button>
                                                    </div>
                                                  );
                                                })
                                              )}
                                                </div>
                                              </div>

                                          <div className="mt-3 space-y-2">
                                            <div className="text-[11px] text-gray-500">
                                              Rascunho local: só salva no banco quando você enviar para a tela principal e gerar a invoice.
                                            </div>
                                            <div className="flex gap-2">
                                              <button
                                                type="button"
                                                onClick={() => clearAfiImeis(productIndex)}
                                                className="flex-1 px-2 py-1.5 bg-gray-200 text-gray-700 rounded text-xs hover:bg-gray-300"
                                              >
                                                Limpar lista
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => applyAfiImeis(productIndex)}
                                                className="flex-1 px-2 py-1.5 bg-purple-600 text-white rounded text-xs hover:bg-purple-700"
                                              >
                                                Somar na lista
                                              </button>
                                            </div>
                                          </div>
                                              
                                              <button
                                                type="button"
                                                onClick={() => setImeiPopupIndex(null)}
                                                className="mt-3 w-full px-3 py-1.5 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700"
                                              >
                                                OK
                                              </button>
                                            </div>
                                          </>
                                        )}
                                      </div>
                                    </>
                                    );
                                  })()}
                                </div>
                                {/* Nome do produto vinculado (Auto ou Vinculado) — para conferir/trocar se estiver errado */}
                                {product.validation.productId && (() => {
                                  const linkedProduct = productsFromDb.find((p) => p.id === product.validation.productId);
                                  const linkedName = linkedProduct?.name ?? "—";
                                  return (
                                    <div className="mt-1.5 text-xs text-gray-600 flex items-center gap-1.5 flex-wrap">
                                      <span className="text-gray-500">
                                        {product.validation.matchedByAlias ? "Auto →" : "Vinculado a:"}
                                      </span>
                                      <span className="font-medium text-gray-800 bg-green-50 border border-green-200 rounded px-2 py-0.5">
                                        {linkedName}
                                      </span>
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                            
                            {/* Botão Vincular Produto - abre popup */}
                            <div className="flex items-center gap-2 flex-shrink-0 relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingLinkProductId(product.validation.productId || "");
                                  setLinkPopupIndex(isLinkPopupOpen ? null : productIndex);
                                }}
                                className={`px-3 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors ${
                                  product.validation.productId
                                    ? "bg-green-100 text-green-700 hover:bg-green-200"
                                    : "bg-blue-100 text-blue-700 hover:bg-blue-200"
                                }`}
                              >
                                <Link2 size={14} />
                                {product.validation.matchedByAlias 
                                  ? "Auto" 
                                  : product.validation.productId 
                                    ? "Vinculado" 
                                    : "Vincular"}
                              </button>
                              
                              {/* Popup flutuante para vincular produto */}
                              {isLinkPopupOpen && (
                                <>
                                  {/* Overlay para fechar o popup */}
                                  <div 
                                    className="fixed inset-0 z-40"
                                    onClick={() => {
                                      setLinkPopupIndex(null);
                                      setPendingLinkProductId("");
                                    }}
                                  />
                                  <div className={`absolute right-0 z-50 w-80 bg-white border border-blue-200 rounded-lg shadow-xl p-4 ${
                                    productIndex >= currentData.products.length - 3 ? "bottom-full mb-2" : "top-full mt-2"
                                  }`}>
                                    <div className="font-semibold text-blue-900 flex items-center gap-2 mb-3">
                                      <Link2 size={18} />
                                      Vincular Produto
                                    </div>
                                    
                                    {product.validation.matchedByAlias && (
                                      <div className="mb-3 p-2 bg-green-50 border border-green-200 rounded text-xs text-green-800 flex items-center gap-2">
                                        <Check size={14} />
                                        Reconhecido automaticamente
                                      </div>
                                    )}
                                    
                                    <p className="text-sm text-gray-600 mb-3">
                                      Selecione um produto do banco:
                                    </p>
                                    <ProductSearchSelect
                                      products={productsFromDb}
                                      value={pendingLinkProductId}
                                      onChange={(id) => setPendingLinkProductId(id)}
                                      inline
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (pendingLinkProductId) {
                                          handleLinkProduct(productIndex, pendingLinkProductId);
                                        }
                                        setLinkPopupIndex(null);
                                        setPendingLinkProductId("");
                                      }}
                                      disabled={!pendingLinkProductId}
                                      className={`mt-3 w-full px-3 py-1.5 rounded-md text-sm ${
                                        pendingLinkProductId
                                          ? "bg-blue-600 text-white hover:bg-blue-700"
                                          : "bg-gray-200 text-gray-400 cursor-not-allowed"
                                      }`}
                                    >
                                      OK
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer - apenas Cancelar e Enviar para Tela Principal */}
        <div className="flex justify-end items-center gap-3 p-6 border-t bg-gray-50">
          <button
            type="button"
            onClick={handleClose}
            className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-white transition-colors bg-white text-gray-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSendToScreen}
            disabled={!onSendToScreen}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            title="Envia todas as invoices das abas para a tela principal"
          >
            <LayoutGrid size={18} />
            Enviar para Tela Principal
          </button>
        </div>
      </div>

      {/* Modal de Dados Brutos (Markdown) */}
      {showRawDataModal && currentData && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
          <div
            className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header do Modal de Dados Brutos */}
            <div className="flex justify-between items-center p-6 border-b">
              <div>
                <h2 className="text-2xl font-bold text-gray-900">Dados Brutos Extraídos do PDF</h2>
                <p className="text-sm text-gray-600 mt-1">
                  Dados formatados em Markdown conforme extraídos do PDF (Invoice #{currentData.invoiceData.number})
                </p>
              </div>
              <button 
                onClick={() => setShowRawDataModal(false)} 
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X size={24} />
              </button>
            </div>

            {/* Conteúdo Markdown */}
            <div className="flex-1 overflow-y-auto p-6">
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                <div className="flex justify-end mb-2">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(formatDataAsMarkdown(currentData));
                      Swal.fire({
                        icon: "success",
                        title: "Copiado!",
                        text: "Dados copiados para a área de transferência",
                        timer: 1500,
                        showConfirmButton: false,
                      });
                    }}
                    className="text-xs text-blue-600 hover:text-blue-800 px-3 py-1.5 rounded hover:bg-blue-50 flex items-center gap-1"
                  >
                    Copiar Markdown
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-sm text-gray-800 max-h-[60vh] overflow-y-auto">
                  {formatDataAsMarkdown(currentData)}
                </pre>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-3 p-6 border-t bg-gray-50">
              <button
                onClick={() => setShowRawDataModal(false)}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

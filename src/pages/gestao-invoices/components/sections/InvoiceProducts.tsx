import { Fragment, useState, useEffect } from "react";
import { Box, Loader2, Plus, Save, Trash2, X, Upload, Edit2 } from "lucide-react";
import { api } from "../../../../services/api";
import { Invoice } from "../types/invoice";
import Swal from "sweetalert2";
import { ProductSearchSelect } from "./SupplierSearchSelect";
import { useNotification } from "../../../../hooks/notification";
import { useActionLoading } from "../../context/ActionLoadingContext";
import { ImportPdfModal } from "../modals/ImportPdfModal";
import { ReviewPdfModal } from "../modals/ReviewPdfModal";
import { MultiInvoiceReviewModal } from "../modals/MultiInvoiceReviewModal";
import {
  formatProductMoney,
  isBrlSupplierCurrency,
  productCurrencySymbol,
  SupplierCurrency,
} from "../utils/invoiceCurrency";
import { sameProductCode } from "../utils/productBarcode";
import { collectIdentifiers, previewIdentifiersInput } from "../utils/imeiInput";

export type InvoiceProduct = {
  id: string;
  invoiceId: string;
  productId: string;
  quantity: number;
  value: number;
  price: number;
  weight: number;
  total: number;
  received: boolean;
  receivedQuantity: number;
  /** Nome do produto (vindo da relação product ou do PDF) */
  name?: string;
  /** Campo temporário: IMEIs vindos do PDF antes de salvar no backend */
  _imeis?: string[];
};

interface InvoiceProductsProps {
  currentInvoice: Invoice;
  setCurrentInvoice: (invoice: any) => void;
  onInvoiceSaved?: () => void;
  /** Quando múltiplas invoices vêm do modal (Enviar para a tela), preencher drafts e abas */
  onAddDraftInvoices?: (invoices: Invoice[]) => void;
  /** Após salvar uma invoice que era draft (aba), remover da lista de drafts e ir para a próxima */
  onDraftSaved?: (number?: string) => void;
  [key: string]: any;
}
type CarrierEnum = "percentage" | "perKg" | "perUnit";

export type Carrier = {
  id: string;
  name: string;
  type: CarrierEnum;
  value: number;
  active: true;
};

export function InvoiceProducts({ currentInvoice, setCurrentInvoice, ...props }: InvoiceProductsProps) {
  const [showProductForm, setShowProductForm] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; currency?: SupplierCurrency }[]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [valorRaw, setValorRaw] = useState("");
  const [showImportModal, setShowImportModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showTabsModal, setShowTabsModal] = useState(false);
  const [pdfData, setPdfData] = useState<any>(null);
  /** Fila de PDFs restantes ao importar em massa (revisão um a um) — usado só quando 1 PDF */
  const [pdfDataQueue, setPdfDataQueue] = useState<any[]>([]);
  /** Lista de PDFs para o modal com abas (2+ PDFs = cada um em uma aba) */
  const [pdfDataList, setPdfDataList] = useState<any[]>([]);
  const [productForm, setProductForm] = useState({
    productId: "",
    quantity: "",
    value: "",
    weight: "",
    total: "",
    price: "",
  });
  /** "name" = escolheu pelo dropdown; "code" = digitou pelo código */
  const [productPickMode, setProductPickMode] = useState<"name" | "code" | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [editingProductIndex, setEditingProductIndex] = useState<number | null>(null);
  const [imeiDraft, setImeiDraft] = useState("");
  const [imeiRowIndex, setImeiRowIndex] = useState<number | null>(null);
  const [imeiRowDraft, setImeiRowDraft] = useState("");
  const [editingCell, setEditingCell] = useState<{
    index: number;
    field: "value" | "weight" | "total";
  } | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const { setOpenNotification } = useNotification();
  const { isLoading: isActionLoading, executeAction } = useActionLoading();

  useEffect(() => {
    const fetchData = async (showSpinner = true) => {
      if (showSpinner) setIsLoading(true);
      try {
        const [productsResponse, carriersResponse, suppliersResponse] = await Promise.all([
          api.get("/invoice/product", { params: { limit: 5000, page: 1 } }),
          api.get("/invoice/carriers"),
          api.get("/invoice/supplier"),
        ]);
        const productsList = Array.isArray(productsResponse.data)
          ? productsResponse.data
          : productsResponse.data.products || [];
        setProducts(productsList);
        setCarriers(carriersResponse.data);
        setSuppliers(suppliersResponse.data);
      } catch (error) {
        console.error("Erro ao carregar dados:", error);
      } finally {
        if (showSpinner) setIsLoading(false);
      }
    };
    fetchData();

    const handleProductsUpdated = () => {
      fetchData(false);
    };
    window.addEventListener("productsUpdated", handleProductsUpdated);
    return () => window.removeEventListener("productsUpdated", handleProductsUpdated);
  }, []);

  const supplierCurrency: SupplierCurrency =
    suppliers.find((s) => s.id === currentInvoice.supplierId)?.currency ?? null;
  const isBrlSupplier = isBrlSupplierCurrency(supplierCurrency);
  const moneySymbol = productCurrencySymbol(supplierCurrency);

  const resetProductAddFields = () => {
    setProductForm({
      productId: "",
      price: "",
      quantity: "",
      value: "",
      weight: "",
      total: "",
    });
    setProductPickMode(null);
    setCodeInput("");
    setValorRaw("");
    setImeiDraft("");
  };

  const lerImeis = (texto: string) => collectIdentifiers(texto);

  const applyProductSelection = (selectedProduct: (typeof products)[0]) => {
    const price = selectedProduct.priceweightAverage ?? 0;
    const priceString = price > 0 ? price.toString() : "";
    setValorRaw(priceString);

    const weight = selectedProduct.weightAverage ?? 0;
    const weightString = weight > 0 ? weight.toString() : "";

    const newForm = {
      ...productForm,
      productId: selectedProduct.id,
      value: priceString,
      weight: weightString,
    };

    if (price > 0 && productForm.quantity) {
      const quantity = parseFloat(productForm.quantity) || 0;
      newForm.total = (quantity * price).toFixed(2);
    }

    setProductForm(newForm);
  };

  const deleteProduct = (index: number) => {
    const newProducts = [...currentInvoice.products];
    newProducts.splice(index, 1);
    setCurrentInvoice({ ...currentInvoice, products: newProducts });
    if (imeiRowIndex === index) {
      setImeiRowIndex(null);
      setImeiRowDraft("");
    }
  };

  const commitProductCell = (
    index: number,
    field: "value" | "weight" | "total",
    raw: string
  ) => {
    const product = currentInvoice.products[index];
    if (!product) {
      setEditingCell(null);
      setEditingValue("");
      return;
    }

    const parsed = raw.trim() === "" ? 0 : parseFloat(raw.replace(",", "."));
    if (isNaN(parsed) || parsed < 0) {
      setEditingCell(null);
      setEditingValue("");
      return;
    }

    const quantity = Number(product.quantity) || 0;
    let nextValue = Number(product.value) || 0;
    let nextWeight = Number(product.weight) || 0;
    let nextTotal = Number(product.total) || 0;

    if (field === "value") {
      nextValue = parsed;
      nextTotal = nextValue * quantity;
    } else if (field === "weight") {
      nextWeight = parsed;
    } else {
      nextTotal = parsed;
      nextValue = quantity > 0 ? nextTotal / quantity : 0;
    }

    const newProducts = [...currentInvoice.products];
    newProducts[index] = {
      ...product,
      value: nextValue,
      weight: nextWeight,
      total: nextTotal,
      price: nextValue,
    };
    setCurrentInvoice({ ...currentInvoice, products: newProducts });
    setEditingCell(null);
    setEditingValue("");
  };

  const editProduct = (index: number) => {
    const product = currentInvoice.products[index];
    setEditingCell(null);
    setEditingValue("");
    setProductForm({
      productId: product.id,
      quantity: product.quantity.toString(),
      value: product.value.toString(),
      weight: product.weight.toString(),
      total: product.total.toString(),
      price: product.price?.toString() || product.value.toString(),
    });
    setValorRaw(product.value.toString());
    setImeiDraft((product._imeis || []).join("\n"));
    setImeiRowIndex(null);
    setEditingProductIndex(index);
    setShowProductForm(false); // Edição inline na própria linha, não no topo
  };

  const cancelEdit = () => {
    setEditingProductIndex(null);
    setEditingCell(null);
    setEditingValue("");
    resetProductAddFields();
  };

  const updateProduct = () => {
    if (editingProductIndex === null) return;
    
    const product = products.find((p) => p.id === productForm.productId);
    if (!product) return;

    const quantity = parseFloat(productForm.quantity);
    const value = parseFloat(priceData);
    const weight = parseFloat(weightData) || product.weight || 0;
    const total = parseFloat(productForm.total);

    if (!productForm.productId || isNaN(quantity) || isNaN(value) || isNaN(total)) {
      Swal.fire({
        icon: "warning",
        title: "Atenção",
        text: "Preencha todos os campos obrigatórios do produto!",
        confirmButtonColor: "#3085d6",
      });
      return;
    }

    const imeisLidos = lerImeis(imeiDraft);
    if (imeisLidos.invalid.length > 0) {
      Swal.fire({
        icon: "warning",
        title: "IMEI inválido",
        text: "Tem IMEI ou serial que não entrou. Confere a lista antes de salvar o produto.",
        confirmButtonColor: "#3085d6",
      });
      return;
    }

    const updatedProduct = {
      ...currentInvoice.products[editingProductIndex],
      id: productForm.productId,
      name: product.name,
      quantity,
      value,
      weight,
      total,
      price: value,
      _imeis: imeisLidos.valid,
    };

    const newProducts = [...currentInvoice.products];
    newProducts[editingProductIndex] = updatedProduct;
    
    setCurrentInvoice({
      ...currentInvoice,
      products: newProducts,
    });

    setProductForm({
      productId: "",
      price: "",
      quantity: "",
      value: "",
      weight: "",
      total: "",
    });
    setImeiDraft("");
    setEditingProductIndex(null);
    setShowProductForm(false);
  };

  const guardarImeisDaLinha = (index: number) => {
    const lidos = lerImeis(imeiRowDraft);
    if (lidos.invalid.length > 0) {
      Swal.fire({
        icon: "warning",
        title: "IMEI inválido",
        text: "Tem IMEI ou serial que não entrou. Confere a lista antes de guardar.",
        confirmButtonColor: "#3085d6",
      });
      return;
    }
    const newProducts = [...currentInvoice.products];
    newProducts[index] = { ...newProducts[index], _imeis: lidos.valid };
    setCurrentInvoice({ ...currentInvoice, products: newProducts });
    setImeiRowIndex(null);
    setImeiRowDraft("");
  };

  const subTotal = currentInvoice.products.reduce((acc, item) => acc + Number(item.total), 0);
  const taxSpEs = currentInvoice.products.reduce((acc: number, item) => {
    return acc + item.quantity * Number(currentInvoice.taxaSpEs);
  }, 0);

  // Estratégias de cálculo de frete, sempre recebendo a TAXA EFETIVA da nota
  // (snapshot quando existir, senão o valor atual do cadastro do freteiro).
  const shippingStrategies: Record<string, (rate: number, item: InvoiceProduct) => number> = {
    percentage: (rate, item) => item.value * (rate / 100) * item.quantity,
    perKg: (rate, item) => item.weight * item.quantity * rate,
    perUnit: (rate, item) => item.quantity * rate,
  };

  const carrierSelectedType = carriers.find((carrier) => carrier.id === currentInvoice.carrierId);
  const carrierSelectedType2 = carriers.find((carrier) => carrier.id === currentInvoice?.carrier2Id);

  // Override por nota: snapshot tem precedência sobre o valor atual do cadastro.
  const carrier1Rate =
    currentInvoice.carrierRateSnapshot ?? carrierSelectedType?.value ?? 0;
  const carrier2Rate =
    currentInvoice.carrier2RateSnapshot ?? carrierSelectedType2?.value ?? 0;

  const amountTaxCarrieFrete1 = currentInvoice.products.reduce((acc: number, item) => {
    if (!carrierSelectedType) return acc;
    return acc + shippingStrategies[carrierSelectedType.type](carrier1Rate, item);
  }, 0);

  const amountTaxCarrieFrete2 = currentInvoice.products.reduce((acc: number, item) => {
    if (!carrierSelectedType2) return acc;
    return acc + shippingStrategies[carrierSelectedType2.type](carrier2Rate, item);
  }, 0);

  const weightData =
    productForm.weight || products.find((item) => item.id === productForm.productId)?.weightAverage || "";
  const priceData =
    productForm.value || products.find((item) => item.id === productForm.productId)?.priceweightAverage || "";

  const totalWithFreight = amountTaxCarrieFrete1 + amountTaxCarrieFrete2 + subTotal;

  console.log(amountTaxCarrieFrete1);
  console.log(amountTaxCarrieFrete2);
  console.log(subTotal);
  console.log(totalWithFreight);
  const calculateProductTotal = () => {
    const quantity = parseFloat(productForm.quantity) || 0;
    const value = parseFloat(priceData) || 0;
    const total = quantity * value;
    setProductForm({ ...productForm, total: total.toFixed(2) });
  };

  const carrierOneName = carriers.find((carrier) => carrier.id === currentInvoice.carrierId)?.name;
  const carrierTwoName = carriers.find((carrier) => carrier.id === currentInvoice.carrier2Id)?.name;

  useEffect(() => {
    setCurrentInvoice((prevInvoice: Invoice) => ({
      ...prevInvoice,
      amountTaxSpEs: taxSpEs,
      amountTaxcarrier: amountTaxCarrieFrete1,
      amountTaxcarrier2: amountTaxCarrieFrete2,
      subAmount: subTotal,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync derived totals to parent invoice
  }, [taxSpEs, amountTaxCarrieFrete1, amountTaxCarrieFrete2, subTotal]);

  const addProduct = () => {
    // Proteção imediata contra cliques duplos
    if (isActionLoading) {
      return;
    }

    // Se estamos editando, chama updateProduct ao invés de adicionar
    if (editingProductIndex !== null) {
      updateProduct();
      return;
    }

    const product = products.find((p) => p.id === productForm.productId);
    if (!product) return;

    const quantity = parseFloat(productForm.quantity);
    const value = parseFloat(priceData);
    const weight = parseFloat(weightData) || product.weight || 0;
    const total = parseFloat(productForm.total);

    if (!productForm.productId || isNaN(quantity) || isNaN(value) || isNaN(total)) {
      Swal.fire({
        icon: "warning",
        title: "Atenção",
        text: "Preencha todos os campos obrigatórios do produto!",
        confirmButtonColor: "#3085d6",
      });
      return;
    }

    const imeisLidos = lerImeis(imeiDraft);
    if (imeisLidos.invalid.length > 0) {
      Swal.fire({
        icon: "warning",
        title: "IMEI inválido",
        text: "Tem IMEI ou serial que não entrou. Confere a lista antes de adicionar o produto.",
        confirmButtonColor: "#3085d6",
      });
      return;
    }

    const invoiceProduct = {
      id: productForm.productId,
      name: product.name,
      quantity,
      value,
      weight,
      total,
      received: false,
      receivedQuantity: 0,
      _imeis: imeisLidos.valid,
    };

    setCurrentInvoice({
      ...currentInvoice,
      products: [...currentInvoice.products, invoiceProduct],
    });

    resetProductAddFields();
    setShowProductForm(true);
  };

  const handleImportSuccess = (data: any) => {
    const list = Array.isArray(data) ? data : [data];
    if (list.length === 0) return;
    if (list.length === 1) {
      setPdfData(list[0]);
      setPdfDataQueue([]);
      setShowReviewModal(true);
      setShowTabsModal(false);
    } else {
      setPdfDataList(list);
      setShowTabsModal(true);
      setShowReviewModal(false);
    }
  };

  const handleConfirmPdf = async (editedData: any) => {
    try {
      setShowReviewModal(false);

      // ✅ Sempre usar a data de hoje (data de criação) ao importar PDF, não a data extraída do PDF
      // A data do PDF é apenas informativa; a invoice deve ser criada com a data de hoje
      const formattedDate = new Date().toLocaleDateString("en-CA"); // Sempre data de hoje
      const dateFromPdf = false; // Não vem do PDF, é a data de criação
      
      console.log(`[Import PDF] Invoice ${editedData.invoiceData?.number} - Usando data de criação (hoje):`, formattedDate);

      const supplierFromPdf = editedData.invoiceData?.supplierId;
      // Quando vem do PDF (importação), sempre bloquear os 3 campos mesmo que não tenha vínculo de fornecedor ainda
      const hasPdfSupplierName = !!(editedData.invoiceData?.pdfSupplierName?.trim());
      const hasPdfNumber = !!(editedData.invoiceData?.number?.trim());

      // 🔗 Auto-resolver vínculos pendentes (alias / nome canônico) ANTES de
      // montar os produtos da invoice. NÃO cria nada — só busca. Cobre o caso
      // de produtos que já estavam vinculados em invoices anteriores mas que
      // a importação inicial não pegou (PDF com pequenas variações de nome).
      const pendingNames: string[] = (editedData.products || [])
        .filter((p: any) => !p.validation?.productId || String(p.validation.productId).trim() === "")
        .map((p: any) => String(p.name || "").trim())
        .filter(Boolean);

      let resolvedMatchByName = new Map<string, { productId: string | null; productName: string | null; aliasId: string | null }>();
      if (pendingNames.length > 0) {
        try {
          const uniqueNames = Array.from(new Set(pendingNames));
          const { data: resolveResp } = await api.post(
            "/invoice/product/alias/resolve-many",
            { names: uniqueNames },
          );
          for (const m of resolveResp?.matches || []) {
            resolvedMatchByName.set(String(m.name), {
              productId: m.productId ?? null,
              productName: m.productName ?? null,
              aliasId: m.aliasId ?? null,
            });
          }
        } catch (resolveError) {
          console.error("⚠️  Falha ao auto-resolver vínculos no PDF único:", resolveError);
        }
      }

      // ✅ Converter PDF em Invoice e adicionar como nova aba (nunca sobrescrever invoices existentes)
      const newProducts = editedData.products.map((pdfProduct: any) => {
        const validatedId = pdfProduct.validation?.productId ?? "";
        const fallbackMatch = !validatedId
          ? resolvedMatchByName.get(String(pdfProduct.name || "").trim())
          : undefined;
        const finalId = validatedId || fallbackMatch?.productId || "";
        const finalName = fallbackMatch?.productName || pdfProduct.name;
        return {
          id: finalId,
          productId: finalId,
          invoiceId: "",
          name: finalName,
          quantity: pdfProduct.quantity,
          value: pdfProduct.rate,
          price: pdfProduct.rate,
          weight: 0,
          total: pdfProduct.amount,
          received: false,
          receivedQuantity: 0,
          _imeis: pdfProduct.imeis || [],
        };
      });

      const newInvoice: Invoice = {
        id: null,
        number: editedData.invoiceData.number,
        date: formattedDate,
        supplierId: supplierFromPdf ?? currentInvoice.supplierId ?? "",
        products: newProducts,
        carrierId: currentInvoice.carrierId ?? "",
        carrier2Id: currentInvoice.carrier2Id ?? "",
        taxaSpEs: currentInvoice.taxaSpEs ?? "0",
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
        _isDateFromPdf: dateFromPdf,
        _isNumberFromPdf: hasPdfNumber,
        _isSupplierFromPdf: !!supplierFromPdf || hasPdfSupplierName,
      };

      // ✅ Adicionar como nova aba (nunca sobrescrever invoices existentes)
      if (props.onAddDraftInvoices) {
        props.onAddDraftInvoices([newInvoice]);
        setOpenNotification({
          type: "success",
          title: "Invoice adicionada!",
          notification: `Invoice ${editedData.invoiceData.number} adicionada como nova aba. Complete os dados e salve quando estiver pronto.`,
        });
      } else {
        // Fallback: se não houver onAddDraftInvoices, usar o comportamento antigo (não recomendado)
        setCurrentInvoice(newInvoice);
        setOpenNotification({
          type: "success",
          title: "Sucesso!",
          notification: `${newProducts.length} produtos adicionados! Complete os dados e salve a invoice.`,
        });
      }
      
      // Limpar fila de PDFs se houver
      if (pdfDataQueue.length > 0) {
        setPdfDataQueue([]);
      }
    } catch (error) {
      console.error("Erro ao processar dados do PDF:", error);
      setOpenNotification({
        type: "error",
        title: "Erro",
        notification: "Erro ao adicionar produtos do PDF",
      });
    }
  };

  const saveInvoice = async () => {
    // Proteção imediata contra cliques duplos
    if (isActionLoading) {
      return;
    }

    await executeAction(async () => {
      // Validações dentro do executeAction
      if (currentInvoice.products.length === 0) {
        Swal.fire({
          icon: "warning",
          title: "Atenção",
          text: "Adicione pelo menos um produto à invoice!",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }

      // 🚫 Bloqueia salvar invoice com produtos sem vínculo (regra: nunca
      // criar produto novo automaticamente a partir da invoice). Tentamos
      // primeiro um auto-resolve final via alias/nome canônico antes de
      // bloquear, para cobrir o caso de o usuário ter cadastrado o produto
      // em outra aba/tela enquanto editava esta invoice.
      const productsWithoutLink = currentInvoice.products.filter(
        (p) => !(p.productId && String(p.productId).trim() !== "") && !(p.id && String(p.id).trim() !== ""),
      );
      if (productsWithoutLink.length > 0) {
        const namesToResolve = Array.from(
          new Set(productsWithoutLink.map((p) => String(p.name || "").trim()).filter(Boolean)),
        );
        if (namesToResolve.length > 0) {
          try {
            const { data: resolveResp } = await api.post(
              "/invoice/product/alias/resolve-many",
              { names: namesToResolve },
            );
            const matchByName = new Map<string, string | null>();
            for (const m of resolveResp?.matches || []) {
              matchByName.set(String(m.name), m.productId ?? null);
            }
            const updatedProducts = currentInvoice.products.map((p) => {
              const hasLink = (p.productId && String(p.productId).trim() !== "") || (p.id && String(p.id).trim() !== "");
              if (hasLink) return p;
              const matchedId = matchByName.get(String(p.name || "").trim());
              if (matchedId) {
                return { ...p, id: matchedId, productId: matchedId };
              }
              return p;
            });
            setCurrentInvoice({ ...currentInvoice, products: updatedProducts });
            const stillUnlinked = updatedProducts.filter(
              (p) => !(p.productId && String(p.productId).trim() !== "") && !(p.id && String(p.id).trim() !== ""),
            );
            if (stillUnlinked.length === 0) {
              currentInvoice.products = updatedProducts;
            } else {
              Swal.fire({
                icon: "warning",
                title: "Produtos sem vínculo",
                html:
                  `<div style="text-align:left;">` +
                  `Existem <b>${stillUnlinked.length}</b> produto(s) sem vínculo com o cadastro:<br/><br/>` +
                  stillUnlinked
                    .slice(0, 10)
                    .map((p) => `• ${p.name || "(sem nome)"}`)
                    .join("<br/>") +
                  (stillUnlinked.length > 10 ? `<br/>… e mais ${stillUnlinked.length - 10}` : "") +
                  `<br/><br/>Vincule cada produto antes de salvar — não criamos produtos novos automaticamente.` +
                  `</div>`,
                confirmButtonText: "Entendi",
                buttonsStyling: false,
                customClass: {
                  confirmButton: "bg-yellow-600 text-white hover:bg-yellow-700 px-4 py-2 rounded font-semibold",
                  popup: "max-w-xl",
                },
              });
              return;
            }
          } catch (resolveError) {
            console.error("⚠️  Falha ao resolver vínculos no save:", resolveError);
            Swal.fire({
              icon: "warning",
              title: "Produtos sem vínculo",
              text: `Há ${productsWithoutLink.length} produto(s) sem vínculo. Vincule antes de salvar.`,
              confirmButtonText: "Ok",
              buttonsStyling: false,
              customClass: {
                confirmButton: "bg-yellow-600 text-white hover:bg-yellow-700 px-4 py-2 rounded font-semibold",
              },
            });
            return;
          }
        }
      }

      if (!currentInvoice.number) {
        Swal.fire({
          icon: "warning",
          title: "Atenção",
          text: "Informe o número da invoice!",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }

      if (!currentInvoice.date) {
        Swal.fire({
          icon: "warning",
          title: "Atenção",
          text: "Informe a data da invoice!",
          confirmButtonText: "Ok",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
          },
        });
        return;
      }

      // Validar se o número da invoice já existe
      try {
        const checkResponse = await api.get("/invoice/exists-by-number", {
          params: { number: currentInvoice.number.trim() }
        });
        if (checkResponse.data?.exists) {
          props.onDraftSaved?.(currentInvoice.number);
          Swal.fire({
            icon: "info",
            title: "Invoice já salva",
            text: `A invoice ${currentInvoice.number} já está gravada e saiu da lista.`,
            confirmButtonText: "Ok",
            buttonsStyling: false,
            customClass: {
              confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
            },
          });
          return;
        }
      } catch (checkErr) {
        // Se o endpoint não existir, continua sem validação
        console.warn("Endpoint de validação de número não disponível, continuando...");
      }

      const now = new Date();
      const time = now.toTimeString().split(" ")[0]; // "HH:MM:SS"
      // ✅ Sempre salvar com data de hoje (caixa do freteiro e transações usam essa data)
      const dateStr = now.toLocaleDateString("en-CA");
      const dateWithTime = new Date(`${dateStr}T${time}`);
      const dateForApi = Number.isNaN(dateWithTime.getTime()) ? now.toISOString() : dateWithTime.toISOString();

      // Preparar produtos com IMEIs incluídos no payload (salvamento automático)
      const productsWithImeis = currentInvoice.products.map((product) => ({
        id: product.productId || product.id,
        name: product.name,
        quantity: product.quantity,
        value: product.value,
        weight: product.weight || 0,
        total: product.total,
        received: product.received || false,
        receivedQuantity: product.receivedQuantity || 0,
        // ✅ Incluir IMEIs diretamente no payload para salvamento automático
        imeis: product._imeis || [],
      }));

      const response = await api.post("/invoice/create", {
        ...currentInvoice,
        date: dateForApi,
        taxaSpEs:
          currentInvoice.taxaSpEs == null || currentInvoice.taxaSpEs === ""
            ? "0"
            : currentInvoice.taxaSpEs.toString().trim(),
        products: productsWithImeis, // Usar produtos com IMEIs incluídos
      });

      // Verificar se o número foi ajustado automaticamente
      if (response.data?.numberWasAdjusted) {
        const originalNumber = response.data.originalNumber || currentInvoice.number;
        const newNumber = response.data.number;

        Swal.fire({
          icon: "info",
          title: "Número Ajustado Automaticamente",
          html: `
            <p>O número da invoice foi ajustado automaticamente devido a duplicidade:</p>
            <p><strong>Número original:</strong> ${originalNumber}</p>
            <p><strong>Novo número:</strong> <span style="color: #2563eb; font-weight: bold;">${newNumber}</span></p>
            <p style="margin-top: 10px; font-size: 0.9em; color: #666;">A invoice foi salva com sucesso!</p>
          `,
          confirmButtonText: "Entendi",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
          },
        });
      } else {
        setOpenNotification({
          type: "success",
          title: "Sucesso!",
          notification: "Invoice salva com sucesso!",
        });
      }

      // ✅ IMEIs já foram salvos automaticamente pelo backend quando a invoice foi criada
      // Não é mais necessário chamar /invoice/imeis/save separadamente
      const totalImeisCount = productsWithImeis.reduce((sum, p) => sum + (p.imeis?.length || 0), 0);
      if (totalImeisCount > 0) {
        console.log(`✅ ${totalImeisCount} IMEIs incluídos no payload e salvos automaticamente pelo backend`);
      }

      setPdfData(null);

      // Se estamos em modo multi-draft (abas), avisar o pai para remover esta draft e mostrar a próxima; não resetar o form
      if (props.onDraftSaved) {
        props.onDraftSaved(currentInvoice.number);
        window.dispatchEvent(new Event("invoiceUpdated"));
        if (props.onInvoiceSaved) props.onInvoiceSaved();
        return;
      }

      // Modo single: buscar próximo número e resetar o formulário
      try {
        const nextNumberResponse = await api.get("/invoice/next-number");
        const nextNumber = nextNumberResponse.data?.nextNumber || `INV-${Date.now()}`;

        setCurrentInvoice({
          id: null,
          number: nextNumber,
          date: new Date().toLocaleDateString("en-CA"),
          supplierId: "",
          products: [],
          carrierId: "",
          carrier2Id: "",
          taxaSpEs: 0.0,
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
        });
      } catch (error) {
        console.error("Erro ao buscar próximo número:", error);
        setCurrentInvoice({
          id: null,
          number: `INV-${Date.now()}`,
          date: new Date().toLocaleDateString("en-CA"),
          supplierId: "",
          products: [],
          carrierId: "",
          carrier2Id: "",
          taxaSpEs: 0.0,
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
        });
      }

      window.dispatchEvent(new Event("invoiceUpdated"));
      if (props.onInvoiceSaved) props.onInvoiceSaved();
    }, "saveInvoice").catch((error: any) => {
      console.error("Erro ao salvar a invoice:", error);

      const data = error?.response?.data;
      let errorMessage = data?.message || error?.message || "Erro ao salvar a invoice";

      // Enriquecer com detalhes do backend (productId inválido, supplierId não encontrado)
      if (data?.invalidProductIds && Array.isArray(data.invalidProductIds) && data.invalidProductIds.length > 0) {
        errorMessage += ` IDs/SKUs inválidos: ${data.invalidProductIds.join(", ")}.`;
      }
      if (data?.supplierId) {
        errorMessage += ` Fornecedor ID: ${data.supplierId}.`;
      }

      Swal.fire({
        icon: "error",
        title: "Erro",
        text: errorMessage,
        confirmButtonText: "Ok",
        buttonsStyling: false,
        customClass: {
          confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        },
      });
    });
  };

  useEffect(() => {
    calculateProductTotal();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recalc when form inputs change
  }, [productForm.quantity, priceData, weightData, productForm.productId]);

  if (isLoading) {
    return (
      <div className="lg:col-span-2 bg-white p-6 rounded-lg shadow-md flex justify-center items-center h-64">
        <Loader2 className="animate-spin text-blue-500 mr-2" size={24} />
        <span>Carregando produtos...</span>
      </div>
    );
  }

  const totalQuantidade = currentInvoice.products.reduce((sum, product) => sum + product.quantity, 0);
  const totalPeso = currentInvoice.products.reduce(
    (sum, product) => sum + (Number(product.weight) || 0) * (Number(product.quantity) || 0),
    0
  );

  return (
    <div className="lg:col-span-2 bg-white p-6 rounded-lg shadow-md">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-blue-700">
          <Box className="mr-2 inline" size={18} />
          Produtos
        </h2>
        <div className="flex gap-2">
          {!showProductForm && (
            <>
              <button
                onClick={() => setShowImportModal(true)}
                className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded text-sm flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isActionLoading}
              >
                <Upload className="mr-1 inline" size={16} />
                Importar em Massa
              </button>
              <button
                onClick={() => {
                  resetProductAddFields();
                  setShowProductForm(true);
                }}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded text-sm flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isActionLoading}
              >
                <Plus className="mr-1 inline" size={16} />
                Adicionar Produto
              </button>
            </>
          )}
        </div>
      </div>

      {/* Modais */}
      <ImportPdfModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={handleImportSuccess}
      />
      <ReviewPdfModal
        isOpen={showReviewModal}
        onClose={() => {
          setShowReviewModal(false);
          setPdfData(null);
          setPdfDataQueue([]);
        }}
        pdfData={pdfData}
        onConfirm={handleConfirmPdf}
      />
      <MultiInvoiceReviewModal
        isOpen={showTabsModal}
        onClose={() => {
          setShowTabsModal(false);
          setPdfDataList([]);
        }}
        pdfDataList={pdfDataList}
        defaultInvoice={currentInvoice}
        onAllSaved={() => {
          window.dispatchEvent(new Event("invoiceUpdated"));
          props.onInvoiceSaved?.();
        }}
        onSendToScreen={(invoices) => {
          props.onAddDraftInvoices?.(invoices);
          setShowTabsModal(false);
          setPdfDataList([]);
        }}
      />

      {/* Formulário no topo só para ADICIONAR produto; edição é inline na linha */}
      {showProductForm && editingProductIndex === null && (
        <div className="mb-6 p-4 bg-gray-50 rounded-lg border">
          <h3 className="font-medium mb-3 text-blue-700 border-b pb-2">
            Adicionar Produto
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 mb-4 items-end">
            <div className="relative md:col-span-2">
              <label className="block h-5 text-sm font-medium leading-5 text-gray-700 mb-1">Produto</label>
              <ProductSearchSelect
                inline
                products={products}
                value={productForm.productId}
                disabled={productPickMode === "code"}
                onChange={(e: any) => {
                  const selectedProduct = products.find((p) => p.id === e);

                  if (selectedProduct) {
                    setProductPickMode("name");
                    setCodeInput(selectedProduct.code || "");
                    applyProductSelection(selectedProduct);
                  } else {
                    setProductForm({ ...productForm, productId: e });
                    if (!e) {
                      setProductPickMode(null);
                      setCodeInput("");
                    }
                    setValorRaw("");
                  }
                }}
              ></ProductSearchSelect>
            </div>
            <div className="relative">
              <label className="block h-5 text-sm font-medium leading-5 text-gray-700 mb-1 whitespace-nowrap">Código</label>
              <input
                type="text"
                value={
                  productPickMode === "name"
                    ? products.find((p) => p.id === productForm.productId)?.code || ""
                    : codeInput
                }
                readOnly={productPickMode === "name"}
                disabled={productPickMode === "name"}
                className={`w-full min-h-[40px] rounded-full border border-[#ddd4c6] px-4 text-sm focus:border-blue-500 focus:ring-blue-500 ${
                  productPickMode === "name" ? "bg-gray-100 text-gray-600 cursor-not-allowed" : "bg-white"
                }`}
                onChange={(e) => {
                  const code = e.target.value;
                  setProductPickMode("code");
                  setCodeInput(code);

                  if (!code.trim()) {
                    setProductForm({ ...productForm, productId: "" });
                    setProductPickMode(null);
                    setValorRaw("");
                    return;
                  }

                  const productByCode = products.find((p) => sameProductCode(p.code, code));
                  if (productByCode) {
                    applyProductSelection(productByCode);
                  } else {
                    setProductForm({ ...productForm, productId: "" });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const code = codeInput.trim();
                    if (!code) return;

                    const productByCode = products.find((p) => sameProductCode(p.code, code));
                    if (productByCode) {
                      setProductPickMode("code");
                      applyProductSelection(productByCode);
                    }
                  }
                }}
              />
            </div>
            <div>
              <label className="block h-5 text-sm font-medium leading-5 text-gray-700 mb-1 whitespace-nowrap">Quantidade</label>
              <input
                type="number"
                value={productForm.quantity}
                onChange={(e) => {
                  console.log(e.target.value);
                  setProductForm({ ...productForm, quantity: e.target.value });
                }}
                className="w-full min-h-[40px] rounded-full border border-[#ddd4c6] bg-white px-4 text-sm focus:border-blue-500 focus:ring-blue-500 appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>
            <div>
              <label className="block h-5 text-sm font-medium leading-5 text-gray-700 mb-1 whitespace-nowrap">
                Valor Unitário ({moneySymbol})
              </label>
              <input
                type="text"
                step="0.01"
                value={valorRaw}
                onChange={(e) => {
                  // Permite números, ponto decimal e sinal negativo
                  const cleanedValue = e.target.value.replace(/[^0-9.-]/g, "");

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

                  // Converte para número para o estado do pagamento
                  const numericValue = parseFloat(newValue) || 0;
                  setProductForm({ ...productForm, value: isNaN(numericValue) ? "" : numericValue.toString() });
                }}
                onBlur={(e) => {
                  // Formata apenas se houver valor
                  if (valorRaw) {
                    const numericValue = parseFloat(valorRaw);
                    if (!isNaN(numericValue)) {
                      // Formata mantendo o sinal negativo se existir
                      const formattedValue = numericValue.toLocaleString(
                        isBrlSupplier ? "pt-BR" : "en-US",
                        {
                          style: "currency",
                          currency: isBrlSupplier ? "BRL" : "USD",
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        }
                      );
                      setValorRaw(formattedValue);
                      setProductForm({ ...productForm, value: numericValue.toString() });
                      // setValorOperacao(numericValue);
                    }
                  }
                }}
                onFocus={(e) => {
                  // Remove formatação quando o input recebe foco
                  if (valorRaw) {
                    const numericValue = parseFloat(valorRaw.replace(/[^0-9.-]/g, ""));
                    if (!isNaN(numericValue)) {
                      setValorRaw(numericValue.toString());
                    }
                  }
                }}
                className="w-full min-h-[40px] rounded-full border border-[#ddd4c6] bg-white px-4 text-sm focus:border-blue-500 focus:ring-blue-500 appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>
            <div>
              <label className="block h-5 text-sm font-medium leading-5 text-gray-700 mb-1 whitespace-nowrap">Peso unitário (kg)</label>
              <input
                type="number"
                step="0.01"
                value={weightData}
                onChange={(e) => {
                  setProductForm({ ...productForm, weight: e.target.value });
                }}
                className="w-full min-h-[40px] rounded-full border border-[#ddd4c6] bg-white px-4 text-sm focus:border-blue-500 focus:ring-blue-500 appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">IMEIs / Seriais</label>
            <textarea
              rows={3}
              value={imeiDraft}
              onChange={(e) => setImeiDraft(e.target.value)}
              placeholder="Cole os IMEIs, um por linha, ou separados por vírgula. Pode deixar em branco e colocar depois na linha do produto."
              className="w-full rounded-2xl border border-[#ddd4c6] bg-white px-4 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-gray-500">
              {previewIdentifiersInput([], imeiDraft).addedCount} IMEI(s) válido(s)
              {productForm.quantity ? ` · quantidade ${productForm.quantity}` : ""}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Total ({moneySymbol})</label>
              <input
                type="number"
                step="0.01"
                value={productForm.total}
                readOnly
                className="w-full border border-gray-300 rounded-md p-2 bg-gray-100 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={() => {
                  setShowProductForm(false);
                  setEditingProductIndex(null);
                  setProductForm({
                    productId: "",
                    price: "",
                    quantity: "",
                    value: "",
                    weight: "",
                    total: "",
                  });
                  setImeiDraft("");
                }}
                className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-800 py-2 px-4 rounded mr-2 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isActionLoading}
              >
                <X className="mr-1 inline" size={16} />
                Cancelar
              </button>
              <button
                onClick={addProduct}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 px-4 rounded disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isActionLoading}
              >
                <Plus className="mr-1 inline" size={16} />
                Adicionar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mb-6">
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm font-medium text-gray-700">
            Invoice: <span className="font-bold">{currentInvoice.number || "-"}</span>
          </span>
          <span className="text-sm text-gray-500">
            Criada em: <span>{new Date().toLocaleDateString("pt-BR")}</span>
          </span>
        </div>

        <div className="border rounded-lg overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Produto
                </th>
                <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Qtd</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Valor ({moneySymbol})
                </th>
                <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Peso (kg)
                </th>
                <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Total ({moneySymbol})
                </th>
                <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {currentInvoice.products.map((product, index) => (
                <Fragment key={index}>
                <tr className={editingProductIndex === index ? "bg-blue-50" : ""}>
                    {editingProductIndex === index ? (
                      /* Edição inline na própria linha */
                      <td colSpan={6} className="px-4 py-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <div className="min-w-[200px] flex-1">
                            <label className="block text-xs font-medium text-gray-600 mb-1">Produto</label>
                            <ProductSearchSelect
                              products={products}
                              value={productForm.productId}
                              onChange={(e: any) => {
                                const p = products.find((x) => x.id === e);
                                if (p) {
                                  const price = p.priceweightAverage ?? 0;
                                  const weight = p.weightAverage ?? 0;
                                  setValorRaw(price > 0 ? price.toString() : "");
                                  setProductForm({
                                    ...productForm,
                                    productId: e,
                                    value: price > 0 ? price.toString() : productForm.value,
                                    weight: weight > 0 ? weight.toString() : productForm.weight,
                                  });
                                } else {
                                  setProductForm({ ...productForm, productId: e });
                                }
                              }}
                            />
                          </div>
                          <div className="w-20">
                            <label className="block text-xs font-medium text-gray-600 mb-1">Qtd</label>
                            <input
                              type="number"
                              min="1"
                              value={productForm.quantity}
                              onChange={(e) => {
                                const q = e.target.value;
                                setProductForm({ ...productForm, quantity: q });
                                const val = parseFloat(productForm.value) || 0;
                                setProductForm((pf) => ({ ...pf, total: ((parseFloat(q) || 0) * val).toFixed(2) }));
                              }}
                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            />
                          </div>
                          <div className="w-24">
                            <label className="block text-xs font-medium text-gray-600 mb-1">Valor ({moneySymbol})</label>
                            <input
                              type="number"
                              step="0.01"
                              value={productForm.value}
                              onChange={(e) => {
                                const v = e.target.value;
                                setProductForm({ ...productForm, value: v });
                                const q = parseFloat(productForm.quantity) || 0;
                                setProductForm((pf) => ({ ...pf, total: (q * (parseFloat(v) || 0)).toFixed(2) }));
                              }}
                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            />
                          </div>
                          <div className="w-20">
                            <label className="block text-xs font-medium text-gray-600 mb-1">Peso unit.</label>
                            <input
                              type="number"
                              step="0.01"
                              value={productForm.weight}
                              onChange={(e) => setProductForm({ ...productForm, weight: e.target.value })}
                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            />
                          </div>
                          <div className="min-w-[220px] flex-[2]">
                            <label className="block text-xs font-medium text-gray-600 mb-1">IMEIs / Seriais</label>
                            <textarea
                              rows={2}
                              value={imeiDraft}
                              onChange={(e) => setImeiDraft(e.target.value)}
                              placeholder="Um por linha ou separados por vírgula"
                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => updateProduct()}
                              className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
                            >
                              Salvar
                            </button>
                            <button
                              onClick={() => cancelEdit()}
                              className="px-3 py-1.5 bg-gray-300 text-gray-700 text-sm rounded hover:bg-gray-400"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      </td>
                    ) : (
                      <>
                        <td className="px-4 py-2 text-sm text-gray-800">
                          {/*
                            Quando o produto está VINCULADO ao cadastro (existe no banco),
                            priorizar o Product.name (nome cadastrado) em vez do nome cru
                            que veio da invoice/PDF. Fallback para o nome do PDF apenas
                            quando ainda não há vínculo.
                          */}
                          {products.find((item) => item.id === product.id)?.name ||
                            product.name ||
                            "-"}
                          <button
                            type="button"
                            onClick={() => {
                              if (imeiRowIndex === index) {
                                setImeiRowIndex(null);
                                return;
                              }
                              setImeiRowDraft((product._imeis || []).join("\n"));
                              setImeiRowIndex(index);
                            }}
                            className="mt-1 block text-xs font-semibold text-blue-700 hover:underline"
                          >
                            {(product._imeis?.length || 0) > 0
                              ? `${product._imeis?.length} IMEI(s)`
                              : "Adicionar IMEIs"}
                          </button>
                        </td>
                        <td className="px-4 py-2 text-sm text-right">{product.quantity}</td>
                        <td
                          className="px-4 py-2 text-sm text-right"
                          onDoubleClick={() => {
                            if (isActionLoading) return;
                            setEditingCell({ index, field: "value" });
                            setEditingValue(String(product.value ?? ""));
                          }}
                          title="Clique duas vezes para editar o valor unitário"
                        >
                          {editingCell?.index === index && editingCell.field === "value" ? (
                            <input
                              autoFocus
                              type="text"
                              inputMode="decimal"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              onBlur={() => commitProductCell(index, "value", editingValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitProductCell(index, "value", editingValue);
                                }
                                if (e.key === "Escape") {
                                  setEditingCell(null);
                                  setEditingValue("");
                                }
                              }}
                              className="w-24 ml-auto text-right border border-blue-400 rounded px-2 py-1"
                            />
                          ) : (
                            formatProductMoney(product.value, supplierCurrency)
                          )}
                        </td>
                        <td
                          className="px-4 py-2 text-sm text-right"
                          onDoubleClick={() => {
                            if (isActionLoading) return;
                            setEditingCell({ index, field: "weight" });
                            setEditingValue(String(product.weight ?? ""));
                          }}
                          title="Clique duas vezes para editar o peso unitário"
                        >
                          {editingCell?.index === index && editingCell.field === "weight" ? (
                            <input
                              autoFocus
                              type="text"
                              inputMode="decimal"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              onBlur={() => commitProductCell(index, "weight", editingValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitProductCell(index, "weight", editingValue);
                                }
                                if (e.key === "Escape") {
                                  setEditingCell(null);
                                  setEditingValue("");
                                }
                              }}
                              className="w-24 ml-auto text-right border border-blue-400 rounded px-2 py-1"
                            />
                          ) : (
                            (Number(product.weight) || 0).toFixed(2)
                          )}
                        </td>
                        <td
                          className="px-4 py-2 text-sm text-right"
                          onDoubleClick={() => {
                            if (isActionLoading) return;
                            setEditingCell({ index, field: "total" });
                            setEditingValue(String(product.total ?? ""));
                          }}
                          title="Clique duas vezes para editar o total (recalcula o valor unitário)"
                        >
                          {editingCell?.index === index && editingCell.field === "total" ? (
                            <input
                              autoFocus
                              type="text"
                              inputMode="decimal"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              onBlur={() => commitProductCell(index, "total", editingValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitProductCell(index, "total", editingValue);
                                }
                                if (e.key === "Escape") {
                                  setEditingCell(null);
                                  setEditingValue("");
                                }
                              }}
                              className="w-24 ml-auto text-right border border-blue-400 rounded px-2 py-1"
                            />
                          ) : (
                            formatProductMoney(product.total, supplierCurrency)
                          )}
                        </td>
                        <td className="px-4 py-2 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => editProduct(index)}
                              className="text-blue-600 hover:text-blue-800 disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={isActionLoading}
                              title="Editar produto"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              onClick={() => deleteProduct(index)}
                              className="text-red-600 hover:text-red-800 disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={isActionLoading}
                              title="Excluir produto"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                </tr>
                {imeiRowIndex === index && editingProductIndex !== index && (
                  <tr>
                    <td colSpan={6} className="px-4 py-3 bg-[#f4f1ea]">
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        IMEIs / Seriais deste produto
                      </label>
                      <textarea
                        rows={4}
                        value={imeiRowDraft}
                        onChange={(e) => setImeiRowDraft(e.target.value)}
                        placeholder="Cole os IMEIs, um por linha, ou separados por vírgula"
                        className="w-full rounded-2xl border border-[#ddd4c6] bg-white px-4 py-2 text-sm"
                      />
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="text-xs text-gray-600">
                          {previewIdentifiersInput(product._imeis || [], imeiRowDraft).validCount} IMEI(s) na lista
                          {product.quantity ? ` · quantidade ${product.quantity}` : ""}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setImeiRowIndex(null)}
                            className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 text-sm rounded"
                          >
                            Fechar
                          </button>
                          <button
                            type="button"
                            onClick={() => guardarImeisDaLinha(index)}
                            className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
                          >
                            Guardar IMEIs
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>

          <div className="bg-gray-50 p-4 rounded-lg border">
            <h3 className="font-medium mb-3 text-blue-700 border-b pb-2">Resumo da Invoice</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              {/* <div className="bg-white p-3 rounded border">
                <p className="text-sm text-gray-600">Subtotal:</p>
                <p id="subtotal" className="text-lg font-semibold">$ {subTotal.toLocaleString('en-US', {  currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits:2 }) || "0.00"}</p>
              </div> */}
              {/* FRETE 1 — só fornecedor USD; em R$ fica zerado/bloqueado */}
              <div className={`bg-gray-50 p-4 rounded-2xl border shadow-sm text-center ${isBrlSupplier ? "opacity-50" : ""}`}>
                <p className="text-sm text-gray-600">Frete 1:</p>
                <p className="text-sm text-gray-800 font-semibold">{isBrlSupplier ? "—" : carrierOneName || "—"}</p>
                <p id="shippingCost" className="text-lg font-bold mt-1">
                  {isBrlSupplier
                    ? "—"
                    : formatProductMoney(amountTaxCarrieFrete1, supplierCurrency)}
                </p>
              </div>

              {/* FRETE 2 */}
              <div className={`bg-gray-50 p-4 rounded-2xl border shadow-sm text-center ${isBrlSupplier ? "opacity-50" : ""}`}>
                <p className="text-sm text-gray-600">Frete 2:</p>
                <p className="text-sm text-gray-800 font-semibold">{isBrlSupplier ? "—" : carrierTwoName || "—"}</p>
                <p id="shippingCost" className="text-lg font-bold mt-1">
                  {isBrlSupplier
                    ? "—"
                    : formatProductMoney(amountTaxCarrieFrete2, supplierCurrency)}
                </p>
              </div>

              {/* FRETE SP x ES */}
              <div className="bg-gray-50 p-4 rounded-2xl border shadow-sm text-center">
                <p className="text-sm text-gray-600">Frete SP x ES:</p>
                <p id="taxCost" className="text-lg font-bold mt-1">
                  R${" "}
                  {taxSpEs.toLocaleString("pt-BR", {
                    currency: "BRL",
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) || "0.00"}
                </p>
              </div>

              {/* TOTAL DE ITENS + PESO */}
              <div className="bg-gray-50 p-4 rounded-2xl border shadow-sm text-center">
                <p className="text-sm text-gray-600">Total de Itens / Peso:</p>
                <p id="taxCost" className="text-lg font-bold mt-1">
                  Qtd {totalQuantidade}
                  <span className="mx-2 text-gray-400 font-normal">·</span>
                  {totalPeso.toFixed(2)} kg
                </p>
              </div>
            </div>

            {/* TOTAL DA INVOICE */}
            <div className="bg-blue-50 p-4 rounded-2xl border shadow-sm mb-3">
              <div className="flex flex-col md:flex-row justify-between items-center">
                <p className="text-sm font-medium text-blue-800">Total da Invoice:</p>
                <p id="invoiceTotal" className="text-xl font-bold text-blue-800">
                  {formatProductMoney(subTotal, supplierCurrency)}
                </p>
              </div>
              {isBrlSupplier && (
                <p className="text-xs text-amber-700 mt-2 text-center">
                  Valores em R$ — mercadoria já comprada em real, sem conversão para dólar.
                </p>
              )}
            </div>

            {/* TOTAL COM FRETE */}
            <div className="bg-green-50 p-4 rounded-2xl border shadow-sm">
              <div className="flex flex-col md:flex-row justify-between items-center">
                <p className="text-sm font-medium text-green-800">Total com frete:</p>
                <p id="invoiceTotal" className="text-xl font-bold text-green-800">
                  ${" "}
                  {totalWithFreight.toLocaleString("pt-BR", {
                    currency: "BRL",
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) || "0.00"}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-4">
          <button
            onClick={saveInvoice}
            title="Salva a invoice da aba atual no banco. Se houver várias abas, salva esta e mostra a próxima."
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-md flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={isActionLoading}
          >
            {isActionLoading ? (
              <>
                <Loader2 className="animate-spin mr-2" size={18} />
                Salvando...
              </>
            ) : (
              <>
                <Save className="mr-2" size={18} />
                Salvar Invoice
              </>
            )}
          </button>
          <p className="text-xs text-gray-500 mt-1 text-center">
            Salva a invoice desta aba. Várias abas? Salva esta e passa para a próxima.
          </p>
        </div>
      </div>
    </div>
  );
}

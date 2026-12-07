import { FilePlus } from "lucide-react";
import { useState, useEffect } from "react";
import { api } from "../../../../services/api";
import { Invoice } from "../types/invoice";
import { CarrierRateBadge } from "./CarrierRateBadge";

function numeroInvoiceSp(nome: string) {
  const sigla = nome.split("-")[0].replace(/\bsp\b/gi, "").trim().replace(/\s+/g, " ").toUpperCase();
  if (!sigla) return "";
  const hoje = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).formatToParts(new Date());
  const parte = (tipo: string) => hoje.find((item) => item.type === tipo)?.value || "";
  return `${sigla}-${parte("day")}${parte("month")}${parte("year")}`;
}

interface NewInvoiceFormProps {
  currentInvoice: Invoice;
  setCurrentInvoice: (invoice: Invoice) => void;
  isDateFromPdf?: boolean;
  isNumberFromPdf?: boolean;
  isSupplierFromPdf?: boolean;
}

export function NewInvoiceForm({
  currentInvoice,
  setCurrentInvoice,
  isDateFromPdf = false,
  isNumberFromPdf = false,
  isSupplierFromPdf = false,
}: NewInvoiceFormProps) {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [carriers, setCarriers] = useState<any[]>([]);
  const [valorRaw, setValorRaw] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        const suppliersResponse = await api.get("/invoice/supplier");
        const carriersResponse = await api.get("/invoice/carriers");

        setSuppliers(suppliersResponse.data);
        setCarriers(carriersResponse.data);
      } catch (error) {
        console.error("Erro ao buscar dados:", error);
      }
    };
    fetchData();
  }, []);

  // Fornecedor em R$ (BRL): mercadoria comprada já em real → Freteiros 1 e 2
  // ficam bloqueados, apenas o frete SP x ES fica disponível.
  const selectedSupplier = suppliers.find((s) => s.id === currentInvoice.supplierId);
  const isBrlSupplier = selectedSupplier?.currency === "BRL";

  const selectedCarrier1 = carriers.find((c) => c.id === currentInvoice.carrierId);
  const selectedCarrier2 = carriers.find((c) => c.id === currentInvoice.carrier2Id);
  const carrier1IsPerKg = selectedCarrier1?.type === "perKg";
  const carrier2IsPerKg = selectedCarrier2?.type === "perKg";
  const lockCarrier1 = isBrlSupplier || carrier2IsPerKg;
  const lockCarrier2 = isBrlSupplier || carrier1IsPerKg;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if(name === "number"){
      console.log(value.toUpperCase())
      setCurrentInvoice({...currentInvoice, [name]: value.toUpperCase()})
      return
    }
    if (name === "supplierId") {
      const newSupplier = suppliers.find((s) => s.id === value);
      const anterior = suppliers.find((s) => s.id === currentInvoice.supplierId);
      const numeroAutoAnterior = anterior?.currency === "BRL" ? numeroInvoiceSp(anterior.name) : "";
      const limparAuto = Boolean(numeroAutoAnterior && currentInvoice.number === numeroAutoAnterior);
      if (newSupplier?.currency === "BRL") {
        // Fornecedor de SP não tem nota: o número é a sigla mais a data de hoje.
        setCurrentInvoice({
          ...currentInvoice,
          supplierId: value,
          number: isNumberFromPdf ? currentInvoice.number : numeroInvoiceSp(newSupplier.name),
          carrierId: "",
          carrier2Id: "",
          carrierRateSnapshot: null,
          carrier2RateSnapshot: null,
        });
        return;
      }
      setCurrentInvoice({
        ...currentInvoice,
        supplierId: value,
        ...(limparAuto && !isNumberFromPdf ? { number: "" } : {}),
      });
      return;
    }
    if (name === "taxaSpEs") {
      if (/^[0-9]*[.,]?[0-9]{0,2}$/.test(value)) {
        setCurrentInvoice({
          ...currentInvoice,
          taxaSpEs: value.replace(",", "."), // ← string, ponto decimal
        });
      }
    } else {
      setCurrentInvoice({ ...currentInvoice, [name]: value });
    }
  };

  useEffect(()=>{

    if(!currentInvoice.taxaSpEs){
      setValorRaw("")
    }

  },[currentInvoice.taxaSpEs])

  return (
    <div className="lg:col-span-1 bg-white p-6 rounded-lg shadow-md">
      <h2 className="text-xl font-semibold mb-4 text-blue-700 border-b pb-2">
        <FilePlus className="mr-2 inline" size={18} />
        Nova Invoice
      </h2>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Fornecedor
          {isSupplierFromPdf && <span className="ml-2 text-xs text-blue-600">(Da invoice importada)</span>}
        </label>
        <select
          name="supplierId"
          value={currentInvoice.supplierId}
          onChange={handleInputChange}
          disabled={isSupplierFromPdf}
          className={`w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 ${
            isSupplierFromPdf ? "bg-gray-100 cursor-not-allowed" : ""
          }`}
          title={isSupplierFromPdf ? "Fornecedor bloqueado - vem da invoice importada" : ""}
        >
          <option value="">Selecione um fornecedor</option>
          {suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.name}{supplier.currency === "BRL" ? " (R$)" : supplier.currency === "USD" ? " ($)" : ""}
            </option>
          ))}
        </select>
        {isBrlSupplier && (
          <p className="mt-1 text-xs text-amber-600">
            Fornecedor em R$ — Freteiros 1 e 2 bloqueados. Apenas o frete SP está disponível.
            Os valores dos produtos devem ser lançados em <strong>Real (R$)</strong>, sem conversão para dólar.
          </p>
        )}
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Número da Invoice
          {isNumberFromPdf && <span className="ml-2 text-xs text-blue-600">(Da invoice importada)</span>}
        </label>
        <input
          type="text"
          name="number"
          value={currentInvoice.number}
          onChange={handleInputChange}
          disabled={isNumberFromPdf}
          className={`w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 ${
            isNumberFromPdf ? "bg-gray-100 cursor-not-allowed" : ""
          }`}
          placeholder="Número da invoice"
          title={isNumberFromPdf ? "Número bloqueado - vem da invoice importada" : ""}
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Data
          {isDateFromPdf && <span className="ml-2 text-xs text-blue-600">(Da invoice importada)</span>}
        </label>
        <input
          type="date"
          name="date"
          value={currentInvoice.date}
          onChange={handleInputChange}
          disabled={isDateFromPdf}
          className={`w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 ${
            isDateFromPdf ? 'bg-gray-100 cursor-not-allowed' : ''
          }`}
          title={isDateFromPdf ? 'Data bloqueada - vem da invoice importada' : ''}
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Freteiro
          {isBrlSupplier && <span className="ml-2 text-xs text-amber-600">(Bloqueado — fornecedor em R$)</span>}
          {carrier2IsPerKg && (
            <span className="ml-2 text-xs text-amber-600">(Bloqueado — Freteiro 2 é por kg)</span>
          )}
        </label>
        <div className="flex gap-2 items-center">
          <select
            name="carrierId"
            value={currentInvoice.carrierId}
            onChange={(e) => {
              const newId = e.target.value;
              const c = carriers.find((x) => x.id === newId);
              const isPerKg = c?.type === "perKg";
              // Ao trocar de freteiro, copiar a % atual do cadastro como snapshot inicial.
              // Freteiro por kg não combina com um segundo freteiro.
              setCurrentInvoice({
                ...currentInvoice,
                carrierId: newId,
                carrierRateSnapshot: c?.value ?? null,
                ...(isPerKg ? { carrier2Id: "", carrier2RateSnapshot: null } : {}),
              });
            }}
            disabled={lockCarrier1}
            title={
              isBrlSupplier
                ? "Fornecedor em R$ — apenas o frete SP está disponível"
                : carrier2IsPerKg
                  ? "Freteiro 2 é por kg — o outro freteiro fica bloqueado"
                  : ""
            }
            className={`flex-1 border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 ${
              lockCarrier1 ? "bg-gray-100 cursor-not-allowed" : ""
            }`}
          >
            <option value="">Selecione um freteiro</option>
            {carriers
              .filter((carrier) => carrier.id !== currentInvoice.carrier2Id)
              .map((carrier) => (
                <option key={carrier.id} value={carrier.id}>
                  {carrier.name} ({carrier.type === "percentage" ? "%" : carrier.type === "perKg" ? "$/kg" : "$/un"})
                </option>
              ))}
          </select>
          {currentInvoice.carrierId && (
            <CarrierRateBadge
              type={carriers.find((c) => c.id === currentInvoice.carrierId)?.type}
              rate={currentInvoice.carrierRateSnapshot ?? carriers.find((c) => c.id === currentInvoice.carrierId)?.value ?? 0}
              onSave={(newRate) =>
                setCurrentInvoice({ ...currentInvoice, carrierRateSnapshot: newRate })
              }
              label="Freteiro 1"
            />
          )}
        </div>
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Freteiro 2
          {isBrlSupplier && <span className="ml-2 text-xs text-amber-600">(Bloqueado — fornecedor em R$)</span>}
          {carrier1IsPerKg && (
            <span className="ml-2 text-xs text-amber-600">(Bloqueado — Freteiro 1 é por kg)</span>
          )}
        </label>
        <div className="flex gap-2 items-center">
          <select
            name="carrier2Id"
            value={currentInvoice.carrier2Id}
            onChange={(e) => {
              const newId = e.target.value;
              const c = carriers.find((x) => x.id === newId);
              const isPerKg = c?.type === "perKg";
              setCurrentInvoice({
                ...currentInvoice,
                carrier2Id: newId,
                carrier2RateSnapshot: c?.value ?? null,
                ...(isPerKg ? { carrierId: "", carrierRateSnapshot: null } : {}),
              });
            }}
            disabled={lockCarrier2}
            title={
              isBrlSupplier
                ? "Fornecedor em R$ — apenas o frete SP está disponível"
                : carrier1IsPerKg
                  ? "Freteiro 1 é por kg — o outro freteiro fica bloqueado"
                  : ""
            }
            className={`flex-1 border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 ${
              lockCarrier2 ? "bg-gray-100 cursor-not-allowed" : ""
            }`}
          >
            <option value="">Selecione um freteiro</option>
            {carriers
              .filter((carrier) => carrier.id !== currentInvoice.carrierId)
              .map((carrier) => (
                <option key={carrier.id} value={carrier.id}>
                  {carrier.name} ({carrier.type === "percentage" ? "%" : carrier.type === "perKg" ? "$/kg" : "$/un"})
                </option>
              ))}
          </select>
          {currentInvoice.carrier2Id && (
            <CarrierRateBadge
              type={carriers.find((c) => c.id === currentInvoice.carrier2Id)?.type}
              rate={currentInvoice.carrier2RateSnapshot ?? carriers.find((c) => c.id === currentInvoice.carrier2Id)?.value ?? 0}
              onSave={(newRate) =>
                setCurrentInvoice({ ...currentInvoice, carrier2RateSnapshot: newRate })
              }
              label="Freteiro 2"
            />
          )}
        </div>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-1">Frete SP x ES (R$ por item)</label>
        <input
          type="text"
          inputMode="decimal"
          name="taxaSpEs"
          placeholder="Valor em R$ por item"
          value={valorRaw}
          onChange={(e) => {
                // Permite números, ponto decimal e sinal negativo
                const cleanedValue = e.target.value.replace(/[^0-9,-]/g, "");

                // Garante que há apenas um sinal negativo no início
                let newValue = cleanedValue;
                if ((cleanedValue.match(/-/g) || []).length > 1) {
                  newValue = cleanedValue.replace(/-/g, "");
                }
                // Garante que há apenas um ponto decimal
                if ((cleanedValue.match(/,/g) || []).length > 1) {
                  const parts = cleanedValue.split(",");
                  newValue = parts[0] + "," + parts.slice(1).join("");
                }
                setValorRaw(newValue);
                setCurrentInvoice({
                  ...currentInvoice,
                  taxaSpEs: newValue.replace(",","."), // ← string, ponto decimal
                });
              }}

              onBlur={(e) => {
                // Formata apenas se houver valor
                if (valorRaw) {
                  const numericValue = parseFloat(valorRaw.replace(",","."));
                  if (!isNaN(numericValue)) {
                    // Formata mantendo o sinal negativo se existir
                    const formattedValue = numericValue.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    });
                    setValorRaw(formattedValue);
                  console.log(currentInvoice)
                  setCurrentInvoice({
                  ...currentInvoice,
                  taxaSpEs: String(numericValue).replace(",","."), // ← string, ponto decimal
                });
                  }
                }
              }}
              onFocus={(e) => {
                // Remove formatação quando o input recebe foco
                if (valorRaw) {
                  const toNumber = valorRaw.replace(",",".")
                  const numericValue = parseFloat(toNumber.replace(/[^0-9.-]/g, ""));
                  if (!isNaN(numericValue)) {
                    setValorRaw(numericValue.toString().replace(".",","));
                  }
                }
              }}

          className="w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>
    </div>
  );
}

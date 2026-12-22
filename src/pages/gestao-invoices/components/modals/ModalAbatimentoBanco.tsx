import { FormEvent, useEffect, useState } from "react"
import { ArrowDownCircle, Building2, Loader2, X } from "lucide-react"
import { parseError } from "../../../../services/api"
import { abaterFornecedorNoCaixa, abaterRepasseNoCaixa } from "../../../../services/vilaVault"

type Mode = "REPASSE" | "PAGAR_FORNECEDOR"

type Props = {
  open: boolean
  mode: Mode
  partnerId: string
  partnerName: string
  onClose: () => void
  onSuccess: (message: string) => void
}

function parseMoney(raw: string) {
  const cleaned = raw.replace(/[^\d.,]/g, "")
  if (!cleaned) return Number.NaN
  if (cleaned.includes(",") && cleaned.includes(".")) {
    return parseFloat(cleaned.replace(/\./g, "").replace(",", "."))
  }
  return parseFloat(cleaned.replace(",", "."))
}

export default function ModalAbatimentoBanco({ open, mode, partnerId, partnerName, onClose, onSuccess }: Props) {
  const [amountRaw, setAmountRaw] = useState("")
  const [supplierCode, setSupplierCode] = useState("34")
  const [supplierName, setSupplierName] = useState("")
  const [reference, setReference] = useState("")
  const [description, setDescription] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) return
    setAmountRaw("")
    setSupplierCode("34")
    setSupplierName("")
    setReference("")
    setDescription("")
    setError("")
  }, [open, mode])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, saving, onClose])

  if (!open) return null

  const isSupplier = mode === "PAGAR_FORNECEDOR"

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const amount = parseMoney(amountRaw)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Informe um valor maior que zero.")
      return
    }
    setSaving(true)
    setError("")
    try {
      if (isSupplier) {
        const res = await abaterFornecedorNoCaixa({
          partnerId,
          amount,
          supplierCode: supplierCode.trim() || undefined,
          supplierName: supplierName.trim() || undefined,
          reference: reference.trim() || undefined,
          description: description.trim() || undefined,
        })
        onSuccess(
          res.alreadyApplied
            ? "Esta referência já havia sido abatida neste caixa."
            : `Pagamento de fornecedor abatido no caixa ${partnerName}.`,
        )
      } else {
        const res = await abaterRepasseNoCaixa({
          partnerId,
          amount,
          reference: reference.trim() || undefined,
          description: description.trim() || undefined,
        })
        onSuccess(
          res.alreadyApplied
            ? "Este repasse já havia sido debitado neste caixa."
            : `Repasse debitado no caixa ${partnerName}.`,
        )
      }
      onClose()
    } catch (err) {
      const parsed = parseError(err)
      setError(parsed.friend || parsed.message || "Não foi possível lançar o abatimento.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-abatimento-banco-titulo"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-gray-200">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3 mb-4">
          <div className="flex items-center gap-2">
            {isSupplier ? (
              <Building2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : (
              <ArrowDownCircle className="w-5 h-5 text-indigo-600 shrink-0" aria-hidden="true" />
            )}
            <div>
              <h3 id="modal-abatimento-banco-titulo" className="text-base font-semibold text-gray-900">
                {isSupplier ? "Abater Pagamento de Fornecedor" : "Debitar Repasse no Caixa"}
              </h3>
              <p className="text-xs text-gray-500">Caixa BR: {partnerName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="text-gray-400 hover:text-gray-700 p-1 rounded"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="ab-amount" className="block text-xs font-medium text-gray-700 mb-1">
              Valor a abater (R$) *
            </label>
            <input
              id="ab-amount"
              type="text"
              inputMode="decimal"
              required
              autoFocus
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              placeholder="Ex.: 1500,00"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>

          {isSupplier && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="ab-sup-code" className="block text-xs font-medium text-gray-700 mb-1">
                  Cód. fornecedor
                </label>
                <input
                  id="ab-sup-code"
                  type="text"
                  value={supplierCode}
                  onChange={(e) => setSupplierCode(e.target.value)}
                  placeholder="34"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="ab-sup-name" className="block text-xs font-medium text-gray-700 mb-1">
                  Nome fornecedor (opcional)
                </label>
                <input
                  id="ab-sup-name"
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Ex.: Atacadão"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="ab-ref" className="block text-xs font-medium text-gray-700 mb-1">
              Referência / NSU / ID (opcional — garante que não duplique)
            </label>
            <input
              id="ab-ref"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Gerado automaticamente se ficar vazio"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>

          <div>
            <label htmlFor="ab-desc" className="block text-xs font-medium text-gray-700 mb-1">
              Descrição (opcional)
            </label>
            <input
              id="ab-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isSupplier ? "Pagamento fornecedor 34" : "Repasse maquininha"}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                isSupplier ? "bg-emerald-600 hover:bg-emerald-700" : "bg-indigo-600 hover:bg-indigo-700"
              }`}
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSupplier ? "Confirmar abatimento" : "Debitar repasse"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

import { FormEvent, useEffect, useState } from "react"
import { Landmark, Loader2, Search, Unlink, X } from "lucide-react"
import { parseError } from "../../../../services/api"
import {
  buscarContasBanco,
  desvincularContaBanco,
  formatarDocumentoBanco,
  salvarVinculoBanco,
  type VilaVaultAccountCandidate,
  type VilaVaultLinkItem,
} from "../../../../services/vilaVault"

type Props = {
  open: boolean
  title: string
  partnerId?: string | null
  clientId?: string | null
  storeId?: string | null
  defaultDocument?: string | null
  defaultName?: string | null
  currentLink: VilaVaultLinkItem | null
  onClose: () => void
  onSaved: (link: VilaVaultLinkItem | null) => void
}

export default function ModalVinculoBanco({
  open,
  title,
  partnerId,
  clientId,
  storeId,
  defaultDocument,
  defaultName,
  currentLink,
  onClose,
  onSaved,
}: Props) {
  const [accountDocument, setAccountDocument] = useState("")
  const [accountName, setAccountName] = useState("")
  const [accountNumber, setAccountNumber] = useState("")
  const [accountId, setAccountId] = useState("")
  const [autoDebit, setAutoDebit] = useState(true)
  const [abaterFornecedor, setAbaterFornecedor] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [searching, setSearching] = useState(false)
  const [candidates, setCandidates] = useState<VilaVaultAccountCandidate[]>([])
  const [searchedOnce, setSearchedOnce] = useState(false)
  const [saving, setSaving] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) return
    setAccountDocument(formatarDocumentoBanco(currentLink?.accountDocument || defaultDocument || ""))
    const nomeSalvo = (currentLink?.accountName || "").trim()
    const nomeLoja = (defaultName || "").trim()
    setAccountName(
      nomeSalvo && nomeSalvo.toLocaleUpperCase("pt-BR") !== nomeLoja.toLocaleUpperCase("pt-BR") ? nomeSalvo : "",
    )
    setAccountNumber(currentLink?.accountNumber || "")
    setAccountId(currentLink?.accountId || "")
    setAutoDebit(currentLink ? currentLink.autoDebit : true)
    setAbaterFornecedor(currentLink ? currentLink.abaterFornecedor : true)
    setSearchTerm("")
    setCandidates([])
    setSearchedOnce(false)
    setError("")
  }, [open, currentLink, defaultDocument, defaultName])

  useEffect(() => {
    if (!open) return
    const doc = (currentLink?.accountDocument || defaultDocument || "").replace(/\D/g, "")
    const number = (currentLink?.accountNumber || "").trim()
    const id = (currentLink?.accountId || "").trim()
    const term = doc || number || id
    if (term.length < 3) return
    let cancel = false
    void buscarContasBanco(term)
      .then((list) => {
        if (cancel || !list.length) return
        const sameDoc = doc ? list.filter((item) => item.document.replace(/\D/g, "") === doc && item.name) : []
        const pool = sameDoc.length ? sameDoc : list.filter((item) => item.name)
        const names = new Set(pool.map((item) => item.name.toLocaleUpperCase("pt-BR")))
        if (names.size !== 1 || !pool[0]?.name) return
        const match = pool[0]
        setAccountName(match.name)
        if (match.accountId) setAccountId((prev) => prev || match.accountId)
        if (match.accountNumber) setAccountNumber((prev) => prev || match.accountNumber || "")
      })
      .catch(() => undefined)
    return () => {
      cancel = true
    }
  }, [open, currentLink, defaultDocument])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !unlinking) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, saving, unlinking, onClose])

  if (!open) return null

  async function handleSearch() {
    const q = searchTerm.trim()
    if (!q || searching) return
    setSearching(true)
    setError("")
    try {
      const list = await buscarContasBanco(q)
      setCandidates(list)
      setSearchedOnce(true)
    } catch {
      setCandidates([])
      setSearchedOnce(true)
    } finally {
      setSearching(false)
    }
  }

  function pickCandidate(item: VilaVaultAccountCandidate) {
    setAccountId(item.accountId || "")
    setAccountName(item.name || accountName)
    if (item.document) setAccountDocument(formatarDocumentoBanco(item.document))
    if (item.accountNumber) setAccountNumber(item.accountNumber)
    setCandidates([])
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving || unlinking) return
    const docDigits = accountDocument.replace(/\D/g, "")
    if (!docDigits && !accountNumber.trim() && !accountId.trim()) {
      setError("Informe o CPF/CNPJ, o número da conta ou o ID da conta no banco.")
      return
    }
    if (docDigits && docDigits.length !== 11 && docDigits.length !== 14) {
      setError("CPF/CNPJ inválido. Informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).")
      return
    }
    setSaving(true)
    setError("")
    try {
      const saved = await salvarVinculoBanco({
        partnerId: partnerId || null,
        clientId: clientId || null,
        storeId: storeId || null,
        accountDocument: docDigits || null,
        accountName: accountName.trim() || null,
        accountNumber: accountNumber.trim() || null,
        accountId: accountId.trim() || null,
        autoDebit,
        abaterFornecedor,
      })
      onSaved(saved)
      onClose()
    } catch (err) {
      const parsed = parseError(err)
      setError(parsed.friend || parsed.message || "Não foi possível salvar o vínculo com a conta do banco.")
    } finally {
      setSaving(false)
    }
  }

  async function handleUnlink() {
    if (!currentLink || unlinking || saving) return
    setUnlinking(true)
    setError("")
    try {
      await desvincularContaBanco(currentLink.id)
      onSaved(null)
      onClose()
    } catch (err) {
      const parsed = parseError(err)
      setError(parsed.friend || parsed.message || "Não foi possível desvincular a conta.")
    } finally {
      setUnlinking(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-vinculo-banco-titulo"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-gray-200">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3 mb-4">
          <div className="flex items-center gap-2">
            <Landmark className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
            <div>
              <h3 id="modal-vinculo-banco-titulo" className="text-base font-semibold text-gray-900">
                Vincular Conta do Banco (Vila Vault)
              </h3>
              <p className="text-xs text-gray-500">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving || unlinking}
            className="text-gray-400 hover:text-gray-700 p-1 rounded"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mb-4 rounded-xl bg-blue-50/70 border border-blue-100 p-3">
          <label className="block text-xs font-medium text-blue-900 mb-1.5" htmlFor="vv-search-account">
            Buscar conta direto no Vila Vault (opcional)
          </label>
          <div className="flex gap-2">
            <input
              id="vv-search-account"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  void handleSearch()
                }
              }}
              placeholder="Nome, CPF/CNPJ ou nº da conta..."
              className="flex-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <button
              type="button"
              onClick={handleSearch}
              disabled={searching || !searchTerm.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Buscar
            </button>
          </div>
          {candidates.length > 0 && (
            <ul className="mt-2 max-h-36 overflow-y-auto divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
              {candidates.map((item) => (
                <li key={item.accountId || item.document}>
                  <button
                    type="button"
                    onClick={() => pickCandidate(item)}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-blue-50 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-gray-900">{item.name || "Conta sem nome"}</span>
                    <span className="text-gray-500">
                      {formatarDocumentoBanco(item.document)}
                      {item.accountNumber ? ` · #${item.accountNumber}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searchedOnce && candidates.length === 0 && (
            <p className="mt-1.5 text-xs text-blue-800">
              Nenhuma conta retornada pela busca automática. Preencha o CPF/CNPJ ou ID abaixo manualmente.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="vv-doc" className="block text-xs font-medium text-gray-700 mb-1">
                CPF / CNPJ da conta no banco
              </label>
              <input
                id="vv-doc"
                type="text"
                inputMode="numeric"
                value={accountDocument}
                onChange={(e) => setAccountDocument(formatarDocumentoBanco(e.target.value))}
                placeholder="00.000.000/0000-00"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            <div>
              <label htmlFor="vv-number" className="block text-xs font-medium text-gray-700 mb-1">
                Número da conta (opcional)
              </label>
              <input
                id="vv-number"
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Ex.: 0001234"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vv-name" className="block text-xs font-medium text-gray-700 mb-1">
              Nome da conta no banco
            </label>
            <input
              id="vv-name"
              type="text"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Nome real da conta no banco"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>

          <div>
            <label htmlFor="vv-id" className="block text-xs font-medium text-gray-700 mb-1">
              ID interno da conta Vila Vault (opcional)
            </label>
            <input
              id="vv-id"
              type="text"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder="UUID da conta — preenchido automaticamente no 1º repasse se ficar em branco"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>

          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
            <label className="flex items-start gap-2.5 text-sm text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDebit}
                onChange={(e) => setAutoDebit(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <strong className="font-medium">Repasses debitam neste caixa</strong>
                <span className="block text-xs text-gray-500">
                  Quando houver desconto/débito de repasse no banco, o valor abate automaticamente este caixa BR.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-sm text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={abaterFornecedor}
                onChange={(e) => setAbaterFornecedor(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <strong className="font-medium">Botão &ldquo;Pagar Fornecedor&rdquo; abate neste caixa</strong>
                <span className="block text-xs text-gray-500">
                  Pagamentos feitos ao fornecedor (ex.: 34) no Vila Vault abatem automaticamente o saldo devedor.
                </span>
              </span>
            </label>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
            {currentLink ? (
              <button
                type="button"
                onClick={handleUnlink}
                disabled={unlinking || saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                {unlinking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink className="w-3.5 h-3.5" />}
                Desvincular
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving || unlinking}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || unlinking}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Salvar vínculo
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

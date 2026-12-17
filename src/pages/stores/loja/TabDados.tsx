import { UF_OPTIONS, type CnpjSwap, type StoreDados } from "./types"

function Field({
  label,
  value,
  onChange,
  oculto = false,
  onOcultar,
  type = "text",
}: {
  label: string
  value: string
  onChange: (value: string) => void
  oculto?: boolean
  onOcultar?: (marcado: boolean) => void
  type?: string
}) {
  const id = `loja-dados-${label.replace(/\s+/g, "-").toLowerCase()}`
  return (
    <div className="loja-field">
      <div className="loja-field-top">
        <label htmlFor={id}>{label}</label>
        {onOcultar ? (
          <label className="loja-recibo-flag" title="Marcado, o recibo mostra ***** no lugar deste dado">
            <input type="checkbox" checked={oculto} onChange={(event) => onOcultar(event.target.checked)} />
            ocultar
          </label>
        ) : null}
      </div>
      <input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

export default function TabDados({
  value,
  onChange,
}: {
  value: StoreDados
  onChange: (next: StoreDados) => void
}) {
  const g = value.geral
  const r = value.responsavel
  const p = value.proprietario

  function setGeral<K extends keyof StoreDados["geral"]>(key: K, next: StoreDados["geral"][K]) {
    onChange({ ...value, geral: { ...g, [key]: next } })
  }

  function marcarRecibo(chave: keyof NonNullable<StoreDados["geral"]["ocultarRecibo"]>, marcado: boolean) {
    onChange({ ...value, geral: { ...g, ocultarRecibo: { ...g.ocultarRecibo, [chave]: marcado } } })
  }

  return (
    <div className="loja-two-col">
      <section className="loja-panel" aria-labelledby="loja-geral-title">
        <div className="loja-panel-head">
          <span id="loja-geral-title">Geral</span>
        </div>
        <div className="loja-panel-body loja-grid">
          <Field label="Razão" value={g.razao} oculto={Boolean(g.ocultarRecibo?.razao)} onOcultar={(v) => marcarRecibo("razao", v)} onChange={(v) => setGeral("razao", v)} />
          <Field label="Fantasia" value={g.fantasia} oculto={Boolean(g.ocultarRecibo?.fantasia)} onOcultar={(v) => marcarRecibo("fantasia", v)} onChange={(v) => setGeral("fantasia", v)} />
          <Field label="CNPJ" value={g.cnpj} oculto={Boolean(g.ocultarRecibo?.cnpj)} onOcultar={(v) => marcarRecibo("cnpj", v)} onChange={(v) => setGeral("cnpj", v)} />
          <Field label="IE" value={g.ie} oculto={Boolean(g.ocultarRecibo?.ie)} onOcultar={(v) => marcarRecibo("ie", v)} onChange={(v) => setGeral("ie", v)} />
          <Field label="IM" value={g.im} oculto={Boolean(g.ocultarRecibo?.im)} onOcultar={(v) => marcarRecibo("im", v)} onChange={(v) => setGeral("im", v)} />
          <Field label="Telefone" value={g.telefone} oculto={Boolean(g.ocultarRecibo?.telefone)} onOcultar={(v) => marcarRecibo("telefone", v)} onChange={(v) => setGeral("telefone", v)} />
          <Field label="Fax" value={g.fax} oculto={Boolean(g.ocultarRecibo?.fax)} onOcultar={(v) => marcarRecibo("fax", v)} onChange={(v) => setGeral("fax", v)} />
          <Field label="Celular" value={g.celular} oculto={Boolean(g.ocultarRecibo?.celular)} onOcultar={(v) => marcarRecibo("celular", v)} onChange={(v) => setGeral("celular", v)} />
          <Field label="Inauguração" value={g.inauguracao} oculto={Boolean(g.ocultarRecibo?.inauguracao)} onOcultar={(v) => marcarRecibo("inauguracao", v)} onChange={(v) => setGeral("inauguracao", v)} />
          <Field label="CEP" value={g.cep} oculto={Boolean(g.ocultarRecibo?.cep)} onOcultar={(v) => marcarRecibo("cep", v)} onChange={(v) => setGeral("cep", v)} />
          <div className="loja-field">
            <div className="loja-field-top">
              <label htmlFor="loja-endereco">Endereço</label>
              <label className="loja-recibo-flag" title="Marcado, o recibo mostra ***** no lugar deste dado">
                <input type="checkbox" checked={Boolean(g.ocultarRecibo?.endereco)} onChange={(event) => marcarRecibo("endereco", event.target.checked)} />
                ocultar
              </label>
            </div>
            <div className="loja-field-split">
              <input
                id="loja-endereco"
                value={g.endereco}
                onChange={(event) => setGeral("endereco", event.target.value)}
              />
              <div className="loja-inline">
                <span className="loja-field-top">
                  <span>N.</span>
                  <label className="loja-recibo-flag" title="Marcado, o recibo mostra ***** no lugar deste dado">
                    <input type="checkbox" checked={Boolean(g.ocultarRecibo?.numero)} onChange={(event) => marcarRecibo("numero", event.target.checked)} />
                    ocultar
                  </label>
                </span>
                <input
                  id="loja-numero"
                  value={g.numero}
                  onChange={(event) => setGeral("numero", event.target.value)}
                />
              </div>
            </div>
          </div>
          <Field label="Bairro" value={g.bairro} oculto={Boolean(g.ocultarRecibo?.bairro)} onOcultar={(v) => marcarRecibo("bairro", v)} onChange={(v) => setGeral("bairro", v)} />
          <div className="loja-field">
            <span className="loja-field-top">
              <span>UF</span>
              <label className="loja-recibo-flag" title="Marcado, o recibo mostra ***** no lugar deste dado">
                <input type="checkbox" checked={Boolean(g.ocultarRecibo?.uf)} onChange={(event) => marcarRecibo("uf", event.target.checked)} />
                ocultar
              </label>
            </span>
            <select id="loja-uf" value={g.uf} onChange={(event) => setGeral("uf", event.target.value)}>
              <option value="">Selecione...</option>
              {UF_OPTIONS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
          </div>
          <Field label="Cidade" value={g.cidade} oculto={Boolean(g.ocultarRecibo?.cidade)} onOcultar={(v) => marcarRecibo("cidade", v)} onChange={(v) => setGeral("cidade", v)} />
          <Field label="E-mail Contato" value={g.emailContato} oculto={Boolean(g.ocultarRecibo?.emailContato)} onOcultar={(v) => marcarRecibo("emailContato", v)} onChange={(v) => setGeral("emailContato", v)} />
          <Field label="E-mail Cobrança" value={g.emailCobranca} oculto={Boolean(g.ocultarRecibo?.emailCobranca)} onOcultar={(v) => marcarRecibo("emailCobranca", v)} onChange={(v) => setGeral("emailCobranca", v)} />
          <Field label="Nome Matriz" value={g.nomeMatriz} oculto={Boolean(g.ocultarRecibo?.nomeMatriz)} onOcultar={(v) => marcarRecibo("nomeMatriz", v)} onChange={(v) => setGeral("nomeMatriz", v)} />
        </div>
      </section>

      <div>
        <section className="loja-panel" aria-labelledby="loja-resp-title">
          <div className="loja-panel-head">
            <span id="loja-resp-title">Responsável</span>
          </div>
          <div className="loja-panel-body loja-grid">
            <Field
              label="Nome"
              value={r.nome}
              onChange={(v) => onChange({ ...value, responsavel: { ...r, nome: v } })}
            />
            <Field
              label="Telefone"
              value={r.telefone}
              onChange={(v) => onChange({ ...value, responsavel: { ...r, telefone: v } })}
            />
          </div>
        </section>

        <section className="loja-panel" aria-labelledby="loja-prop-title">
          <div className="loja-panel-head">
            <span id="loja-prop-title">Proprietário</span>
          </div>
          <div className="loja-panel-body loja-grid">
            <Field
              label="Nome"
              value={p.nome}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, nome: v } })}
            />
            <Field
              label="CPF"
              value={p.cpf}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, cpf: v } })}
            />
            <Field
              label="RG"
              value={p.rg}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, rg: v } })}
            />
            <Field
              label="Nascimento"
              value={p.nascimento}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, nascimento: v } })}
            />
            <Field
              label="E-mail"
              value={p.email}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, email: v } })}
            />
            <Field
              label="Telefone"
              value={p.telefone}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, telefone: v } })}
            />
            <Field
              label="Celular"
              value={p.celular}
              onChange={(v) => onChange({ ...value, proprietario: { ...p, celular: v } })}
            />
          </div>
        </section>

        <section className="loja-panel" aria-labelledby="loja-cnpj-title">
          <div className="loja-panel-head">
            <span id="loja-cnpj-title">Trocas de CNPJ</span>
          </div>
          <div className="loja-panel-body">
            <div className="pdv-cad-table-wrap">
              <table className="pdv-cad-table">
                <thead>
                  <tr>
                    <th className="pdv-col-texto">Data alteração</th>
                    <th className="pdv-col-num">CNPJ antigo</th>
                    <th className="pdv-col-texto">Descrição</th>
                  </tr>
                </thead>
                <tbody>
                  {value.trocasCnpj.length === 0 ? (
                    <tr>
                      <td className="pdv-cad-vazio" colSpan={3}>Nenhuma troca de CNPJ.</td>
                    </tr>
                  ) : (
                    value.trocasCnpj.map((row: CnpjSwap, index) => (
                      <tr key={`${row.dataAlteracao}-${index}`}>
                        <td className="pdv-col-texto">{row.dataAlteracao}</td>
                        <td className="pdv-col-num">{row.cnpjAntigo}</td>
                        <td className="pdv-col-texto">{row.descricao}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

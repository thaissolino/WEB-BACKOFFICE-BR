import { useState } from "react"
import { Ban } from "lucide-react"
import { type AvaliacaoConfig } from "./upgrade/calculo"
import { lerConfig, lerPrecos, restaurarConfig, salvarConfig, salvarPrecos } from "./upgrade/guardar"

export default function PrecosUpgrade() {
  const [lista, setLista] = useState(() => lerPrecos())
  const [config, setConfig] = useState<AvaliacaoConfig>(() => lerConfig())
  const [aviso, setAviso] = useState("")

  function salvar() {
    salvarPrecos(lista.filter((item) => item.nome.trim()))
    salvarConfig(config)
    setAviso("Preços e regras salvos neste computador.")
  }

  return (
    <div className="pdv-up pdv-precos pdv-cad-page pdv-cli-page pdv-padrao-lista">
      <section className="pdv-bi-card">
        <h2>Preços de troca</h2>
        <p className="pdv-bi-nota">O valor base é o aparelho 100% conservado. A calculadora desconta tela, bateria e o restante em cima disso.</p>
        <div className="pdv-cad-actions">
          <button type="button" className="pdv-cad-btn" onClick={() => setLista((atual) => [...atual, { nome: "", precoBase: 0 }])}>Adicionar modelo</button>
        </div>
        <div className="pdv-cad-table-wrap">
          <table className="pdv-cad-table">
            <thead>
              <tr>
                <th className="pdv-col-texto">Modelo</th>
                <th className="pdv-col-num">Preço</th>
                <th className="pdv-col-num">Remover</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item, indice) => (
                <tr key={`${item.nome}-${indice}`}>
                  <td className="pdv-col-texto">
                    <input
                      value={item.nome}
                      aria-label="Modelo"
                      onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, nome: event.target.value } : linha))}
                    />
                  </td>
                  <td className="pdv-col-num">
                    <input
                      value={item.precoBase || ""}
                      inputMode="decimal"
                      aria-label="Preço"
                      onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, precoBase: Number(event.target.value) || 0 } : linha))}
                    />
                  </td>
                  <td className="pdv-col-num">
                    <button type="button" className="pdv-prod-off" aria-label="Remover" onClick={() => setLista((atual) => atual.filter((_, i) => i !== indice))}>
                      <Ban size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="pdv-bi-card">
        <h2>Regras da avaliação</h2>
        <div className="pdv-up-regras">
          <Regra rotulo="Bônus com caixa" valor={config.bonusAcessorios} onChange={(valor) => setConfig({ ...config, bonusAcessorios: valor })} />
          <Regra rotulo="Desconto máximo" valor={config.descontoMaximo} onChange={(valor) => setConfig({ ...config, descontoMaximo: valor })} />
          <Regra rotulo="Margem de negociação" valor={config.margemNegociacao} onChange={(valor) => setConfig({ ...config, margemNegociacao: valor })} />
        </div>
        <div className="pdv-cad-actions">
          <button type="button" className="pdv-cad-btn" onClick={() => { setConfig(restaurarConfig()); setAviso("Regras voltaram ao padrão. Salve para guardar.") }}>Restaurar padrão</button>
          <button type="button" className="pdv-up-seguir" onClick={salvar}>Salvar</button>
        </div>
        {aviso ? <p className="pdv-bi-nota">{aviso}</p> : null}
      </section>
    </div>
  )
}

function Regra({ rotulo, valor, onChange }: { rotulo: string; valor: number; onChange: (valor: number) => void }) {
  const pct = Math.round(valor * 1000) / 10
  return (
    <label>
      {rotulo}
      <span>
        <input value={pct} inputMode="decimal" onChange={(event) => onChange((Number(event.target.value) || 0) / 100)} />
        <b>%</b>
      </span>
    </label>
  )
}

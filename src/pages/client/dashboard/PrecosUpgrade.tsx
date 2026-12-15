import { useState } from "react"
import { brl, type AvaliacaoConfig } from "./upgrade/calculo"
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
    <div className="pdv-up">
      <section className="pdv-bi-card">
        <h2>Preços de troca</h2>
        <p className="pdv-bi-nota">O valor base é o aparelho 100% conservado. A calculadora desconta tela, bateria e o restante em cima disso.</p>
        {lista.map((item, indice) => (
          <div className="pdv-up-preco" key={`${item.nome}-${indice}`}>
            <input value={item.nome} onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, nome: event.target.value } : linha))} />
            <label>
              R$
              <input value={item.precoBase || ""} inputMode="decimal" onChange={(event) => setLista((atual) => atual.map((linha, i) => i === indice ? { ...linha, precoBase: Number(event.target.value) || 0 } : linha))} />
            </label>
            <button type="button" onClick={() => setLista((atual) => atual.filter((_, i) => i !== indice))} aria-label="Remover">×</button>
          </div>
        ))}
        <button type="button" className="pdv-up-add" onClick={() => setLista((atual) => [...atual, { nome: "", precoBase: 0 }])}>Adicionar modelo</button>
      </section>

      <section className="pdv-bi-card">
        <h2>Regras da avaliação</h2>
        <div className="pdv-up-regras">
          <Regra rotulo="Bônus com caixa" valor={config.bonusAcessorios} onChange={(valor) => setConfig({ ...config, bonusAcessorios: valor })} />
          <Regra rotulo="Desconto máximo" valor={config.descontoMaximo} onChange={(valor) => setConfig({ ...config, descontoMaximo: valor })} />
          <Regra rotulo="Margem de negociação" valor={config.margemNegociacao} onChange={(valor) => setConfig({ ...config, margemNegociacao: valor })} />
          <Regra rotulo="Android sem caixa" valor={config.descontoSemCaixaAndroid} onChange={(valor) => setConfig({ ...config, descontoSemCaixaAndroid: valor })} />
          <Regra rotulo="Desconto inicial do Android" valor={config.descontoInicialAndroid} onChange={(valor) => setConfig({ ...config, descontoInicialAndroid: valor })} />
        </div>
        {config.categoriasAndroid.map((item, indice) => (
          <div className="pdv-up-preco" key={item.chave}>
            <input value={item.nome} onChange={(event) => setConfig({ ...config, categoriasAndroid: config.categoriasAndroid.map((linha, i) => i === indice ? { ...linha, nome: event.target.value } : linha) })} />
            <label>
              Teto
              <input value={item.teto || ""} inputMode="decimal" onChange={(event) => setConfig({ ...config, categoriasAndroid: config.categoriasAndroid.map((linha, i) => i === indice ? { ...linha, teto: Number(event.target.value) || 0 } : linha) })} />
            </label>
            <span>{brl(item.teto)}</span>
          </div>
        ))}
        <div className="pdv-up-acoes">
          <button type="button" onClick={() => { setConfig(restaurarConfig()); setAviso("Regras voltaram ao padrão. Salve para guardar.") }}>Restaurar padrão</button>
          <button type="button" className="pdv-up-seguir" onClick={salvar}>Salvar</button>
        </div>
        {aviso ? <p className="pdv-bi-nota">{aviso}</p> : null}
        <p className="pdv-bi-nota">Exemplo de impacto: em {brl(1000)}, um desconto de tela trincada (−30%) tira {brl(300)}.</p>
      </section>
    </div>
  )
}

function Regra({ rotulo, valor, onChange }: { rotulo: string; valor: number; onChange: (valor: number) => void }) {
  const pct = Math.round(valor * 1000) / 10
  return (
    <label>
      {rotulo}
      <input value={pct} inputMode="decimal" onChange={(event) => onChange((Number(event.target.value) || 0) / 100)} />
      <span>%</span>
    </label>
  )
}

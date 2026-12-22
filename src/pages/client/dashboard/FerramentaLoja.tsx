import { Navigate, useNavigate, useParams } from "react-router-dom"
import CalculadoraTaxas from "./CalculadoraTaxas"
import CalculadoraUpgrade from "./CalculadoraUpgrade"
import HomeConsultaImei from "./HomeConsultaImei"
import PrecosUpgrade from "./PrecosUpgrade"

const TITULO: Record<string, string> = {
  imei: "Consulta de IMEI",
  upgrade: "Calculadora de upgrade",
  precos: "Preços do upgrade",
  taxas: "Calculadora de cartão",
}

export default function FerramentaLoja() {
  const { id } = useParams()
  const navigate = useNavigate()
  if (id === "vendas") return <Navigate to="/client/movimentacoes/vendas/pdv" replace />
  if (id !== "imei" && id !== "upgrade" && id !== "precos" && id !== "taxas") return <Navigate to="/client/dashboard" replace />

  return (
    <section className="pdv-ferramenta-page" aria-labelledby="pdv-ferramenta-titulo">
      <button className="pdv-ferramenta-voltar" type="button" onClick={() => navigate("/client/dashboard")}>
        Voltar ao painel
      </button>
      <p className="pdv-home-shortcuts-title">Ferramentas</p>
      <h1 id="pdv-ferramenta-titulo">{TITULO[id]}</h1>
      {id === "imei" ? <HomeConsultaImei /> : id === "upgrade" ? <CalculadoraUpgrade /> : id === "taxas" ? <CalculadoraTaxas /> : <PrecosUpgrade />}
    </section>
  )
}

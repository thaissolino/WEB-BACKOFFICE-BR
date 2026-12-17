import { useNavigate } from "react-router-dom";
import { ArrowLeftRight, LineChart, SlidersHorizontal } from "lucide-react";

export const FERRAMENTAS_LOJA = [
  {
    id: "upgrade",
    titulo: "Calculadora de upgrade",
    texto: "Avalia o usado e calcula a troca.",
    icon: <ArrowLeftRight size={22} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "precos",
    titulo: "Preços do upgrade",
    texto: "Tabela e regras da avaliação.",
    icon: <SlidersHorizontal size={22} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "vendas",
    titulo: "Painel de vendas",
    texto: "Vendas, metas e lucro da loja.",
    icon: <LineChart size={22} strokeWidth={1.75} aria-hidden="true" />,
  },
] as const;

export default function HomeFerramentas() {
  const navigate = useNavigate();

  return (
    <aside className="pdv-home-ferramentas" aria-label="Ferramentas da loja">
      <p className="pdv-home-shortcuts-title">Ferramentas</p>
      <div className="pdv-home-ferramentas-grid">
        {FERRAMENTAS_LOJA.map((item) => (
          <button
            key={item.id}
            type="button"
            className="pdv-home-shortcut pdv-home-ferramenta"
            onClick={() => navigate(`/client/ferramentas/${item.id}`)}
          >
            <span className="pdv-home-shortcut-ico" aria-hidden="true">
              {item.icon}
            </span>
            <span className="pdv-home-shortcut-label">{item.titulo}</span>
            <span className="pdv-home-shortcut-copy">{item.texto}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}

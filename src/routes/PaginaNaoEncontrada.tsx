import { Link } from "react-router-dom";

// 404 honesto e fluido: cabe no celular e no computador, sem corte lateral.
export default function PaginaNaoEncontrada({
  voltarPara,
  rotuloVoltar = "Voltar para o início",
}: {
  voltarPara: string;
  rotuloVoltar?: string;
}) {
  return (
    <main
      style={{
        boxSizing: "border-box",
        width: "100%",
        maxWidth: 560,
        margin: "0 auto",
        padding: "48px 20px",
        textAlign: "center",
      }}
    >
      <p style={{ fontSize: 44, fontWeight: 800, margin: "0 0 8px" }}>404</p>
      <h1 style={{ fontSize: 22, margin: "0 0 10px" }}>Página não encontrada</h1>
      <p style={{ margin: "0 0 24px", lineHeight: 1.5, opacity: 0.8 }}>
        O endereço acessado não existe ou foi movido. Confira o link e tente
        de novo.
      </p>
      <Link
        to={voltarPara}
        style={{
          display: "inline-block",
          boxSizing: "border-box",
          maxWidth: "100%",
          padding: "12px 22px",
          borderRadius: 10,
          background: "#1a1511",
          color: "#fff",
          fontWeight: 700,
          textDecoration: "none",
        }}
      >
        {rotuloVoltar}
      </Link>
    </main>
  );
}

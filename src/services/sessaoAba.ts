// Sessão por aba: cada aba/janela guarda seu próprio token e usuário em
// sessionStorage. Abrir outra aba e entrar com outro lojista/operador não
// derruba nem troca a conta das abas já abertas (localStorage era um só
// para o navegador inteiro). O localStorage fica só como semente da
// última conta, para uma aba nova já abrir logada nela; quem manda é a
// cópia da aba.

function escopo(chave: string) {
  return chave.split(":")[0] || chave;
}

function chaveAba(chave: string) {
  return `@aba:${chave}`;
}

function chaveSaida(chave: string) {
  return `@aba:saiu:${escopo(chave)}`;
}

export function sessaoGet(chave: string): string | null {
  try {
    const daAba = sessionStorage.getItem(chaveAba(chave));
    if (daAba !== null) return daAba;
    // Saiu nesta aba: não ressuscita a conta-semente do localStorage.
    if (sessionStorage.getItem(chaveSaida(chave))) return null;
    const semente = localStorage.getItem(chave);
    if (semente !== null) sessionStorage.setItem(chaveAba(chave), semente);
    return semente;
  } catch {
    try {
      return localStorage.getItem(chave);
    } catch {
      return null;
    }
  }
}

export function sessaoSet(chave: string, valor: string) {
  try {
    sessionStorage.removeItem(chaveSaida(chave));
    sessionStorage.setItem(chaveAba(chave), valor);
  } catch { /* segue só com a semente */ }
  try {
    // Última conta usada vira semente para aba nova abrir nela.
    localStorage.setItem(chave, valor);
  } catch { /* aba já tem a cópia dela */ }
}

export function sessaoRemove(chave: string) {
  let atual: string | null = null;
  try {
    atual = sessionStorage.getItem(chaveAba(chave));
    sessionStorage.removeItem(chaveAba(chave));
    sessionStorage.setItem(chaveSaida(chave), "1");
  } catch { /* sem sessionStorage, cai para a semente abaixo */ }
  try {
    // Só apaga a semente se ela for desta mesma conta: sair numa aba não
    // desloga as outras, e aba nova não ressuscita quem saiu.
    if (atual !== null && localStorage.getItem(chave) === atual) {
      localStorage.removeItem(chave);
    }
  } catch { /* outras abas mantêm a sessão delas */ }
}

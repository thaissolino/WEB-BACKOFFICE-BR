# Deploy — WEB-BACKOFFICE-BR (front GestorVix)

Atualizado em 20/12/2026 (versão única: local × GitHub × servidor).

## Fonte única da verdade

- **GitHub, branch `edson-indev`, é a fonte única do front.** PC, Cursor e
  VPS são cópias de trabalho/publicação, nunca fonte paralela.
- A sincronização VPS/PC/GitHub foi concluída na noite de 19/12/2026.
  Depois disso, os deploys pelo GitHub publicam só o `dist` compilado:
  **o fonte que ficou na VPS está atrasado em relação à `edson-indev`**.
  Publicar pelo atualizador da VPS/Cursor a partir desse fonte velho
  regride tudo o que entrou pelo GitHub desde a sincronização.
- Regra: qualquer alteração feita fora do GitHub (Cursor/PC/VPS) só está
  pronta depois de commit + push na `edson-indev` no mesmo dia. Sem push,
  a próxima publicação pelo GitHub apaga a alteração — e vice-versa.
- Conferência da versão no ar: abrir
  `https://backoffice.vilablackrabbit.com.br/version.json` e comparar
  `branch`/`commit` com o head da `edson-indev` no GitHub. Divergiu =
  produção não é a branch oficial; republicar pela `edson-indev` antes de
  qualquer outra correção. (O marcador entra no build a partir de
  20/12/2026; antes do primeiro deploy com ele, a URL pode não existir.)
- Conferido em 20/12/2026: na `edson-indev` só existe
  `.github/workflows/deploy.yml`; o mirror `sync-to-personal.yml` continua
  existindo na branch padrão (`main`), então o desligamento no repo
  inteiro (abaixo) segue pendente.

## Branch oficial de publicação

- **`edson-indev` é a única branch que deve publicar em produção.**
- Hoje o workflow atual (`.github/workflows/deploy.yml`) ainda dispara em
  push para `main`/`mauro-indev` e aceita `workflow_dispatch` de qualquer
  branch. **Não dar push em `main`/`mauro-indev` nem rodar o dispatch a
  partir de outra branch** — isso publica código velho/divergente por cima
  da produção.
- Para publicar: commit/push em `edson-indev` e rodar manualmente
  **Actions → "Deploy Backoffice VPS" → Run workflow** com a branch
  `edson-indev` selecionada (o push sozinho ainda não dispara o deploy).

## Bloqueio conhecido: workflow não editável pela integração

A integração do Muse (GitHub App) recebe **403** ao criar/alterar arquivos
em `.github/workflows/` ("refusing to allow a GitHub App to create or update
workflow ... without `workflows` permission"). Excluir foi permitido (o
mirror `sync-to-personal.yml` foi removido desta branch), mas editar/criar
não. Por isso o workflow corrigido está pronto em
[`docs/DEPLOY-WORKFLOW-PROPOSTO.yml`](docs/DEPLOY-WORKFLOW-PROPOSTO.yml) e
precisa ser aplicado por uma pessoa com acesso ao repo:

1. No GitHub, abrir o repo na branch **`edson-indev`**.
2. Abrir `.github/workflows/deploy.yml` → editar (lápis) → apagar tudo e
   colar o conteúdo de `docs/DEPLOY-WORKFLOW-PROPOSTO.yml` → commit direto
   na `edson-indev` (mensagem sugerida:
   `ci: deploy só da edson-indev, com concurrency, validação, rollback e .env via secret`).
3. Criar o **secret** `DOTENV_FILE`: Settings → Secrets and variables →
   Actions → aba **Secrets** → New repository secret, com o mesmo conteúdo
   da variável `DOTENV_FILE` atual. Depois que um deploy passar usando o
   secret, **apagar a variável** `DOTENV_FILE` (aba Variables). Variável não
   é mascarada nos logs; secret é. O workflow proposto aceita os dois
   durante a transição, então não há janela de quebra.
4. Conferir o primeiro deploy após a troca (Actions → log do run) e abrir o
   backoffice em produção.

O workflow proposto traz: push só em `edson-indev`, `workflow_dispatch` de
outra branch ignorado, `concurrency` (um deploy por vez), `.env` via secret,
falha antes do build se faltar a URL da API (ou se for localhost), `tsc`
não bloqueante (virar trava quando os erros pré-existentes zerarem),
validação do artefato, extração em `dist.new` com troca só após validar,
`dist.prev` guardado, health-check com rollback automático e `serve`
fixado na major 14.

## Trava já ativa no código

Mesmo sem o workflow novo, o `vite.config.ts` **falha o build de produção**
se `REACT_APP_API_URL`/`VITE_API_URL` estiver ausente ou apontar para
localhost. Antes ele publicava um front apontando para `localhost:3333`.

## Mirror para conta pessoal (desligado nesta branch)

`sync-to-personal.yml` foi removido da `edson-indev` em 19/12/2026: push
nesta branch não espelha mais o código. **Resíduo:** o arquivo ainda existe
nas outras branches (`main`, `dev` etc.); push nelas ainda dispara o mirror
de todas as branches. Para desligar de vez, uma pessoa com acesso deve, no
GitHub: **Actions → "Sync Mirror Repository" → menu `...` → Disable
workflow** (vale para o repo inteiro) e depois apagar o arquivo das outras
branches sem dar push de código nelas. Também vale revogar/rotacionar o
secret `MIRROR_TOKEN` se o mirror não for mais usado.

## Rollback manual

- **Hoje (workflow atual):** não há cópia da versão anterior na VPS. Voltar
  = reverter o commit ruim na `edson-indev` (`git revert <sha>`) e rodar o
  deploy de novo pelo dispatch.
- **Após aplicar o workflow proposto:** a versão anterior fica em
  `/root/backoffice-black-rabbit/dist.prev` na VPS. Rollback manual:
  trocar `dist` por `dist.prev` e reiniciar o PM2 `backoffice-front`
  (`pm2 restart backoffice-front`). O health-check já faz isso sozinho se a
  versão nova não responder.

## Regras

- `dist/` não é versionado (está no `.gitignore`); o deploy rebuilda.
- Nunca commitar `.env`, chaves ou certificados (`.gitignore` cobre
  `*.pem`, `*.key`, `*.p12`, `*.crt`, `*.csr`).
- Um deploy por vez; não rodar dois dispatches em paralelo.

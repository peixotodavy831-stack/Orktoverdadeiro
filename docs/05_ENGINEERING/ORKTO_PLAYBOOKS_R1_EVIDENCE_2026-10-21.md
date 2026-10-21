# Playbooks R1 — evidência de implementação (21/10/2026)

Branch de entrega: `feat/orkto-playbooks-r1` (worktree `Orktoverdeiro-playbooks`, partindo de `feat/orkto-radar-2027` @ `2cd2844`). PR #2 e todo radar integrado preservados; nenhum merge em produção; `READY_FOR_PRODUCTION_CANDIDATE` inalterado.

## Escopo entregue (incremento 1 de ORKTO_PLAYBOOKS_2027_ARCHITECTURE.md §5)

Validador + prévia **sem efeitos** do primeiro Playbook (recuperação de propostas). Execução real de recuperação continua exclusivamente nos caminhos já homologados (cadência + aprovação WIA + `orkto_wia_decide_command`). Nesta rodada não há: UI, migration, agendamento, envio, cobrança.

Arquivos novos/alterados:
- `backend/orkto-core/playbooks.ts` — definição declarativa R1 (`proposal_recovery`), validador estrito (kinds allowlisted, sem eval/SQL/URLs livres, limites de tamanho, exatamente um `finalize` no fim, `external_effects` vazio obrigatório no R1), digest SHA-256 sobre JSON canônico (chaves ordenadas) e `buildPlaybookPreview`.
- `backend/operational-routes.ts` — rota de leitura `GET /api/playbooks/:key/preview`: membership ativa obrigatória, 404 para chave desconhecida, gate truthfully por `orkto_feature_configs` (`active` | `inactive` | `off_by_default`), `Cache-Control: private, no-store`, somente SELECT.
- `tests/playbooks.test.ts` — 8 testes: validador (rejeições explícitas), digest determinístico (64 hex; muda com conteúdo), invariantes da definição (aprovação precede tarefa interna; campos estruturados booleano+texto; 3 estados de resolução), prévia honesta (`execution_status: not_available_in_r1`) e rota (somente `select:*`, estado imutável, 403/401/404, gate em 4 estados, membership member permitida sem elevação).
- `docs/05_ENGINEERING/ORKTO_PLAYBOOKS_REA_RESEARCH.md` — pesquisa de referência (Salesforce Flow/Aprovações/Orquestração e Intercom Fin Procedures) com separação comportamento observado / docs consultados / hipóteses / implicações (45 fontes oficiais, acesso 2026-10-21).
- `docs/05_ENGINEERING/evidence/rea-dist-analysis-2026-10-21.json` — extrato de evidência REA da análise estática do diretório `dist/`.

## Validação executada

| Verificação | Resultado |
| --- | --- |
| `npx tsx --test tests/playbooks.test.ts` | 8/8 PASS |
| `npm run lint` (`tsc --noEmit`) | exit 0 |
| `npm run test:all` (runner isolado, todos os arquivos) | 422/422 PASS, exit 0 (agregação dos blocos `# tests`/`# pass`/`# fail` por processo) |
| `npm run build` (vite + render-public-url + esbuild) | exit 0 com `PUBLIC_SITE_URL=https://localhost` (placeholder local; sem `PUBLIC_SITE_URL` o build falha por design `PUBLIC_SITE_URL_REQUIRED` — gate pré-existente, inalterado) |

Nota de baseline: a suíte deste branch inclui o Radar R1 e testes de UI adicionais, então o total difere do baseline de outra branch; a comparação relevante é: nenhum teste falhou antes ou depois da mudança nesta rodada.

## Pontos de decisão tomados

1. **R1 = prévia, execução via caminhos existentes**: a rota nunca inicia execução; `execution_available: false` sempre. As decisões de aprovação humana continuam pelo fluxo já existente (WIA/approval tasks); nada foi inventado ou prometido aqui.
2. **Definição versionada como código**: `PROPOSAL_RECOVERY_DEF` validada no boot (`getPlaybookDefinition` falha rápido e exploditaria em load se inválida). Digest muda em qualquer alteração — pré-requisito mínimo do §3 (runs fixando digest) quando o executor existir.
3. **Sem migration**: R1 não cria tabelas. `orkto_playbook_runs` etc permanecem pendência futura com decisão de `lease`/`fencing` (§3/§4 do doc de arquitetura).
4. **UI fora do recorte**: sem tela nova. A prévia é servível por API; visual e "Quando usar este Playbook" entram no incremento seguinte, nunca prometendo execução.

## Limitações e riscos honestos

- A prévia não "simula" dados de empresa — é estática (por design no R1; incluir dados reais na prévia é opt-in explícito futuro).
- `vendor-react` do bundle do browser esgotou heap no worker estático do REA e ficou **explicitamente não analisado** — registrado como indisponibilidade factível na evidência, não como ausência de risco.
- A diferença `source_action_id` (FakePostgrest vs migration) mapeada em 20/10 permanece aberta e fora do escopo.
- Nenhum scan de segredos foi executado nesta rodada (nenhum segredo nos arquivos adicionados; nenhum credential/token introduzido).
- Pesquisa REA não avança nada sobre pós-aprovação bancária/meta: aprovar tarefa interna não comprova envio externo (critério 6 do §6 da arquitetura).

## Critérios de aceitação (arquitetura §6) — cobertura R1

- (1) isolateamento cross-tenant: coberto por testes (403/foreign; request-bound DB).
- (4) injeção: nenhuma entrada de IA toca validador; kinds allowlisted; sem eval.
- (6) UI veraz: sem UI; API nunca diz "success"/"sent".
- (5/8) capacidade off-by-default server; gate refletido truthful, mas prévisível sem escrita.
- (2/3/7) exigem executor durável, lease/fencing e concorrência — fora do recorte desta rodada, pendências explícitas do §3/§4 da arquitetura.

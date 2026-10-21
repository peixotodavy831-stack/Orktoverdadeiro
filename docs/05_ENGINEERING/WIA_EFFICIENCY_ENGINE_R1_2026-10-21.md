# WIA Efficiency Engine — R1 (2026-10-21)

Status da entrega: **consultivo e somente leitura por design**. Nada neste slice executa
inferência, reserva Pulso ou altera franquias. `READY_FOR_PRODUCTION_CANDIDATE` permanece NO.

## Escopo R1 implementado

| Item | Estado | Evidência |
| --- | --- | --- |
| Planejador de camadas (Níveis 1→2→3) puro e testado | IMPLEMENTADO | `backend/wiaos/efficiency.ts` (`planExecution`) |
| Nível 1: rotas T0 determinísticas de custo zero reutilizadas do Edge (`routeT0Request`) | IMPLEMENTADO | reúso de `_shared/wia-t0.ts` (mesma matemática da WIA de produção) |
| Classificação de tarefa reutilizada (`classifyWiaTask` → fast/standard/deep) | IMPLEMENTADO | reúso de `backend/wiaos/model-registry.ts` |
| Política versionada de classe Pulso: fast→`simple`, standard→`normal`, deep→`complex` | IMPLEMENTADO | `PULSO_CLASS_POLICY_VERSION = 1`, matriz `PULSO_CLASS_FOR_TASK` |
| Verificação de modelo autorizado — provedores `future-opt-in` (deepseek/openrouter) exigem opt-in aprovado, mesmo com credencial presente | IMPLEMENTADO | check `model_authorized` bloqueado com motivo `opt-in` |
| Estimativa de custo com tarifa **aprovada vigente** (arredondamento do Cost Governor) | IMPLEMENTADO | `estimatePlanCost` reúsa `estimateModelCost` de `_shared/cost-governor.ts` |
| Heurística de tokens documentada e honesta (provenance `heuristic`) | IMPLEMENTADO | `heuristicTokens` (ceil(len/4); teto de saída por classe) |
| Limites de escalada: 1 subida por mensagem, ≤2 retentativas, teto 4.000 milli-Pulso ref. | IMPLEMENTADO | `ESCALATION_POLICY` |
| Métricas read-only por workspace sem dados pessoais | IMPLEMENTADO | `GET /api/wia-efficiency/metrics` + `aggregateEfficiencyUsage` |
| Rota de prévia do plano sem executar nada | IMPLEMENTADO | `GET /api/wia-efficiency/plan` |
| Cobertura de custos zero declarada (T0 não aparece no ledger e não é inferido) | IMPLEMENTADO | `coverage.deterministic_operations_recorded: false` |
| Testes (14 novos: motor + rotas + isolamento + validação) | IMPLEMENTADO | `tests/wia-efficiency.test.ts` (14/14; suíte completa íntegra; lint/build exit 0) |

## Decisões que bloqueiam R1 (lista honesta do que NÃO foi feito)

| Item | Estado | Motivo técnico/comercial | Caminho |
| --- | --- | --- | --- |
| Alterar a reserva do Edge de `p_class:'normal'` fixo para a classe planejada | PARCIAL (fora do R1) | Mudança nos limites comerciais de fração; risco de regressão `class_rate_not_approved` quando a política do workspace não aprovar a classe; `request_key` dedupe complica repitações | R2 com decisão do dono das franquias |
| Criar registro de ledger T0 (custo zero) para cobertura completa das métricas | AUSENTE | Ledger atual registra só o caminho de modelo; gravar T0 exige migration ou RPC aprovada | R2 (coluna/modo `deterministic` no ledger) |
| Reaper de reservas `reserved` órfãs | AUSENTE | Reservas sem expiração continuam contando no saldo publicado | R2 (job com janela de validade) |
| Tarifas escritas por admin | BLOQUEADO | `orkto_model_tariffs` tem RLS **sem policy de escrita** (`billing-staging-2026-10-16.json:101`); `assert_security_contract.sql` proíbe writes nessas tabelas | exige política de escrita aprovada (_workflow administrativo) |
| Agregados de custo em views materializadas | AUSENTE | Agregação é in-memory (leitura escopada limitada a 5.000 linhas) — honesta, mas não escala para milhares de workspaces | R3 |
| Política de `light` (entre simple e normal) | AUSENTE | Nenhum caso homologado seleciona `light` automaticamente; classe existente fica inativa na política R1 | decisão futura |
| Simulador de franquias (hipótese 1 token = 2 Pulsos; COGS alvo 10–15%) | AUSENTE | Simular é seguro; aplicar é alteração comercial — portanto estudo em isolado | §8 → R2 |
| Painel de eficiência (UI) | AUSENTE | As métricas já ficam expostas via API read-only; UI é fatia separada | §9 → R4 |
| Benchmark comparativo real (deepseek vs gemini vs openrouter) | AUSENTE | Existe `scripts/wia-model-benchmark.ts` (sintético), mas mocks/sintéticos não provam qualidade de raciocínio real | §10 → R3 (re-execução sob plano aprovado) |
| Cache de semelhança de prompt | AUSENTE | Avaliação documentada em R1, aplicação dependeria de backend giniário adicional (não criado) | §11 → estudo futuro |

## Restrições respeitadas (verbatim da missão)

- 5 planos preservados: Start 79,90 / Pro 149,90 / Business 299,90 / Scale 599,90 / Enterprise sob consulta.
- Nenhuma fração/preço/franquia alterada; `1 token = 2 Pulsos` permanece hipótese de estudo em simulador R2.
- Reserva corporativa de 40% e migração existente complemente intocadas — nenhum migration novo.
- Nenhuma inferência paga ativa. Toda a rota de inferência continua pendente de aprovação homologada.
- Estimativas de custo usam apenas a tarifa APROVADA vigente (`orkto_model_tariffs`); sem tarifa
  aprovada a estimativa volta `valid: false` em vez de inventar número.

## Como verificar

```bash
npx tsx --test tests/wia-efficiency.test.ts    # 14/14
npm run lint                                   # tsc --noEmit, exit 0
npm run test:all                               # suíte completa, exit 0
PUBLIC_SITE_URL=https://localhost npm run build # exit 0 (gate pré-existente de site público)
```

- Fonte única do custo: `estimateModelCost` (arredondamento para cima; erros `TARIFF_INVALID`/`USAGE_INVALID`/`COST_OVERFLOW` propagam).
- Rotas: autenticadas, membership ativa obrigatória, workspace externo (header de outro workspace) → 403, apenas SELECT no banco.

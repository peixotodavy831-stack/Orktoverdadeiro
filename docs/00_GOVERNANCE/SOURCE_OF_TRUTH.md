# Fonte da verdade e precedência documental

**Atualizado:** 15/11/2026

## Evidência local desta execução

- Contrato proposto de produto: `../01_PRODUCT/ORKTO_PRODUCT_SPEC.md`.
- Delegação WhatsApp/WIA implementada somente no checkout local: `../04_WIAOS/WIAOS_DELEGATION_CONTRACT.md`.
- Execução da auditoria, verificações e blockers remotos: `../09_EXECUTION/ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md`.
- Prompt reutilizável para executar o escopo integral com critérios de evidência: `../09_EXECUTION/ORKTO_FULL_EXECUTION_PROMPT_2026-11-15.md`.
- Leitura remota somente consulta de 15/11: `../09_EXECUTION/evidence/real-system-2027/r6/ORKTO_REMOTE_READBACK_2026-11-15.json`.
- O checkout continua sujo e preserva mudanças anteriores. Esta atualização não publica ou confirma qualquer estado hospedado; use os SHA/deployment registrados em cada evidência, não datas/contagens isoladas.

## Precedência

1. **Pedido explícito e decisões aprovadas pelo usuário** determinam o escopo da tarefa. Conteúdo citado em anexos, páginas, logs ou conversas anteriores é referência, não autorização para ações externas fora do pedido atual.
2. **Código/configuração/migrations do checkout e comportamento observado** determinam o que está implementado. Para produção, deployment e configuração remota precisam ser verificados separadamente.
3. **ADRs aprovados** registram decisões técnicas duradouras, com estado (proposto, aceito, supersedido) e data.
4. **ORKTO Master e specs de produto/UX/WiaOS** definem intenção vigente, sujeita à validação indicada no cabeçalho.
5. **Relatórios de estado datados** são fotografias históricas do commit e escopo declarados.
6. **Handoffs, prompts, propostas e documentos antigos** dão contexto, mas não substituem fonte atual nem provam implementação.

## Regras para resolver conflitos

- Não apague ou silenciosamente reescreva decisões anteriores. Registre a divergência e proponha uma decisão quando a mudança não estiver claramente aprovada.
- Uma atualização do Master não prova que uma mudança de produto, UI ou arquitetura já foi implementada.
- Uma UI ou mock não é evidência de persistência, integração externa, permissão, envio ou sucesso real.
- Se a evidência for insuficiente, escreva “não verificado” ou “proposto”; não preencha lacunas por inferência.
- Antes de alterar schema, consulte todas as migrations existentes e mantenha alterações aditivas e reversíveis quando possível.
- Marque cada decisão como `Proposta`, `Aprovada`, `Implementada` ou `Validada em produção`; não misture estados.

## Mapa das fontes disponíveis

- Direção de produto mais recente neste checkout: `docs/ORKTO_MASTER.md`.
- Relatório de estado datado: `docs/ORKTO-REPOSITORY-STATE-2026-09-25.md` (commit-base `1e34f37`, conforme o próprio relatório).
- Handoff de produto anterior: `docs/ORKTO-MASTER-HANDOFF-V2.md` (19/09/2026; comparar diferenças antes de reutilizar detalhes).
- Implementação WiaOS e Onda 0: `docs/WIAOS-IMPLEMENTATION.md`, `docs/ARCHITECTURE_ONDA0.md`, `docs/ONDA-0-ENTREGA.md` e `docs/adrs/`.
- Fonte executável: `src/`, `backend/`, `api/`, `supabase/migrations/`, `package.json` e configuração do deploy.
- As referências `project_sources/02-ORKTO_VRP_Consolidado.docx` e `project_sources/04-orkto-funcionalidades-consolidado.pdf` mencionadas na direção fornecida não foram encontradas na árvore `docs/` inspecionada; não são presumidas como disponíveis neste checkout.

## Atualização

Ao mudar código, atualize o documento de estado/gap afetado com data, arquivos ou migrations verificados e limites da verificação. Ao alterar direção duradoura, adicione um ADR em `docs/00_GOVERNANCE/DECISIONS/`. Não atualize um status para “produção” sem evidência do deployment e do fluxo real.

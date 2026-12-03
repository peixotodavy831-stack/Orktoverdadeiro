# ORKTO Master

**Versão:** 0.1 · **Data:** 26/09/2026 · **Estado:** direção inicial consolidada; requer validação com produto, repositório e decisões comerciais/jurídicas.

## O que é a ORKTO

A ORKTO é um sistema operacional comercial AI-native que ajuda empresas a transformar conversas e outros sinais comerciais em operação organizada. A plataforma entende contexto, organiza clientes e oportunidades, prepara ações e pode automatizar trabalho repetitivo sob regras configuradas. Não deve ser reduzida a chatbot de WhatsApp, CRM genérico ou gerador de orçamento.

**Hierarquia:** ORKTO = produto; WiaOS = camada de operação/orquestração; WIA = inteligência com a qual a pessoa interage e que também aparece nos fluxos; agentes = especialistas acionados quando úteis; tools = ações permitidas; Memory Fabric = contexto recuperável; banco = fonte de verdade do estado persistido; eventos = sinais auditáveis; Policy Engine = limites; UI = superfície operacional.

**Ciclo de valor:** conversa/sinal → entendimento → contexto → decisão → ação autorizada → acompanhamento → aprendizado verificável.

## Como trabalhar com esta direção

1. Leia `AGENTS.md` quando existir no checkout e `docs/00_GOVERNANCE/SOURCE_OF_TRUTH.md`.
2. Identifique o domínio e abra os documentos correspondentes na tabela abaixo.
3. Confirme no código e nos dados o que existe. Blueprint, tela, mock, teste isolado ou nome de módulo não comprovam, por si só, uma capacidade de produção.
4. Faça primeiro a menor fatia operacional completa, com dados reais, permissão, estados de erro e resultado observável.
5. Atualize documentos de estado quando a implementação mudar. Registre decisões duradouras em `docs/00_GOVERNANCE/DECISIONS/`.

| Domínio | Fonte disponível neste checkout |
| --- | --- |
| Valor, público e escopo inicial | `01_PRODUCT/ORKTO_PRODUCT_SPEC.md`; hipótese e aprendizagem: `09_EXECUTION/ORKTO_GROWTH_MARKETING_2027.md` |
| Interface e marca implementadas | `src/components/LandingPage.tsx`, `src/product/` e `src/index.css`; não há spec visual central versionada neste checkout |
| Site público | `src/components/LandingPage.tsx`, `public/` e `09_EXECUTION/ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md` |
| WIA e delegação | `04_WIAOS/WIAOS_DELEGATION_CONTRACT.md`, `WIAOS-IMPLEMENTATION.md` e `09_EXECUTION/WIA_HARDENING_FINAL_2026-11-13.md` |
| Arquitetura e dados | `ARCHITECTURE_ONDA0.md`, `CONTRATOS_ENTRADA_SAIDA.md`, `adrs/`, `backend/` e `supabase/migrations/` |
| Estado e lacunas reais | `09_EXECUTION/ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md`; evidência histórica: `05_ENGINEERING/ORKTO_CURRENT_STATE.md` |
| Comercial e jurídico | `06_BUSINESS/COMMERCIAL_DECISIONS.md`, `07_LEGAL/LEGAL_READINESS.md` |
| Ordem de execução | `09_EXECUTION/ORKTO_PILOT_01_PROTOCOL.md`, `ORKTO_REAL_SYSTEM_NEXT.md` e relatório de execução datado |

Os documentos são concisos e evoluem com evidência. Não criar arquivos vazios para completar uma árvore idealizada.

## Princípios de produto

- Eliminar trabalho manual preservando controle humano sobre decisões de impacto.
- Mostrar primeiro o que precisa de atenção, depois o estado da operação, depois o que a WIA fez ou preparou.
- Fazer o contexto acompanhar a tela; a pessoa não deve repetir cliente, conversa ou negócio já selecionado.
- Manter separados Cliente, Conversa, Negócio, Proposta/Orçamento, Pedido, Pagamento e Tarefa.
- Distinguir UI pronta de funcionalidade pronta, sugestão de execução, demo de produção e roadmap de compromisso.
- Tratar privacidade, isolamento por empresa, auditabilidade, confiabilidade e custo previsível como parte do produto.
- Construir uma fatia útil e verificável antes de ampliar a visão futura.
- Não usar LLM quando regra determinística, consulta ou cálculo confiável resolver melhor.

## Experiência e preferência do usuário

O aplicativo deve ser minimalista, claro, operacional, responsivo e acessível, sem virar um painel genérico de IA. A WIA é uma superfície de contato e uma inteligência contextual distribuída pelos fluxos; não deve dominar a interface com mascote ou decoração futurista.

Preferência de experiência registrada nesta direção: saudação pessoal discreta na tela Hoje (“Bom dia”, “Boa tarde”, “Boa noite” ou “Boa madrugada”), usando o nome preferido e o fuso configurado quando disponível. Deve ter fallback seguro e opção de desativação; humor leve é opcional e nunca deve atrasar ou esconder a fila de atenção. A personalização não autoriza inferências sensíveis nem uso de conversas fora do contexto permitido.

## Primeira prioridade

A primeira prioridade é fechar uma fatia real de operação: estabelecer tenant/permissões e estado comercial confiáveis, oferecer consultas/tools determinísticas da operação e conectar a experiência da WIA a esse contexto com aprovação e auditoria proporcionais. Não implementar Memory Fabric, Swarm amplo ou automações em lote antes de verificar pré-requisitos no estado atual e no plano de execução.

## Estado e referência

O relatório local mais recente desta trilha é [`ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md`](09_EXECUTION/ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md). Ele não comprova deployment, configuração remota ou produção. `05_ENGINEERING/ORKTO_CURRENT_STATE.md` reúne fotografias antigas e deve ser lido com a data/checkout de cada seção. O spec de produto e o contrato WIA definem proposta e limites; só o código/configuração observados comprovam implementação.

Os documentos de funcionalidades aprovadas preservam intenção ou aprovação conceitual; não definem sozinhos sequência de implementação nem status de produção. Specs de marca/UX, arquitetura avançada, modelo de dados e gap detalhado citados por versões anteriores do Master não estão presentes neste checkout. As fontes disponíveis foram mapeadas acima; não presuma que arquivos ausentes foram aprovados ou existem noutro lugar. Referências externas precisam estar versionadas antes de serem tratadas como material disponível.
